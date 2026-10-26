/** Headless runs for the what-if comparison. */
import type { FactoryDef, RunScenario, Scenario, ScenarioResult } from '@/types/factory';
import { MIN_PER_DAY } from '@/lib/time';
import { PrecastSim } from './engine';

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/** Days simulated before measuring, so the plant starts full rather than empty. */
export const WARMUP_DAYS = 2;

export const runScenario: RunScenario = (factory: FactoryDef, scenario: Scenario, days: number, seed = 1): ScenarioResult => {
  const t0 = now();
  const sim = new PrecastSim(factory, scenario, seed, { warmupMinutes: WARMUP_DAYS * MIN_PER_DAY });
  sim.recording = true;
  sim.step(Math.max(0, days) * MIN_PER_DAY);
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
  const top = Object.entries(bottleneckShare).sort((a, b) => b[1] - a[1])[0];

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
    onTimePct: s.delivered ? (100 * s.onTime) / s.delivered : 100,
    avgLeadTimeHours: s.delivered ? s.leadSumH / s.delivered : 0,
    avgWip: s.minutes ? s.wipSum / s.minutes : 0,
    stationUtilization,
    bottleneckShare,
    bottleneckStationId: top ? top[0] : sim.bottleneck?.stationId ?? null,
    moldUtilization: s.moldBusy / shiftMin,
    craneUtilization: s.craneBusy / shiftMin,
    truckTrips: s.truckTrips,
    runtimeMs: now() - t0,
    bottleneckReason: top ? s.bnReason[top[0]] : sim.bottleneck?.reason,
    backlogEnd: sim.backlog.length,
  };
};
