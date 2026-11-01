/**
 * The plant calendar's HTTP API, under /api/company/grafik:
 *
 *   GET  /grafik?have=<lastEventId>     the state ({ same: true } if nothing changed since)
 *   POST /grafik/events { who, events }  add events the app may add (plant, project, removed, due, day, extra)
 *   POST /grafik/start  { mode, date? }  start again: from zero, or from today (then read the journal)
 *   POST /grafik/import { kind: journal|queue, file, data (base64), save?, pick? }  read an Excel file:
 *                                        what it finds (save: false), or put it in (save: true)
 *   GET  /grafik/buildable               the Buildable projects (by type); /grafik/buildable/:id with lines
 *   GET  /grafik/export.xlsx             the calendar as the plant's Excel file
 */
import type http from 'node:http';
import { z } from 'zod';
import { TYPE_IDS, defaultPlant, typeById, typeFromWord } from '@/data/realPlant';
import {
  cleanLine,
  grafikPlan,
  isoToday,
  leftOf,
  nextColor,
  projectId,
  totalOf,
  type GrafikMode,
  type GrafikEventData,
  type GrafikState,
  type NewGrafikEvent,
  type ProjectInput,
} from '@/grafik/model';
import type { CompanyStore } from '../company/store';
import { readSheets } from './sheet';
import { readJournal } from './journal';
import { readQueue } from './queue';
import { buildableProject, buildableProjects, castOrder } from './buildable';
import { STEPS, sequenceOf } from '@/grafik/sequence';
import { calendarXlsx } from './export';
import { nameKey } from '@/grafik/words';

