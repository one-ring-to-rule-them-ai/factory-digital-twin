/**
 * The production planner: decides what the plant casts for the two building sites, in which order,
 * so both buildings finish as soon as possible. It is a program, not AI: it tries a set of plans in
 * the simulation and keeps the one that finishes soonest.
 *
 * The old way (what plants do today): each site calls off its next 36 pieces in erection order, and
 * the plant makes them first come, first served. Long runs of one kind of piece (a roof full of
 * purlins) then keep one kind of mold busy while the others stand empty.
 *
 * The plan: work out when each crane will need each piece (its erection order at full crane speed),
 * call pieces off `leadDays` ahead of that, and let every kind of mold work through its own pieces
 * in the order the cranes need them. Plans differ in how far ahead they call off and which building
 * gets a head start (`biasDays`).
 *
 * Both ways run only the two real projects (no other customers), from empty sites, without random
 * breakdowns, on the same seed, so they compare like for like. All plant numbers are sample data.
 */
import type { FactoryDef, MoldKind, Scenario, SiteDef } from '@/types/factory';
import { MOLD_KINDS } from '@/types/factory';
import { MIN_PER_DAY } from '@/lib/time';
import { baselineScenario } from '@/data/samplePlant';
import { plantFromZero } from '@/data/sites';
import { createSim } from '@/sim';
import { idealNeedTimes } from './needDates';

/** When the plan starts: Day 1, 06:00, with empty sites and an empty plant. Plan runs skip the warm-up to here. */
export const PLAN_START = 6 * 60;
/** Sim options for a plan run (and for watching one live). */
export const PLAN_SIM_OPTS = { warmupMinutes: PLAN_START };
export const PLAN_SEED = 42;
/** Give up on a run after this many days. */
const MAX_DAYS = 120;

/** What the factory has: the things a suggestion may change. */
export interface PlanSetup {
  molds: Record<MoldKind, number>;
  shiftsPerDay: 1 | 2 | 3;
  steamCuring: boolean;
  trucks: number;
}

/** How a plan calls pieces off: how many days ahead of need, and Maxima's head start in days (+ = earlier). */
export interface Policy {
  leadDays: number;
  biasDays: number;
}

export interface SiteOutcome {
  id: string;
  name: string;
  /** Sim minute the last piece was installed, or null if it did not finish. */
  finishAt: number | null;
  /** Hours the crane stood waiting for the plant. */
  waitedHours: number;
  /** Per piece (index into SiteDef.pieces). */
  castAt: (number | null)[];
  mold: (string | null)[];
  stackedAt: (number | null)[];
  deliveredAt: (number | null)[];
  installedAt: (number | null)[];
}

export interface PlanOutcome {
  way: 'old' | 'plan';
  policy: Policy | null;
  setup: PlanSetup;
  /** When both buildings are finished (null if one did not finish). */
  doneAt: number | null;
  /** Days from the start of Day 1 to both finished. */
  days: number;
  sites: SiteOutcome[];
  /** Share of time each kind of mold held a piece, start to finish (kinds the sites use). */
  moldUse: Partial<Record<MoldKind, number>>;
  /** Molds of each kind in this run. */
  moldCount: Record<MoldKind, number>;
}

export const baseSetup = (): PlanSetup => ({
  molds: { ...baselineScenario.molds },
  shiftsPerDay: baselineScenario.shiftsPerDay,
  steamCuring: baselineScenario.steamCuring,
  trucks: baselineScenario.trucks,
});

/** The plant's scenario for a setup: only the two sites (no other customers), no random breakdowns. */
export function planScenario(setup: PlanSetup): Scenario {
  return {
    ...baselineScenario,
    id: 'plan',
    name: 'Plan',
    molds: { ...setup.molds },
    shiftsPerDay: setup.shiftsPerDay,
    steamCuring: setup.steamCuring,
    trucks: setup.trucks,
    demandPerDay: 0,
    breakdowns: false,
  };
}

/** A site with the plan's call-off and need times. */
function withPlan(site: SiteDef, policy: Policy): SiteDef {
  const shift = site.id === 'maxima' ? -policy.biasDays * MIN_PER_DAY : 0;
  // The first pieces are cast on Day 1 and cure overnight: the cranes can start on Day 2.
  const need = idealNeedTimes(site, PLAN_START + MIN_PER_DAY).map((t) => t + shift);
  return {
    ...site,
    plan: {
      needAt: need,
      callOffAt: need.map((t) => Math.max(0, t - policy.leadDays * MIN_PER_DAY)),
    },
  };
}

/** The plant and both empty sites, following `policy` (or the old way when null). */
export function planFactory(policy: Policy | null, base: FactoryDef = plantFromZero): FactoryDef {
  if (!policy) return base;
  return { ...base, sites: (base.sites ?? []).map((s) => withPlan(s, policy)) };
}

