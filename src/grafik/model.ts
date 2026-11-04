/**
 * გეგმა-გრაფიკი: the real plant's calendar. Its own events (type `grafik.*`) in the company's
 * event store; the state is built from them by this pure fold (the same on the server, in the app
 * and in tests), from the newest `grafik.started` on.
 *
 * Two ways to start: from zero (an empty plant, projects come in one by one) or from today (the
 * plant's journal says what each project still has to cast).
 */
import { defaultPlant, isTypeId, type RealPlant, type TypeId } from '@/data/realPlant';
import { nextWorkday, planDaily, type DailyPlan, type DailyProject } from '@/plan/daily';
import type { FlowSetup } from './flow';
import type { Sequence } from './sequence';

/** The history after saying an element had this status on this day. */
export function setHistory(hist: readonly [string, number][], status: number, date: string): [string, number][] {
  const kept = hist.filter(([d, v]) => (v < status ? d <= date : v > status && d > date));
  const had = new Set(kept.map((h) => h[1]));
  const out = kept.map((h) => [h[0], h[1]] as [string, number]);
  for (let k = 1; k <= status; k++) if (!had.has(k)) out.push([date, k]);
  return out.sort((a, b) => a[1] - b[1]);
}

export type GrafikMode = 'zero' | 'today';
export type ProjectSource = 'manual' | 'buildable' | 'journal' | 'queue';
export type MissReason = 'drawing' | 'power' | 'material' | 'other';

export const REASONS: Record<MissReason, string> = { drawing: 'ნახაზი', power: 'დენი', material: 'მასალა', other: 'სხვა' };

export interface GrafikLine {
  type: TypeId;
  /** Mark (C1), size (60X60) or empty. */
  mark: string;
  total: number;
  left: number;
  /** Concrete of one piece (m³), if known. */
  m3?: number;
}

export interface GrafikProject {
  id: string;
  name: string;
  /** The customer's date (ISO) or null. */
  due: string | null;
  color: string;
  source: ProjectSource;
  /** The Buildable project id, for projects from Buildable. */
  ref?: string;
  lines: GrafikLine[];
  /** The finish date of the first plan it was in ("the first plan is kept"). */
  baseline: string | null;
  /** The order it came in. */
  order: number;
}

export interface DayItem {
  project: string;
  type: TypeId;
  marks: string[];
  planned: number;
  done: number;
  reason?: MissReason;
  /** The element records of the same closing already took these off the project's lines. */
  counted?: boolean;
}

export type DocKind = 'photo' | 'passport' | 'other' | 'measure' | 'rebar' | 'concrete' | 'cube3' | 'cube28';

/** A file on an element (one file can be on many elements: one passport for a batch). */
export interface ElementDoc {
  /** The stored file's id. */
  file: string;
  kind: DocKind;
  name: string;
  /** Its media type. */
  type: string;
  size: number;
  /** The day it belongs to. */
  date: string;
  who: string;
  by?: string;
}

/** A past day corrected: what it now says, who said so and when. */
export interface ElementFix {
  date: string;
  status: number;
  who: string;
  at: string;
}

/** One element's record (a piece of a Buildable project the plant makes). */
export interface ElementRec {
  /** [day, status], status rising (1 in mold ... 6 fixed). */
  hist: [string, number][];
  defect: { date: string; who: string; note?: string } | null;
  docs: ElementDoc[];
  fixes: ElementFix[];
}

export interface SiteDayItem {
  kind: 'receive' | 'install' | 'fix';
  type: TypeId;
  planned: number;
  done: number;
  reason?: string;
}

/** Elements of the same type and mark: how the calendar counts them. */
export interface ElementGroup {
  type: TypeId;
  mark: string;
  ids: string[];
}

export interface PlanDraft {
  /** Who proposed it. */
  by: string;
  at: string;
  /** In words, one per change. */
  notes: string[];
  why?: string;
  /** What "use this plan" adds. */
  events: NewGrafikEvent[];
}

