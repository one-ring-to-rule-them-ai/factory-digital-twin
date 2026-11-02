/**
 * The elements of a Buildable project, one by one: which of the design's pieces the plant makes, in
 * the order the site puts them up, and when each is planned (cast, shipped, on site, installed,
 * fixed). Pure: the server and the app run the same code on the same design and the same state.
 *
 * Status: 0 planned, 1 in mold, 2 cast, 3 shipped, 4 on site, 5 installed, 6 fixed (welded and
 * grouted). What has happened comes from the element's history; what has not comes from the plan.
 */
import type { ProjectData } from '@/data/projectData';
import { buildSiteFrom } from '@/data/sites';
import { TYPE_IDS, typeById, typeOfBuildable, type TypeId } from '@/data/realPlant';
import { addDays, isOff, nextWorkday, type DailyPlan } from '@/plan/daily';
import type { ElementRec, GrafikProject, GrafikState } from './model';
import { setupOf, type FlowSetup } from './flow';
import { DEFAULT_SEQUENCE, sequenceOrder, type Sequence } from './sequence';

export type Side = 'factory' | 'site';
export const STATUS = { planned: 0, mold: 1, cast: 2, shipped: 3, onSite: 4, installed: 5, fixed: 6 } as const;
export const STATUS_NAMES = ['დაგეგმილი', 'ყალიბში', 'ჩამოსხმული', 'გაგზავნილი', 'ობიექტზე', 'დამონტაჟებული', 'დამაგრებული'] as const;
export const FACTORY_STATUSES = [0, 1, 2, 3] as const;
export const SITE_STATUSES = [4, 5, 6] as const;
/** Days from installed to fixed, until the site tells us (welding, cutting hooks, grout). */
export const FIX_DAYS = 2;

export interface Element {
  id: string;
  /** Index in the design's pieces (the 3D draws by it). */
  piece: number;
  type: TypeId;
  mark: string;
  weightT: number;
  /** Place in the erection order. */
  place: number;
  /** Elements it rests on (ids, plant-made only). */
  restsOn: string[];
}

export interface ElementIndex {
  list: Element[];
  byId: Map<string, Element>;
}

/** The plant's elements of a design, in the order the site puts them up. */
export function elementIndex(slug: string, d: ProjectData, seq: Sequence = DEFAULT_SEQUENCE): ElementIndex {
  const order = sequenceOrder(buildSiteFrom(slug, d, { projectId: slug }), seq);
  const place = new Int32Array(d.pieces.length);
  order.forEach((i, k) => (place[i] = k));
  const made = new Set<string>();
  const list: Element[] = [];
  d.pieces.forEach((p, piece) => {
    if (p.material !== 'concrete' || p.castInPlace) return;
    const type = typeOfBuildable(p.kind, p.mark);
    if (!type || !typeById[type].inPlant) return;
    made.add(p.id);
    list.push({ id: p.id, piece, type, mark: p.mark, weightT: p.weightT, place: place[piece]!, restsOn: p.restsOn });
  });
  list.forEach((e) => (e.restsOn = e.restsOn.filter((id) => made.has(id))));
  list.sort((a, b) => a.place - b.place);
  return { list, byId: new Map(list.map((e) => [e.id, e])) };
}

export const statusOf = (r: ElementRec | undefined) => (r?.hist.length ? r.hist[r.hist.length - 1]![1] : 0);

/** The status history says for a day (today or before). */
export function statusAt(r: ElementRec | undefined, date: string): number {
  let st = 0;
  for (const [d, v] of r?.hist ?? []) if (d <= date && v > st) st = v;
  return st;
}

export const isDefective = (r: ElementRec | undefined, date: string) => !!r?.defect && r.defect.date <= date;
export const docsOn = (r: ElementRec | undefined, date: string) => (r?.docs ?? []).filter((x) => x.date <= date);

/**
 * Who says what: the factory up to shipped, the site after that. A fact is not refused: if the site
 * says an element is up before the factory shipped it, it is recorded, and the card shows it in red.
 */
export function maySet(side: Side, now: number, status: number): boolean {
  if (side === 'factory') return now <= STATUS.shipped && status <= STATUS.shipped;
  return status >= STATUS.onSite;
}

/** The first working day on or after `iso`. */
const workday = (s: Pick<GrafikState, 'plant'>, iso: string) => (isOff(s.plant, iso) ? nextWorkday(s.plant, iso) : iso);

/** The day the site is on: the day after the last it closed, or the plant's day until it closes one. */
export function siteToday(s: Pick<GrafikState, 'siteDays' | 'today' | 'plant'>, project: string): string {
  let last: string | null = null;
  for (const d of s.siteDays) if (d.project === project && (!last || d.date > last)) last = d.date;
  return last ? nextWorkday(s.plant, last) : s.today;
}

