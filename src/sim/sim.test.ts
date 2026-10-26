/** Behaviour tests for the precast plant simulation. */
import { describe, expect, it } from 'vitest';
import { PrecastSim, createSim, runScenario } from '@/sim';
import { baselineScenario, samplePlant } from '@/data/samplePlant';
import type { Scenario, ScenarioResult } from '@/types/factory';

const SEEDS = [1, 2, 3];
const DAYS = 5;

/** Mean throughput over a few seeds, so what-if comparisons are not one lucky run. */
function avgRun(sc: Scenario): { tp: number; runs: ScenarioResult[] } {
  const runs = SEEDS.map((s) => runScenario(samplePlant, sc, DAYS, s));
  return { tp: runs.reduce((a, r) => a + r.throughputPerDay, 0) / runs.length, runs };
}

const strip = (r: ScenarioResult) => ({ ...r, runtimeMs: 0 });

describe('determinism', () => {
  it('same seed gives identical runs, a different seed a different run', () => {
    const a = runScenario(samplePlant, baselineScenario, 3, 11);
    const b = runScenario(samplePlant, baselineScenario, 3, 11);
    const c = runScenario(samplePlant, baselineScenario, 3, 12);
    expect(strip(a)).toEqual(strip(b));
    expect(strip(c)).not.toEqual(strip(a));
  });

  it('identical fractional stepping gives identical snapshots', () => {
    const a = createSim(samplePlant, baselineScenario, 5);
    const b = createSim(samplePlant, baselineScenario, 5);
    for (let i = 0; i < 500; i++) {
      a.step(0.37);
      b.step(0.37);
    }
    expect(a.snapshot()).toEqual(b.snapshot());
  });
});

describe('conservation', () => {
  it('never loses or duplicates a piece and keeps molds consistent', () => {
    const sim = new PrecastSim(samplePlant, { ...baselineScenario, steamCuring: true }, 9, { warmupMinutes: 0 });
    for (let h = 0; h < 6 * 24; h++) {
      sim.step(60);
      const a = sim.audit();
      expect(a.problems).toEqual([]);
      expect(a.backlog + a.live + a.delivered + a.purged).toBe(a.created);
    }
    const s = sim.snapshot();
    const ids = s.pieces.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    // Every piece in a mold stage has a mold, and that mold points back at it.
    for (const p of s.pieces) {
      if (['casting', 'curing'].includes(p.stage)) {
        expect(p.moldId).toBeDefined();
        expect(s.molds[p.moldId!]!.pieceId).toBe(p.id);
      }
    }
    expect(sim.deliveredTotal).toBeGreaterThan(50);
  });

  it('the snapshot accounts for every released piece', () => {
    const sim = new PrecastSim(samplePlant, baselineScenario, 4);
    sim.step(13 * 60);
    const s = sim.snapshot();
    const inStations = new Set<string>();
    for (const st of Object.values(s.stations)) for (const id of [...st.queue, ...st.active]) inStations.add(id);
    for (const tr of Object.values(s.trucks)) for (const id of tr.pieceIds) inStations.add(id);
    for (const p of s.pieces) {
      if (p.stage === 'delivered') continue;
      expect(inStations.has(p.id)).toBe(true);
    }
    expect(s.kpis.wip).toBe(s.pieces.filter((p) => p.stage !== 'delivered').length);
  });
});

describe('model behaviour', () => {
  it('pauses manual work off shift while curing continues', () => {
    const sim = new PrecastSim(samplePlant, baselineScenario, 2, { warmupMinutes: 2 * 1440 + 60 }); // Day 3 01:00
    const s1 = sim.snapshot();
    expect(s1.shiftActive).toBe(false);
    sim.step(120);
    const s2 = sim.snapshot();
    for (const id of ['rebar', 'moldPrep', 'placement', 'casting', 'demolding', 'finishing']) {
      expect(['offShift', 'down']).toContain(s2.stations[id]!.status);
    }
    const curing1 = s1.pieces.filter((p) => p.stage === 'curing' && p.status === 'inProcess');
    expect(curing1.length).toBeGreaterThan(0);
    const after = new Map(s2.pieces.map((p) => [p.id, p]));
    const progressed = curing1.filter((p) => {
      const q = after.get(p.id)!;
      return q.stage !== 'curing' || q.progress > p.progress;
    });
    expect(progressed.length).toBe(curing1.length);
  });

  it('gives the 3D scene positions and states it can animate', () => {
    const sim = createSim(samplePlant, baselineScenario, 42);
    let sawLift = false;
    let sawTruckAway = false;
    for (let i = 0; i < 300; i++) {
      sim.step(2);
      const s = sim.snapshot();
      for (const c of Object.values(s.cranes)) {
        const def = samplePlant.cranes.find((d) => d.id === c.id)!;
        expect(c.x).toBeGreaterThanOrEqual(Math.min(def.runway.xMin, c.runway!.xMin) - 1e-6);
        expect(c.x).toBeLessThanOrEqual(Math.max(def.runway.xMax, c.runway!.xMax) + 1e-6);
        if (c.carryingPieceId) {
          sawLift = true;
          const p = s.pieces.find((x) => x.id === c.carryingPieceId)!;
          expect(Math.hypot(p.pos.x - c.x, p.pos.z - c.z)).toBeLessThan(0.01);
        }
      }
      if (Object.values(s.trucks).some((t) => !t.onSite)) sawTruckAway = true;
      for (const m of Object.values(s.molds)) {
        expect(Number.isFinite(m.pos.x) && Number.isFinite(m.pos.z)).toBe(true);
        if (m.pieceId) expect(s.pieces.find((p) => p.id === m.pieceId)?.moldId).toBe(m.id);
      }
    }
    expect(sawLift).toBe(true);
    expect(sawTruckAway).toBe(true);
  });

  it('sends some pieces to rework at QC', () => {
    const sim = new PrecastSim(samplePlant, baselineScenario, 8, { warmupMinutes: 0 });
    sim.step(6 * 1440);
    // ~4 % of ~150 pieces
    expect(sim.reworkTotal).toBeGreaterThan(0);
    expect(sim.reworkTotal).toBeLessThan(20);
  });
});