export interface ClosedDay {
  date: string;
  items: DayItem[];
}

export interface Extra {
  date: string;
  type: TypeId;
  /** Pieces that day instead of the usual pace. */
  n: number;
  why?: string;
}

export interface JournalInfo {
  file: string;
  /** The last day with a cast in the journal. */
  lastDate: string | null;
  /** Pieces a working day per type over the journal's last 12 weeks, and the most in one day. */
  pace: Partial<Record<TypeId, number>>;
  most: Partial<Record<TypeId, number>>;
  rows: number;
  /** Rows the journal has but the app could not read. */
  problems: string[];
}

export type ProjectInput = Omit<GrafikProject, 'order' | 'baseline'> & { baseline?: string | null; order?: number };

export interface GrafikEventData {
  'grafik.started': { mode: GrafikMode; date: string };
  'grafik.plant': RealPlant;
  /** A project comes in, or changes (replaced by id). */
  'grafik.project': ProjectInput;
  'grafik.removed': { id: string };
  'grafik.due': { id: string; due: string | null };
  /** The plant's journal read: the projects it lists, with what is left. */
  'grafik.journal': { info: JournalInfo; projects: ProjectInput[] };
  /** The evening: what was cast today and what was not (and why). */
  'grafik.day': ClosedDay;
  'grafik.extra': Extra;
  'grafik.extraRemoved': { date: string; type: TypeId };
  /** What we assume for the 3D view until the plant tells us: molds, trucks, crane (changes only). */
  'grafik.setup': SetupChange;
  /** The site's evening: pieces put up today, and how many planned ones were not (and why). */
  'grafik.siteDay': SiteDay;
  /** The plant head's yard form: what changed today, per project and type. */
  'grafik.yardDay': YardDay;
  /**
   * The order a site goes up in (sequence.ts). `lines` (a mark per zone, first to cast first) are
   * the project's lines in that order; what was cast of each mark stays cast (its first lines).
   */
  'grafik.sequence': { project: string; seq: Sequence; lines?: Omit<GrafikLine, 'left'>[] };
  /** Which project the plant casts first, by hand (ids, first first); empty: the nearest customer's date first. */
  'grafik.priority': { order: string[] };
  /** These elements had this status on this day. */
  'grafik.elements': { project: string; status: number; date: string; groups: ElementGroup[] };
  'grafik.defect': { project: string; ids: string[]; on: boolean; date: string; note?: string };
  'grafik.doc': { project: string; ids: string[]; doc: Omit<ElementDoc, 'who'> };
  'grafik.docRemoved': { project: string; ids: string[]; file: string };
  /** A project's type starts on this day (null: as soon as it can), at the factory or on site. */
  'grafik.move': { side: 'factory' | 'site'; project: string; type: TypeId; start: string | null };
  /** This project goes first on this type. */
  'grafik.first': { project: string; type: TypeId };
  /** These marks are cast next, within their project. */
  'grafik.next': { project: string; type: TypeId; marks: string[] };
  /** These elements go up next on site. */
  'grafik.siteNext': { project: string; ids: string[] };
  /** A plan change proposed, not yet in use. More changes join the open draft. */
  /** Dates a person set for these elements, one by one or in blocks: a date null gives them back to the plan. */
  'grafik.planDates': { project: string; side: 'factory' | 'site'; groups: { date: string | null; ids: string[] }[] };
  /** How far the project's plan has got between the site and the plant. */
  'grafik.planStep': { project: string; step: PlanStep };
  /** Work moved to a new day, and why. */
  'grafik.planChange': { id: string; project: string; side: 'factory' | 'site'; what: string; ids: string[]; from: string | null; to: string; reason: string; note?: string; late?: number; needBy?: string | null; whole?: boolean };
  /** The other side accepted a change that reached them. */
  'grafik.planAnswer': { id: string };
  /** A day's report, approved by the person who sends it. */
  'grafik.report': { project: string; side: 'factory' | 'site'; date: string; done: string; notDone?: string; note?: string; crew?: string };
  'grafik.draft': { note: string; why?: string; events: NewGrafikEvent[] };
  'grafik.draftUsed': { why?: string };
  'grafik.draftDropped': { why?: string };
  /** These events never happened (undo): the state is built without them. */
  'grafik.undo': { ids: number[] };
}

