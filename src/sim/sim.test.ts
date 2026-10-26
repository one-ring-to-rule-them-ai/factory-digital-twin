/** Behaviour tests for the precast plant simulation. */
import { describe, expect, it } from 'vitest';
import { PrecastSim, createSim, runScenario } from '@/sim';
import { baselineScenario, samplePlant } from '@/data/samplePlant';
import type { Piece, Scenario, ScenarioResult } from '@/types/factory';
import { STAGE_ORDER } from '@/types/factory';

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
      if (['pouring', 'curing'].includes(p.stage)) {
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
    for (const id of s.yard ?? []) inStations.add(id);
    for (const tr of Object.values(s.trucks)) for (const id of tr.pieceIds) inStations.add(id);
    for (const p of s.pieces) {
      if (p.stage === 'delivered') continue;
      expect(inStations.has(p.id)).toBe(true);
    }
    expect(s.kpis.wip).toBe(s.pieces.filter((p) => p.stage !== 'delivered').length);
    expect(s.kpis.inYard).toBe(s.yard?.length);
  });
});

describe('process steps', () => {
  it('has exactly the seven steps of the real process, in order', () => {
    expect(samplePlant.stations.map((s) => [s.step, s.name])).toEqual([
      [1, 'Receiving & sorting'],
      [2, 'Cutting & bending'],
      [3, 'Cage assembly'],
      [4, 'Into mold'],
      [5, 'Pouring'],
      [6, 'Curing'],
      [7, 'Out & stacking'],
    ]);
    expect(samplePlant.stations.map((s) => s.kind)).toEqual([...STAGE_ORDER]);
  });

  it('walks a piece through every step, then the yard and a truck', () => {
    const sim = new PrecastSim(samplePlant, baselineScenario, 6, { warmupMinutes: 0 });
    let done: Piece | undefined;
    for (let h = 0; h < 8 * 24 && !done; h++) {
      sim.step(30);
      done = sim.snapshot().pieces.find((p) => p.stage === 'delivered' && p.history.some((r) => r.stage === 'receiving'));
    }
    expect(done).toBeDefined();
    const route = done!.history.map((h) => h.stage).filter((st, i, a) => a.indexOf(st) === i);
    expect(route).toEqual(['planned', ...STAGE_ORDER, 'stacked', 'shipping', 'delivered']);
  });

  it('rebar trucks arrive and take a receiving crew while unloading', () => {
    const sim = new PrecastSim(samplePlant, baselineScenario, 3, { warmupMinutes: 0 });
    let unloading = 0;
    for (let i = 0; i < 2 * 1440; i++) {
      sim.step(1);
      if (sim.delivery?.phase === 'unloading') {
        unloading += 1;
        expect(sim.slotsFor(sim.st.receiving)).toBe(sim.st.receiving.slots - 1);
      }
    }
    // Two deliveries a day on two shifts, ~40 min each.
    expect(unloading).toBeGreaterThan(100);
    expect(unloading).toBeLessThan(260);
  });
});

