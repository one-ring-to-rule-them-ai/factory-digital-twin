/** Headless runs for the what-if comparison. */
import type { BottleneckCause, FactoryDef, RunScenario, Scenario, ScenarioResult } from '@/types/factory';
import { MIN_PER_DAY } from '@/lib/time';
import { bottleneckTitle } from './bottleneck';
import { PrecastSim } from './engine';

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/** Days simulated before measuring, so the plant starts full rather than empty. */
export const WARMUP_DAYS = 2;

const parseKey = (key: string) => {
  const [stationId = '', cause = '', resourceId = ''] = key.split('|');
  return { stationId, cause: (cause || undefined) as BottleneckCause | undefined, resourceId: resourceId || undefined };
};

export const runScenario: RunScenario = (factory: FactoryDef, scenario: Scenario, days: number, seed = 1): ScenarioResult => {
  const t0 = now();
  const sim = new PrecastSim(factory, scenario, seed, { warmupMinutes: WARMUP_DAYS * MIN_PER_DAY });
  const from = sim.t;
  sim.recording = true;
  sim.step(Math.max(0, days) * MIN_PER_DAY);
  sim.logOverdue();
  const s = sim.stats;

  const perDay = s.finishedPerDay.slice(0, days);
  while (perDay.length < days) perDay.push(sim.finishedToday);
  const finished = perDay.reduce((a, b) => a + b, 0);
  const shiftMin = Math.max(1e-9, s.shiftMinutes);
  const stationUtilization = Object.fromEntries(
    factory.stations.map((st) => [st.id, (s.stationBusy[st.id] ?? 0) / shiftMin]),
  );
  const samples = Math.max(1, s.bnSamples);
  const bottleneckShare = Object.fromEntries(Object.entries(s.bnCount).map(([k, v]) => [k, v / samples]));
  // The most frequent bottleneck keeps its cause and resource ("Demolding crew", not just "Demolding").
  const topKey = Object.entries(s.bnKeyCount).sort((a, b) => b[1] - a[1])[0]?.[0];
  const top = topKey ? parseKey(topKey) : null;
  // On-time delivery over every piece that came due in the run, made or not.
  const onTime = sim.onTimeIn(from, sim.t);

  return {
    scenarioId: scenario.id,
    scenarioName: scenario.name,
    scenario,
    days,
    seed,
    finishedPerDay: perDay,
    piecesFinished: finished,
    piecesDelivered: s.delivered,
    throughputPerDay: days > 0 ? finished / days : 0,
    onTimePct: onTime.due ? (100 * onTime.ok) / onTime.due : 0,
    avgLeadTimeHours: s.delivered ? s.leadSumH / s.delivered : 0,
    avgWip: s.minutes ? s.wipSum / s.minutes : 0,
    stationUtilization,
    bottleneckShare,
    bottleneckStationId: top?.stationId ?? null,
    moldUtilization: s.moldBusy / shiftMin,
    craneUtilization: s.craneBusy / shiftMin,
    truckTrips: s.truckTrips,
    runtimeMs: now() - t0,
    bottleneckReason: topKey ? s.bnReason[topKey] : undefined,
    backlogEnd: sim.backlog.length,
    bottleneckCause: top?.cause,
    bottleneckResourceId: top?.resourceId,
    bottleneckName: top ? bottleneckTitle(factory, top) : 'None',
    piecesDue: onTime.due,
    deliveredPerDay: days > 0 ? s.delivered / days : 0,
    piecesTurnedAway: s.turnedAway,
    truckLoadShare: s.truckTrips ? s.truckLoadSum / s.truckTrips : 0,
    factoryTimeHours: s.delivered ? s.factorySumH / s.delivered : 0,
    seeds: 1,
  };
};

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

/** Average of numeric maps (missing keys count as 0). */
function avgMap(maps: Record<string, number>[]): Record<string, number> {
  const keys = new Set(maps.flatMap((m) => Object.keys(m)));
  return Object.fromEntries([...keys].map((k) => [k, avg(maps.map((m) => m[k] ?? 0))]));
}

/**
 * Run a scenario on several seeds and average the results, so a what-if is not one lucky (or
 * unlucky) run. The bottleneck is the one that was most often the bottleneck across all runs.
 */
export function runScenarioAvg(factory: FactoryDef, scenario: Scenario, days: number, seeds: number[]): ScenarioResult {
  const runs = seeds.map((sd) => runScenario(factory, scenario, days, sd));
  return mergeResults(factory, runs);
}

export function mergeResults(factory: FactoryDef, runs: ScenarioResult[]): ScenarioResult {
  const first = runs[0]!;
  if (runs.length === 1) return first;
  const n = (f: (r: ScenarioResult) => number | undefined) => avg(runs.map((r) => f(r) ?? 0));
  const due = runs.reduce((a, r) => a + (r.piecesDue ?? 0), 0);
  const onTimeOk = runs.reduce((a, r) => a + ((r.onTimePct / 100) * (r.piecesDue ?? 0)), 0);
  const delivered = runs.reduce((a, r) => a + r.piecesDelivered, 0);
  // Most frequent bottleneck by key across the runs.
  const votes = new Map<string, { n: number; r: ScenarioResult }>();
  for (const r of runs) {
    const key = `${r.bottleneckStationId}|${r.bottleneckCause ?? ''}|${r.bottleneckResourceId ?? ''}`;
    const v = votes.get(key) ?? { n: 0, r };
    v.n += 1;
    votes.set(key, v);
  }
  const top = [...votes.values()].sort((a, b) => b.n - a.n)[0]!.r;
  const truckTrips = runs.reduce((a, r) => a + r.truckTrips, 0);
  return {
    ...first,
    seed: first.seed,
    seeds: runs.length,
    finishedPerDay: first.finishedPerDay.map((_, i) => avg(runs.map((r) => r.finishedPerDay[i] ?? 0))),
    piecesFinished: n((r) => r.piecesFinished),
    piecesDelivered: n((r) => r.piecesDelivered),
    throughputPerDay: n((r) => r.throughputPerDay),
    onTimePct: due ? (100 * onTimeOk) / due : 0,
    piecesDue: due / runs.length,
    avgLeadTimeHours: delivered ? runs.reduce((a, r) => a + r.avgLeadTimeHours * r.piecesDelivered, 0) / delivered : 0,
    factoryTimeHours: delivered ? runs.reduce((a, r) => a + (r.factoryTimeHours ?? 0) * r.piecesDelivered, 0) / delivered : 0,
    avgWip: n((r) => r.avgWip),
    stationUtilization: avgMap(runs.map((r) => r.stationUtilization)),
    bottleneckShare: avgMap(runs.map((r) => r.bottleneckShare)),
    bottleneckStationId: top.bottleneckStationId,
    bottleneckCause: top.bottleneckCause,
    bottleneckResourceId: top.bottleneckResourceId,
    bottleneckReason: top.bottleneckReason,
    bottleneckName: top.bottleneckName ?? bottleneckTitle(factory, null),
    moldUtilization: n((r) => r.moldUtilization),
    craneUtilization: n((r) => r.craneUtilization),
    truckTrips: truckTrips / runs.length,
    truckLoadShare: truckTrips ? runs.reduce((a, r) => a + (r.truckLoadShare ?? 0) * r.truckTrips, 0) / truckTrips : 0,
    deliveredPerDay: n((r) => r.deliveredPerDay),
    piecesTurnedAway: n((r) => r.piecesTurnedAway),
    backlogEnd: n((r) => r.backlogEnd),
    runtimeMs: runs.reduce((a, r) => a + r.runtimeMs, 0),
  };
}
