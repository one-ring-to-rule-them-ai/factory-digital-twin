/**
 * The real plant's calendar. Its own events (type `grafik.*`) in the company's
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
import { projectWord, reasonWord } from './words';

export type GrafikMode = 'zero' | 'today';
export type ProjectSource = 'manual' | 'buildable' | 'journal' | 'queue';
export type MissReason = 'drawing' | 'power' | 'material' | 'other';

export const REASONS: Record<MissReason, string> = { drawing: 'Drawing', power: 'Power', material: 'Material', other: 'Other' };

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
}

export interface SiteDay {
  project: string;
  date: string;
  up: number;
  missed: number;
  reason?: string;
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
] as const satisfies readonly GrafikEventType[];

export interface GrafikEvent<T extends GrafikEventType = GrafikEventType> {
  id: number;
  at: string;
  type: T;
  data: GrafikEventData[T];
  who: string;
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
  // Saved Buildable projects hold their old Georgian names (their ids stay as saved).
  const name = p.source === 'buildable' ? projectWord(p.name) : p.name;
  const next: GrafikProject = { ...p, name, baseline: old?.baseline ?? p.baseline ?? null, order: old?.order ?? p.order ?? s.projects.reduce((m, x) => Math.max(m, x.order), -1) + 1 };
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
    return { ...s, siteDays: [...s.siteDays, e.data], sites: { ...s.sites, [e.data.project]: { up: (was?.up ?? 0) + e.data.up, delayed: e.data.missed, reason: reasonWord(e.data.reason), date: e.data.date } } };
  },
  'grafik.started': (_s, e) => ({ ...emptyGrafik(e.data.date), started: { mode: e.data.mode, date: e.data.date, eventId: e.id } }),
  'grafik.plant': (s, e) => ({ ...s, plant: { rates: { ...s.plant.rates, ...e.data.rates }, offDays: [...e.data.offDays] } }),
  'grafik.project': (s, e) => upsert(s, e.data),
  'grafik.removed': (s, e) => ({ ...s, projects: s.projects.filter((p) => p.id !== e.data.id) }),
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
      if (!(it.done > 0)) continue;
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
};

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
  return { ...(r ? r(s, e) : s), lastEventId: e.id };
}

/** The state after these events (oldest first), from the newest start on. */
export function buildGrafik(events: readonly GrafikEvent[]): GrafikState {
  let from = 0;
  events.forEach((e, k) => e.type === 'grafik.started' && (from = k));
  return events.slice(from).reduce(applyGrafik, emptyGrafik());
}

/** The projects as the calculator takes them. */
export const dailyProjects = (s: Pick<GrafikState, 'projects'> & { priority?: string[] }, extra: readonly ProjectInput[] = []): DailyProject[] => [
  ...s.projects.map((p) => ({ id: p.id, name: p.name, due: p.due, order: p.order, lines: p.lines, ...(s.priority?.includes(p.id) ? { rank: s.priority.indexOf(p.id) } : {}) })),
  ...extra.map((p, k) => ({ id: p.id, name: p.name, due: p.due, order: s.projects.length + 1000 + k, lines: p.lines })),
];

/** The plan from today, with (optionally) a project that has not come in yet: "what if we take it". */
export function grafikPlan(s: GrafikState, opts: { with?: ProjectInput[]; extra?: Extra[]; plant?: RealPlant } = {}): DailyPlan {
  const extra = (opts.extra ?? s.extra).filter((x) => x.date >= s.today);
  return planDaily(opts.plant ?? s.plant, dailyProjects(s, opts.with), { from: s.today, extra });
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