describe('calibration and what-ifs', () => {
  const base = avgRun(baselineScenario);

  it('baseline is a plausible mid-size plant limited by molds / curing', () => {
    expect(base.tp).toBeGreaterThan(22);
    expect(base.tp).toBeLessThan(34);
    for (const r of base.runs) {
      expect(r.bottleneckStationId).toBe('curing');
      expect(r.bottleneckReason).toMatch(/Molds busy \d+%/);
      expect(r.moldUtilization).toBeGreaterThan(0.85);
    }
  });

  it('steam curing and more molds raise output when molds are the bottleneck', () => {
    const steam = avgRun({ ...baselineScenario, steamCuring: true });
    const molds = avgRun({ ...baselineScenario, molds: { ...baselineScenario.molds, tiltingTable: baselineScenario.molds.tiltingTable + 4 } });
    expect(steam.tp).toBeGreaterThan(base.tp * 1.1);
    expect(molds.tp).toBeGreaterThan(base.tp * 1.04);
  });

  it('more shifts raise output, fewer lower it', () => {
    const three = avgRun({ ...baselineScenario, shiftsPerDay: 3 });
    const one = avgRun({ ...baselineScenario, shiftsPerDay: 1 });
    expect(three.tp).toBeGreaterThan(base.tp * 1.1);
    expect(one.tp).toBeLessThan(base.tp * 0.85);
  });

  it('cranes matter: with one hall crane the crane is the bottleneck and a second crane helps', () => {
    const oneCrane = avgRun({ ...baselineScenario, hallCranes: 1, steamCuring: true });
    const twoCranes = avgRun({ ...baselineScenario, hallCranes: 2, steamCuring: true });
    expect(twoCranes.tp).toBeGreaterThan(oneCrane.tp * 1.1);
    const sim = new PrecastSim(samplePlant, { ...baselineScenario, hallCranes: 1, steamCuring: true }, 1);
    sim.step(2 * 1440);
    expect(sim.bottleneck?.cause).toBe('crane');
  });

  it('adding crews to a non-bottleneck step does not add output', () => {
    const more = avgRun({ ...baselineScenario, crews: { ...baselineScenario.crews, finishing: 3, rebar: 3 } });
    expect(Math.abs(more.tp - base.tp)).toBeLessThan(base.tp * 0.06);
  });

  it('fewer trucks never deliver more', () => {
    const few = avgRun({ ...baselineScenario, trucks: 1 });
    const delivered = (x: { runs: ScenarioResult[] }) => x.runs.reduce((a, r) => a + r.piecesDelivered, 0);
    expect(delivered(few)).toBeLessThan(delivered(base));
  });
});

describe('performance', () => {
  it('runs 5 sim days well under a second', () => {
    runScenario(samplePlant, baselineScenario, 1, 1); // warm the JIT
    const t0 = performance.now();
    const r = runScenario(samplePlant, { ...baselineScenario, steamCuring: true, shiftsPerDay: 3 }, 5, 1);
    const ms = performance.now() - t0;
    expect(ms).toBeLessThan(500);
    expect(r.runtimeMs).toBeLessThan(500);
  });

  it('a live frame (step + snapshot) is cheap', () => {
    const sim = createSim(samplePlant, baselineScenario, 1);
    const t0 = performance.now();
    for (let i = 0; i < 200; i++) {
      sim.step(1);
      sim.snapshot();
    }
    expect((performance.now() - t0) / 200).toBeLessThan(4);
  });
});
