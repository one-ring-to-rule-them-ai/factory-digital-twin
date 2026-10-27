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
import type { FactoryDef, MoldKind, Scenario, SimSnapshot, SiteDef } from '@/types/factory';
import { MOLD_KINDS } from '@/types/factory';
import { MIN_PER_DAY } from '@/lib/time';
import { baselineScenario } from '@/data/samplePlant';
import { plantFromZero } from '@/data/sites';
import { createSim } from '@/sim';
import { idealNeedTimes, latestNeedTimes } from './needDates';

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

/**
 * How a plan times the plant's work.
 * - 'ahead': call pieces off `leadDays` before the crane needs them (molds start as early as they can).
 * - 'jit' (just in time): each site aims to finish at `finish` (its soonest, measured in a first
 *   run) with its crane working without gaps up to it (lifts `craneSlack` times their usual time);
 *   each kind of mold then casts its pieces as late as it can and still have them ready
 *   `leadDays` before the crane needs them, working backwards at the pace that kind of mold keeps
 *   (`rates`, pieces per day, also measured in the first run). The busiest molds still start at once.
 * `biasDays`: Maxima's head start in days (+ = earlier).
 */
export interface Policy {
  mode?: 'ahead' | 'jit';
  leadDays: number;
  biasDays: number;
  rates?: Partial<Record<MoldKind, number>>;
  finish?: Record<string, number>;
  craneSlack?: number;
  /**
   * Planning from now (fromNow.ts): sites that already have a plan keep it, and the new sites'
   * pieces come after theirs, each new site's crane needs pushed `holdDays` later.
   */
  keep?: boolean;
  holdDays?: number;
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
  /** The truck that brought each plant piece, and when it was loaded. */
  truck?: (string | null)[];
  shippedAt?: (number | null)[];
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
  /** Days a plant piece waits, on average, from finished (stacked in the yard) to installed. */
  stockDays: number;
  /** Most plant pieces finished and waiting (in the yard, on trucks or on the laydowns) at one time. */
  peakStock: number;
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

/** When each site's crane needs each piece under a policy (Maxima shifted by its head start). */
function needTimes(site: SiteDef, policy: Policy): number[] {
  const target = policy.mode === 'jit' ? policy.finish?.[site.id] : undefined;
  if (target !== undefined) return latestNeedTimes(site, target, policy.craneSlack ?? 1);
  const shift = site.id === 'maxima' ? -policy.biasDays * MIN_PER_DAY : 0;
  // The first pieces are cast on Day 1 and cure overnight: the cranes can start on Day 2.
  return idealNeedTimes(site, PLAN_START + MIN_PER_DAY).map((t) => t + shift);
}

/** Rebar, cage and mold set-up before a casting: the plant calls a piece off this long before it is cast. */
export const PREP_MIN = MIN_PER_DAY;
/** Casting to ready to ship (curing overnight, demolding, stacking). */
const CURE_MIN = MIN_PER_DAY;

/**
 * Just in time: for each kind of mold, the day each piece is cast. Working backwards from the piece
 * needed last, each piece is cast on the latest day that still has it ready `leadDays` before its
 * crane needs it, and no day gets more pieces than that kind of mold casts in a day.
 */
export function castDaysJustInTime(
  base: FactoryDef,
  sites: SiteDef[],
  needs: number[][],
  policy: Policy,
  /** Pieces to leave out (already called off), per site. */
  skip?: readonly (readonly boolean[])[],
): Map<string, number> {
  const byKind = new Map<MoldKind, { key: string; latest: number }[]>();
  sites.forEach((site, s) =>
    site.pieces.forEach((p, i) => {
      if (p.source !== 'factory' || !p.type || skip?.[s]?.[i]) return;
      const k = base.pieceTypes[p.type].moldKind;
      const latest = needs[s]![i]! - policy.leadDays * MIN_PER_DAY - CURE_MIN;
      (byKind.get(k) ?? byKind.set(k, []).get(k)!).push({ key: `${s}:${i}`, latest });
    }),
  );
  const out = new Map<string, number>();
  for (const [k, list] of byKind) {
    const perDay = Math.max(0.5, policy.rates?.[k] ?? 1);
    list.sort((a, b) => b.latest - a.latest);
    let day = Infinity;
    let used = 0;
    for (const x of list) {
      const d = Math.floor(x.latest / MIN_PER_DAY);
      if (d < day) {
        day = d;
        used = 0;
      }
      if (used >= perDay) {
        day -= 1;
        used = 0;
      }
      used += 1;
      out.set(x.key, day);
    }
  }
  return out;
}

/** The plant and both empty sites, following `policy` (or the old way when null). */
export function planFactory(policy: Policy | null, base: FactoryDef = plantFromZero): FactoryDef {
  if (!policy) return base;
  const sites = base.sites ?? [];
  const needs = sites.map((s) => needTimes(s, policy));
  const cast = policy.mode === 'jit' ? castDaysJustInTime(base, sites, needs, policy) : null;
  return {
    ...base,
    sites: sites.map((site, s) => ({
      ...site,
      plan: {
        needAt: needs[s]!,
        callOffAt: needs[s]!.map((t, i) => {
          const day = cast?.get(`${s}:${i}`);
          // A cast day before Day 1 means: start as soon as possible.
          if (day !== undefined) return Math.max(0, day * MIN_PER_DAY + 6 * 60 - PREP_MIN);
          return Math.max(0, t - policy.leadDays * MIN_PER_DAY);
        }),
      },
    })),
  };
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
  return outcomeOf(sim.snapshot(), factory.sites ?? [], setup, policy, PLAN_START);
}

/**
 * What a run did, from its last snapshot: every piece of these sites (cast, mold, stacked,
 * delivered, installed), when both were done, mold use and stock from `start` on.
 */
export function outcomeOf(snap: SimSnapshot, defs: readonly SiteDef[], setup: PlanSetup, policy: Policy | null, start: number): PlanOutcome {
  const sites: SiteOutcome[] = defs.map((def) => {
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
      truck: st.truck ? [...st.truck] : undefined,
      shippedAt: st.shippedAt ? [...st.shippedAt] : undefined,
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
      if (k && a != null && b != null && a >= start) busy[k] = (busy[k] ?? 0) + (b - a);
    });
  const moldUse: Partial<Record<MoldKind, number>> = {};
  for (const k of MOLD_KINDS) {
    if (busy[k] === undefined || !setup.molds[k]) continue;
    moldUse[k] = Math.min(1, busy[k]! / (setup.molds[k] * Math.max(1, end - start)));
  }
  // Stock: plant pieces finished but not yet installed.
  let waitSum = 0;
  let waitN = 0;
  const marks: [number, number][] = [];
  for (const s of sites) {
    const def = defs.find((d) => d.id === s.id)!;
    s.stackedAt.forEach((t, i) => {
      const inst = s.installedAt[i];
      if (t == null || def.pieces[i]!.source !== 'factory' || (inst != null && inst < start)) return;
      marks.push([t, 1]);
      if (inst != null) {
        waitSum += inst - t;
        waitN++;
        marks.push([inst, -1]);
      }
    });
  }
  marks.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let cur = 0;
  let peak = 0;
  for (const [, d] of marks) peak = Math.max(peak, (cur += d));
  return {
    stockDays: waitN ? waitSum / waitN / MIN_PER_DAY : 0,
    peakStock: peak,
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

/** The first plan: every mold starts as early as it can. It also measures each kind of mold's pace. */
export const FIRST_POLICY: Policy = { mode: 'ahead', leadDays: 30, biasDays: 0 };

/** Pieces each kind of mold cast per day in a run, while it was working. */
export function measureRates(o: PlanOutcome, start = -Infinity): Partial<Record<MoldKind, number>> {
  const casts = new Map<MoldKind, number[]>();
  for (const s of o.sites)
    s.mold.forEach((m, i) => {
      const k = m ? MOLD_KINDS.find((x) => m.startsWith(`${x}-`)) : undefined;
      const t = s.castAt[i];
      if (k && t != null && t >= start) (casts.get(k) ?? casts.set(k, []).get(k)!).push(t);
    });
  const out: Partial<Record<MoldKind, number>> = {};
  for (const [k, ts] of casts) {
    const span = (Math.max(...ts) - Math.min(...ts)) / MIN_PER_DAY;
    out[k] = span > 1 ? ts.length / span : ts.length;
  }
  return out;
}

/** The plans tried after the first: just in time with different safety margins, crane paces and mold paces. */
export function candidatePolicies(rates: Partial<Record<MoldKind, number>> = {}, finish: Record<string, number> = {}): Policy[] {
  const out: Policy[] = [];
  for (const craneSlack of [1, 1.15, 1.3])
    for (const leadDays of [1, 3])
      for (const pace of [0.85, 1])
        out.push({
          mode: 'jit',
          leadDays,
          biasDays: 0,
          craneSlack,
          finish,
          rates: Object.fromEntries(Object.entries(rates).map(([k, v]) => [k, v * pace])),
        });
  out.push({ mode: 'ahead', leadDays: 30, biasDays: 2 });
  return out;
}

/** How many runs `planAll` makes: the old way, the first plan, and the candidates. */
export const PLAN_RUNS = 2 + candidatePolicies().length;

/** Plans finishing within this of the soonest count as equally soon; then less stock wins. */
const SAME_FINISH_MIN = MIN_PER_DAY / 2;

/** The best plan: finishes soonest; among plans that finish about as soon, the one with the least stock. */
export function pickBest(runs: PlanOutcome[]): PlanOutcome {
  const soonest = Math.min(...runs.map((r) => r.doneAt ?? Infinity));
  const close = runs.filter((r) => (r.doneAt ?? Infinity) <= soonest + SAME_FINISH_MIN);
  return close.reduce((best, r) => (r.stockDays < best.stockDays - 1e-9 || (Math.abs(r.stockDays - best.stockDays) < 1e-9 && (r.doneAt ?? Infinity) < (best.doneAt ?? Infinity)) ? r : best));
}

/**
 * Plan a factory setup: the old way and the first plan, then the candidates using the paces the
 * first plan measured. `run` simulates one policy (in a worker on the page, inline in Node).
 */
export async function planAll(setup: PlanSetup, run: (setup: PlanSetup, p: Policy | null) => Promise<PlanOutcome>) {
  const [old, first] = await Promise.all([run(setup, null), run(setup, FIRST_POLICY)]);
  const finish = Object.fromEntries(first.sites.map((s) => [s.id, s.finishAt ?? first.doneAt ?? 0]));
  const rest = await Promise.all(candidatePolicies(measureRates(first), finish).map((p) => run(setup, p)));
  const tried = [first, ...rest];
  return { old, best: pickBest(tried), tried };
}


/** A change to the factory: suggested by the planner, added on the plan screen, or asked for in the agent chat. */
export interface Change {
  /** Also its description: `molds:<kind>:<+n|-n>`, `shifts:<1|2|3>`, `steam:on`, `trucks:<n>`. */
  id: string;
  /** "2 more column molds". */
  label: string;
  apply(s: PlanSetup): PlanSetup;
}

/** What each kind of mold makes for these buildings (also in planLook; here so the planner runs without the UI). */
const MOLD_WORD: Partial<Record<MoldKind, [string, string]>> = {
  stairMold: ['footing mold', 'footing molds'],
  columnMold: ['column mold', 'column molds'],
  beamMold: ['beam mold', 'beam molds'],
  slabBed: ['purlin bed', 'purlin beds'],
};

/** Turn a change id into the change it describes, or undefined if it is not one. */
export function changeById(id: string): Change | undefined {
  const [what, a, b] = id.split(':');
  if (what === 'molds' && a && MOLD_WORD[a as MoldKind] && b && /^[+-]\d+$/.test(b)) {
    const k = a as MoldKind;
    const n = Number(b);
    const [one, many] = MOLD_WORD[k]!;
    const label =
      n >= 0 ? `${n} more ${n === 1 ? one : many}` : `${-n} ${-n === 1 ? one : many} out of service`;
    return { id, label, apply: (s) => ({ ...s, molds: { ...s.molds, [k]: Math.max(1, s.molds[k] + n) } }) };
  }
  if (what === 'shifts' && (a === '1' || a === '2' || a === '3')) {
    const n = Number(a) as 1 | 2 | 3;
    return { id, label: n === 3 ? 'A third shift' : n === 1 ? 'One shift only' : 'Two shifts', apply: (s) => ({ ...s, shiftsPerDay: n }) };
  }
  if (what === 'steam' && a === 'on') return { id, label: 'Steam curing', apply: (s) => ({ ...s, steamCuring: true }) };
  if (what === 'trucks' && a && /^\d+$/.test(a)) {
    const n = Math.max(1, Math.min(6, Number(a)));
    return { id, label: `${n} ${n === 1 ? 'truck' : 'trucks'}`, apply: (s) => ({ ...s, trucks: n }) };
  }
  return undefined;
}

/** Changes worth trying: more of each mold the sites use, a third shift, steam curing. */
export const CHANGES: Change[] = ['molds:stairMold:+2', 'molds:columnMold:+2', 'molds:beamMold:+2', 'molds:slabBed:+2', 'shifts:3', 'steam:on'].map(
  (id) => changeById(id)!,
);

/** The factory setup after a list of changes (later ones win where they overlap). */
export const setupAfter = (ids: readonly string[], from: PlanSetup = baseSetup()): PlanSetup =>
  ids.reduce((s, id) => changeById(id)?.apply(s) ?? s, from);

/** Days between two outcomes (positive = `b` finishes sooner). */
export const daysSaved = (a: PlanOutcome, b: PlanOutcome) =>
  a.doneAt !== null && b.doneAt !== null ? (a.doneAt - b.doneAt) / MIN_PER_DAY : 0;
