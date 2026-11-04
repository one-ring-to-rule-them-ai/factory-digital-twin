/**
 * The plant calendar's HTTP API (გეგმა-გრაფიკი), under /api/company/grafik:
 *
 *   GET  /grafik?have=<lastEventId>     the state ({ same: true } if nothing changed since)
 *   POST /grafik/events { who, events }  add events the app may add (plant, project, removed, due, day, extra)
 *   POST /grafik/start  { mode, date? }  start again: from zero, or from today (then read the journal)
 *   POST /grafik/import { kind: journal|queue, file, data (base64), save?, pick? }  read an Excel file:
 *                                        what it finds (save: false), or put it in (save: true)
 *   GET  /grafik/buildable               the Buildable projects (by type); /grafik/buildable/:id with lines
 *   GET  /grafik/export.xlsx             the calendar as the plant's Excel file
 *   POST /grafik/elements { side, project, ids, status, date? }   say what happened to elements
 *   POST /grafik/defect   { project, ids, on, date?, note? }      the defective mark
 *   POST /grafik/close    { side, project?, items? }              close the day
 *   POST /grafik/ship     { project, type, n }                    the next n elements of a type left
 *   POST /grafik/files    { name, type, data (base64) }           keep a file; GET /grafik/files/:id
 *   POST /grafik/undo     { ids? }                                undo those events, or the last batch
 *   POST /grafik/draft    { note, events, why? }                  a plan change waits for a person
 *
 * Every POST that changes something answers { state, added: [event ids], ... }.
 */
import type http from 'node:http';
import { z } from 'zod';
import { TYPE_IDS, defaultPlant, typeById, type TypeId } from '@/data/realPlant';
import {
  cleanLine,
  grafikPlan,
  isoToday,
  leftOf,
  nextColor,
  projectId,
  totalOf,
  type DayItem,
  type GrafikMode,
  type GrafikEventData,
  type GrafikState,
  type NewGrafikEvent,
  type ProjectInput,
} from '@/grafik/model';
import type { CompanyStore, Role, User } from '../company/store';
import { readSheets } from './sheet';
import { readJournal } from './journal';
import { readQueue } from './queue';
import { buildableProject, buildableProjects, castOrder } from './buildable';
import { addLink, pieceSheet, studioUrl } from './buildableLink';
import { STEPS, sequenceOf } from '@/grafik/sequence';
import { calendarXlsx } from './export';
import { addFile, elementsOf, closeFactoryDay, closeSiteDay, openDraft, setDefect, setElements, shipElements, undoEvents } from './actions';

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
  'grafik.doc': z.object({
    project: z.string().min(1).max(60),
    ids: z.array(z.string().max(40)).min(1).max(5000),
    doc: z.object({ file: z.string().min(1).max(60), kind: z.enum(['photo', 'passport', 'other', 'measure', 'rebar', 'concrete', 'cube3', 'cube28']), name: z.string().min(1).max(200), type: z.string().max(120), size: z.number().int().min(0), date: isoDate }),
  }),
  'grafik.docRemoved': z.object({ project: z.string().min(1).max(60), ids: z.array(z.string().max(40)).min(1).max(5000), file: z.string().min(1).max(60) }),
  'grafik.draftUsed': z.object({ why: z.string().max(500).optional() }),
  'grafik.draftDropped': z.object({ why: z.string().max(500).optional() }),
  'grafik.planDates': z.object({ project: z.string().min(1).max(60), side: z.enum(['factory', 'site']), groups: z.array(z.object({ date: isoDate.nullable(), ids: z.array(z.string().max(40)).min(1).max(20_000) })).min(1).max(3000) }),
  'grafik.planStep': z.object({ project: z.string().min(1).max(60), step: z.enum(['draft', 'sent', 'replied', 'agreed']) }),
  'grafik.planChange': z.object({ id: z.string().min(1).max(60), project: z.string().min(1).max(60), side: z.enum(['factory', 'site']), what: z.string().max(300), ids: z.array(z.string().max(40)).max(20_000), from: isoDate.nullable(), to: isoDate, reason: z.string().min(1).max(100), note: z.string().max(500).optional(), late: z.number().int().min(0).optional(), needBy: isoDate.nullable().optional(), whole: z.boolean().optional() }),
  'grafik.planAnswer': z.object({ id: z.string().min(1).max(60) }),
  'grafik.report': z.object({ project: z.string().min(1).max(60), side: z.enum(['factory', 'site']), date: isoDate, done: z.string().max(2000), notDone: z.string().max(2000).optional(), note: z.string().max(2000).optional(), crew: z.string().max(500).optional() }),
  'grafik.move': z.object({ side: z.enum(['factory', 'site']), project: z.string().min(1).max(60), type: typeId, start: isoDate.nullable() }),
  'grafik.first': z.object({ project: z.string().min(1).max(60), type: typeId }),
  'grafik.next': z.object({ project: z.string().min(1).max(60), type: typeId, marks: z.array(z.string().max(40)).min(1).max(500) }),
  'grafik.siteNext': z.object({ project: z.string().min(1).max(60), ids: z.array(z.string().max(40)).min(1).max(5000) }),
  'grafik.setup': z.object({
    molds: z.partialRecord(typeId, z.object({ count: z.number().int().min(0).max(60), slots: z.number().int().min(1).max(60) })).optional(),
    trucks: z.object({ count: z.number().int().min(0).max(60), tonnes: z.number().min(1).max(200), tripsPerDay: z.number().int().min(1).max(20) }).partial().optional(),
    crane: z.object({ hoursPerDay: z.number().min(1).max(24), minutes: z.partialRecord(typeId, z.number().min(1).max(600)) }).partial().optional(),
    yardDays: z.number().int().min(0).max(60).optional(),
    laydown: z.number().int().min(1).max(5000).optional(),
  }),
} as const;