export type PlanStep = 'draft' | 'sent' | 'replied' | 'agreed';

export interface PlanChange {
  id: string;
  project: string;
  side: 'factory' | 'site';
  what: string;
  ids: string[];
  from: string | null;
  to: string;
  reason: string;
  note?: string;
  late?: number;
  needBy?: string | null;
  whole?: boolean;
  who: string;
  by?: string;
  at: string;
  accepted?: { who: string; at: string; by?: string };
}

export interface DayReport {
  project: string;
  side: 'factory' | 'site';
  date: string;
  done: string;
  notDone?: string;
  note?: string;
  crew?: string;
  who: string;
  by?: string;
  at: string;
}

export interface SiteDay {
  project: string;
  date: string;
  up: number;
  missed: number;
  reason?: string;
  /** What the day's list said, when it was closed element by element. */
  items?: SiteDayItem[];
}

/** One project's type in the yard: pieces newly ready to ship, acts done, gone out; where it lies. */
export interface YardRow {
  project: string;
  type: TypeId;
  ready: number;
  acts: number;
  out: number;
  place?: string;
}

export interface YardDay {
  date: string;
  rows: YardRow[];
}

/** What the yard form has added up to so far. */
export type YardTotal = Pick<YardRow, 'ready' | 'acts' | 'out' | 'place'>;

/** A site's progress so far: pieces up (in the erection order), and the ones held up last. */
export interface SiteProgress {
  up: number;
  delayed: number;
  reason?: string;
  date: string;
}

export type SetupChange = { molds?: FlowSetup['molds']; trucks?: Partial<FlowSetup['trucks']>; crane?: { hoursPerDay?: number; minutes?: FlowSetup['crane']['minutes'] }; yardDays?: number; laydown?: number };

export type GrafikEventType = keyof GrafikEventData;
export const GRAFIK_EVENTS = [
  'grafik.started',
  'grafik.plant',
  'grafik.project',
  'grafik.removed',
  'grafik.due',
  'grafik.journal',
  'grafik.day',
  'grafik.extra',
  'grafik.extraRemoved',
  'grafik.setup',
  'grafik.siteDay',
  'grafik.yardDay',
  'grafik.sequence',
  'grafik.priority',
  'grafik.elements',
  'grafik.defect',
  'grafik.doc',
  'grafik.docRemoved',
  'grafik.move',
  'grafik.first',
  'grafik.next',
  'grafik.siteNext',
  'grafik.planDates',
  'grafik.planStep',
  'grafik.planChange',
  'grafik.planAnswer',
  'grafik.report',
  'grafik.draft',
  'grafik.draftUsed',
  'grafik.draftDropped',
  'grafik.undo',
] as const satisfies readonly GrafikEventType[];

export interface GrafikEvent<T extends GrafikEventType = GrafikEventType> {
  id: number;
  at: string;
  type: T;
  data: GrafikEventData[T];
  who: string;
  by?: string;
  why?: string;
}

export interface NewGrafikEvent<T extends GrafikEventType = GrafikEventType> {
  type: T;
  data: GrafikEventData[T];
  why?: string;
}

