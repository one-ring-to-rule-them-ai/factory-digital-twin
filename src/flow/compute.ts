/**
 * The project's plan as the flow screen reads it: the plan's own dates, with what people set on top,
 * and what really happened where it happened. Dates are ISO strings.
 */
import { useMemo } from 'react';
import type { TypeId } from '@/data/realPlant';
import { addDays, isOff, nextWorkday, weekday } from '@/plan/daily';
import { buildSiteFrom } from '@/data/sites';
import { setupOf } from '@/grafik/flow';
import { isDefective, siteToday, STATUS, statusAt, type Element, type ProjectElementPlan } from '@/grafik/elements';
import { grafikPlan, type GrafikProject, type GrafikState } from '@/grafik/model';
import { sequenceOf, stepOf, stepsIn, type Step } from '@/grafik/sequence';
import type { Model } from '@/grafik/useModel';

export type Side = 'factory' | 'site';

export const prevWorkday = (s: Pick<GrafikState, 'plant'>, iso: string) => {
  let d = addDays(iso, -1);
  while (isOff(s.plant, d)) d = addDays(d, -1);
  return d;
};
export const toWorkday = (s: Pick<GrafikState, 'plant'>, iso: string) => (isOff(s.plant, iso) ? nextWorkday(s.plant, iso) : iso);
export const addWork = (s: Pick<GrafikState, 'plant'>, iso: string, n: number) => {
  let d = iso;
  for (let k = 0; k < n; k++) d = nextWorkday(s.plant, d);
  return d;
};
/** The Monday of the date's week. */
export const mondayOf = (iso: string) => addDays(iso, -((weekday(iso) + 6) % 7));

/** Stages of the work: all the foundations, then all the columns, and so on up. */
export const STAGE_WORDS: Record<Step, string> = { footing: 'საძირკველი', column: 'სვეტები', beam: 'კოჭები', gutter: 'წყალმიმღებები', roofBeam: 'ფერმები', slab: 'ფილები', purlin: 'გრძივები', wall: 'კედლები', other: 'სხვა' };

/** Foundations poured on site have dates and a finish, kept with the site's dates under these keys. */
export const STAGE_KEY = { start: 'stage:footing:start', end: 'stage:footing:end', done: 'stage:footing:done' };

export interface FlowData {
  list: Element[];
  zoneOf: (e: Element) => number;
  zoneNames: string[];
  project: string;
  stageOf: Step[];
  /** The grid axes the element stands between. */
  axesOf: (e: Element) => string;
  zones: Element[][];
  cast: (e: Element) => string | null;
  inst: (e: Element) => string | null;
  ship: (e: Element) => string | null;
  stNow: (e: Element, today: string) => number;
  stAt: (e: Element, date: string, today: string) => number;
  bad: (e: Element, date: string) => boolean;
  /** Should have been cast before this day and is not. */
  lateCast: (e: Element, today: string) => boolean;
  /** Should have gone up before this day and has not. */
  lateInst: (e: Element, today: string) => boolean;
}

