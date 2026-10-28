/**
 * The company's HTTP API (behind the site's password, like the agent):
 *
 *   GET  /api/company/state                      the current state
 *   GET  /api/company/events?after=&limit=&types= events since the last start, oldest first
 *   POST /api/company/events  { who, events: [{ type, data, why? }] }   add events the app may add
 *   POST /api/company/start   { startDate? }      start again: an empty factory on that date
 *   GET  /api/company/world                      the world's spec (to play it in the app) and now
 *   POST /api/company/simulate { days }          the simulator runs the world on (test mode)
 *   POST /api/company/plan    { why? }           the calculator plans from now (kept, not in use)
 *   GET  /api/company/plans/:id                  a plan, with its whole schedule
 *   POST /api/company/plans/:id/apply { why? }   put it in use from now
 *   POST /api/company/projects { project, customerDate?, location? }  a project comes in: planned and applied
 *   GET  /api/company/projects/available         the projects that can come in (with sample dates)
 *   POST /api/company/drafts  { kind: project|mold|replan, project?, customerDate?, location?, mold?, why? }
 *   POST /api/company/drafts/:id/discard         Not now
 *   POST /api/company/doors   { argv: [door, ...args] }   Claude's doors (bin/pourline); see doors.ts
 *   GET  /api/company/feed?day=&days=            what happened up to that day, in plain words, newest first
 */
import type http from 'node:http';
import type { NewEvent, Who } from '@/company/types';
import { CLIENT_EVENTS } from '@/company/model';
import { changeById } from '@/plan/planner';
import type { CompanyStore } from './store';
import { CompanyError, availableProjects, type CompanyWorld } from './companyWorld';
import type { StoredPlan } from '@/company/plans';
import { worldDay } from '@/company/model';
import { feed, parseArgv, runDoor } from './doors';
import { handleGrafik } from '../grafik/api';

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

/** A plan without its per-piece schedule: what it gives each project, vs the old way. */
export function planSummary(p: StoredPlan) {
  return {
    id: p.id,
    label: p.label,
    madeAt: p.madeAt,
    madeOnDay: worldDay(p.madeAt),
    who: p.who,
    why: p.why,
    with: p.with.map((e) => e.type),
    doneOnDay: p.outcome.doneAt === null ? null : worldDay(p.outcome.doneAt),
    oldWayDoneOnDay: p.old.doneAt === null ? null : worldDay(p.old.doneAt),
    projects: p.outcome.sites.map((s) => {
      const o = p.old.sites.find((x) => x.id === s.id);
      return {
        id: s.id,
        name: s.name,
        finishedOnDay: s.finishAt === null ? null : worldDay(s.finishAt),
        oldWayFinishedOnDay: o?.finishAt == null ? null : worldDay(o.finishAt),
        craneWaitingHours: Math.round(s.waitedHours),
      };
    }),
    tried: p.tried,
  };
}

export interface CompanyApi {
  store: CompanyStore;
  world: CompanyWorld;
}

const who = (body: { who?: unknown }): Who => (PEOPLE.includes(body.who as Who) ? (body.who as Who) : 'owner');
const why = (body: { why?: unknown }) => (typeof body.why === 'string' && body.why.trim() ? body.why.slice(0, 500) : undefined);