describe('model behaviour', () => {
  it('pauses manual work off shift while curing continues', () => {
    const sim = new PrecastSim(samplePlant, baselineScenario, 2, { warmupMinutes: 2 * 1440 + 60 }); // Day 3 01:00
    const s1 = sim.snapshot();
    expect(s1.shiftActive).toBe(false);
    sim.step(120);
    const s2 = sim.snapshot();
    for (const id of ['receiving', 'cutting', 'cage', 'intoMold', 'pouring', 'stacking']) {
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

  it('patches a few pieces found with a defect at demolding', () => {
    const sim = new PrecastSim(samplePlant, baselineScenario, 8, { warmupMinutes: 0 });
    sim.step(6 * 1440);
    // ~4 % of ~150 pieces
    expect(sim.reworkTotal).toBeGreaterThan(0);
    expect(sim.reworkTotal).toBeLessThan(20);
  });
});

describe('calibration and what-ifs', () => {
  const base = avgRun(baselineScenario);

  it('baseline is a plausible mid-size plant limited by its tilting tables', () => {
    expect(base.tp).toBeGreaterThan(22);
    expect(base.tp).toBeLessThan(34);
    for (const r of base.runs) {
      expect(r.bottleneckCause).toBe('molds');
      expect(r.bottleneckResourceId).toBe('tiltingTable');
      expect(r.bottleneckName).toBe('Tilting tables');
      expect(r.bottleneckReason).toMatch(/Tilting tables \(wall panels\) busy \d+%/);
      expect(r.moldUtilization).toBeGreaterThan(0.65);
      // The planner books to capacity: on-time stays high and some orders are turned away.
      expect(r.onTimePct).toBeGreaterThan(85);
      expect(r.piecesTurnedAway).toBeGreaterThan(0);
    }
  });

  it('measures on-time over every piece that came due, made or not', () => {
    const none = runScenario(samplePlant, { ...baselineScenario, molds: { ...baselineScenario.molds, tiltingTable: 0 } }, DAYS, 1);
    expect(none.bottleneckName).toBe('Tilting tables');
    expect(none.bottleneckReason).toMatch(/No tilting tables/);
    // Nothing on time by default: a run with nothing due reports no on-time figure, not 100 %.
    const idle = runScenario(samplePlant, { ...baselineScenario, demandPerDay: 0 }, 2, 1);
    expect(idle.piecesFinished).toBe(0);
    expect(idle.onTimePct).toBe(0);
    expect(idle.bottleneckStationId).toBeNull();
  });

  it('loads trucks with full loads rather than single pieces', () => {
    for (const r of base.runs) expect(r.truckLoadShare).toBeGreaterThan(0.55);
  });

  it('lead time runs from the order, so it is longer than the time on the floor', () => {
    for (const r of base.runs) expect(r.avgLeadTimeHours).toBeGreaterThan(r.factoryTimeHours!);
  });

  it('steam curing and more molds raise output when molds are the bottleneck', () => {
    const steam = avgRun({ ...baselineScenario, steamCuring: true });
    const molds = avgRun({ ...baselineScenario, molds: { ...baselineScenario.molds, tiltingTable: baselineScenario.molds.tiltingTable + 4 } });
    expect(steam.tp).toBeGreaterThan(base.tp * 1.04);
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
    expect(twoCranes.tp).toBeGreaterThan(oneCrane.tp * 1.03);
    const sim = new PrecastSim(samplePlant, { ...baselineScenario, hallCranes: 1, steamCuring: true }, 1);
    sim.step(2 * 1440);
    expect(sim.bottleneck?.cause).toBe('crane');
  });

  it('adding crews to a non-bottleneck step does not add output', () => {
    const more = avgRun({ ...baselineScenario, crews: { ...baselineScenario.crews, stacking: 3, cage: 3, receiving: 2 } });
    expect(Math.abs(more.tp - base.tp)).toBeLessThan(base.tp * 0.06);
  });

  it('each rebar step has its own crews, so any of them can become the bottleneck', () => {
    const cutting = avgRun({ ...baselineScenario, crews: { ...baselineScenario.crews, cutting: 1 } });
    for (const r of cutting.runs) expect(r.bottleneckName).toBe('Cutting crew');
    const cage = avgRun({ ...baselineScenario, crews: { ...baselineScenario.crews, cage: 1 } });
    for (const r of cage.runs) expect(r.bottleneckName).toBe('Cage crew');
    expect(cage.tp).toBeLessThan(base.tp * 0.97);
  });

  it('fewer trucks never deliver more, and one truck becomes the bottleneck', () => {
    const few = avgRun({ ...baselineScenario, trucks: 1 });
    const delivered = (x: { runs: ScenarioResult[] }) => x.runs.reduce((a, r) => a + r.piecesDelivered, 0);
    expect(delivered(few)).toBeLessThan(delivered(base));
    expect(few.runs.filter((r) => r.bottleneckCause === 'trucks').length).toBeGreaterThanOrEqual(2);
  });

  it('never leaves a pour or a load on the hook overnight', () => {
    const sim = new PrecastSim(samplePlant, baselineScenario, 3, { warmupMinutes: 0 });
    for (let d = 0; d < 5; d++) {
      // Step to 22:30 (half an hour after the second shift ends).
      sim.step((d === 0 ? 22.5 * 60 : 1440) - (d === 0 ? 0 : 0));
      const s = sim.snapshot();
      expect(s.shiftActive).toBe(false);
      for (const c of Object.values(s.cranes)) expect(c.carryingPieceId).toBeUndefined();
      expect(s.batching.status === 'mixing' || s.batching.status === 'delivering').toBe(false);
      const casting = s.stations.pouring!;
      for (const id of casting.active) {
        const p = s.pieces.find((x) => x.id === id)!;
        // A pour still on the table off shift has not started yet (no concrete in it).
        expect(p.progress).toBe(0);
      }
    }
  });

  it('keeps the curing rack at its physical size', () => {
    const many = { ...baselineScenario, molds: { tiltingTable: 14, slabBed: 12, beamMold: 6, columnMold: 6, stairMold: 4 } };
    const sim = new PrecastSim(samplePlant, many, 2);
    const cap = samplePlant.stations.find((s) => s.id === 'curing')!.capacity;
    for (let i = 0; i < 48; i++) {
      sim.step(60);
      expect(sim.snapshot().stations.curing!.active.length).toBeLessThanOrEqual(cap);
    }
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
