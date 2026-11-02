/**
 * The daily calculator: the plant's own way of planning, done for them. Each type of piece has a
 * pace (N a day); the project whose customer's date is nearest goes first, and whatever it does
 * not need that day goes to the next project (as the plant manager does it by hand). Days off
 * (Sunday) are skipped. Exact and fast: a plan for every project takes a few milliseconds, so
 * every "what if" is a fresh run.
 *
 * Dates are ISO days (yyyy-mm-dd, UTC). `from` is the first day planned (today).
 */
import { TYPE_IDS, type TypeId } from '@/data/realPlant';

export interface DailyPlant {
  /** Pieces a day per type (0 or missing: the plant cannot make it). */
  rates: Partial<Record<TypeId, number>>;
  /** Days of the week off (0 = Sunday). */
  offDays: readonly number[];
}

export interface DailyLine {
  type: TypeId;
  /** The mark (C1, RT1) or the size (60X60); may be empty when only the type is known. */
  mark: string;
  /** Still to cast. */
  left: number;
  /** Concrete of one piece (m³), when the design gives it. */
  m3?: number;
}

export interface DailyProject {
  id: string;
  name: string;
  /** The customer's date (ISO), or null. */
  due: string | null;
  /** The order it came in (ties on the date go to the earlier one). */
  order: number;
  /** Its place in an order set by hand (first: 0); those with one go before those without. */
  rank?: number;
  lines: readonly DailyLine[];
}

export interface DailyOptions {
  from: string;
  /** A different number for one type on one day (overtime, a second shift, a short day). */
  extra?: readonly { date: string; type: TypeId; n: number }[];
  /** Give up after this many days (a type nobody can make never finishes). */
  maxDays?: number;
  /** A project's type starts no sooner than this day (someone moved it on the calendar). */
  starts?: Readonly<Record<string, Partial<Record<TypeId, string>>>>;
  /** Who goes first on a type, ahead of the customer's dates (someone put them first). */
  first?: Partial<Record<TypeId, readonly string[]>>;
}

export interface Cast {
  project: string;
  type: TypeId;
  n: number;
  marks: { mark: string; n: number }[];
  /** Concrete in these pieces (m³), if known for all of them. */
  m3: number | null;
}

export interface PlanDay {
  date: string;
  off: boolean;
  casts: Cast[];
}

export interface TypeSpan {
  start: string;
  finish: string;
  n: number;
}

export interface ProjectOutcome {
  id: string;
  start: string | null;
  /** The day its last piece is cast; null if some type can never be made (no pace). */
  finish: string | null;
  /** Calendar days after the customer's date (0 if on time; null without a date or a finish). */
  late: number | null;
  byType: Partial<Record<TypeId, TypeSpan>>;
  /** Types it needs that the plant has no pace for. */
  stuck: TypeId[];
  /** The type that finishes last: what decides its date. */
  last: TypeId | null;
  pieces: number;
}

export interface DailyPlan {
  from: string;
  days: PlanDay[];
  projects: Record<string, ProjectOutcome>;
  /** Project ids, first to last. */
  order: string[];
  /** The last day each type is busy. */
  busyUntil: Partial<Record<TypeId, string>>;
}

const DAY_MS = 86_400_000;
export const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY_MS);
export const weekday = (iso: string) => new Date(`${iso}T00:00:00Z`).getUTCDay();
export const isOff = (plant: Pick<DailyPlant, 'offDays'>, iso: string) => plant.offDays.includes(weekday(iso));

/** The working day after `iso` (skipping days off). */
export function nextWorkday(plant: Pick<DailyPlant, 'offDays'>, iso: string): string {
  let d = addDays(iso, 1);
  for (let k = 0; k < 7 && isOff(plant, d); k++) d = addDays(d, 1);
  return d;
}

/** First to last: the order set by hand, then the nearest customer's date (no date last), then the order they came in. */
export function priority(projects: readonly DailyProject[]): DailyProject[] {
  const r = (p: DailyProject) => p.rank ?? Infinity;
  return [...projects].sort((a, b) => (r(a) < r(b) ? -1 : r(a) > r(b) ? 1 : 0) || (a.due ?? '9999-12-31').localeCompare(b.due ?? '9999-12-31') || a.order - b.order);
}

