/** Builds the public, immutable SimSnapshot from the engine's runtime state. */
import type {
  AlertLevel,
  BatchingState,
  CraneState,
  CrewState,
  MoldPhase,
  MoldState,
  MoldStatus,
  Piece,
  RebarDeliveryState,
  SimSnapshot,
  StationState,
  StationStatus,
  TruckState,
  TruckStatus,
} from '@/types/factory';
import { dayOf, minuteOfDay } from '@/lib/time';
import { craneTask } from './cranes';
import type { PrecastSim } from './engine';
import { dist2 } from './geometry';
import { C, type StationRt, type TruckPhase, type TruckRt } from './model';
import { mean, round1 } from './stats';

const MOLD_STATUS: Record<MoldPhase, MoldStatus> = {
  empty: 'free',
  returning: 'free',
  cleaning: 'prep',
  prepared: 'prep',
  rebar: 'inUse',
  casting: 'inUse',
  curing: 'curing',
  ready: 'inUse',
  demolding: 'inUse',
};

const TRUCK_STATUS: Record<TruckPhase, TruckStatus> = {
  parked: 'parked',
  toBay: 'loading',
  atBay: 'loading',
  toExit: 'enRoute',
  away: 'enRoute',
  atSite: 'atSite',
  back: 'returning',
  toPark: 'returning',
};

function stationStatus(sim: PrecastSim, st: StationRt, on: boolean): { status: StationStatus; note?: string } {
  if (st.failure && st.failure.downUntil > 0) return { status: 'down', note: 'Broken down, being repaired' };
  if (st.manual && !on) return { status: 'offShift', note: 'Outside working hours' };
  const working = st.active.some((j) => j.progressed || j.phase === 'arrive');
  const craneWait = st.active.find((j) => j.phase === 'crane');
  const concreteWait = st.active.some((j) => j.phase === 'work' && !j.progressed && j.batches > j.batchesIn);
  const readyQueue = st.queue.filter((p) => p.readyAt <= sim.t).length;

  if (st.kind === 'intoMold' && readyQueue > 0 && st.active.length < st.slots) {
    return { status: working ? 'working' : 'starved', note: 'Waiting for a free mold' };
  }
  if (st.kind === 'receiving' && sim.delivery?.phase === 'unloading') {
    return { status: 'working', note: 'Unloading a rebar delivery' };
  }
  if (working) {
    if (concreteWait) return { status: 'working', note: 'Waiting for concrete' };
    if (craneWait) return { status: 'working', note: 'Waiting for crane' };
    return { status: 'working' };
  }
  if (craneWait) {
    const c = sim.cranes.find((x) => x.cur?.pieceId === craneWait.pr.p.id || x.queue.some((r) => r.pieceId === craneWait.pr.p.id));
    return { status: 'blocked', note: `Waiting for crane${c ? ` ${c.def.name.split(' ')[0]}` : ''}` };
  }
  if (concreteWait) return { status: 'starved', note: 'Waiting for concrete' };
  if (st.kind === 'curing' && st.active.length > 0) return { status: 'working' };
  if (st.kind === 'stacking' && st.active.some((j) => j.pr.p.status === 'rework')) return { status: 'working', note: 'Patching a defect' };
  return { status: 'idle' };
}

function queueAlert(sim: PrecastSim, st: StationRt): AlertLevel {
  if (st.kind === 'curing') return 'ok';
  let q = 0;
  let oldest = 0;
  for (const p of st.queue) {
    if (p.readyAt > sim.t) continue;
    q += 1;
    oldest = Math.max(oldest, p.waitOwn + p.waitInput);
  }
  const slots = Math.max(1, st.slots);
  if (q >= Math.max(6, 3 * slots) || oldest >= 240) return 'critical';
  if (q >= Math.max(3, Math.ceil(1.5 * slots)) || oldest >= 90) return 'warn';
  return 'ok';
}

