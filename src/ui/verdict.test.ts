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
    bottleneckCause: 'molds',
    bottleneckResourceId: 'tiltingTable',
    bottleneckName: 'Tilting tables',
    piecesDue: 90,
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
      result({
        throughputPerDay: 21.24,
        bottleneckStationId: 'stacking',
        bottleneckCause: 'station',
        bottleneckName: 'Stacking crew',
        scenario: steam,
      }),
    );
    expect(Math.round(c.outputChangePct)).toBe(18);
    expect(c.verdict).toBe('+18% output (3.2 more pieces/day); the bottleneck moves from Tilting tables to Stacking crew.');
    expect(c.changes).toEqual(['steam curing on']);
  });

  it('says when nothing changes', () => {
    const c = compareResults(samplePlant, result({}), result({ throughputPerDay: 18.4 }));
    expect(c.verdict).toMatch(/^No real change in output/);
    expect(c.verdict).toMatch(/Tilting tables is still the bottleneck/);
  });

  it('leads with deliveries when they drop while output holds', () => {
    const one = { ...baselineScenario, trucks: 1 };
    const c = compareResults(
      samplePlant,
      result({ deliveredPerDay: 24 }),
      result({ throughputPerDay: 18.5, deliveredPerDay: 16, scenario: one, bottleneckName: 'Trucks', bottleneckCause: 'trucks', onTimePct: 40 }),
    );
    expect(c.verdict).toMatch(/^−33% deliveries \(24.0 → 16.0 pieces\/day\) while output is about the same/);
    expect(c.verdict).toMatch(/moves from Tilting tables to Trucks; on-time delivery down 40 pts\.$/);
    expect(c.changes).toEqual(['1 truck']);
  });

  it('says nothing gets made and skips on-time when output is zero', () => {
    const c = compareResults(
      samplePlant,
      result({}),
      result({ throughputPerDay: 0, onTimePct: 0, bottleneckReason: 'No tilting tables — wall panels cannot be made' }),
    );
    expect(c.verdict).toBe('Nothing gets made: No tilting tables — wall panels cannot be made.');
  });
});

describe('describeChanges', () => {
  it('reports the values the sim really uses', () => {
    const next = {
      ...baselineScenario,
      hallCranes: 0,
      crews: { ...baselineScenario.crews, pouring: 9 },
      trucks: 1,
      molds: { ...baselineScenario.molds, stairMold: 0 },
    };
    // 0 hall cranes still runs 1; pouring has 2 places, so 9 crews are 2 (no change).
    expect(describeChanges(samplePlant, baselineScenario, next)).toEqual(['no stair molds', '1 hall crane', '1 truck']);
  });

  it('lists mold, crew and shift changes', () => {
    const next = {
      ...baselineScenario,
      molds: { ...baselineScenario.molds, tiltingTable: baselineScenario.molds.tiltingTable + 4 },
      crews: { ...baselineScenario.crews, stacking: 3, receiving: 2, cage: 3 },
      shiftsPerDay: 3 as const,
    };
    expect(describeChanges(samplePlant, baselineScenario, next)).toEqual([
      '+4 tilting tables',
      '+1 receiving crew',
      '+1 cage crew',
      '+1 stacking crew',
      '3 shifts a day',
    ]);
  });
});
