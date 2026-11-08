/**
 * The interviews over HTTP (behind the site's password, like the agent). Each person interviews
 * through their own sign-in; the owner sees everyone's and answers the suggestions.
 *
 *   GET  /api/interview                   { interview }   mine (null before it starts)
 *   POST /api/interview { message? }      one turn, streamed (server/interview/agent.ts); no message starts it
 *   GET  /api/interview/all               the owner: { people, interviews, suggestions }
 *   POST /api/interview/suggestions/:id { add }   the owner: add that person (with a link) or skip
 */
import type http from 'node:http';
import { randomBytes } from 'node:crypto';
import type { CompanyStore, User } from '../company/store';
import { userOf } from '../company/auth';
import { runInterview } from './agent';

const busy = new Set<string>();
const secret = () => randomBytes(24).toString('base64url');

const json = (res: http.ServerResponse, status: number, body: unknown) => {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
};

async function body(req: http.IncomingMessage): Promise<Record<string, unknown>> {
  let b = '';
  for await (const c of req) {
    b += c;
    if (b.length > 20_000) throw new Error('too large');
  }
  return b ? JSON.parse(b) : {};
}

/** Handles /api/interview*; returns false for other paths. */
export async function handleInterview(store: CompanyStore, req: http.IncomingMessage, res: http.ServerResponse, opts: { repo: string; model: string }): Promise<boolean> {
  const path = new URL(req.url ?? '/', 'http://x').pathname;
  if (!path.startsWith('/api/interview')) return false;
  const me = userOf(store, req);
  if (!me) return json(res, 401, { error: 'შედით სისტემაში' }), true;
  try {
    if (req.method === 'GET' && path === '/api/interview') return json(res, 200, { interview: store.interview(me.id) }), true;
    if (req.method === 'POST' && path === '/api/interview') {
      const b = await body(req);
      const message = typeof b.message === 'string' && b.message.trim() ? b.message.trim().slice(0, 4000) : null;
      if (busy.has(me.id)) return json(res, 409, { error: 'ერთი წამით, წინა პასუხი ჯერ მოდის' }), true;
      busy.add(me.id);
      res.writeHead(200, { 'content-type': 'application/x-ndjson', 'cache-control': 'no-cache', 'x-accel-buffering': 'no' });
      const abort = new AbortController();
      res.on('close', () => !res.writableEnded && abort.abort());
      const send = (e: object) => !res.writableEnded && res.write(`${JSON.stringify(e)}\n`);
      try {
        await runInterview(store, me, message, send, abort, opts);
      } catch (err) {
        if (!abort.signal.aborted) {
          console.error(err);
          send({ t: 'error', message: 'Claude is not available right now.' });
        }
      } finally {
        busy.delete(me.id);
      }
      send({ t: 'done' });
      res.end();
      return true;
    }
    if (me.role !== 'ceo') return json(res, 403, { error: 'მხოლოდ ხელმძღვანელობისთვის' }), true;
    if (req.method === 'GET' && path === '/api/interview/all') return json(res, 200, { people: store.users(), interviews: store.interviews(), suggestions: store.suggestions() }), true;
    const m = path.match(/^\/api\/interview\/suggestions\/([\w-]+)$/);
    if (req.method === 'POST' && m) {
      const s = store.suggestions().find((x) => x.id === m[1]);
      if (!s || s.status !== 'ask') return json(res, 404, { error: 'Not found' }), true;
      const b = await body(req);
      if (!b.add) {
        store.saveSuggestion({ ...s, status: 'skipped' });
        return json(res, 200, { ok: true }), true;
      }
      const u: User = { id: secret().slice(0, 10), name: s.name, role: s.role, title: s.title, projects: [], token: secret(), active: true, at: new Date().toISOString() };
      store.saveUser(u);
      store.saveSuggestion({ ...s, status: 'added' });
      return json(res, 200, { user: u }), true;
    }
    return json(res, 404, { error: 'Not found' }), true;
  } catch {
    return json(res, 400, { error: 'Bad request' }), true;
  }
}
