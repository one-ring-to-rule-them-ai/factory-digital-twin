/**
 * The planner, for the agent: the same code and numbers as the plan screen (src/plan/planner.ts),
 * run in Node. Plans are cached per list of applied factory changes.
 */
import type { SiteDef } from '@/types/factory';
import { dayOf, formatClock } from '@/lib/time';
import { plantFromZero, sitePieceLabel } from '@/data/sites';
import { PLAN_KIND_LABEL, PLAN_KINDS } from '@/plan/planLook';
import { labourBill, plantRoles, siteRoles } from '@/people/labour';
import {
  CHANGES,
  PLAN_RUNS,
  changeById,
  daysSaved,
  planAll,
  setupAfter,
  simulate,
  type PlanOutcome,
} from '@/plan/planner';

const KINDS = PLAN_KINDS.map((kind) => ({ kind, label: PLAN_KIND_LABEL[kind]! }));

export interface Planned {
  applied: string[];
  best: PlanOutcome;
  old: PlanOutcome;
}

const cache = new Map<string, Promise<Planned>>();
const tick = () => new Promise<void>((r) => setImmediate(r));

/** The old way and the best plan for a factory with these changes (computed once, then cached). */
export function planFor(applied: readonly string[]): Promise<Planned> {
  const ids = applied.filter((id, i) => changeById(id) && applied.indexOf(id) === i);
  const key = ids.join('|');
  let p = cache.get(key);
  if (!p) {
    p = (async () => {
      const { old, best } = await planAll(setupAfter(ids), async (setup, policy) => {
        await tick();
        return simulate(setup, policy);
      });
      return { applied: ids, best, old };
    })();
    cache.set(key, p);
    p.catch(() => cache.delete(key));
  }
  return p;
}

const sites = (): SiteDef[] => plantFromZero.sites ?? [];
const r1 = (n: number) => Math.round(n * 10) / 10;
const pct = (n: number) => Math.round(n * 100);
const when = (t: number | null) => (t === null ? null : `day ${dayOf(t)} ${formatClock(t)}`);

/** What the plan screen's top shows, as data. */
export function summary(p: Planned) {
  const { best, old } = p;
  const kinds = KINDS.filter((k) => best.moldUse[k.kind] !== undefined);
  const limit = kinds.reduce((a, k) => ((best.moldUse[k.kind] ?? 0) > (best.moldUse[a.kind] ?? 0) ? k : a), kinds[0]!);
  return {
    appliedChanges: p.applied.map((id) => ({ id, label: changeById(id)!.label })),
    bothDoneInDays: r1(best.days),
    oldWayDays: r1(old.days),
    daysSooner: r1(old.days - best.days),
    sites: best.sites.map((s, i) => ({
      name: s.name,
      finishedOnDay: s.finishAt === null ? null : dayOf(s.finishAt),
      oldWayFinishedOnDay: old.sites[i]!.finishAt === null ? null : dayOf(old.sites[i]!.finishAt!),
      craneWaitingHours: Math.round(s.waitedHours),
      oldWayCraneWaitingHours: Math.round(old.sites[i]!.waitedHours),
    })),
    molds: kinds.map((k) => ({
      kind: k.label,
      changeKind: k.kind,
      count: best.moldCount[k.kind],
      busyPercent: pct(best.moldUse[k.kind] ?? 0),
      oldWayBusyPercent: pct(old.moldUse[k.kind] ?? 0),
    })),
    limitedBy: limit?.label,
    piecesWaitDays: { plan: r1(best.stockDays), oldWay: r1(old.stockDays) },
    labourGEL: labour(best, old),
    mostPiecesWaitingAtOnce: { plan: best.peakStock, oldWay: old.peakStock },
    howThePlanWorks:
      'Each site builds the whole building step by step: all foundations, then columns, then beams, then the roof. ' +
      'Each kind of mold makes only its own pieces (footing molds footings, column molds columns...), so they all work at the same time, ' +
      'each in the order its site needs them, and as late as it can while still being ready in time. The slowest molds (the limit) start on day 1, ' +
      'or the last step would wait for them. The planner tried ' +
      `${PLAN_RUNS - 1} plans and kept the one that finishes soonest, and among those the one with the fewest pieces waiting.`,
    theOldWay: 'Each site orders its next 36 plant pieces in erection order; the plant makes them first come, first served.',
  };
}