export interface GrafikState {
  started: { mode: GrafikMode; date: string; eventId: number } | null;
  /** The day being planned (the first day not closed yet). */
  today: string;
  plant: RealPlant;
  projects: GrafikProject[];
  extra: Extra[];
  days: ClosedDay[];
  journal: JournalInfo | null;
  /** The 3D view's assumptions as changed in the app (the rest are the defaults, flow.ts). */
  setup: SetupChange;
  /** Each site's progress as reported (project id). */
  sites: Record<string, SiteProgress>;
  /** The sites' daily reports, oldest first. */
  siteDays: SiteDay[];
  /** The yard so far, by `project|type`. */
  yard: Record<string, YardTotal>;
  /** Each site's order of going up, as set (project id; the rest go the usual way). */
  sequences: Record<string, Sequence>;
  /** The projects' order at the plant, as set by hand (ids); empty: by customer's date. */
  priority: string[];
  /** Per project, per element id: only the elements something has happened to. */
  elements: Record<string, Record<string, ElementRec>>;
  /** Types moved on the calendar, per project. */
  moves: { factory: Record<string, Partial<Record<TypeId, string>>>; site: Record<string, Partial<Record<TypeId, string>>> };
  /** Dates set for single elements or blocks: project, then element, then date. */
  planDates: { factory: Record<string, Record<string, string>>; site: Record<string, Record<string, string>> };
  planSteps: Record<string, PlanStep>;
  planChanges: PlanChange[];
  reports: DayReport[];
  /** Who was put first on each type. */
  first: Partial<Record<TypeId, string[]>>;
  sitePriority: Record<string, string[]>;
  /** A plan change waiting for a person. */
  draft: PlanDraft | null;
  /** The newest change still in force (events added together), and who made it. */
  lastBatch: { who: string; at: string; ids: number[] } | null;
  lastEventId: number;
}

/** Today's date where the app runs (not UTC: in Tbilisi the day starts 4 hours earlier). */
export const isoToday = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export const emptyGrafik = (date = isoToday()): GrafikState => ({
  started: null,
  today: date,
  plant: defaultPlant(),
  projects: [],
  extra: [],
  days: [],
  journal: null,
  setup: {},
  siteDays: [],
  yard: {},
  sites: {},
  sequences: {},
  priority: [],
  elements: {},
  moves: { factory: {}, site: {} },
  planDates: { factory: {}, site: {} },
  planSteps: {},
  planChanges: [],
  reports: [],
  first: {},
  sitePriority: {},
  draft: null,
  lastBatch: null,
  lastEventId: 0,
});

/** Project colours, as the plant colours its Excel calendar (light enough for black text). */
export const PROJECT_COLORS = ['#A9D08E', '#9BC2E6', '#FFD966', '#F4B183', '#B4A7D6', '#8ED1C6', '#F4A6C6', '#C9D97A', '#E2BC8F', '#A8B8E8', '#D7B5E0', '#9FD9A9'];

/** The next colour not in use. */
export function nextColor(projects: readonly Pick<GrafikProject, 'color'>[]): string {
  return PROJECT_COLORS.find((c) => !projects.some((p) => p.color === c)) ?? PROJECT_COLORS[projects.length % PROJECT_COLORS.length]!;
}

function upsert(s: GrafikState, p: ProjectInput): GrafikState {
  const old = s.projects.find((x) => x.id === p.id);
  const next: GrafikProject = { ...p, baseline: old?.baseline ?? p.baseline ?? null, order: old?.order ?? p.order ?? s.projects.reduce((m, x) => Math.max(m, x.order), -1) + 1 };
  return { ...s, projects: old ? s.projects.map((x) => (x.id === p.id ? next : x)) : [...s.projects, next] };
}

/** Take `n` cast pieces of a type off a project: the marks named first, then the rest in order. */
function castOff(lines: GrafikLine[], type: TypeId, marks: readonly string[], n: number): GrafikLine[] {
  const out = lines.map((l) => ({ ...l }));
  const ofType = out.filter((l) => l.type === type && l.left > 0);
  const named = ofType.filter((l) => marks.includes(l.mark));
  for (const l of [...named, ...ofType.filter((x) => !named.includes(x))]) {
    if (n <= 0) break;
    const k = Math.min(n, l.left);
    l.left -= k;
    n -= k;
  }
  return out;
}