export type ClientGrafikType = keyof typeof CLIENT;

/** The changes a draft may hold: the plan, not what happened. */
export const DRAFT_EVENTS: readonly ClientGrafikType[] = ['grafik.planDates', 'grafik.move', 'grafik.first', 'grafik.next', 'grafik.siteNext', 'grafik.extra', 'grafik.extraRemoved', 'grafik.due', 'grafik.project', 'grafik.removed', 'grafik.priority', 'grafik.sequence', 'grafik.plant'];

/** Checks an event from the app or a door; throws GrafikError(400) if it is not one it may add. */
export function checkGrafikEvent(e: unknown): NewGrafikEvent {
  const ev = e as { type?: unknown; data?: unknown; why?: unknown };
  const schema = typeof ev?.type === 'string' ? CLIENT[ev.type as ClientGrafikType] : undefined;
  if (!schema) throw new GrafikError(400, `ამ ტიპის ცვლილება არ შეიძლება: ${String(ev?.type)}`);
  const r = schema.safeParse(ev.data);
  if (!r.success) throw new GrafikError(400, `არასწორი მონაცემები (${ev.type}): ${r.error.issues[0]?.path.join('.')} ${r.error.issues[0]?.message}`);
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
  store.addGrafik(prepared(store.grafik(), events), who);
  return store.grafik();
}

