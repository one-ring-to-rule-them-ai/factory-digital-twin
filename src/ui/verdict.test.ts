import { describe, expect, it } from 'vitest';
import type { ScenarioResult } from '@/types/factory';
import { baselineScenario, samplePlant } from '@/data/samplePlant';
import { compareResults, describeChanges } from './verdict';

function result(patch: Partial<ScenarioResult>): ScenarioResult {
  return {
    scenarioId: 'x',
    scenarioName: 'x',
    scenario: baselineScenario,
    days: 5,
    seed: 1,
    finishedPerDay: [],
    piecesFinished: 0,
    piecesDelivered: 0,
    throughputPerDay: 18,
    onTimePct: 80,
    avgLeadTimeHours: 40,
    avgWip: 50,
    stationUtilization: {},
    bottleneckShare: {},
    bottleneckStationId: 'curing',
    moldUtilization: 0.95,
    craneUtilization: 0.3,
    truckTrips: 10,
    runtimeMs: 1,
    ...patch,
  };
}

describe('compareResults', () => {
  it('reports output gain and a moved bottleneck', () => {
    const steam = { ...baselineScenario, steamCuring: true };
    const c = compareResults(
      samplePlant,
      result({}),
      result({ throughputPerDay: 21.24, bottleneckStationId: 'demolding', scenario: steam }),
    );
    expect(Math.round(c.outputChangePct)).toBe(18);
    expect(c.verdict).toBe('+18% output (3.2 more pieces/day); the bottleneck moves from Molds (curing) to Demolding crane.');
    expect(c.changes).toEqual(['steam curing on']);
  });

  it('says when nothing changes', () => {
    const c = compareResults(samplePlant, result({}), result({ throughputPerDay: 18.1 }));
    expect(c.verdict).toMatch(/^No real change in output/);
    expect(c.verdict).toMatch(/Molds \(curing\) is still the bottleneck/);
  });
});

describe('describeChanges', () => {
  it('lists mold, crew and shift changes', () => {
    const next = {
      ...baselineScenario,
      molds: { ...baselineScenario.molds, tiltingTable: baselineScenario.molds.tiltingTable + 4 },
      crews: { ...baselineScenario.crews, demolding: 2 },
      shiftsPerDay: 3 as const,
    };
    expect(describeChanges(samplePlant, baselineScenario, next)).toEqual([
      '+4 tilting tables',
      '+1 demolding crew',
      '3 shifts a day',
    ]);
  });
});