/** The same marks in new lines: what was cast of each mark goes to its first new lines; marks only in the old lines stay as they were, last. */
function relined(old: readonly GrafikLine[], next: readonly Omit<GrafikLine, 'left'>[]): GrafikLine[] {
  const key = (l: Pick<GrafikLine, 'type' | 'mark'>) => `${l.type}|${l.mark}`;
  const cast = new Map<string, number>();
  for (const l of old) cast.set(key(l), (cast.get(key(l)) ?? 0) + Math.max(0, l.total - l.left));
  const has = new Set(next.map(key));
  return [
    ...next.map((l) => {
      const c = Math.min(l.total, cast.get(key(l)) ?? 0);
      cast.set(key(l), (cast.get(key(l)) ?? 0) - c);
      return { ...l, left: l.total - c };
    }),
    ...old.filter((l) => !has.has(key(l))),
  ];
}

const EMPTY_REC: ElementRec = { hist: [], defect: null, docs: [], fixes: [] };

/** Change some elements of a project's records. */
function withRecs(s: GrafikState, project: string, ids: readonly string[], fn: (r: ElementRec, id: string) => ElementRec): GrafikState {
  const recs = { ...s.elements[project] };
  for (const id of ids) recs[id] = fn(recs[id] ?? EMPTY_REC, id);
  return { ...s, elements: { ...s.elements, [project]: recs } };
}

function applyElements(s: GrafikState, e: GrafikEvent<'grafik.elements'>): GrafikState {
  const { project, status, date, groups } = e.data;
  const lines = new Map<string, number>();
  let next = s;
  for (const g of groups) {
    let delta = 0;
    next = withRecs(next, project, g.ids, (r) => {
      const hist = setHistory(r.hist, status, date);
      const was = r.hist.length ? r.hist[r.hist.length - 1]![1] : 0;
      const now = hist.length ? hist[hist.length - 1]![1] : 0;
      if (was < 2 && now >= 2) delta--;
      if (was >= 2 && now < 2) delta++;
      return { ...r, hist, fixes: date < s.today ? [...r.fixes, { date, status, who: e.who, at: e.at }] : r.fixes };
    });
    if (delta) lines.set(`${g.type}|${g.mark}`, (lines.get(`${g.type}|${g.mark}`) ?? 0) + delta);
  }
  if (!lines.size) return next;
  return { ...next, projects: next.projects.map((p) => (p.id === project ? { ...p, lines: countLines(p.lines, lines) } : p)) };
}

/** Elements of a mark were cast (or un-cast): a mark can be a line per zone, the first ones go first. */
function countLines(list: readonly GrafikLine[], delta: ReadonlyMap<string, number>): GrafikLine[] {
  const left = new Map(delta);
  return list.map((l) => {
    const k = `${l.type}|${l.mark}`;
    const d = left.get(k) ?? 0;
    if (!d) return l;
    const next = Math.max(0, Math.min(l.total, l.left + d));
    left.set(k, d - (next - l.left));
    return { ...l, left: next };
  });
}

const moveKeyed = (m: GrafikState['moves']['factory'], project: string, type: TypeId, start: string | null) => {
  const of = { ...m[project] };
  if (start) of[type] = start;
  else delete of[type];
  return { ...m, [project]: of };
};

type Reducer = { [T in GrafikEventType]: (s: GrafikState, e: GrafikEvent<T>) => GrafikState };