/** Events with what they need worked out on this state: baselines for new projects, the cast order. */
export const prepared = (s: GrafikState, events: NewGrafikEvent[]) => withBaselines(s, withCastOrder(s, events));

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
  const file = typeof body.file === 'string' ? body.file.slice(0, 120) : kind === 'journal' ? 'ჩასხმები.xlsx' : 'რაოდენობები.xlsx';
  if (typeof body.data !== 'string' || !body.data) throw new GrafikError(400, 'ფაილი ცარიელია');
  let sheets;
  try {
    sheets = await readSheets(Buffer.from(body.data, 'base64'));
  } catch {
    throw new GrafikError(400, 'ეს Excel-ის ფაილი (.xlsx) ვერ წავიკითხე.');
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
  // (the first of that name); ფონიჭალა II is another building.
  const match = (name: string) => {
    const n = name.toLowerCase().trim();
    const first = n.replace(/\s+(i|1)$/i, '').trim();
    return s.projects.find((p) => p.name.toLowerCase() === n || (first !== n && p.name.toLowerCase() === first))?.id ?? null;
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
  if (!b) throw new GrafikError(404, `Buildable-ში ასეთი პროექტი არ არის: ${id}`);
  const pid = pid0 ?? projectId(b.name, s.projects.map((p) => p.id));
  return { id: pid, name: b.name, due, color: s.projects.find((p) => p.id === pid)?.color ?? nextColor(s.projects), source: 'buildable', ref: id, lines: b.lines };
}

/** "სვეტი:24,ფერმა:29,სვეტი 60x60:8" (a door's --rows) as lines. */
export function rowsArg(text: string): ProjectInput['lines'] {
  const out: ProjectInput['lines'] = [];
  for (const part of text.split(/[,;]+/)) {
    const m = /^\s*([^:=]+?)\s*[:=]\s*(\d+)\s*$/.exec(part);
    if (!m) throw new GrafikError(400, `ვერ გავიგე: „${part.trim()}“ (ასე: სვეტი:24,ფერმა:29)`);
    const [name, size = ''] = m[1]!.split(/\s+(?=\d)/);
    const t = TYPE_IDS.find((id) => typeById[id].name === name!.trim() || id === name!.trim().toLowerCase());
    if (!t) throw new GrafikError(400, `ასეთი ტიპი არ ვიცით: „${name}“ (${TYPE_IDS.map((id) => typeById[id].name).join(', ')})`);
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
    if (body.length > max) throw new GrafikError(413, 'ფაილი ძალიან დიდია');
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

const WHO = ['owner', 'planner', 'vakho', 'factory', 'site'];
const whoFrom = (b: { who?: unknown }) => (WHO.includes(b.who as string) ? (b.who as string) : 'owner');
const ROLE_WHO: Record<Role, string> = { factory: 'factory', site: 'site', ceo: 'owner' };

/** What a person may change: their own side's work, on their own projects. The owner may change anything. */
const canProject = (u: User, project: string) => u.role !== 'site' || !u.projects.length || u.projects.includes(project);
const deny = (why = 'ეს თქვენი სამუშაო არ არის') => new GrafikError(403, why);
function mayDo(u: User | null, ...roles: Role[]) {
  if (u && u.role !== 'ceo' && !roles.includes(u.role)) throw deny();
}
function mayChange(u: User | null, side: 'factory' | 'site' | null, project: string | null) {
  if (!u) return;
  if (project && !canProject(u, project)) throw deny('ეს პროექტი თქვენი არ არის');
  if (side && u.role !== 'ceo' && u.role !== side) throw deny();
}
const SITE_ONLY = new Set<string>(['grafik.project', 'grafik.removed', 'grafik.due', 'grafik.sequence', 'grafik.siteDay', 'grafik.siteNext']);
const FACTORY_ONLY = new Set<string>(['grafik.plant', 'grafik.journal', 'grafik.day', 'grafik.extra', 'grafik.extraRemoved', 'grafik.yardDay', 'grafik.next', 'grafik.first']);
function mayAdd(u: User | null, events: NewGrafikEvent[]) {
  if (!u) return;
  for (const e of events) {
    const d = e.data as { project?: unknown; side?: unknown; step?: unknown; id?: unknown };
    const project = e.type === 'grafik.project' ? null : typeof d.project === 'string' ? d.project : null;
    mayChange(u, d.side === 'site' || d.side === 'factory' ? d.side : null, project);
    if (u.role === 'ceo') continue;
    if (e.type === 'grafik.started' || e.type === 'grafik.setup') throw deny();
    if (u.role === 'factory' && SITE_ONLY.has(e.type)) throw deny();
    if (u.role === 'site' && FACTORY_ONLY.has(e.type)) throw deny();
    if (e.type === 'grafik.planStep') mayChange(u, d.step === 'replied' ? 'factory' : 'site', null);
  }
}

/** Handles /api/company/grafik*; false for other paths. */
export async function handleGrafik(store: CompanyStore, req: http.IncomingMessage, res: http.ServerResponse, path: string, url: URL, user: User | null = null): Promise<boolean> {
  if (!path.startsWith('/grafik')) return false;
  // A signed-in person's role says who they are, whatever the page sends.
  const whoOf = (b: { who?: unknown }) => (user ? ROLE_WHO[user.role] : whoFrom(b));
  try {
    const route = `${req.method} ${path.replace(/^\/grafik\/buildable\/[\w-]+$/, '/grafik/buildable/:id').replace(/^\/grafik\/files\/[\w-]+$/, '/grafik/files/:id').replace(/^\/grafik\/drawing\/[\w-]+\/[\w-]+$/, '/grafik/drawing/:ref/:occ')}`;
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
        const before = store.grafik().lastEventId;
        const events = b.events.map(checkGrafikEvent);
        mayAdd(user, events);
        const state = addGrafik(store, events, whoOf(b));
        // A site manager who adds a project gets it as theirs.
        if (user?.role === 'site' && user.projects.length) {
          const mine = events.flatMap((e) => (e.type === 'grafik.project' ? [(e.data as { id: string }).id] : [])).filter((id) => !user.projects.includes(id));
          if (mine.length) store.saveUser({ ...user, projects: [...user.projects, ...mine] });
        }
        const ids: number[] = [];
        for (let id = Math.max(before, state.started?.eventId ?? 0) + 1; id <= state.lastEventId; id++) ids.push(id);
        json(res, 200, { state, added: ids });
        return true;
      }
      case 'GET /grafik/elements-of': {
        // Find elements: for scripts and tools; the app knows them from the design.
        const p = store.grafik().projects.find((x) => x.id === url.searchParams.get('project'));
        const idx = elementsOf(p, store.grafik());
        const mark = url.searchParams.get('mark');
        json(res, 200, { ids: (idx?.list ?? []).filter((e) => !mark || e.mark === mark).map((e) => e.id) });
        return true;
      }
      case 'POST /grafik/elements': {
        const b = await readJson(req, 400_000);
        mayChange(user, b.side === 'site' ? 'site' : 'factory', String(b.project ?? ''));
        json(res, 200, setElements(store, { side: b.side === 'site' ? 'site' : 'factory', project: String(b.project ?? ''), ids: Array.isArray(b.ids) ? b.ids.map(String) : [], status: Number(b.status), ...(typeof b.date === 'string' ? { date: b.date } : {}) }, whoOf(b)));
        return true;
      }
      case 'POST /grafik/defect': {
        const b = await readJson(req, 400_000);
        mayChange(user, null, String(b.project ?? ''));
        json(res, 200, setDefect(store, { project: String(b.project ?? ''), ids: Array.isArray(b.ids) ? b.ids.map(String) : [], on: b.on !== false, ...(typeof b.date === 'string' ? { date: b.date } : {}), ...(typeof b.note === 'string' ? { note: b.note.slice(0, 300) } : {}) }, whoOf(b)));
        return true;
      }
      case 'POST /grafik/close': {
        const b = await readJson(req, 400_000);
        mayChange(user, b.side === 'site' ? 'site' : 'factory', b.side === 'site' ? String(b.project ?? '') : null);
        const items = Array.isArray(b.items) ? (b.items as never[]) : [];
        json(res, 200, b.side === 'site' ? closeSiteDay(store, String(b.project ?? ''), items, whoOf(b)) : closeFactoryDay(store, items, whoOf(b), undefined, Array.isArray(b.added) ? (b.added as DayItem[]) : []));
        return true;
      }
      case 'POST /grafik/ship': {
        const b = await readJson(req, 10_000);
        mayChange(user, 'factory', String(b.project ?? ''));
        json(res, 200, shipElements(store, String(b.project ?? ''), String(b.type ?? '') as TypeId, Number(b.n), whoOf(b)));
        return true;
      }
      case 'POST /grafik/files': {
        const b = await readJson(req, 30_000_000);
        json(res, 200, addFile(store, b));
        return true;
      }
      case 'GET /grafik/files/:id': {
        const f = store.file(path.split('/').pop()!);
        if (!f) throw new GrafikError(404, 'ფაილი ვერ მოიძებნა');
        // Only pictures and PDFs open in the page; anything else downloads and never runs here.
        const safe = /^image\/(jpeg|png|webp|gif)$|^application\/pdf$/.test(f.type);
        res.writeHead(200, {
          'content-type': safe ? f.type : 'application/octet-stream',
          'content-length': f.size,
          'content-disposition': `${safe && url.searchParams.get('download') === null ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(f.name)}`,
          'x-content-type-options': 'nosniff',
          'content-security-policy': 'sandbox',
          'cache-control': 'private, max-age=31536000, immutable',
        });
        res.end(f.data);
        return true;
      }
      case 'POST /grafik/undo': {
        const b = await readJson(req, 100_000);
        // Each person takes back their own changes; the owner anyone's.
        if (user && user.role !== 'ceo') {
          const ids = new Set(Array.isArray(b.ids) ? b.ids.map(Number) : []);
          if (!ids.size || store.grafikEvents().some((e) => ids.has(e.id) && e.by !== user.name)) throw deny('სხვისი ცვლილების გაუქმება მხოლოდ ხელმძღვანელობას შეუძლია');
        }
        json(res, 200, undoEvents(store, Array.isArray(b.ids) ? b.ids.map(Number) : null, whoOf(b)));
        return true;
      }
      case 'POST /grafik/draft': {
        const b = await readJson(req, 4_000_000);
        if (!Array.isArray(b.events) || !b.events.length) throw new GrafikError(400, 'No events');
        mayAdd(user, b.events.map(checkGrafikEvent));
        json(res, 200, openDraft(store, { note: String(b.note ?? '').slice(0, 300), events: b.events.map(checkGrafikEvent), ...(typeof b.why === 'string' ? { why: b.why.slice(0, 500) } : {}) }, whoOf(b)));
        return true;
      }
      case 'POST /grafik/start': {
        mayDo(user);
        const b = await readJson(req, 10_000);
        const mode: GrafikMode = b.mode === 'today' ? 'today' : 'zero';
        const date = typeof b.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(b.date) ? b.date : isoToday();
        json(res, 200, { state: startGrafik(store, mode, date, whoOf(b)) });
        return true;
      }
      case 'POST /grafik/import': {
        mayDo(user, 'factory');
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
      case 'GET /grafik/links': {
        json(res, 200, store.links().map((l) => ({ ref: l.ref, name: l.name, rev: l.rev, at: l.at, who: l.who, studio: studioUrl(l) })));
        return true;
      }
      case 'POST /grafik/links': {
        mayDo(user, 'site');
        const b = z.object({ url: z.string().max(500), ref: z.string().max(60).optional(), who: z.string().optional() }).parse(await readJson(req, 10_000));
        const l = await addLink(store, b.url, whoOf(b), b.ref);
        json(res, 200, { ref: l.ref, name: l.name, rev: l.rev, at: l.at, who: l.who, studio: studioUrl(l) });
        return true;
      }
      case 'GET /grafik/drawing/:ref/:occ': {
        const [ref, occ] = path.split('/').slice(-2) as [string, string];
        const sh = await pieceSheet(store, ref, occ, url.searchParams.get('name') ?? undefined);
        // Shown as a picture (no scripts run in an <img>); opened alone it still runs nothing.
        res.writeHead(200, {
          'content-type': 'image/svg+xml',
          'content-length': sh.svg.length,
          'x-sheet-names': sh.names.join(','),
          'x-buildable-rev': String(sh.rev),
          'access-control-expose-headers': 'x-sheet-names, x-buildable-rev',
          'x-content-type-options': 'nosniff',
          'content-security-policy': "sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:",
          'cache-control': 'private, max-age=600',
        });
        res.end(sh.svg);
        return true;
      }
      case 'GET /grafik/export.xlsx': {
        ensureStarted(store);
        const s = store.grafik();
        const buf = await calendarXlsx(s, grafikPlan(s));
        res.writeHead(200, {
          'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'content-disposition': `attachment; filename="gegma-grafiki-${s.today}.xlsx"; filename*=UTF-8''${encodeURIComponent(`გეგმა-გრაფიკი ${s.today}.xlsx`)}`,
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