export function useFlow(s: GrafikState | null, p: GrafikProject | undefined, model: Model | null, plan: ProjectElementPlan | null): FlowData | null {
  return useMemo(() => {
    if (!s || !p || !model || !plan) return null;
    const recs = s.elements[p.id] ?? {};
    const firstAt = (e: Element, st: number) => recs[e.id]?.hist.find((h) => h[1] >= st)?.[0] ?? null;
    const setF = s.planDates.factory[p.id] ?? {};
    const setS = s.planDates.site[p.id] ?? {};
    const def = buildSiteFrom(p.ref!, model.data, { projectId: p.id });
    const order = stepsIn(def, sequenceOf(s, p.id));
    const rank = new Map(order.map((x, k) => [x, k]));
    const zoneOf = (e: Element) => rank.get(stepOf(def.pieces[e.piece]!.kind)) ?? 0;
    const axesOf = (e: Element) => def.zones[def.pieces[e.piece]!.zone]?.name ?? '';
    const names = order.map((x) => STAGE_WORDS[x]);
    const zones: Element[][] = names.map(() => []);
    model.idx.list.forEach((e) => zones[zoneOf(e)]?.push(e));
    // The calendar plans what is left from today with a full day, so what was already cast today
    // takes its place: each type's queue moves on by that many, and today is not filled up again.
    const planCast = new Map<string, string>();
    for (const t of new Set(model.idx.list.map((e) => e.type))) {
      const ofType = model.idx.list.filter((e) => e.type === t);
      const doneToday = ofType.filter((e) => firstAt(e, 2) === s.today).length;
      const queue = ofType.filter((e) => !firstAt(e, 2) && !setF[e.id] && plan.byId.get(e.id)?.cast).sort((a, b) => plan.byId.get(a.id)!.cast!.localeCompare(plan.byId.get(b.id)!.cast!));
      const days = queue.map((e) => plan.byId.get(e.id)!.cast!);
      const pace = paceOf(s, 'factory', t);
      queue.forEach((e, i) => {
        const k = i + doneToday;
        planCast.set(e.id, k < days.length ? days[k]! : addWork(s, days[days.length - 1]!, Math.ceil((k - days.length + 1) / pace)));
      });
    }
    const cast = (e: Element) => firstAt(e, 2) ?? setF[e.id] ?? planCast.get(e.id) ?? null;
    // Stage by stage: a stage starts when the one before it has finished, and each element when it is
    // cast. The crane's minutes set the pace. What happened, or what a person set, stays as it is.
    const setup = setupOf(s.setup, s.plant.rates);
    const planned = new Map<string, string>();
    let stageEnd: string | null = null;
    for (const [k, list] of zones.entries()) {
      // Foundations poured on site are not elements: their dates hold the columns back.
      if (order[k] === 'footing' && !list.length) {
        const poured = setS[STAGE_KEY.end] ?? setS[STAGE_KEY.start];
        if (poured) stageEnd = poured;
        continue;
      }
      let end: string | null = stageEnd;
      let d = toWorkday(s, stageEnd ? nextWorkday(s.plant, stageEnd) : siteToday(s, p.id));
      let cap = setup.crane.hoursPerDay * 60;
      for (const e of list) {
        const fixed = firstAt(e, 5) ?? setS[e.id];
        if (fixed) {
          if (!end || fixed > end) end = fixed;
          // What already went up today used the crane's day.
          if (fixed === d) cap -= setup.crane.minutes[e.type] ?? 30;
          continue;
        }
        const c = cast(e);
        if (!c) continue;
        const ready = addWork(s, c, 1);
        const need = setup.crane.minutes[e.type] ?? 30;
        if (ready > d) {
          d = ready;
          cap = setup.crane.hoursPerDay * 60;
        }
        if (cap < need) {
          d = nextWorkday(s.plant, d);
          cap = setup.crane.hoursPerDay * 60;
        }
        cap -= need;
        planned.set(e.id, d);
        if (!end || d > end) end = d;
      }
      stageEnd = end;
    }
    const inst = (e: Element) => firstAt(e, 5) ?? setS[e.id] ?? planned.get(e.id) ?? null;
    const ship = (e: Element) => {
      const had = firstAt(e, 3);
      if (had) return had;
      const i = inst(e);
      return i ? prevWorkday(s, i) : null;
    };
    const stNow = (e: Element, today: string) => statusAt(recs[e.id], today);
    const stAt = (e: Element, date: string, today: string) => {
      if (date <= today) return statusAt(recs[e.id], date);
      let st = statusAt(recs[e.id], today);
      const c = cast(e), h = ship(e), i = inst(e);
      if (c && c <= date) st = Math.max(st, 2);
      if (h && h <= date) st = Math.max(st, 3);
      if (i && i <= date) st = Math.max(st, 5);
      return st;
    };
    return { list: model.idx.list, zoneOf, zoneNames: names, project: p.id, stageOf: order, axesOf, zones, cast, inst, ship, stNow, stAt, bad: (e, date) => isDefective(recs[e.id], date), lateCast: (e, today) => { const d = cast(e); return !!d && d < today && stNow(e, today) < STATUS.cast; }, lateInst: (e, today) => { const d = inst(e); return !!d && d < today && stNow(e, today) < STATUS.installed; } };
  }, [s, p, model, plan]);
}

/** How many of a type a side can do in a day: the plant's rate, or the crane's minutes. */
export function paceOf(s: GrafikState, side: Side, t: TypeId): number {
  const setup = setupOf(s.setup, s.plant.rates);
  if (side === 'factory') return Math.max(1, s.plant.rates[t] || 1);
  return Math.max(1, Math.floor((setup.crane.hoursPerDay * 60) / (setup.crane.minutes[t] ?? 30)));
}