export class GrafikError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const typeId = z.enum(TYPE_IDS as unknown as [string, ...string[]]);
const line = z.object({ type: typeId, mark: z.string().max(40), total: z.number().int().min(0).max(100_000), left: z.number().int().min(0).max(100_000), m3: z.number().positive().max(500).optional() });
const project = z.object({
  id: z.string().min(1).max(60),
  name: z.string().trim().min(1).max(80),
  due: isoDate.nullable(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  source: z.enum(['manual', 'buildable', 'journal', 'queue']),
  ref: z.string().max(60).optional(),
  lines: z.array(line).max(20_000),
  baseline: isoDate.nullable().optional(),
});
const CLIENT = {
  'grafik.plant': z.object({ rates: z.partialRecord(typeId, z.number().min(0).max(10_000)), offDays: z.array(z.number().int().min(0).max(6)).max(7) }),
  'grafik.project': project,
  'grafik.removed': z.object({ id: z.string().min(1).max(60) }),
  'grafik.due': z.object({ id: z.string().min(1).max(60), due: isoDate.nullable() }),
  'grafik.day': z.object({
    date: isoDate,
    items: z
      .array(
        z.object({
          project: z.string().min(1).max(60),
          type: typeId,
          marks: z.array(z.string().max(40)).max(50),
          planned: z.number().int().min(0).max(100_000),
          done: z.number().int().min(0).max(100_000),
          reason: z.enum(['drawing', 'power', 'material', 'other']).optional(),
        }),
      )
      .max(500),
  }),
  'grafik.extra': z.object({ date: isoDate, type: typeId, n: z.number().int().min(0).max(10_000), why: z.string().max(300).optional() }),
  'grafik.extraRemoved': z.object({ date: isoDate, type: typeId }),
  'grafik.siteDay': z.object({ project: z.string().min(1).max(60), date: isoDate, up: z.number().int().min(0).max(10_000), missed: z.number().int().min(0).max(10_000), reason: z.string().max(200).optional() }),
  'grafik.yardDay': z.object({
    date: isoDate,
    rows: z
      .array(
        z.object({
          project: z.string().min(1).max(60),
          type: typeId,
          ready: z.number().int().min(0).max(100_000),
          acts: z.number().int().min(0).max(100_000),
          out: z.number().int().min(0).max(100_000),
          place: z.string().trim().max(80).optional(),
        }),
      )
      .max(500),
  }),
  'grafik.sequence': z.object({
    project: z.string().min(1).max(60),
    seq: z.object({ by: z.enum(['zone', 'step']), zones: z.number().int().min(1).max(50), reverse: z.boolean(), steps: z.array(z.enum(STEPS as unknown as [string, ...string[]])).max(20) }),
  }),
  'grafik.priority': z.object({ order: z.array(z.string().min(1).max(60)).max(200) }),
  'grafik.setup': z.object({
    molds: z.partialRecord(typeId, z.object({ count: z.number().int().min(0).max(60), slots: z.number().int().min(1).max(60) })).optional(),
    trucks: z.object({ count: z.number().int().min(0).max(60), tonnes: z.number().min(1).max(200), tripsPerDay: z.number().int().min(1).max(20) }).partial().optional(),
    crane: z.object({ hoursPerDay: z.number().min(1).max(24), minutes: z.partialRecord(typeId, z.number().min(1).max(600)) }).partial().optional(),
    yardDays: z.number().int().min(0).max(60).optional(),
    laydown: z.number().int().min(1).max(5000).optional(),
  }),
} as const;

export type ClientGrafikType = keyof typeof CLIENT;

/** Checks an event from the app or a door; throws GrafikError(400) if it is not one it may add. */
export function checkGrafikEvent(e: unknown): NewGrafikEvent {
  const ev = e as { type?: unknown; data?: unknown; why?: unknown };
  const schema = typeof ev?.type === 'string' ? CLIENT[ev.type as ClientGrafikType] : undefined;
  if (!schema) throw new GrafikError(400, `This kind of change is not allowed: ${String(ev?.type)}`);
  const r = schema.safeParse(ev.data);
  if (!r.success) throw new GrafikError(400, `Bad data (${ev.type}): ${r.error.issues[0]?.path.join('.')} ${r.error.issues[0]?.message}`);
  const why = typeof ev.why === 'string' && ev.why.trim() ? ev.why.slice(0, 500) : undefined;
  return { type: ev.type as ClientGrafikType, data: r.data, ...(why ? { why } : {}) } as NewGrafikEvent;
}

/** A new project's first plan: the finish it gets when it comes in is kept as its baseline. */
export function withBaselines(s: GrafikState, events: NewGrafikEvent[]): NewGrafikEvent[] {
  const isFresh = (e: NewGrafikEvent) => {
    if (e.type !== 'grafik.project') return false;
    const p = e.data as ProjectInput;
    return !s.projects.some((x) => x.id === p.id) && p.baseline === undefined;
  };
  const fresh = events.filter(isFresh).map((e) => e.data as ProjectInput);
  if (!fresh.length) return events;
  const plan = grafikPlan(s, { with: fresh });
  return events.map((e) => {
    if (!isFresh(e)) return e;
    const p = e.data as ProjectInput;
    return { ...e, data: { ...p, baseline: plan.projects[p.id]?.finish ?? null } } as NewGrafikEvent;
  });
}

/** A site's new order puts a Buildable project's marks in that order too (the plant casts them so). */
function withCastOrder(s: GrafikState, events: NewGrafikEvent[]): NewGrafikEvent[] {
  return events.map((e) => {
    if (e.type !== 'grafik.sequence') return e;
    const d = e.data as GrafikEventData['grafik.sequence'];
    const ref = s.projects.find((p) => p.id === d.project)?.ref;
    return ref ? ({ ...e, data: { ...d, lines: castOrder(ref, d.seq) } } as NewGrafikEvent) : e;
  });
}

/** Add events (checked), with baselines for new projects. */
export function addGrafik(store: CompanyStore, events: NewGrafikEvent[], who: string) {
  ensureStarted(store);
  store.addGrafik(withBaselines(store.grafik(), withCastOrder(store.grafik(), events)), who);
  return store.grafik();
}

export function ensureStarted(store: CompanyStore) {
  if (!store.grafik().started) store.addGrafik([{ type: 'grafik.started', data: { mode: 'zero', date: isoToday() } }], 'system');
}

/** Start again: the projects and days go; the plant's numbers (paces, days off) stay. */
export function startGrafik(store: CompanyStore, mode: GrafikMode, date: string, who: string) {
  const prev = store.grafik().started ? store.grafik().plant : null;
  const events: NewGrafikEvent[] = [{ type: 'grafik.started', data: { mode, date } }];
  if (prev && JSON.stringify(prev) !== JSON.stringify(defaultPlant())) events.push({ type: 'grafik.plant', data: prev });
  store.addGrafik(events, who);
  return store.grafik();
}

interface ImportBody {
  kind?: unknown;
  file?: unknown;
  data?: unknown;
  save?: unknown;
  /** Quantities file: which projects to add, and into which project (existing id) or as new. */
  pick?: unknown;
}

/** The journal or the quantities file: what it finds, or (save) put it in. */
export async function importFile(store: CompanyStore, body: ImportBody, who: string) {
  ensureStarted(store);
  const kind = body.kind === 'queue' ? 'queue' : 'journal';
  const file = typeof body.file === 'string' ? body.file.slice(0, 120) : kind === 'journal' ? 'journal.xlsx' : 'quantities.xlsx';
  if (typeof body.data !== 'string' || !body.data) throw new GrafikError(400, 'The file is empty');
  let sheets;
  try {
    sheets = await readSheets(Buffer.from(body.data, 'base64'));
  } catch {
    throw new GrafikError(400, 'Could not read this Excel file (.xlsx).');
  }
  const s = store.grafik();
  const taken = s.projects.map((p) => p.id);
  if (kind === 'journal') {
    let j;
    try {
      j = readJournal(sheets[0]!, { file, today: s.today });
    } catch (err) {
      throw new GrafikError(400, (err as Error).message);
    }
    const ids: string[] = [];
    const used = [...s.projects];
    // Without customer's dates, the projects being cast now go first (then the smaller ones).
    const first = s.projects.reduce((m, x) => Math.max(m, x.order), -1) + 1;
    const projects: ProjectInput[] = j.projects
      .filter((p) => leftOf(p) > 0)
      .sort((a, b) => (b.lastCast ?? '').localeCompare(a.lastCast ?? '') || leftOf(a) - leftOf(b))
      .map((p, k) => {
        const old = s.projects.find((x) => x.source === 'journal' && x.name === p.name);
        const id = old?.id ?? projectId(p.name, [...taken, ...ids]);
        ids.push(id);
        const color = old?.color ?? nextColor(used);
        used.push({ ...(old ?? { id, name: p.name, due: null, source: 'journal', lines: [], baseline: null, order: 0 }), color });
        return { id, name: p.name, due: old?.due ?? null, color, source: 'journal', order: first + k, lines: p.lines.filter((l) => l.left > 0 || l.total > 0) };
      });
    const finished = j.projects.filter((p) => leftOf(p) === 0).map((p) => p.name);
    const preview = {
      kind,
      file,
      lastDate: j.info.lastDate,
      rows: j.info.rows,
      problems: j.info.problems,
      pace: j.info.pace,
      most: j.info.most,
      made: j.projects.reduce((a, p) => a + p.made, 0),
      finished,
      projects: projects.map((p) => ({ id: p.id, name: p.name, left: leftOf(p), total: totalOf(p), lastCast: j.projects.find((x) => x.name === p.name)?.lastCast ?? null })),
    };
    if (body.save !== true) return { preview };
    // Baselines: the finish of each project in the first plan made with the journal.
    const next = { ...s, projects: [...s.projects.filter((p) => p.source !== 'journal'), ...projects.map((p, k) => ({ ...p, baseline: null, order: p.order ?? first + k }))] };
    const plan = grafikPlan(next);
    const withBase = projects.map((p) => ({ ...p, baseline: s.projects.find((x) => x.id === p.id)?.baseline ?? plan.projects[p.id]?.finish ?? null }));
    store.addGrafik([{ type: 'grafik.journal', data: { info: j.info, projects: withBase } }], who);
    return { preview, state: store.grafik() };
  }
  let q;
  try {
    q = readQueue(sheets[0]!);
  } catch (err) {
    throw new GrafikError(400, (err as Error).message);
  }
  // A project of the same name is offered as "add to it": the journal's ფონიჭალა is ფონიჭალა I
  // (the first of that name); ფონიჭალა II is another building. The file's names are Georgian, a
  // Buildable project's are English (nameKey: ფონიჭალა is Ponichala).
  const match = (name: string) => {
    const n = name.toLowerCase().trim();
    const first = n.replace(/\s+(i|1)$/i, '').trim();
    return s.projects.find((p) => nameKey(p.name) === nameKey(n) || (first !== n && nameKey(p.name) === nameKey(first)))?.id ?? null;
  };
  const found = q.projects.map((p) => ({ name: p.name, total: totalOf(p), lines: p.lines, match: match(p.name) }));
  const preview = {
    kind,
    file,
    problems: q.problems,
    projects: found.map((p) => {
      const into = s.projects.find((x) => x.id === p.match);
      const types = [...new Set(p.lines.map((l) => l.type))];
      return { name: p.name, total: p.total, match: p.match, matchName: into?.name ?? null, types, newTypes: into ? types.filter((t) => !into.lines.some((l) => l.type === t)) : types };
    }),
  };
  if (body.save !== true) return { preview };
  const pick = Array.isArray(body.pick) ? (body.pick as { name?: unknown; into?: unknown }[]) : found.map((p) => ({ name: p.name, into: p.match }));
  const events: NewGrafikEvent[] = [];
  const used = [...s.projects];
  // Projects as they will be after the merges so far (two files' projects into one add up).
  const merged = new Map<string, ProjectInput>();
  for (const x of pick) {
    const p = found.find((f) => f.name === x.name);
    if (!p) continue;
    const target = typeof x.into === 'string' ? s.projects.find((e) => e.id === x.into) : undefined;
    if (target) {
      // Only the types the project does not have yet (the journal lists what it has started).
      const into = merged.get(target.id) ?? target;
      const have = new Set(into.lines.map((l) => l.type));
      const add = p.lines.filter((l) => !have.has(l.type));
      if (add.length) merged.set(target.id, { ...into, lines: [...into.lines, ...add] });
      continue;
    }
    const id = projectId(p.name, [...taken, ...events.map((e) => (e.data as ProjectInput).id)]);
    const color = nextColor(used);
    used.push({ id, name: p.name, due: null, color, source: 'queue', lines: p.lines, baseline: null, order: 0 });
    events.push({ type: 'grafik.project', data: { id, name: p.name, due: null, color, source: 'queue', lines: p.lines } });
  }
  for (const p of merged.values()) events.push({ type: 'grafik.project', data: p });
  if (events.length) addGrafik(store, events, who);
  return { preview, state: store.grafik() };
}

/** A project from Buildable, as a project the calendar can take (not in yet). */
export function buildableInput(s: GrafikState, id: string, due: string | null, into?: string): ProjectInput {
  const pid0 = into ?? s.projects.find((p) => p.ref === id)?.id;
  // In the order its site goes up (as set for it, or the usual one).
  const b = buildableProject(id, pid0 ? sequenceOf(s, pid0) : undefined);
  if (!b) throw new GrafikError(404, `No such project in Buildable: ${id}`);
  const pid = pid0 ?? projectId(b.name, s.projects.map((p) => p.id));
  return { id: pid, name: b.name, due, color: s.projects.find((p) => p.id === pid)?.color ?? nextColor(s.projects), source: 'buildable', ref: id, lines: b.lines };
}

/** "Column:24,Truss:29,Column 60x60:8" (a door's --rows) as lines. The old Georgian type words work too. */
export function rowsArg(text: string): ProjectInput['lines'] {
  const out: ProjectInput['lines'] = [];
  for (const part of text.split(/[,;]+/)) {
    const m = /^\s*([^:=]+?)\s*[:=]\s*(\d+)\s*$/.exec(part);
    if (!m) throw new GrafikError(400, `Not understood: "${part.trim()}" (like this: Column:24,Truss:29)`);
    const [name, size = ''] = m[1]!.split(/\s+(?=\d)/);
    const t = typeFromWord(name);
    if (!t) throw new GrafikError(400, `Unknown type: "${name}" (${TYPE_IDS.map((id) => typeById[id].name).join(', ')})`);
    const n = Number(m[2]);
    const l = cleanLine({ type: t, mark: size, total: n, left: n });
    if (l && n > 0) out.push(l);
  }
  return out;
}

async function readJson(req: http.IncomingMessage, max: number): Promise<Record<string, unknown>> {
  let body = '';
  for await (const c of req) {
    body += c;
    if (body.length > max) throw new GrafikError(413, 'The file is too large');
  }
  if (!body) return {};
  try {
    return JSON.parse(body) as Record<string, unknown>;
  } catch {
    throw new GrafikError(400, 'Bad JSON');
  }
}

const json = (res: http.ServerResponse, status: number, body: unknown) => {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
};

const WHO = ['owner', 'planner', 'vakho'];
const whoOf = (b: { who?: unknown }) => (WHO.includes(b.who as string) ? (b.who as string) : 'owner');

/** Handles /api/company/grafik*; false for other paths. */
export async function handleGrafik(store: CompanyStore, req: http.IncomingMessage, res: http.ServerResponse, path: string, url: URL): Promise<boolean> {
  if (!path.startsWith('/grafik')) return false;
  try {
    const route = `${req.method} ${path.replace(/^\/grafik\/buildable\/[\w-]+$/, '/grafik/buildable/:id')}`;
    switch (route) {
      case 'GET /grafik': {
        ensureStarted(store);
        const s = store.grafik();
        if (url.searchParams.get('have') === String(s.lastEventId)) json(res, 200, { same: true });
        else json(res, 200, { state: s });
        return true;
      }
      case 'POST /grafik/events': {
        const b = await readJson(req, 4_000_000);
        if (!Array.isArray(b.events) || !b.events.length) throw new GrafikError(400, 'No events');
        json(res, 200, { state: addGrafik(store, b.events.map(checkGrafikEvent), whoOf(b)) });
        return true;
      }
      case 'POST /grafik/start': {
        const b = await readJson(req, 10_000);
        const mode: GrafikMode = b.mode === 'today' ? 'today' : 'zero';
        const date = typeof b.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(b.date) ? b.date : isoToday();
        json(res, 200, { state: startGrafik(store, mode, date, whoOf(b)) });
        return true;
      }
      case 'POST /grafik/import': {
        const b = await readJson(req, 12_000_000);
        json(res, 200, await importFile(store, b, whoOf(b)));
        return true;
      }
      case 'GET /grafik/buildable': {
        const s = store.grafik();
        json(res, 200, buildableProjects().map(({ lines: _l, ...p }) => ({ ...p, inPlan: s.projects.some((x) => x.ref === p.id) })));
        return true;
      }
      case 'GET /grafik/buildable/:id': {
        const id = path.split('/').pop()!;
        const due = url.searchParams.get('due');
        json(res, 200, buildableInput(store.grafik(), id, due && /^\d{4}-\d{2}-\d{2}$/.test(due) ? due : null));
        return true;
      }
      case 'GET /grafik/export.xlsx': {
        ensureStarted(store);
        const s = store.grafik();
        const buf = await calendarXlsx(s, grafikPlan(s));
        res.writeHead(200, {
          'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'content-disposition': `attachment; filename="plant-calendar-${s.today}.xlsx"`,
          'cache-control': 'no-store',
        });
        res.end(buf);
        return true;
      }
      default:
        json(res, 404, { error: 'Not found' });
        return true;
    }
  } catch (err) {
    if (err instanceof GrafikError) json(res, err.status, { error: err.message });
    else {
      console.error(err);
      json(res, 500, { error: 'Server error' });
    }
    return true;
  }
}

