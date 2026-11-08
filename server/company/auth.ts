/**
 * People and signing in. Each person has a personal link; opening it signs them in on that device
 * and they stay signed in. The owner adds people, gives each a role, and can send a new link
 * (the old one stops working and signs them out). Until the first person is made, nothing is asked.
 *
 *   GET  /auth/me                     { setup, user }   setup: no one is made yet
 *   POST /auth/setup  { name }        the first person, the owner
 *   POST /auth/login  { token }       from a sign-in link
 *   POST /auth/logout
 *   GET  /auth/users                  the owner: everyone, with their links
 *   POST /auth/users  { name, role, title?, projects }
 *   POST /auth/users/:id  { name?, role?, title?, projects?, active?, renew? }
 */
import type http from 'node:http';
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import type { CompanyStore, Role, User } from './store';

const COOKIE = 'pl_s';
const secret = () => randomBytes(24).toString('base64url');
const pub = (u: User) => ({ id: u.id, name: u.name, role: u.role, title: u.title, projects: u.projects });

/** Claude works with the permissions of the person talking to it: its doors carry a key for them. */
const doorKeys = new Map<string, User>();
export function doorKey(u: User): { key: string; drop: () => void } {
  const key = secret();
  doorKeys.set(key, u);
  return { key, drop: () => doorKeys.delete(key) };
}

const cookieOf = (req: http.IncomingMessage) => {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === COOKIE) return decodeURIComponent(v.join('='));
  }
  return null;
};

/** The signed-in person, or the person Claude works for. */
export function userOf(store: CompanyStore, req: http.IncomingMessage): User | null {
  const key = req.headers['x-pourline-key'];
  if (typeof key === 'string' && doorKeys.has(key)) {
    const u = doorKeys.get(key)!;
    return store.user(u.id)?.active ? store.user(u.id) : null;
  }
  const t = cookieOf(req);
  return t ? store.sessionUser(t) : null;
}

const send = (res: http.ServerResponse, status: number, body: unknown, cookie?: string) => {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', ...(cookie ? { 'set-cookie': cookie } : {}) });
  res.end(JSON.stringify(body));
};

function signIn(store: CompanyStore, req: http.IncomingMessage, u: User): string {
  const t = secret();
  store.addSession(t, u.id);
  const secure = req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
  return `${COOKIE}=${t}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${60 * 60 * 24 * 400}${secure}`;
}

async function body(req: http.IncomingMessage): Promise<unknown> {
  let b = '';
  for await (const c of req) {
    b += c;
    if (b.length > 20_000) throw new Error('too large');
  }
  return b ? JSON.parse(b) : {};
}

const role = z.enum(['factory', 'site', 'ceo']);
const name = z.string().trim().min(1).max(80);
const title = z.string().trim().max(80);
const projects = z.array(z.string().max(60)).max(200);

/** Handles /auth/*. */
export async function handleAuth(store: CompanyStore, req: http.IncomingMessage, res: http.ServerResponse, path: string, user: User | null): Promise<void> {
  try {
    const route = `${req.method} ${path.replace(/^\/auth\/users\/[\w-]+$/, '/auth/users/:id')}`;
    if (route === 'GET /auth/me') return send(res, 200, { setup: !store.hasUsers(), user: user ? pub(user) : null });
    if (route === 'POST /auth/setup') {
      if (store.hasUsers()) return send(res, 403, { error: 'უკვე შექმნილია' });
      const b = z.object({ name }).parse(await body(req));
      const u: User = { id: secret().slice(0, 10), name: b.name, role: 'ceo', title: '', projects: [], token: secret(), active: true, at: new Date().toISOString() };
      store.saveUser(u);
      return send(res, 200, { user: pub(u) }, signIn(store, req, u));
    }
    if (route === 'POST /auth/login') {
      const b = z.object({ token: z.string().max(100) }).parse(await body(req));
      const u = store.userByToken(b.token);
      if (!u) return send(res, 401, { error: 'ბმული აღარ მუშაობს. სთხოვეთ ახალი.' });
      return send(res, 200, { user: pub(u) }, signIn(store, req, u));
    }
    if (route === 'POST /auth/logout') {
      const t = cookieOf(req);
      if (t) store.dropSession(t);
      return send(res, 200, { ok: true }, `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
    }
    if (!user || user.role !== 'ceo') return send(res, 403, { error: 'მხოლოდ ხელმძღვანელობისთვის' });
    if (route === 'GET /auth/users') return send(res, 200, { users: store.users() });
    if (route === 'POST /auth/users') {
      const b = z.object({ name, role, title: title.default(''), projects: projects.default([]) }).parse(await body(req));
      const u: User = { id: secret().slice(0, 10), name: b.name, role: b.role as Role, title: b.title, projects: b.role === 'site' ? b.projects : [], token: secret(), active: true, at: new Date().toISOString() };
      store.saveUser(u);
      return send(res, 200, { user: u });
    }
    if (route === 'POST /auth/users/:id') {
      const was = store.user(path.split('/').pop()!);
      if (!was) return send(res, 404, { error: 'Not found' });
      const b = z.object({ name: name.optional(), role: role.optional(), title: title.optional(), projects: projects.optional(), active: z.boolean().optional(), renew: z.boolean().optional() }).parse(await body(req));
      if (was.id === user.id && (b.active === false || (b.role && b.role !== 'ceo'))) return send(res, 400, { error: 'საკუთარ თავს ვერ გამორთავთ' });
      const r = b.role ?? was.role;
      const u: User = { ...was, name: b.name ?? was.name, role: r, title: b.title ?? was.title, projects: r === 'site' ? (b.projects ?? was.projects) : [], active: b.active ?? was.active, token: b.renew ? secret() : was.token };
      store.saveUser(u);
      if (b.renew || b.role) store.dropSessions(u.id);
      return send(res, 200, { user: u });
    }
    send(res, 404, { error: 'Not found' });
  } catch (err) {
    send(res, 400, { error: err instanceof z.ZodError ? 'Bad input' : 'Bad request' });
  }
}
