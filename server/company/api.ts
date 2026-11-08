/**
 * The company's HTTP API (behind the site's password, like the agent):
 *
 *   /api/company/grafik...                        the plant (server/grafik/api.ts)
 *   POST /api/company/doors { argv: [door, ...args] }   Claude's doors (bin/pourline); see doors.ts
 */
import type http from 'node:http';
import type { CompanyStore, User } from './store';
import { parseArgv, runDoor } from './doors';
import { GrafikError, handleGrafik } from '../grafik/api';
import { handleAuth, userOf } from './auth';
import { asPerson } from './person';

async function readJson(req: http.IncomingMessage): Promise<{ argv?: unknown }> {
  let body = '';
  for await (const c of req) {
    body += c;
    if (body.length > 256_000) throw new GrafikError(413, 'Too large');
  }
  try {
    return body ? JSON.parse(body) : {};
  } catch {
    throw new GrafikError(400, 'Bad JSON');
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
  const path = url.pathname.slice('/api/company'.length);
  const user = userOf(store, req);
  if (path.startsWith('/auth/')) {
    await handleAuth(store, req, res, path, user);
    return true;
  }
  // Once people are made, everything asks who is there.
  if (!user && store.hasUsers()) {
    send(res, 401, { error: 'შედით სისტემაში' });
    return true;
  }
  return asPerson(user?.name ?? null, () => handleRest(store, req, res, path, url, user));
}

async function handleRest(store: CompanyStore, req: http.IncomingMessage, res: http.ServerResponse, path: string, url: URL, user: User | null): Promise<boolean> {
  if (await handleGrafik(store, req, res, path, url, user)) return true;
  if (req.method !== 'POST' || path !== '/doors') {
    send(res, 404, { error: 'Not found' });
    return true;
  }
  try {
    const body = await readJson(req);
    const { door, input } = parseArgv(Array.isArray(body.argv) ? body.argv.map(String) : []);
    send(res, 200, await runDoor({ store }, door, input));
  } catch (err) {
    if (err instanceof GrafikError) send(res, err.status, { error: err.message });
    else {
      console.error(err);
      send(res, 500, { error: 'Server error' });
    }
  }
  return true;
}