/** Labour for both buildings, plan vs old way, at the sample rates (the user may have changed theirs in the app). */
function labour(best: PlanOutcome, old: PlanOutcome) {
  const f = plantFromZero;
  const plant = plantRoles(f);
  const sitesR = Object.fromEntries((f.sites ?? []).map((d) => [d.id, siteRoles(d)]));
  const h = { shifts: best.setup.shiftsPerDay, shiftHours: f.shifts.shiftHours };
  const b = labourBill(best, f, plant, sitesR, h);
  const o = labourBill(old, f, plant, sitesR, h);
  return {
    note: 'Sample hourly rates in lari; the People & cost tab on the plan screen has the details and can change them.',
    plan: Math.round(b.total),
    oldWay: Math.round(o.total),
    perBuilding: b.sites.map((s, i) => ({ name: s.name, plan: Math.round(s.total), oldWay: Math.round(o.sites[i]!.total), daysOnSite: s.days })),
  };
}

/** What a list of extra changes would do on top of the current plan (one run with the plan's settings). */
export async function whatIf(p: Planned, extra: string[]) {
  const unknown = extra.filter((id) => !changeById(id));
  if (unknown.length) return { error: `Unknown change ids: ${unknown.join(', ')}` };
  await tick();
  const r = simulate(setupAfter([...p.applied, ...extra]), p.best.policy);
  return {
    changes: extra.map((id) => changeById(id)!.label),
    bothDoneInDays: r1(r.days),
    currentPlanDays: r1(p.best.days),
    daysSooner: r1(daysSaved(p.best, r)),
    sites: r.sites.map((s) => ({ name: s.name, finishedOnDay: s.finishAt === null ? null : dayOf(s.finishAt), craneWaitingHours: Math.round(s.waitedHours) })),
    note: 'Tried with the current plan\'s call-off settings; applying it plans again and may find a slightly better plan.',
  };
}

/** Pieces of the plan matching a filter, with when each is cast, delivered and installed. */
export function findPieces(p: Planned, f: { site?: string; mark?: string; type?: string; limit?: number }) {
  const out: object[] = [];
  let total = 0;
  const limit = Math.max(1, Math.min(60, f.limit ?? 25));
  for (const s of p.best.sites) {
    const def = sites().find((d) => d.id === s.id)!;
    if (f.site && !s.name.toLowerCase().includes(f.site.toLowerCase()) && s.id !== f.site) continue;
    def.pieces.forEach((pc, i) => {
      if (f.mark && pc.mark.toLowerCase() !== f.mark.toLowerCase()) return;
      const kind = sitePieceLabel[pc.kind];
      if (f.type && !kind.toLowerCase().includes(f.type.toLowerCase())) return;
      total++;
      if (out.length >= limit) return;
      out.push({
        site: s.name,
        mark: pc.mark,
        type: kind,
        from: pc.source === 'factory' ? 'the plant' : pc.source === 'supplier' ? 'the steel supplier' : 'cast on site',
        weightT: r1(pc.weightT),
        mold: s.mold[i],
        cast: when(s.castAt[i] ?? null),
        delivered: when(s.deliveredAt[i] ?? null),
        installed: when(s.installedAt[i] ?? null),
      });
    });
  }
  return { matching: total, shown: out.length, pieces: out };
}

/** What happens on one day of the plan. */
export function daySchedule(p: Planned, day: number) {
  const inDay = (t: number | null | undefined) => t != null && dayOf(t) === day;
  const per = p.best.sites.map((s) => {
    const def = sites().find((d) => d.id === s.id)!;
    const list = (arr: readonly (number | null)[], plantOnly = false) =>
      def.pieces.flatMap((pc, i) => (inDay(arr[i]) && (!plantOnly || pc.source === 'factory') ? [`${pc.mark} (${sitePieceLabel[pc.kind]})`] : []));
    const cast = list(s.castAt, true);
    const delivered = list(s.deliveredAt, true);
    const installed = list(s.installedAt);
    return { site: s.name, cast: cast.length, delivered: delivered.length, installed: installed.length, examples: { cast: cast.slice(0, 8), installed: installed.slice(0, 8) } };
  });
  const last = p.best.doneAt === null ? null : dayOf(p.best.doneAt);
  return { day, planLastDay: last, sites: per };
}

/** Suggestions the plan screen tries (ids the agent can pass to what_if / apply_changes). */
export const suggestionIds = () => CHANGES.map((c) => ({ id: c.id, label: c.label }));