const reducers: Reducer = {
  'grafik.yardDay': (s, e) => {
    const yard = { ...s.yard };
    for (const r of e.data.rows) {
      const k = `${r.project}|${r.type}`;
      const was = yard[k];
      yard[k] = { ready: (was?.ready ?? 0) + r.ready, acts: (was?.acts ?? 0) + r.acts, out: (was?.out ?? 0) + r.out, place: r.place ?? was?.place };
    }
    return { ...s, yard };
  },
  'grafik.siteDay': (s, e) => {
    const was = s.sites[e.data.project];
    return { ...s, siteDays: [...s.siteDays, e.data], sites: { ...s.sites, [e.data.project]: { up: (was?.up ?? 0) + e.data.up, delayed: e.data.missed, reason: e.data.reason, date: e.data.date } } };
  },
  'grafik.started': (_s, e) => ({ ...emptyGrafik(e.data.date), started: { mode: e.data.mode, date: e.data.date, eventId: e.id } }),
  'grafik.plant': (s, e) => ({ ...s, plant: { rates: { ...s.plant.rates, ...e.data.rates }, offDays: [...e.data.offDays] } }),
  'grafik.project': (s, e) => upsert(s, e.data),
  'grafik.removed': (s, e) => {
    const { [e.data.id]: _gone, ...elements } = s.elements;
    return { ...s, elements, projects: s.projects.filter((p) => p.id !== e.data.id) };
  },
  'grafik.due': (s, e) => ({ ...s, projects: s.projects.map((p) => (p.id === e.data.id ? { ...p, due: e.data.due } : p)) }),
  'grafik.journal': (s, e) => {
    // The journal replaces what it said before: its projects are what it lists now.
    let next: GrafikState = { ...s, journal: e.data.info, projects: s.projects.filter((p) => p.source !== 'journal' || e.data.projects.some((x) => x.id === p.id)) };
    for (const p of e.data.projects) next = upsert(next, p);
    return next;
  },
  'grafik.day': (s, e) => {
    let projects = s.projects;
    for (const it of e.data.items) {
      if (!(it.done > 0) || it.counted) continue;
      projects = projects.map((p) => (p.id === it.project ? { ...p, lines: castOff(p.lines, it.type, it.marks, it.done) } : p));
    }
    const days = [...s.days.filter((d) => d.date !== e.data.date), e.data].sort((a, b) => a.date.localeCompare(b.date));
    const today = e.data.date >= s.today ? nextWorkday(s.plant, e.data.date) : s.today;
    return { ...s, projects, days, today };
  },
  'grafik.extra': (s, e) => ({ ...s, extra: [...s.extra.filter((x) => !(x.date === e.data.date && x.type === e.data.type)), e.data].sort((a, b) => a.date.localeCompare(b.date)) }),
  'grafik.extraRemoved': (s, e) => ({ ...s, extra: s.extra.filter((x) => !(x.date === e.data.date && x.type === e.data.type)) }),
  'grafik.setup': (s, e) => ({ ...s, setup: mergeSetup(s.setup, e.data) }),
  'grafik.sequence': (s, e) => {
    const { project, seq, lines } = e.data;
    const projects = lines?.length ? s.projects.map((p) => (p.id === project ? { ...p, lines: relined(p.lines, lines) } : p)) : s.projects;
    return { ...s, projects, sequences: { ...s.sequences, [project]: seq } };
  },
  'grafik.priority': (s, e) => ({ ...s, priority: [...e.data.order] }),
  'grafik.elements': applyElements,
  'grafik.defect': (s, e) => withRecs(s, e.data.project, e.data.ids, (r) => ({ ...r, defect: e.data.on ? (r.defect ?? { date: e.data.date, who: e.who, ...(e.data.note ? { note: e.data.note } : {}) }) : null })),
  'grafik.doc': (s, e) => withRecs(s, e.data.project, e.data.ids, (r) => ({ ...r, docs: [...r.docs, { ...e.data.doc, who: e.who, ...(e.by ? { by: e.by } : {}) }] })),
  'grafik.docRemoved': (s, e) => withRecs(s, e.data.project, e.data.ids, (r) => ({ ...r, docs: r.docs.filter((d) => d.file !== e.data.file) })),
  'grafik.move': (s, e) => ({ ...s, moves: { ...s.moves, [e.data.side]: moveKeyed(s.moves[e.data.side], e.data.project, e.data.type, e.data.start) } }),
  'grafik.first': (s, e) => ({ ...s, first: { ...s.first, [e.data.type]: [e.data.project, ...(s.first[e.data.type] ?? []).filter((p) => p !== e.data.project)] } }),
  'grafik.next': (s, e) => ({
    ...s,
    projects: s.projects.map((p) => {
      if (p.id !== e.data.project) return p;
      const named = (l: GrafikLine) => l.type === e.data.type && e.data.marks.includes(l.mark);
      return { ...p, lines: [...p.lines.filter(named), ...p.lines.filter((l) => !named(l))] };
    }),
  }),
  'grafik.siteNext': (s, e) => ({ ...s, sitePriority: { ...s.sitePriority, [e.data.project]: [...e.data.ids, ...(s.sitePriority[e.data.project] ?? []).filter((id) => !e.data.ids.includes(id))] } }),
  'grafik.planDates': (s, e) => {
    const of = { ...s.planDates[e.data.side][e.data.project] };
    for (const g of e.data.groups) for (const id of g.ids) {
      if (g.date) of[id] = g.date;
      else delete of[id];
    }
    return { ...s, planDates: { ...s.planDates, [e.data.side]: { ...s.planDates[e.data.side], [e.data.project]: of } } };
  },
  'grafik.planStep': (s, e) => ({ ...s, planSteps: { ...s.planSteps, [e.data.project]: e.data.step } }),
  'grafik.planChange': (s, e) => ({ ...s, planChanges: [...s.planChanges, { ...e.data, who: e.who, at: e.at, ...(e.by ? { by: e.by } : {}) }] }),
  'grafik.planAnswer': (s, e) => ({ ...s, planChanges: s.planChanges.map((c) => (c.id === e.data.id ? { ...c, accepted: { who: e.who, at: e.at, ...(e.by ? { by: e.by } : {}) } } : c)) }),
  'grafik.report': (s, e) => ({ ...s, reports: [...s.reports.filter((r) => !(r.project === e.data.project && r.side === e.data.side && r.date === e.data.date)), { ...e.data, who: e.who, at: e.at, ...(e.by ? { by: e.by } : {}) }] }),
  'grafik.draft': (s, e) => {
    const why = e.data.why ?? s.draft?.why;
    return { ...s, draft: { by: s.draft?.by ?? e.who, at: s.draft?.at ?? e.at, notes: [...(s.draft?.notes ?? []), e.data.note], events: [...(s.draft?.events ?? []), ...e.data.events], ...(why ? { why } : {}) } };
  },
  'grafik.draftUsed': (s, e) => {
    if (!s.draft) return s;
    return foldDraft(s, s.draft.events, { id: e.id, at: e.at, who: e.who });
  },
  'grafik.draftDropped': (s) => ({ ...s, draft: null }),
  'grafik.undo': (s) => s,
};