/** Handles /api/company/*; returns false for other paths. */
export async function handleCompany(api: CompanyApi, req: http.IncomingMessage, res: http.ServerResponse): Promise<boolean> {
  const { store, world } = api;
  const url = new URL(req.url ?? '/', 'http://x');
  if (!url.pathname.startsWith('/api/company/')) return false;
  const path = url.pathname.slice('/api/company'.length);
  if (await handleGrafik(store, req, res, path, url)) return true;
  const planMatch = /^\/(?:plans|drafts)\/([\w-]+)(\/apply|\/discard)?$/.exec(path);
  const route = planMatch && !path.startsWith('/projects') ? `${req.method} /${path.split('/')[1]}/:id${planMatch[2] ?? ''}` : `${req.method} ${path}`;
  try {
    switch (route) {
      case 'GET /world':
        send(res, 200, { spec: world.spec(), now: store.state().now });
        return true;
      case 'POST /simulate': {
        const body = (await readJson(req)) as { days?: unknown };
        const days = Number(body.days ?? 1);
        if (!Number.isFinite(days) || days < 1) throw new HttpError(400, 'days must be 1 or more');
        send(res, 200, { state: await world.advance(days) });
        return true;
      }
      case 'POST /plan': {
        const body = (await readJson(req)) as { who?: unknown; why?: unknown };
        const plan = await world.makePlan({ who: who(body), why: why(body) });
        send(res, 200, { plan: planSummary(plan) });
        return true;
      }
      case 'GET /plans/:id': {
        const plan = store.plan(planMatch![1]!);
        if (!plan) throw new HttpError(404, 'No such plan');
        send(res, 200, plan);
        return true;
      }
      case 'POST /plans/:id/apply': {
        const body = (await readJson(req)) as { who?: unknown; why?: unknown };
        send(res, 200, { state: await world.applyPlan(planMatch![1]!, who(body), why(body)) });
        return true;
      }
      case 'GET /feed': {
        const day = Number(url.searchParams.get('day') ?? worldDay(store.state().now));
        const days = Math.max(1, Math.min(14, Number(url.searchParams.get('days') ?? 2) || 2));
        send(res, 200, feed(store, Math.round(day), days));
        return true;
      }
      case 'POST /doors': {
        const body = (await readJson(req)) as { argv?: unknown };
        const argv = Array.isArray(body.argv) ? body.argv.map(String) : [];
        const { door, input } = parseArgv(argv);
        send(res, 200, await runDoor({ store, world }, door, input));
        return true;
      }
      case 'GET /projects/available':
        send(res, 200, availableProjects(store.state()));
        return true;
      case 'POST /drafts': {
        const body = (await readJson(req)) as { kind?: unknown; project?: unknown; customerDate?: unknown; location?: unknown; mold?: unknown; fixed?: unknown; who?: unknown; why?: unknown };
        const kind = body.kind === 'project' || body.kind === 'mold' || body.kind === 'replan' ? body.kind : null;
        if (!kind) throw new HttpError(400, 'kind must be project, mold or replan');
        const date = typeof body.customerDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.customerDate) ? body.customerDate : null;
        const loc = Array.isArray(body.location) && body.location.length === 2 && body.location.every((x) => Number.isFinite(x)) ? (body.location as [number, number]) : undefined;
        const { plan, draft } = await world.makeDraft(kind, {
          who: who(body),
          why: why(body),
          ...(kind === 'project' ? { project: { id: String(body.project ?? ''), customerDate: date, ...(loc ? { location: loc } : {}) } } : {}),
          ...(kind === 'mold' ? { mold: String(body.mold ?? ''), fixed: body.fixed === true } : {}),
        });
        send(res, 200, { draft, plan: planSummary(plan), state: store.state() });
        return true;
      }
      case 'POST /drafts/:id/discard': {
        const body = (await readJson(req)) as { who?: unknown; why?: unknown };
        send(res, 200, { state: await world.discardDraft(planMatch![1]!, who(body), why(body)) });
        return true;
      }
      case 'POST /projects': {
        const body = (await readJson(req)) as { project?: unknown; customerDate?: unknown; location?: unknown; who?: unknown; why?: unknown };
        const date = typeof body.customerDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.customerDate) ? body.customerDate : null;
        const loc = Array.isArray(body.location) && body.location.length === 2 && body.location.every((x) => Number.isFinite(x)) ? (body.location as [number, number]) : undefined;
        const ev = world.projectEvent(String(body.project ?? ''), { customerDate: date, location: loc }, who(body));
        const plan = await world.makePlan({ who: who(body), why: why(body), with: [ev] });
        const state = await world.applyPlan(plan.id, who(body), why(body));
        send(res, 200, { plan: planSummary(plan), state });
        return true;
      }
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
        if (!Array.isArray(body.events) || !body.events.length) throw new HttpError(400, 'No events');
        const added = store.add(body.events.map((e) => checkClientEvent(e, who(body))));
        send(res, 200, { added, state: store.state() });
        return true;
      }
      case 'POST /start': {
        const body = (await readJson(req)) as { startDate?: unknown; who?: unknown };
        const date = typeof body.startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.startDate) ? body.startDate : isoToday();
        startCompany(store, date, who(body));
        world.reset();
        send(res, 200, { state: store.state() });
        return true;
      }
      default:
        send(res, 404, { error: 'Not found' });
        return true;
    }
  } catch (err) {
    if (err instanceof HttpError) send(res, err.status, { error: err.message });
    else if (err instanceof CompanyError) send(res, 409, { error: err.message });
    else {
      console.error(err);
      send(res, 500, { error: 'Server error' });
    }
    return true;
  }
}