export function planDaily(plant: DailyPlant, projects: readonly DailyProject[], opts: DailyOptions): DailyPlan {
  const order = priority(projects);
  const maxDays = opts.maxDays ?? 2000;
  const extra = new Map((opts.extra ?? []).map((e) => [`${e.date}|${e.type}`, e.n]));
  const rate = (date: string, t: TypeId) => extra.get(`${date}|${t}`) ?? plant.rates[t] ?? 0;
  const canMake = (t: TypeId) => (plant.rates[t] ?? 0) > 0 || (opts.extra ?? []).some((e) => e.type === t && e.n > 0);
  const lineOrder = (t: TypeId) => {
    const ahead = opts.first?.[t] ?? [];
    const rank = (k: number) => {
      const r = ahead.indexOf(order[k]!.id);
      return r < 0 ? ahead.length + k : r;
    };
    return order.map((_, k) => k).sort((a, b) => rank(a) - rank(b));
  };

  // What is left, per project and type: the marks in order, each with its count.
  const left = order.map((p) => {
    const byType = new Map<TypeId, { mark: string; n: number; m3?: number }[]>();
    for (const l of p.lines) {
      if (!(l.left > 0)) continue;
      const list = byType.get(l.type) ?? [];
      list.push({ mark: l.mark, n: Math.round(l.left), m3: l.m3 });
      byType.set(l.type, list);
    }
    return byType;
  });
  const outcome: Record<string, ProjectOutcome> = {};
  order.forEach((p, k) => {
    const types = [...left[k]!.keys()];
    outcome[p.id] = {
      id: p.id,
      start: null,
      finish: null,
      late: null,
      byType: {},
      stuck: types.filter((t) => !canMake(t)),
      last: null,
      pieces: types.reduce((a, t) => a + left[k]!.get(t)!.reduce((s, m) => s + m.n, 0), 0),
    };
  });
  const todo = () => order.some((_, k) => [...left[k]!.entries()].some(([t, marks]) => canMake(t) && marks.some((m) => m.n > 0)));

  const days: PlanDay[] = [];
  const busyUntil: Partial<Record<TypeId, string>> = {};
  let date = opts.from;
  for (let i = 0; i < maxDays && todo(); i++, date = addDays(date, 1)) {
    // A day off works only for the types given extra work that day (overtime on a Sunday).
    const dayOff = isOff(plant, date);
    const off = dayOff && !(opts.extra ?? []).some((e) => e.date === date && e.n > 0);
    const casts: Cast[] = [];
    if (!off) {
      for (const t of TYPE_IDS) {
        let cap = Math.max(0, Math.floor(dayOff ? (extra.get(`${date}|${t}`) ?? 0) : rate(date, t)));
        for (const k of lineOrder(t)) {
          if (cap <= 0) break;
          const marks = left[k]!.get(t);
          if (!marks?.length) continue;
          const startsOn = opts.starts?.[order[k]!.id]?.[t];
          if (startsOn && date < startsOn) continue;
          const cast: Cast = { project: order[k]!.id, type: t, n: 0, marks: [], m3: 0 };
          while (cap > 0 && marks.length) {
            const m = marks[0]!;
            const take = Math.min(cap, m.n);
            cast.n += take;
            // A mark may come in several lines (one per site zone): one entry a day.
            const same = cast.marks.find((x) => x.mark === m.mark);
            if (same) same.n += take;
            else cast.marks.push({ mark: m.mark, n: take });
            cast.m3 = cast.m3 !== null && m.m3 != null ? cast.m3 + take * m.m3 : null;
            m.n -= take;
            cap -= take;
            if (m.n === 0) marks.shift();
          }
          if (!cast.n) continue;
          if (cast.m3 !== null) cast.m3 = Math.round(cast.m3 * 100) / 100;
          casts.push(cast);
          const o = outcome[cast.project]!;
          o.start ??= date;
          const span = o.byType[t];
          o.byType[t] = { start: span?.start ?? date, finish: date, n: (span?.n ?? 0) + cast.n };
          busyUntil[t] = date;
        }
      }
    }
    days.push({ date, off, casts });
  }

  order.forEach((p, k) => {
    const o = outcome[p.id]!;
    const unfinished = [...left[k]!.values()].some((marks) => marks.some((m) => m.n > 0));
    if (!unfinished && o.start) {
      let last: TypeId | null = null;
      for (const t of TYPE_IDS) {
        const s = o.byType[t];
        if (s && (!last || s.finish > o.byType[last]!.finish)) last = t;
      }
      o.last = last;
      o.finish = last ? o.byType[last]!.finish : null;
    }
    o.late = p.due && o.finish ? Math.max(0, daysBetween(p.due, o.finish)) : null;
  });
  return { from: opts.from, days, projects: outcome, order: order.map((p) => p.id), busyUntil };
}

/** Working days a type needs for `n` pieces at `perDay` (100 ფახვერკი at 4 a day: 25). */
export const workdaysFor = (n: number, perDay: number) => (perDay > 0 ? Math.ceil(n / perDay) : Infinity);

/** One day of a plan (an empty working or off day if the plan has nothing there). */
export function dayOf(plan: DailyPlan, plant: Pick<DailyPlant, 'offDays'>, date: string): PlanDay {
  return plan.days.find((d) => d.date === date) ?? { date, off: isOff(plant, date), casts: [] };
}

export interface Shift {
  id: string;
  before: string | null;
  after: string | null;
  /** Calendar days later (+) or sooner (-); null if either is missing. */
  days: number | null;
}

/** How each project's finish moves from plan `a` to plan `b` (only the projects in both, or new in b). */
export function shifts(a: DailyPlan | null, b: DailyPlan): Shift[] {
  return b.order.map((id) => {
    const before = a?.projects[id]?.finish ?? null;
    const after = b.projects[id]?.finish ?? null;
    return { id, before, after, days: before && after ? daysBetween(before, after) : null };
  });
}

/**
 * Why a project ends when it does, as facts the screen can put in words: the type that decides its
 * date, how many of them, the pace, and the projects that use that type first.
 */
export function whyFinish(plan: DailyPlan, plant: DailyPlant, id: string): { type: TypeId; n: number; perDay: number; after: string[]; waitsUntil: string | null } | null {
  const o = plan.projects[id];
  if (!o?.last) return null;
  const t = o.last;
  const span = o.byType[t]!;
  const ahead = plan.order.slice(0, plan.order.indexOf(id)).filter((p) => plan.projects[p]?.byType[t]);
  // The day before this project's first piece of the type, if others had it until then.
  const waitsUntil = ahead.length && span.start > plan.from ? addDays(span.start, -1) : null;
  return { type: t, n: span.n, perDay: plant.rates[t] ?? 0, after: ahead, waitsUntil };
}