function foldDraft(s: GrafikState, events: readonly NewGrafikEvent[], stamp: { id: number; at: string; who: string }): GrafikState {
  const base: GrafikState = { ...s, draft: null };
  return events.reduce((acc, ev) => applyGrafik(acc, { ...ev, ...stamp } as GrafikEvent), base);
}

/** The state as it would be with the open draft in use (the state itself when there is none). */
export const withDraft = (s: GrafikState): GrafikState => (s.draft ? { ...foldDraft(s, s.draft.events, { id: s.lastEventId, at: s.draft.at, who: s.draft.by }), lastEventId: s.lastEventId } : s);

/** One change on top of the others (nested parts merge). */
export function mergeSetup(a: SetupChange, b: SetupChange): SetupChange {
  return {
    ...a,
    ...b,
    ...(a.molds || b.molds ? { molds: { ...a.molds, ...b.molds } } : {}),
    ...(a.trucks || b.trucks ? { trucks: { ...a.trucks, ...b.trucks } } : {}),
    ...(a.crane || b.crane ? { crane: { ...a.crane, ...b.crane, minutes: { ...a.crane?.minutes, ...b.crane?.minutes } } } : {}),
  };
}

export function applyGrafik(s: GrafikState, e: GrafikEvent): GrafikState {
  const r = reducers[e.type] as ((s: GrafikState, e: GrafikEvent) => GrafikState) | undefined;
  const next = r ? r(s, e) : s;
  if (e.type === 'grafik.undo' || e.type === 'grafik.started') return { ...next, lastEventId: e.id };
  const b = next.lastBatch;
  const lastBatch = b && b.at === e.at && b.who === e.who ? { ...b, ids: b.ids.includes(e.id) ? b.ids : [...b.ids, e.id] } : { who: e.who, at: e.at, ids: [e.id] };
  return { ...next, lastBatch, lastEventId: e.id };
}