/** Run one way of working until both buildings are up, and record what happened to every piece. */
export function simulate(setup: PlanSetup, policy: Policy | null, seed = PLAN_SEED, base: FactoryDef = plantFromZero): PlanOutcome {
  const factory = planFactory(policy, base);
  const sim = createSim(factory, planScenario(setup), seed, PLAN_SIM_OPTS);
  for (let d = 0; d < MAX_DAYS; d++) {
    sim.step(MIN_PER_DAY / 2);
    const s = sim.snapshot();
    if (Object.values(s.sites ?? {}).every((x) => x.complete >= 1)) break;
  }
  const snap = sim.snapshot();
  const sites: SiteOutcome[] = (factory.sites ?? []).map((def) => {
    const st = snap.sites![def.id]!;
    return {
      id: def.id,
      name: def.name,
      finishAt: st.finishedAt ?? null,
      waitedHours: (st.waitedTotalMin ?? 0) / 60,
      castAt: [...st.castAt],
      mold: [...st.mold],
      stackedAt: [...st.stackedAt],
      deliveredAt: [...st.deliveredAt],
      installedAt: [...st.installedAt],
    };
  });
  const done = sites.every((s) => s.finishAt !== null) ? Math.max(...sites.map((s) => s.finishAt!)) : null;
  const end = done ?? snap.t;

  // Mold use: from casting to demolding, per kind, over the whole run.
  const busy: Partial<Record<MoldKind, number>> = {};
  const kindOfMold = (id: string) => MOLD_KINDS.find((k) => id.startsWith(`${k}-`));
  for (const s of sites)
    s.mold.forEach((m, i) => {
      const k = m ? kindOfMold(m) : undefined;
      const a = s.castAt[i];
      const b = s.stackedAt[i];
      if (k && a != null && b != null) busy[k] = (busy[k] ?? 0) + (b - a);
    });
  const moldUse: Partial<Record<MoldKind, number>> = {};
  for (const k of MOLD_KINDS) {
    if (busy[k] === undefined || !setup.molds[k]) continue;
    moldUse[k] = Math.min(1, busy[k]! / (setup.molds[k] * (end - PLAN_START)));
  }
  return {
    way: policy ? 'plan' : 'old',
    policy,
    setup,
    doneAt: done,
    days: end / MIN_PER_DAY,
    sites,
    moldUse,
    moldCount: { ...setup.molds },
  };
}

/** The plans the planner tries. */
export function candidatePolicies(): Policy[] {
  const out: Policy[] = [];
  for (const leadDays of [4, 8, 30]) for (const biasDays of [-4, -2, 0, 2, 4]) out.push({ leadDays, biasDays });
  return out;
}

/** Sooner is better; a run that did not finish is worst. Ties: less crane waiting. */
export function better(a: PlanOutcome, b: PlanOutcome): boolean {
  const da = a.doneAt ?? Infinity;
  const db = b.doneAt ?? Infinity;
  if (da !== db) return da < db;
  const wa = a.sites.reduce((n, s) => n + s.waitedHours, 0);
  const wb = b.sites.reduce((n, s) => n + s.waitedHours, 0);
  return wa < wb;
}

export const pickBest = (runs: PlanOutcome[]): PlanOutcome => runs.reduce((best, r) => (better(r, best) ? r : best));

/** A change to the factory the planner can suggest. */
export interface Change {
  id: string;
  /** "1 more column mold". */
  label: string;
  apply(s: PlanSetup): PlanSetup;
}

const addMolds = (k: MoldKind, n: number, label: string): Change => ({
  id: `molds-${k}-${n}`,
  label,
  apply: (s) => ({ ...s, molds: { ...s.molds, [k]: s.molds[k] + n } }),
});

/** Changes worth trying: more of each mold the sites use, a third shift, steam curing. */
export const CHANGES: Change[] = [
  addMolds('stairMold', 2, '2 more footing molds'),
  addMolds('columnMold', 2, '2 more column molds'),
  addMolds('beamMold', 2, '2 more beam molds'),
  addMolds('slabBed', 2, '2 more purlin beds'),
  { id: 'shift-3', label: 'A third shift', apply: (s) => ({ ...s, shiftsPerDay: 3 }) },
  { id: 'steam', label: 'Steam curing', apply: (s) => ({ ...s, steamCuring: true }) },
];

export const changeById = (id: string) => CHANGES.find((c) => c.id === id);

/** Days between two outcomes (positive = `b` finishes sooner). */
export const daysSaved = (a: PlanOutcome, b: PlanOutcome) =>
  a.doneAt !== null && b.doneAt !== null ? (a.doneAt - b.doneAt) / MIN_PER_DAY : 0;