/** A block of elements from this day on, at the side's speed, around what that day already holds. */
export function spreadDates(s: GrafikState, side: Side, list: Element[], from: string, dayOf: (e: Element) => string | null, all: Element[]): { date: string; ids: string[] }[] {
  const ids = new Set(list.map((e) => e.id));
  const used = new Map<string, number>();
  for (const e of all) {
    const d = dayOf(e);
    if (d && !ids.has(e.id)) used.set(`${d}|${e.type}`, (used.get(`${d}|${e.type}`) ?? 0) + 1);
  }
  const out = new Map<string, string[]>();
  const start = toWorkday(s, from);
  if (list.length === 1) return [{ date: start, ids: [list[0]!.id] }];
  for (const t of new Set(list.map((e) => e.type))) {
    const pace = paceOf(s, side, t);
    let d = start;
    let room = Math.max(0, pace - (used.get(`${d}|${t}`) ?? 0));
    for (const e of list.filter((x) => x.type === t)) {
      while (room <= 0) {
        d = nextWorkday(s.plant, d);
        room = Math.max(0, pace - (used.get(`${d}|${t}`) ?? 0));
      }
      out.set(d, [...(out.get(d) ?? []), e.id]);
      room--;
    }
  }
  return [...out].map(([date, g]) => ({ date, ids: g }));
}

/** Week by week: this project's casting, against what the plant has left after the other projects. */
export function loadGrid(s: GrafikState, p: GrafikProject, f: FlowData) {
  const plan = grafikPlan(s);
  const counts = new Map<string, number>();
  let last = s.today;
  for (const e of f.list) {
    const d = f.cast(e);
    if (!d) continue;
    if (d > last) last = d;
    const k = `${e.type}|${mondayOf(d)}`;
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  const others = new Map<string, number>();
  for (const day of plan.days) for (const c of day.casts) {
    if (c.project === p.id) continue;
    const k = `${c.type}|${mondayOf(day.date)}`;
    others.set(k, (others.get(k) ?? 0) + c.n);
  }
  const weeks: string[] = [];
  for (let w = mondayOf(s.today); w <= last; w = addDays(w, 7)) weeks.push(w);
  const workdays = 7 - s.plant.offDays.length;
  const types = [...new Set(f.list.map((e) => e.type))];
  const cell = (t: TypeId, w: string) => {
    const v = counts.get(`${t}|${w}`) ?? 0;
    const other = others.get(`${t}|${w}`) ?? 0;
    const cap = paceOf(s, 'factory', t) * workdays;
    return { v, other, cap, over: v > 0 && v + other > cap };
  };
  return { weeks, types, cell };
}

/** The first day an element can go up: the working day after it is cast. */
export const readyDay = (s: Pick<GrafikState, 'plant'>, f: FlowData, e: Element) => {
  const c = f.cast(e);
  return c ? addWork(s, c, 1) : null;
};

/** Zone by zone: its dates, and the elements the site wants before the plant can have them ready. */
export function zoneReady(s: GrafikState, f: FlowData, today: string) {
  return f.zones.map((list, k) => {
    const insts = list.map(f.inst).filter(Boolean) as string[];
    const start = insts.length ? insts.reduce((a, b) => (a < b ? a : b)) : null;
    const end = insts.length ? insts.reduce((a, b) => (a > b ? a : b)) : null;
    const late: { e: Element; to: string }[] = [];
    let lateBy = 0;
    for (const e of list) {
      const i = f.inst(e), r = readyDay(s, f, e);
      if (!i || !r || r <= i || f.stNow(e, today) >= STATUS.installed) continue;
      late.push({ e, to: r });
      lateBy = Math.max(lateBy, Math.round((Date.parse(r) - Date.parse(i)) / 864e5));
    }
    const set = s.planDates.site[f.project] ?? {};
    const poured = !list.length && f.stageOf[k] === 'footing';
    return { k, name: f.zoneNames[k]!, list, start: poured ? (set[STAGE_KEY.start] ?? null) : start, end: poured ? (set[STAGE_KEY.end] ?? null) : end, late, lateBy, poured, done: poured ? (set[STAGE_KEY.done] ?? null) : null };
  });
}