/** The state after these events (oldest first), from the newest start on. */
export function buildGrafik(events: readonly GrafikEvent[]): GrafikState {
  let from = 0;
  events.forEach((e, k) => e.type === 'grafik.started' && (from = k));
  const live = events.slice(from);
  const undone = new Set(live.flatMap((e) => (e.type === 'grafik.undo' ? (e.data as GrafikEventData['grafik.undo']).ids : [])));
  const built = live.filter((e) => !undone.has(e.id)).reduce(applyGrafik, emptyGrafik());
  return { ...built, lastEventId: live[live.length - 1]?.id ?? built.lastEventId };
}

/** The projects as the calculator takes them. */
export const dailyProjects = (s: Pick<GrafikState, 'projects'> & { priority?: string[] }, extra: readonly ProjectInput[] = []): DailyProject[] => [
  ...s.projects.map((p) => ({ id: p.id, name: p.name, due: p.due, order: p.order, lines: p.lines, ...(s.priority?.includes(p.id) ? { rank: s.priority.indexOf(p.id) } : {}) })),
  ...extra.map((p, k) => ({ id: p.id, name: p.name, due: p.due, order: s.projects.length + 1000 + k, lines: p.lines })),
];

/** The plan from today, with (optionally) a project that has not come in yet: "what if we take it". */
export function grafikPlan(s: GrafikState, opts: { with?: ProjectInput[]; extra?: Extra[]; plant?: RealPlant } = {}): DailyPlan {
  const extra = (opts.extra ?? s.extra).filter((x) => x.date >= s.today);
  return planDaily(opts.plant ?? s.plant, dailyProjects(s, opts.with), { from: s.today, extra, starts: s.moves.factory, first: s.first });
}

/** Pieces still to cast. */
export const leftOf = (p: Pick<GrafikProject, 'lines'>) => p.lines.reduce((a, l) => a + Math.max(0, l.left), 0);
export const totalOf = (p: Pick<GrafikProject, 'lines'>) => p.lines.reduce((a, l) => a + Math.max(0, l.total), 0);

/** A plain id from a name ("Domusi Nikora" -> "domusi-nikora"), unique among `taken`. */
export function projectId(name: string, taken: readonly string[]): string {
  const base =
    name
      .toLowerCase()
      .normalize('NFKC')
      .replace(/[^\p{L}\p{N}]+/gu, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'project';
  let id = base;
  for (let k = 2; taken.includes(id); k++) id = `${base}-${k}`;
  return id;
}

/** Lines by type, added up (the calendar's rows; the summary of a project). */
export function byType(lines: readonly GrafikLine[]): { type: TypeId; total: number; left: number }[] {
  const m = new Map<TypeId, { type: TypeId; total: number; left: number }>();
  for (const l of lines) {
    const x = m.get(l.type) ?? { type: l.type, total: 0, left: 0 };
    x.total += l.total;
    x.left += Math.max(0, l.left);
    m.set(l.type, x);
  }
  return [...m.values()];
}

/** Checks a line from outside (the app, a door, a file). */
export function cleanLine(l: unknown): GrafikLine | null {
  const x = l as Partial<GrafikLine>;
  if (!x || !isTypeId(x.type)) return null;
  const total = Math.max(0, Math.round(Number(x.total ?? x.left ?? 0)));
  const left = Math.max(0, Math.min(total || Infinity, Math.round(Number(x.left ?? total))));
  if (!Number.isFinite(total) || !Number.isFinite(left)) return null;
  const m3 = Number(x.m3);
  return { type: x.type, mark: String(x.mark ?? '').slice(0, 40), total: Math.max(total, left), left, ...(Number.isFinite(m3) && m3 > 0 ? { m3 } : {}) };
}