export interface ElementPlan {
  status: number;
  /** Planned or done, ISO; null when the plan never reaches it. */
  cast: string | null;
  ship: string | null;
  onSite: string | null;
  install: string | null;
  fix: string | null;
  /** The site would have installed it sooner, but it is not there yet. */
  waitsForFactory: boolean;
}

export interface TypeRange {
  type: TypeId;
  total: number;
  /** Days still planned on this side. */
  first: string | null;
  last: string | null;
  waits: boolean;
}

export interface ProjectElementPlan {
  byId: Map<string, ElementPlan>;
  factory: TypeRange[];
  site: TypeRange[];
  factoryFinish: string | null;
  siteFinish: string | null;
}

/** When every element of a project happens: the calendar's casts, then the crane in erection order. */
export function planElements(s: GrafikState, p: Pick<GrafikProject, 'id'>, idx: ElementIndex, plan: DailyPlan, setup: FlowSetup = setupOf(s.setup, s.plant.rates)): ProjectElementPlan {
  const recs = s.elements[p.id] ?? {};
  const byId = new Map<string, ElementPlan>();
  const dateOf = (r: ElementRec | undefined, status: number) => r?.hist.find((h) => h[1] === status)?.[0] ?? null;
  for (const e of idx.list) {
    const r = recs[e.id];
    byId.set(e.id, { status: statusOf(r), cast: dateOf(r, 2), ship: dateOf(r, 3), onSite: dateOf(r, 4), install: dateOf(r, 5), fix: dateOf(r, 6), waitsForFactory: false });
  }
  // The calendar says how many of a mark each day: the next ones in erection order.
  const waiting = new Map<string, Element[]>();
  for (const e of idx.list) {
    if (byId.get(e.id)!.status >= STATUS.cast) continue;
    const k = `${e.type}|${e.mark}`;
    const q = waiting.get(k);
    if (q) q.push(e);
    else waiting.set(k, [e]);
  }
  for (const day of plan.days) {
    for (const c of day.casts) {
      if (c.project !== p.id) continue;
      for (const m of c.marks) {
        const q = waiting.get(`${c.type}|${m.mark}`);
        for (const e of q?.splice(0, m.n) ?? []) byId.get(e.id)!.cast = day.date;
      }
    }
  }
  // Out of the mold the next day, then the yard; sent the first working day after that.
  const today = siteToday(s, p.id);
  for (const e of idx.list) {
    const x = byId.get(e.id)!;
    if (x.status >= STATUS.shipped) {
      x.onSite ??= today > s.today ? today : workday(s, x.ship && x.ship >= today ? x.ship : today);
      continue;
    }
    if (!x.cast) continue;
    const ready = workday(s, addDays(x.cast, 1 + setup.yardDays));
    x.ship = ready < s.today ? s.today : ready;
    x.onSite = x.ship < today ? today : x.ship;
  }
  // The crane: working minutes a day, in erection order, each after what it rests on.
  const firstSite = siteDayStarts(s, p.id);
  const priority = new Map((s.sitePriority[p.id] ?? []).map((id, k) => [id, k - 1_000_000]));
  const left = idx.list.filter((e) => byId.get(e.id)!.status < STATUS.installed && byId.get(e.id)!.onSite).sort((a, b) => (priority.get(a.id) ?? a.place) - (priority.get(b.id) ?? b.place));
  const up = new Set(idx.list.filter((e) => byId.get(e.id)!.status >= STATUS.installed).map((e) => e.id));
  const never = new Set(idx.list.filter((e) => byId.get(e.id)!.status < STATUS.installed && !byId.get(e.id)!.onSite).map((e) => e.id));
  const minutes = (t: TypeId) => setup.crane.minutes[t] ?? 30;
  let queue = left;
  for (let date = today, guard = 0; queue.length && guard < 4000; date = addDays(date, 1), guard++) {
    if (isOff(s.plant, date)) continue;
    let cap = setup.crane.hoursPerDay * 60;
    const next: Element[] = [];
    const upToday: string[] = [];
    for (const e of queue) {
      const x = byId.get(e.id)!;
      const blockedByPlace = e.restsOn.some((id) => !up.has(id));
      if (cap < minutes(e.type) || x.onSite! > date || blockedByPlace || (firstSite[e.type] ?? '') > date) {
        if (x.onSite! > date && cap >= minutes(e.type) && !blockedByPlace) x.waitsForFactory = true;
        next.push(e);
        continue;
      }
      x.install = date;
      cap -= minutes(e.type);
      upToday.push(e.id);
    }
    upToday.forEach((id) => up.add(id));
    // Nothing can ever move again (it rests on something the plan never reaches).
    if (next.length === queue.length && next.every((e) => e.restsOn.some((id) => never.has(id)))) break;
    queue = next;
  }
  for (const e of idx.list) {
    const x = byId.get(e.id)!;
    if (x.status < STATUS.fixed && x.install) x.fix = workday(s, addDays(x.install, FIX_DAYS));
  }
  const ranges = (key: 'cast' | 'install', below: number): TypeRange[] =>
    TYPE_IDS.flatMap((type) => {
      const of = idx.list.filter((e) => e.type === type);
      if (!of.length) return [];
      const days = of.flatMap((e) => {
        const x = byId.get(e.id)!;
        return x.status < below && x[key] ? [x[key]!] : [];
      });
      const sorted = days.sort();
      return [{ type, total: of.length, first: sorted[0] ?? null, last: sorted[sorted.length - 1] ?? null, waits: key === 'install' && of.some((e) => byId.get(e.id)!.waitsForFactory) }];
    });
  const factory = ranges('cast', STATUS.cast);
  const site = ranges('install', STATUS.installed);
  const latest = (pick: (x: ElementPlan) => string | null) => {
    let m: string | null = null;
    for (const x of byId.values()) {
      const v = pick(x);
      if (!v) return null;
      if (!m || v > m) m = v;
    }
    return m;
  };
  return { byId, factory, site, factoryFinish: latest((x) => x.cast), siteFinish: latest((x) => x.fix) };
}

