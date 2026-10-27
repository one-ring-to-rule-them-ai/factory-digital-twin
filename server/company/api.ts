/**
 * The company's HTTP API (behind the site's password, like the agent):
 *
 *   GET  /api/company/state                      the current state
 *   GET  /api/company/events?after=&limit=&types= events since the last start, oldest first
 *   POST /api/company/events  { who, events: [{ type, data, why? }] }   add events the app may add
 *   POST /api/company/start   { startDate? }      start again: an empty factory on that date
 */
import type http from 'node:http';
import type { NewEvent, Who } from '@/company/types';
import { CLIENT_EVENTS } from '@/company/model';
import { changeById } from '@/plan/planner';
import type { CompanyStore } from './store';

const PEOPLE: readonly Who[] = ['owner', 'planner'];

export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Checks an event the app sent; throws HttpError(400) if it is not one it may add. */
function checkClientEvent(e: unknown, who: Who): NewEvent {
  const ev = e as { type?: unknown; data?: unknown; why?: unknown };
  if (typeof ev?.type !== 'string' || !CLIENT_EVENTS.includes(ev.type as never)) throw new HttpError(400, `Unknown event type: ${String(ev?.type)}`);
  const why = typeof ev.why === 'string' ? ev.why.slice(0, 500) : undefined;
  if (ev.type === 'factory.changed') {
    const changes = (ev.data as { changes?: unknown })?.changes;
    if (!Array.isArray(changes) || !changes.every((c) => typeof c === 'string' && changeById(c))) throw new HttpError(400, 'factory.changed needs known change ids');
    return { type: 'factory.changed', data: { changes: changes.filter((c, i) => changes.indexOf(c) === i) }, who, ...(why ? { why } : {}) };
  }
  throw new HttpError(400, `Unknown event type: ${ev.type}`);
}

/** Today's date (ISO, yyyy-mm-dd), the default start date. */
export const isoToday = () => new Date().toISOString().slice(0, 10);

/** Start the company again: an empty factory on `startDate`. */
export function startCompany(store: CompanyStore, startDate = isoToday(), who: Who = 'system', why?: string) {
  return store.add([{ type: 'company.started', data: { startDate, seed: 42 }, who, t: 0, ...(why ? { why } : {}) }]);
}

async function readJson(req: http.IncomingMessage): Promise<unknown> {
  let body = '';
  for await (const c of req) {
    body += c;
    if (body.length > 256_000) throw new HttpError(413, 'Too large');
  }
  if (!body) return {};
  try {
    return JSON.parse(body);
  } catch {
    throw new HttpError(400, 'Bad JSON');
  }
}

const send = (res: http.ServerResponse, status: number, body: unknown) => {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
};

/** Handles /api/company/*; returns false for other paths. */
export async function handleCompany(store: CompanyStore, req: http.IncomingMessage, res: http.ServerResponse): Promise<boolean> {
  const url = new URL(req.url ?? '/', 'http://x');
  if (!url.pathname.startsWith('/api/company/')) return false;
  const route = `${req.method} ${url.pathname.slice('/api/company'.length)}`;
  try {
    switch (route) {
      case 'GET /state':
        send(res, 200, store.state());
        return true;
      case 'GET /events': {
        const num = (k: string) => (url.searchParams.has(k) ? Number(url.searchParams.get(k)) : undefined);
        const types = url.searchParams.get('types')?.split(',').filter(Boolean);
        send(res, 200, store.events({ after: num('after'), limit: num('limit'), types }));
        return true;
      }
      case 'POST /events': {
        const body = (await readJson(req)) as { who?: unknown; events?: unknown };
        const who = PEOPLE.includes(body.who as Who) ? (body.who as Who) : 'owner';
        if (!Array.isArray(body.events) || !body.events.length) throw new HttpError(400, 'No events');
        const added = store.add(body.events.map((e) => checkClientEvent(e, who)));
        send(res, 200, { added, state: store.state() });
        return true;
      }
      case 'POST /start': {
        const body = (await readJson(req)) as { startDate?: unknown; who?: unknown };
        const date = typeof body.startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.startDate) ? body.startDate : isoToday();
        const who = PEOPLE.includes(body.who as Who) ? (body.who as Who) : 'owner';
        startCompany(store, date, who);
        send(res, 200, { state: store.state() });
        return true;
      }
      default:
        send(res, 404, { error: 'Not found' });
        return true;
    }
  } catch (err) {
    if (err instanceof HttpError) send(res, err.status, { error: err.message });
    else {
      console.error(err);
      send(res, 500, { error: 'Server error' });
    }
    return true;
  }
}