function truckState(sim: PrecastSim, tr: TruckRt): TruckState {
  const status = TRUCK_STATUS[tr.phase];
  const onSite = !(tr.phase === 'away' || tr.phase === 'atSite' || tr.phase === 'back');
  let progress = 0;
  let eta: number | undefined;
  if (tr.phase === 'atBay' || tr.phase === 'toBay') progress = Math.min(1, tr.loadT / tr.def.capacityT);
  else if (!onSite) {
    progress = Math.min(1, Math.max(0, (sim.t - tr.legStart) / Math.max(1e-6, tr.legEnd - tr.legStart)));
    eta = tr.legEnd;
  }
  if (onSite && tr.path.length > 0) {
    let d = 0;
    let at = tr.pos;
    for (const p of tr.path) {
      d += dist2(at, p);
      at = p;
    }
    eta = sim.t + d / C.truckSpeed;
  }
  return {
    id: tr.def.id,
    status,
    pos: { ...tr.pos },
    heading: tr.heading,
    projectId: tr.projectId,
    pieceIds: tr.pieces.map((p) => p.p.id),
    loadT: round1(tr.loadT),
    eta,
    progress,
    tripsToday: tr.tripsToday,
    onSite,
  };
}

export function buildSnapshot(sim: PrecastSim): SimSnapshot {
  const f = sim.factory;
  const t = sim.t;
  const on = sim.shiftOn();

  const pieces: Piece[] = [];
  for (const pr of sim.pieces.values()) {
    const away = pr.deliveredAt !== undefined || (pr.truck !== undefined && !truckOnSite(pr.truck));
    const late = pr.deliveredAt !== undefined ? pr.p.late : t > pr.p.dueAt;
    pieces.push({
      ...pr.p,
      late,
      pos: sim.piecePos(pr),
      // Cages are built across the assembly benches (along z), and their bars wait that way too.
      rotY: pr.p.stage === 'cage' ? Math.PI / 2 : pr.truck ? pr.truck.heading : 0,
      history: pr.p.history.map((h) => ({ ...h })),
      hidden: away,
    });
  }

  const stations: Record<string, StationState> = {};
  for (const st of sim.stationList) {
    const { status, note } = stationStatus(sim, st, on);
    stations[st.def.id] = {
      id: st.def.id,
      status,
      queue: st.queue.map((p) => p.p.id),
      active: st.active.map((j) => j.pr.p.id),
      slots: st.slots,
      utilization: st.util,
      avgWaitMin: st.waits.mean,
      processedToday: st.processedToday,
      defectsToday: st.defectsToday,
      queueAlert: queueAlert(sim, st),
      downForMin: st.failure && st.failure.downUntil > 0 ? st.failure.downUntil - t : undefined,
      note,
    };
  }

  const cranes: Record<string, CraneState> = {};
  for (const c of sim.cranes) {
    const task = craneTask(c);
    const r = c.cur;
    cranes[c.def.id] = {
      id: c.def.id,
      status: c.status,
      x: c.x,
      z: c.z,
      hookY: c.hookY,
      task,
      carryingPieceId: r && r.attached && !r.released && r.cargo !== 'bucket' ? r.pieceId : undefined,
      utilization: c.util,
      liftsToday: c.liftsToday,
      queueLength: c.queue.length,
      enabled: c.enabled,
      downForMin: c.failure && c.failure.downUntil > 0 ? c.failure.downUntil - t : undefined,
      runway: { xMin: c.runway.xMin, xMax: c.runway.xMax, zMin: c.runway.zMin, zMax: c.runway.zMax },
    };
  }

  const molds: Record<string, MoldState> = {};
  for (const m of sim.molds) {
    const pos = sim.moldPos(m);
    const pr = m.piece;
    const job = pr?.job;
    let phaseProgress: number | undefined;
    if (m.phase === 'curing' && job) phaseProgress = Math.min(1, job.done / job.work);
    else if ((m.phase === 'cleaning' || m.phase === 'casting' || m.phase === 'demolding') && job) phaseProgress = Math.min(1, job.done / job.work);
    else if (m.phase === 'ready') phaseProgress = 1;
    molds[m.def.id] = {
      id: m.def.id,
      kind: m.def.kind,
      status: m.broken && m.phase === 'empty' ? 'down' : MOLD_STATUS[m.phase],
      pieceId: pr?.p.id,
      stationId: m.stationId,
      pos: { x: pos.x, z: pos.z },
      cyclesToday: m.cyclesToday,
      utilization: m.util,
      phase: m.phase,
      phaseProgress,
      y: pos.y,
      rotY: 0,
      readyAt: m.phase === 'curing' && job ? t + (job.work - job.done) : undefined,
    };
  }

  const crews: Record<string, CrewState> = {};
  for (const st of sim.stationList) {
    if (!st.manual) continue;
    // At receiving, one free crew is unloading the rebar truck.
    let unloading = st.kind === 'receiving' && sim.delivery?.phase === 'unloading';
    for (let i = 0; i < st.crews; i++) {
      const id = `crew-${st.def.id}-${i + 1}`;
      const job = st.active.find((j) => j.crew === i);
      const unloads = !job && unloading && i < st.slots;
      if (unloads) unloading = false;
      crews[id] = {
        id,
        stationId: st.def.id,
        busy: !!job || unloads,
        pieceId: job?.pr.p.id,
        onShift: on,
        utilization: i < st.slots ? st.util : 0,
      };
    }
  }

  const trucks: Record<string, TruckState> = {};
  for (const tr of sim.trucks) trucks[tr.def.id] = truckState(sim, tr);

  const b = sim.batching;
  const batching: BatchingState = {
    id: f.batchingPlant.id,
    status: b.status,
    forStationId: b.cur ? sim.st.pouring.def.id : undefined,
    forPieceId: b.cur?.job.pr.p.id,
    progress: b.status === 'mixing' ? Math.min(1, Math.max(0, 1 - b.mixLeft / b.mixTotal)) : b.status === 'delivering' ? 1 : 0,
    batchesToday: b.batchesToday,
    m3Today: round1(b.m3Today),
    utilization: b.util,
  };

  const enabledCranes = sim.cranes.filter((c) => c.enabled);
  const onTime = sim.onTimeIn(t - C.onTimeWindowMin, t);
  const snap: SimSnapshot = {
    t,
    day: dayOf(t),
    minuteOfDay: minuteOfDay(t),
    shiftActive: on,
    pieces,
    stations,
    cranes,
    molds,
    crews,
    trucks,
    batching,
    kpis: {
      finishedToday: sim.finishedToday,
      deliveredToday: sim.deliveredToday,
      targetPerDay: sim.scenario.demandPerDay,
      onTimePct: onTime.due ? (100 * onTime.ok) / onTime.due : 0,
      onTimeDue: onTime.due,
      onTimeWindowDays: C.onTimeWindowMin / 1440,
      factoryTimeHours: sim.factoryRecent.mean,
      bookedToday: sim.bookedToday,
      turnedAwayToday: sim.turnedAwayToday,
      truckLoadShare: sim.truckLoads.mean,
      wip: sim.wip(),
      inYard: sim.yardStock.length,
      avgLeadTimeHours: sim.leadRecent.mean,
      moldUtilization: mean(sim.molds.map((m) => m.util)),
      craneUtilization: mean(enabledCranes.map((c) => c.util)),
      latePieces: sim.countLate(),
      concreteM3Today: round1(b.m3Today),
      backlog: sim.backlog.length,
      finishedYesterday: sim.finishedYesterday,
    },
    bottleneck: sim.bottleneck ? { ...sim.bottleneck } : null,
    events: sim.events.map((e) => ({ ...e, ref: e.ref ? { ...e.ref } : undefined })),
    yard: sim.yardStock.map((p) => p.p.id),
    rebarDelivery: deliveryState(sim),
  };
  if (sim.sites.length) {
    const trucks = sim.trucks.map((tr) => ({
      id: tr.def.id,
      name: tr.def.name,
      atSite: tr.phase === 'atSite',
      projectId: tr.projectId,
      pieces: tr.pieces.length,
      progress: tr.legEnd > tr.legStart ? Math.min(1, Math.max(0, (t - tr.legStart) / (tr.legEnd - tr.legStart))) : 0,
    }));
    snap.sites = Object.fromEntries(sim.sites.map((site) => [site.id, site.snapshot(t, trucks)]));
  }
  return snap;
}

function deliveryState(sim: PrecastSim): RebarDeliveryState | undefined {
  const d = sim.delivery;
  if (!d) return undefined;
  let progress = 0;
  if (d.phase === 'unloading') progress = 1 - Math.max(0, d.left) / Math.max(1e-6, d.total);
  else if (d.phase !== 'waiting') progress = Math.min(1, Math.max(0, (sim.t - d.from) / Math.max(1e-6, d.to - d.from)));
  return { phase: d.phase, progress, tonnes: d.tonnes };
}

function truckOnSite(tr: TruckRt): boolean {
  return !(tr.phase === 'away' || tr.phase === 'atSite' || tr.phase === 'back');
}