export interface SiteTodo {
  kind: 'receive' | 'install' | 'fix';
  type: TypeId;
  ids: string[];
  /** Marks, for showing. */
  marks: string[];
}

/** What a site has to do on its day: receive what is on the way, install, fix. */
export function siteTodos(s: GrafikState, p: Pick<GrafikProject, 'id'>, idx: ElementIndex, plan: DailyPlan): SiteTodo[] {
  const date = siteToday(s, p.id);
  const ep = planElements(s, p, idx, plan);
  const out: SiteTodo[] = [];
  const add = (kind: SiteTodo['kind'], list: Element[]) => {
    const byType = new Map<TypeId, Element[]>();
    for (const e of list) byType.set(e.type, [...(byType.get(e.type) ?? []), e]);
    for (const [type, of] of byType) out.push({ kind, type, ids: of.map((e) => e.id), marks: [...new Set(of.map((e) => e.mark))] });
  };
  add('receive', idx.list.filter((e) => ep.byId.get(e.id)!.status === STATUS.shipped));
  add('install', idx.list.filter((e) => ep.byId.get(e.id)!.install === date && ep.byId.get(e.id)!.status === STATUS.onSite));
  add('fix', idx.list.filter((e) => ep.byId.get(e.id)!.status === STATUS.installed && (ep.byId.get(e.id)!.fix ?? '9') <= date));
  return out;
}

/** What is ready to leave the factory: cast, and out of the yard by this day. */
export function readyToShip(ep: ProjectElementPlan, idx: ElementIndex, date: string): { type: TypeId; n: number; marks: string[] }[] {
  const out = new Map<TypeId, { type: TypeId; n: number; marks: Set<string> }>();
  for (const e of idx.list) {
    const x = ep.byId.get(e.id)!;
    if (x.status !== STATUS.cast || !x.ship || x.ship > date) continue;
    const row = out.get(e.type) ?? { type: e.type, n: 0, marks: new Set<string>() };
    row.n++;
    row.marks.add(e.mark);
    out.set(e.type, row);
  }
  return [...out.values()].map((r) => ({ type: r.type, n: r.n, marks: [...r.marks] }));
}

/** The first day each type may go up on this site, if someone moved it. */
const siteDayStarts = (s: Pick<GrafikState, 'moves'>, project: string) => s.moves.site[project] ?? {};

/** The status an element has on a day: what happened up to today, what the plan says after. */
export function statusOn(x: ElementPlan, rec: ElementRec | undefined, date: string, today: string): number {
  if (date <= today) return statusAt(rec, date);
  let st = x.status;
  if (x.cast && x.cast <= date && st < STATUS.mold) st = STATUS.mold;
  if (x.cast && x.cast < date && st < STATUS.cast) st = STATUS.cast;
  if (x.ship && x.ship <= date && st >= STATUS.cast && st < STATUS.shipped) st = STATUS.shipped;
  if (x.onSite && x.onSite <= date && st >= STATUS.shipped && st < STATUS.onSite) st = STATUS.onSite;
  if (x.install && x.install <= date && st < STATUS.installed) st = STATUS.installed;
  if (x.fix && x.fix <= date && st < STATUS.fixed) st = STATUS.fixed;
  return st;
}
