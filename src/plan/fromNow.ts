/**
 * The calculator, from where the company is now: play the world up to now (everything already
 * called off, made, delivered and installed stays exactly as it was), put a candidate plan in use for
 * the open sites, and run on until they are all up. The same candidates and choice as a plan from
 * empty sites (planner.ts), only starting from the current state.
 */
import type { SiteDef } from '@/types/factory';
import { MIN_PER_DAY } from '@/lib/time';
import { World, oldWaySpec, specUpTo, worldFactory, type SitePlan, type WorldSpec } from '@/company/world';
import type { SiteRt } from '@/sim/site';
import { idealNeedTimes, latestNeedTimes } from './needDates';
import {
  FIRST_POLICY,
  PREP_MIN,
  candidatePolicies,
  castDaysJustInTime,
  measureRates,
  outcomeOf,
  pickBest,
  type PlanOutcome,
  type Policy,
} from './planner';

/** Give up on a run this many days after Day 1. */
const MAX_DAYS = 160;

/** Where planning starts: the world (its spec) and the minute that is "now". */
export interface PlanFrom {
  spec: WorldSpec;
  t: number;
}

/** When each open site's crane needs each piece under `policy`, from `t` on (installed pieces: null). */
function needTimes(site: SiteRt, policy: Policy, t: number): number[] {
  const done = site.stage.map((s) => s === 'installed');
  const target = policy.mode === 'jit' ? policy.finish?.[site.id] : undefined;
  if (target !== undefined) return latestNeedTimes(site.def, Math.max(target, t), policy.craneSlack ?? 1, done);
  const shift = (policy.holdDays ?? 0) * MIN_PER_DAY - (site.id === 'maxima' ? policy.biasDays * MIN_PER_DAY : 0);
  // New pieces are cast today at the earliest and cure overnight: the crane needs them from tomorrow.
  return idealNeedTimes(site.def, t + MIN_PER_DAY, done).map((x) => x + shift);
}

/** The plans `policy` gives the open sites of a world that is at `t` (with `keep`, only the sites without one). */
export function sitePlansFor(world: World, policy: Policy): Record<string, SitePlan> {
  const t = world.t;
  const open = world.openSites().filter((s) => !(policy.keep && s.plan));
  const needs = open.map((s) => needTimes(s, policy, t));
  const skip = open.map((s) => s.stage.map((x) => x !== 'planned'));
  const defs: SiteDef[] = open.map((s) => s.def);
  const cast = policy.mode === 'jit' ? castDaysJustInTime(worldFactory, defs, needs, policy, skip) : null;
  const out: Record<string, SitePlan> = {};
  open.forEach((site, s) => {
    out[site.id] = {
      needAt: needs[s]!.map((x, i) => (site.stage[i] === 'installed' ? null : x)),
      callOffAt: needs[s]!.map((x, i) => {
        if (skip[s]![i]) return null;
        const day = cast?.get(`${s}:${i}`);
        // A cast day before today means: as soon as possible.
        if (day !== undefined) return Math.max(t, day * MIN_PER_DAY + 6 * 60 - PREP_MIN);
        return Math.max(t, x - policy.leadDays * MIN_PER_DAY);
      }),
    };
  });
  return out;
}

/** The world played up to `from.t`. */
export function worldAt(from: PlanFrom): World {
  const w = new World(specUpTo(from.spec, from.t));
  w.runTo(from.t);
  return w;
}

/** Run on from `from` until every open site is up, with `policy` in use from now (null: no plan, the old way). */
export function simulateFrom(from: PlanFrom, policy: Policy | null): PlanOutcome & { plans: Record<string, SitePlan | null> } {
  const w = worldAt(from);
  const plans: Record<string, SitePlan | null> = policy
    ? sitePlansFor(w, policy)
    : Object.fromEntries(w.openSites().map((s) => [s.id, null]));
  if (Object.keys(plans).length) w.add({ t: w.t, kind: 'plan', plans });
  const end = MAX_DAYS * MIN_PER_DAY;
  while (!w.done() && w.t < end && w.openSites().length) w.runTo(w.t + MIN_PER_DAY / 2);
  const defs = w.openSites().map((s) => s.def);
  return { ...outcomeOf(w.sim.snapshot(), defs, from.spec.setup, policy, from.t), plans };
}

/**
 * How good a plan is (lower is better): days late against the customers' dates first, then the
 * days each project takes (from now to its finish, added up: fewer days per project), then stock.
 */
export function planScore(o: PlanOutcome, from: number, due: Record<string, number | null> = {}): number[] {
  let late = 0;
  let days = 0;
  for (const s of o.sites) {
    const end = s.finishAt ?? Infinity;
    const d = due[s.id];
    if (d != null) late += Math.max(0, end - d) / MIN_PER_DAY;
    days += (end - from) / MIN_PER_DAY;
  }
  return [Math.round(late * 2) / 2, Math.round(days * 2) / 2, o.stockDays];
}

const better = (a: number[], b: number[]) => {
  for (let k = 0; k < a.length; k++) if (a[k] !== b[k]) return a[k]! < b[k]!;
  return false;
};

/** Candidates that keep the plans in use and fit the new projects in after them. */
export const keepPolicies = (): Policy[] => [0, 4, 8, 12].map((holdDays) => ({ mode: 'ahead', leadDays: 30, biasDays: 0, keep: true, holdDays }));

export type Run = (policy: Policy | null) => Promise<PlanOutcome & { plans: Record<string, SitePlan | null> }>;

/**
 * Plan from now: the first plan (every mold as early as it can), then the candidates with the paces
 * it measured; keep the soonest finish, then the least stock. `run` simulates one policy from
 * `from` (inline, or in a worker). Also the old way: the same world, never with a plan.
 */
export async function planFromNow(from: PlanFrom, run: Run, runOld: Run, due: Record<string, number | null> = {}) {
  const planned = from.spec.decisions.some((d) => d.kind === 'plan' && d.t <= from.t && Object.values(d.plans).some(Boolean));
  const [old, first, ...kept] = await Promise.all([runOld(null), run(FIRST_POLICY), ...(planned ? keepPolicies().map((p) => run(p)) : [])]);
  const finish = Object.fromEntries(first.sites.map((s) => [s.id, s.finishAt ?? first.doneAt ?? from.t]));
  const rest = await Promise.all(candidatePolicies(measureRates(first, from.t), finish).map((p) => run(p)));
  const tried = [first, ...kept, ...rest];
  // Among the plans that score best, the soonest and least stock (as from empty sites).
  const scores = tried.map((o) => planScore(o, from.t, due));
  let top = 0;
  scores.forEach((sc, k) => better(sc, scores[top]!) && (top = k));
  const ties = tried.filter((_, k) => scores[k]![0] === scores[top]![0] && scores[k]![1] === scores[top]![1]);
  return { old, best: pickBest(ties) as (typeof tried)[number], tried };
}

/** The runs for planning inline (tests, scripts): `from` with each policy, and the old way's world. */
export function inlineRuns(from: PlanFrom): { run: Run; runOld: Run } {
  const oldFrom = { spec: oldWaySpec(from.spec), t: from.t };
  return {
    run: async (p) => simulateFrom(from, p),
    runOld: async () => simulateFrom(oldFrom, null),
  };
}
