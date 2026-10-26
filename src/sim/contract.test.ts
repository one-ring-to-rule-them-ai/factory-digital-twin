/** Contract tests: any sim implementation must pass these. */
import { describe, expect, it } from 'vitest';
import { createSim, runScenario } from '@/sim';
import { baselineScenario, samplePlant } from '@/data/samplePlant';

describe('sim contract', () => {
  it('is deterministic for a seed', () => {
    const a = createSim(samplePlant, baselineScenario, 7);
    const b = createSim(samplePlant, baselineScenario, 7);
    a.step(600);
    b.step(600);
    expect(a.snapshot()).toEqual(b.snapshot());
  });

  it('produces a populated snapshot covering every station and resource', () => {
    const sim = createSim(samplePlant, baselineScenario, 1);
    sim.step(240);
    const s = sim.snapshot();
    expect(s.pieces.length).toBeGreaterThan(10);
    for (const st of samplePlant.stations) expect(s.stations[st.id]).toBeDefined();
    for (const c of samplePlant.cranes) expect(s.cranes[c.id]).toBeDefined();
    expect(Object.keys(s.molds).length).toBeGreaterThan(0);
    expect(Object.keys(s.trucks).length).toBe(baselineScenario.trucks);
    expect(s.kpis.targetPerDay).toBe(baselineScenario.demandPerDay);
    for (const p of s.pieces) {
      expect(Number.isFinite(p.pos.x) && Number.isFinite(p.pos.z)).toBe(true);
    }
  });

  it('snapshots are not mutated by later steps', () => {
    const sim = createSim(samplePlant, baselineScenario, 1);
    const s1 = sim.snapshot();
    const json = JSON.stringify(s1);
    sim.step(120);
    expect(JSON.stringify(s1)).toBe(json);
  });

  it('runs a scenario headless and delivers pieces', () => {
    const r = runScenario(samplePlant, baselineScenario, 5, 3);
    expect(r.finishedPerDay).toHaveLength(5);
    expect(r.piecesFinished).toBeGreaterThan(0);
    expect(r.piecesDelivered).toBeGreaterThan(0);
    expect(r.bottleneckStationId).not.toBeNull();
  });

  it('steam curing does not reduce output', () => {
    const base = runScenario(samplePlant, baselineScenario, 5, 3);
    const steam = runScenario(samplePlant, { ...baselineScenario, steamCuring: true }, 5, 3);
    expect(steam.piecesFinished).toBeGreaterThanOrEqual(base.piecesFinished);
  });
});
