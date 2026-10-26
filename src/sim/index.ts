/**
 * STUB simulation. Owned by agent A, who will replace the internals.
 *
 * It is deliberately simple (1-minute time steps, pieces teleport between stations) but
 * deterministic and plausible, so the 3D scene and UI can be built against real-looking
 * snapshots. The public API (`createSim`, `runScenario`) and the types in
 * src/types/factory.ts are the contract; keep them.
 */
import type {
  CraneState,
  CreateSim,
  FactoryDef,
  MoldDef,
  MoldKind,
  MoldState,
  Piece,
  PieceStage,
  RunScenario,
  Scenario,
  ScenarioResult,
  SelectionKind,
  Sim,
  SimEvent,
  SimSnapshot,
  StageKind,
  StationDef,
  StationState,
  TruckState,
  Vec2,
  EventLevel,
  Bottleneck,
} from '@/types/factory';
import { STAGE_ORDER, MOLD_KINDS } from '@/types/factory';
import { makeMolds } from '@/data/samplePlant';
import { createRng, type Rng } from '@/lib/rng';
import { MIN_PER_DAY, dayOf, isShiftActive, minuteOfDay } from '@/lib/time';

export interface SimOptions {
  /** Minutes simulated before the first snapshot so the plant is not empty. Default 2 days + 3 h. */
  warmupMinutes?: number;
}

interface Job {
  pieceId: string;
  remaining: number;
  total: number;
}

interface StationRt {
  def: StationDef;
  queue: string[];
  active: Job[];
  util: number;
  waitAvg: number;
  processedToday: number;
  defectsToday: number;
  downUntil: number;
  note?: string;
}

interface CraneRt {
  state: CraneState;
  home: Vec2;
  target: Vec2;
  busyFrom: number;
  busyUntil: number;
}

interface TruckRt {
  state: TruckState;
  path: Vec2[];
  /** Minute when the off-map leg ends. */
  awayUntil: number;
  parking: Vec2;
}

const TRUCK_SPEED = 250; // m/min on site (sped up for visibility)
const UTIL_TAU = 480; // minutes, rolling window for utilization
const KEEP_DELIVERED_MIN = 120;

const nextStage = (s: StageKind): PieceStage => {
  const i = STAGE_ORDER.indexOf(s);
  return i < STAGE_ORDER.length - 1 ? STAGE_ORDER[i + 1]! : 'delivered';
};

const dist = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.z - b.z);

function moveToward(p: Vec2, target: Vec2, maxStep: number): Vec2 {
  const d = dist(p, target);
  if (d <= maxStep || d === 0) return { x: target.x, z: target.z };
  return { x: p.x + ((target.x - p.x) / d) * maxStep, z: p.z + ((target.z - p.z) / d) * maxStep };
}

class StubSim implements Sim {
  readonly factory: FactoryDef;
  readonly scenario: Scenario;
  readonly seed: number;

  private rng: Rng;
  private t: number;
  private carry = 0;
  private pieceSeq = 0;
  private eventSeq = 0;
  private releaseAcc = 0;

  private pieces = new Map<string, Piece>();
  private stations = new Map<string, StationRt>();
  private stationOfStage = new Map<StageKind, StationRt>();
  private molds: { def: MoldDef; state: MoldState }[] = [];
  private cranes: CraneRt[] = [];
  private trucks: TruckRt[] = [];
  private batching = { status: 'idle' as 'idle' | 'mixing' | 'down', until: 0, pieceId: '', batchesToday: 0, m3Today: 0, util: 0 };
  private events: SimEvent[] = [];

  // daily / rolling stats
  private finishedToday = 0;
  private deliveredToday = 0;
  private recentDeliveries: { onTime: boolean; leadH: number }[] = [];
  private currentDay: number;

  // run stats (for runScenario)
  readonly stats = {
    finishedPerDay: [] as number[],
    delivered: 0,
    onTime: 0,
    leadSumH: 0,
    wipSum: 0,
    minutes: 0,
    stationUtilSum: {} as Record<string, number>,
    shiftMinutes: 0,
    bottleneckCount: {} as Record<string, number>,
    moldUtilSum: 0,
    craneUtilSum: 0,
    truckTrips: 0,
  };

  constructor(factory: FactoryDef, scenario: Scenario, seed = 1, opts: SimOptions = {}) {
    this.factory = factory;
    this.scenario = scenario;
    this.seed = seed;
    this.rng = createRng(seed);
    this.t = factory.shifts.dayStartHour * 60;
    this.currentDay = dayOf(this.t);

    for (const def of factory.stations) {
      const rt: StationRt = { def, queue: [], active: [], util: 0, waitAvg: 0, processedToday: 0, defectsToday: 0, downUntil: 0 };
      this.stations.set(def.id, rt);
      this.stationOfStage.set(def.kind, rt);
    }

    const store = factory.layout.moldStore;
    const moldDefs = MOLD_KINDS.flatMap((k: MoldKind) => makeMolds(k, scenario.molds[k] ?? 0));
    this.molds = moldDefs.map((def, i) => ({
      def,
      state: {
        id: def.id,
        kind: def.kind,
        status: 'free',
        pos: { x: store.x - store.w / 2 + 2 + (i % 4) * 4, z: store.z - store.d / 2 + 2 + Math.floor(i / 4) * 2 },
        cyclesToday: 0,
        utilization: 0,
      },
    }));

    const hall = factory.cranes.filter((c) => c.kind === 'overhead');
    const yard = factory.cranes.filter((c) => c.kind === 'gantry');
    for (const c of factory.cranes) {
      const enabled =
        c.kind === 'overhead' ? hall.indexOf(c) < scenario.hallCranes : yard.indexOf(c) < scenario.yardCranes;
      this.cranes.push({
        home: c.home,
        target: c.home,
        busyFrom: 0,
        busyUntil: 0,
        state: {
          id: c.id,
          status: 'idle',
          x: c.home.x,
          z: c.home.z,
          hookY: c.runway.height - 2,
          utilization: 0,
          liftsToday: 0,
          queueLength: 0,
          enabled,
        },
      });
    }

    const parking = factory.layout.truckParking;
    factory.trucks.slice(0, scenario.trucks).forEach((td, i) => {
      const p = parking[i % parking.length]!;
      this.trucks.push({
        parking: p,
        path: [],
        awayUntil: 0,
        state: {
          id: td.id,
          status: 'parked',
          pos: { ...p },
          heading: 0,
          pieceIds: [],
          loadT: 0,
          progress: 0,
          tripsToday: 0,
          onSite: true,
        },
      });
    });

    const warm = opts.warmupMinutes ?? 2 * MIN_PER_DAY + 3 * 60;
    this.advance(warm, false);
    this.events = [];
    this.pushEvent('info', 'Simulation started (sample data)');
  }

  step(minutes: number): void {
    this.advance(minutes, true);
  }

  private advance(minutes: number, record: boolean) {
    this.carry += Math.max(0, minutes);
    while (this.carry >= 1) {
      this.carry -= 1;
      this.tick(record);
    }
  }

  // -------------------------------------------------------------------------
  // One-minute tick
  // -------------------------------------------------------------------------

  private shiftOn(t = this.t) {
    const s = this.factory.shifts;
    return isShiftActive(t, s.dayStartHour, s.shiftHours, this.scenario.shiftsPerDay);
  }

  private tick(record: boolean) {
    this.t += 1;
    const day = dayOf(this.t);
    if (day !== this.currentDay) {
      if (record) this.stats.finishedPerDay.push(this.finishedToday);
      this.currentDay = day;
      this.finishedToday = 0;
      this.deliveredToday = 0;
      this.batching.batchesToday = 0;
      this.batching.m3Today = 0;
      for (const s of this.stations.values()) {
        s.processedToday = 0;
        s.defectsToday = 0;
      }
      for (const m of this.molds) m.state.cyclesToday = 0;
      for (const c of this.cranes) c.state.liftsToday = 0;
      for (const tr of this.trucks) tr.state.tripsToday = 0;
    }

    const on = this.shiftOn();
    this.release(on);
    this.breakdowns(on);
    // Downstream first so freed capacity is used in the same minute.
    const ordered = [...this.stations.values()].sort((a, b) => b.def.step - a.def.step);
    for (const st of ordered) this.work(st, on);
    for (const st of ordered) this.start(st, on);
    this.dispatch(on);
    this.moveCranes();
    this.moveTrucks();
    this.updateBatching();
    this.updateUtil(on);
    this.cleanup();
    if (record) this.recordStats(on);
  }

  private release(on: boolean) {
    // Orders are released evenly through working hours.
    if (!on) return;
    const workMin = this.factory.shifts.shiftHours * 60 * this.scenario.shiftsPerDay;
    this.releaseAcc += this.scenario.demandPerDay / workMin;
    while (this.releaseAcc >= 1) {
      this.releaseAcc -= 1;
      this.newPiece();
    }
  }

  private newPiece() {
    const f = this.factory;
    const type = this.rng.weighted(f.demand.mix);
    const spec = f.pieceTypes[type];
    const n = ++this.pieceSeq;
    const project = f.projects[Math.floor(n / 6) % f.projects.length]!;
    const rebar = this.stationOfStage.get('rebar')!;
    const p: Piece = {
      id: `pc-${n}`,
      mark: `${spec.code}-${String(n).padStart(4, '0')}`,
      type,
      orderId: `ORD-${200 + Math.floor(n / 6)}`,
      projectId: project.id,
      releasedAt: this.t,
      dueAt: this.t + f.demand.leadTimeDays * MIN_PER_DAY,
      stage: 'rebar',
      status: 'waiting',
      stationId: rebar.def.id,
      progress: 0,
      pos: { x: rebar.def.queueAt.x, y: 0, z: rebar.def.queueAt.z },
      late: false,
      history: [{ stage: 'rebar', stationId: rebar.def.id, enteredAt: this.t }],
    };
    this.pieces.set(p.id, p);
    rebar.queue.push(p.id);
  }

  private breakdowns(on: boolean) {
    for (const st of this.stations.values()) {
      if (st.downUntil > 0 && this.t >= st.downUntil) {
        st.downUntil = 0;
        this.pushEvent('info', `${st.def.name} repaired`, 'station', st.def.id);
      }
      const b = st.def.breakdown;
      if (!this.scenario.breakdowns || !b || !on || st.downUntil > 0) continue;
      if (this.rng.next() < 1 / (b.mtbfHours * 60)) {
        st.downUntil = this.t + this.rng.around(b.mttrMinutes, 0.3);
        this.pushEvent('alert', `${st.def.name} broke down`, 'station', st.def.id);
      }
    }
  }

  private works(st: StationRt, on: boolean) {
    if (st.downUntil > 0) return false;
    return on || st.def.kind === 'curing' || st.def.kind === 'storage';
  }

  private work(st: StationRt, on: boolean) {
    if (!this.works(st, on)) return;
    for (const job of [...st.active]) {
      job.remaining -= 1;
      const p = this.pieces.get(job.pieceId)!;
      p.progress = Math.min(1, 1 - job.remaining / Math.max(1, job.total));
      if (job.remaining > 0) continue;

      if (st.def.kind === 'finishing' && !p.defect && this.rng.next() < (st.def.defectRate ?? 0)) {
        // QC fail: rework once, takes another full cycle.
        p.defect = true;
        p.status = 'rework';
        job.remaining = job.total;
        st.defectsToday += 1;
        this.pushEvent('warn', `${p.mark} failed QC, sent to rework`, 'piece', p.id);
        continue;
      }

      st.active = st.active.filter((j) => j !== job);
      st.processedToday += 1;
      this.finishStage(p, st);
    }
  }

  private finishStage(p: Piece, st: StationRt) {
    const rec = p.history[p.history.length - 1];
    if (rec) rec.finishedAt = this.t;

    if (st.def.kind === 'demolding' && p.moldId) {
      const m = this.molds.find((x) => x.def.id === p.moldId)!;
      m.state.status = 'free';
      m.state.pieceId = undefined;
      m.state.stationId = undefined;
      m.state.cyclesToday += 1;
      p.moldId = undefined;
    }
    if (st.def.kind === 'finishing') this.finishedToday += 1;

    const next = nextStage(st.def.kind);
    if (next === 'delivered') return; // dispatch completes via trucks
    const nst = this.stationOfStage.get(next as StageKind)!;
    p.stage = next;
    p.status = 'waiting';
    p.progress = 0;
    p.stationId = nst.def.id;
    p.craneId = undefined;
    p.history.push({ stage: next, stationId: nst.def.id, enteredAt: this.t });
    nst.queue.push(p.id);
    if (p.moldId) {
      const m = this.molds.find((x) => x.def.id === p.moldId)!;
      m.state.stationId = nst.def.id;
      m.state.status = next === 'curing' ? 'curing' : 'inUse';
    }
  }

  private slots(st: StationRt) {
    const crews = this.scenario.crews[st.def.id] ?? st.def.crews;
    return st.def.crews === 0 ? st.def.capacity : Math.min(st.def.capacity, crews);
  }

  private cycleFor(st: StationRt, p: Piece) {
    const c = st.def.kind === 'curing' && this.scenario.steamCuring && st.def.steamCycle ? st.def.steamCycle : st.def.cycle;
    const mean = c.minutes[p.type] ?? c.minutes.default;
    return Math.max(1, Math.round(this.rng.around(mean, c.cv)));
  }

  private start(st: StationRt, on: boolean) {
    st.note = undefined;
    if (st.def.kind === 'storage' || st.def.kind === 'dispatch') return; // handled by dispatch()
    if (!this.works(st, on)) return;
    const slots = this.slots(st);
    let i = 0;
    while (st.active.length < slots && i < st.queue.length) {
      const p = this.pieces.get(st.queue[i]!)!;
      const total = this.cycleFor(st, p);
      if (!this.claimInputs(st, p, total)) {
        i += 1; // try the next piece (e.g. a different mold kind)
        continue;
      }
      st.queue.splice(i, 1);
      st.active.push({ pieceId: p.id, remaining: total, total });
      p.status = 'inProcess';
      p.progress = 0;
      const rec = p.history[p.history.length - 1];
      if (rec) {
        rec.startedAt = this.t;
        st.waitAvg += (this.t - rec.enteredAt - st.waitAvg) * 0.1;
      }
    }
  }

  /** Mold, concrete and crane checks. Returns false (and sets a note) if the piece must wait. */
  private claimInputs(st: StationRt, p: Piece, cycle: number): boolean {
    const kind = st.def.kind;
    if (kind === 'moldPrep') {
      const want = this.factory.pieceTypes[p.type].moldKind;
      const m = this.molds.find((x) => x.state.status === 'free' && x.def.kind === want);
      if (!m) {
        st.note = 'Waiting for a free mold';
        return false;
      }
      m.state.status = 'prep';
      m.state.pieceId = p.id;
      m.state.stationId = st.def.id;
      p.moldId = m.def.id;
    }
    if (kind === 'casting') {
      if (this.batching.status !== 'idle') {
        st.note = 'Waiting for concrete';
        return false;
      }
      const spec = this.factory.pieceTypes[p.type];
      const bp = this.factory.batchingPlant;
      const batches = Math.ceil(spec.concreteM3 / bp.mixerM3);
      this.batching.status = 'mixing';
      this.batching.until = this.t + batches * bp.batchMinutes;
      this.batching.pieceId = p.id;
      this.batching.batchesToday += batches;
      this.batching.m3Today += spec.concreteM3;
      if (p.moldId) this.molds.find((x) => x.def.id === p.moldId)!.state.status = 'inUse';
    }
    if (kind === 'placement' || kind === 'demolding') {
      const crane = this.freeCrane(st.def.id);
      if (!crane) {
        if (kind === 'demolding') {
          st.note = 'Waiting for crane';
          return false;
        }
      } else {
        const hook = this.factory.cranes.find((c) => c.id === crane.state.id)!.hookMinutes;
        const lift = kind === 'demolding' ? cycle : Math.min(cycle, hook * 3);
        this.assignCrane(crane, p, st.def.footprint, lift, kind === 'demolding' ? 'demold' : 'move');
      }
    }
    return true;
  }

  private freeCrane(stationId: string): CraneRt | undefined {
    return this.cranes.find(
      (c) =>
        c.state.enabled &&
        c.busyUntil <= this.t &&
        this.factory.cranes.find((d) => d.id === c.state.id)!.serves.includes(stationId),
    );
  }

  private assignCrane(c: CraneRt, p: Piece, at: Vec2, minutes: number, kind: 'demold' | 'move' | 'load') {
    c.busyFrom = this.t;
    c.busyUntil = this.t + minutes;
    c.target = { x: at.x, z: at.z };
    c.state.status = 'moving';
    c.state.carryingPieceId = p.id;
    c.state.liftsToday += 1;
    c.state.task = { kind, pieceId: p.id, from: { x: c.state.x, z: c.state.z }, to: { x: at.x, z: at.z }, progress: 0 };
    p.craneId = c.state.id;
  }

  // -------------------------------------------------------------------------
  // Yard and trucks
  // -------------------------------------------------------------------------

  private dispatch(on: boolean) {
    const storage = this.stationOfStage.get('storage')!;
    const disp = this.stationOfStage.get('dispatch')!;
    // Pieces reaching storage simply stay in its queue.
    for (const id of storage.queue) {
      const p = this.pieces.get(id)!;
      if (p.status !== 'waiting') p.status = 'waiting';
    }

    const loading = this.trucks.find((t) => t.state.status === 'loading');
    if (!loading) {
      if (!on || storage.queue.length === 0) return;
      const truck = this.trucks.find((t) => t.state.status === 'parked');
      if (!truck) {
        disp.note = 'No truck available';
        return;
      }
      // Load the project of the oldest piece in the yard.
      const first = this.pieces.get(storage.queue[0]!)!;
      truck.state.status = 'loading';
      truck.state.projectId = first.projectId;
      truck.state.progress = 0;
      truck.path = [this.factory.layout.truckBay];
      return;
    }
    if (dist(loading.state.pos, this.factory.layout.truckBay) > 0.5) return; // still driving in

    if (disp.active.length > 0) {
      const job = disp.active[0]!;
      if (!on) return;
      job.remaining -= 1;
      const p = this.pieces.get(job.pieceId)!;
      p.progress = 1 - job.remaining / job.total;
      if (job.remaining > 0) return;
      disp.active = [];
      disp.processedToday += 1;
      p.status = 'moving';
      p.truckId = loading.state.id;
      loading.state.pieceIds.push(p.id);
      loading.state.loadT += this.factory.pieceTypes[p.type].weightT;
      return;
    }

    const cap = this.factory.trucks.find((t) => t.id === loading.state.id)!.capacityT;
    const idx = storage.queue.findIndex((id) => {
      const p = this.pieces.get(id)!;
      return p.projectId === loading.state.projectId && loading.state.loadT + this.factory.pieceTypes[p.type].weightT <= cap;
    });
    if (idx < 0 || !on) {
      if (loading.state.pieceIds.length > 0) this.departTruck(loading);
      else if (!on) {
        loading.state.status = 'parked';
        loading.path = [loading.parking];
      }
      return;
    }
    const crane = this.freeCrane(disp.def.id);
    if (!crane) {
      disp.note = 'Waiting for yard crane';
      return;
    }
    const [id] = storage.queue.splice(idx, 1);
    const p = this.pieces.get(id!)!;
    const rec = p.history[p.history.length - 1];
    if (rec) rec.finishedAt = this.t;
    p.stage = 'dispatch';
    p.status = 'inProcess';
    p.stationId = disp.def.id;
    p.history.push({ stage: 'dispatch', stationId: disp.def.id, enteredAt: this.t, startedAt: this.t });
    const total = this.cycleFor(disp, p);
    disp.active.push({ pieceId: p.id, remaining: total, total });
    this.assignCrane(crane, p, this.factory.layout.truckBay, total, 'load');
  }

  private departTruck(tr: TruckRt) {
    const L = this.factory.layout;
    const project = this.factory.projects.find((x) => x.id === tr.state.projectId)!;
    tr.state.status = 'enRoute';
    tr.state.progress = 0;
    tr.state.eta = this.t + project.travelMinutes;
    tr.state.tripsToday += 1;
    tr.path = [{ x: L.truckBay.x, z: L.roads[0]![0]!.z }, L.siteExit];
    this.stats.truckTrips += 1;
    this.pushEvent('info', `${this.truckName(tr)} left for ${project.name} with ${tr.state.pieceIds.length} pieces`, 'truck', tr.state.id);
  }

  private truckName(tr: TruckRt) {
    return this.factory.trucks.find((t) => t.id === tr.state.id)?.name ?? tr.state.id;
  }

  private moveTrucks() {
    const L = this.factory.layout;
    for (const tr of this.trucks) {
      const s = tr.state;
      if (tr.path.length > 0) {
        const target = tr.path[0]!;
        const before = s.pos;
        s.pos = moveToward(s.pos, target, TRUCK_SPEED);
        if (dist(before, s.pos) > 0.01) s.heading = Math.atan2(-(s.pos.z - before.z), s.pos.x - before.x);
        if (dist(s.pos, target) < 0.01) tr.path.shift();
        continue;
      }
      const project = this.factory.projects.find((x) => x.id === s.projectId);
      if (s.status === 'enRoute' && s.onSite) {
        // Reached the exit: now off-map driving to the building site.
        s.onSite = false;
        tr.awayUntil = s.eta ?? this.t;
      } else if (s.status === 'enRoute' && this.t >= tr.awayUntil) {
        s.status = 'atSite';
        tr.awayUntil = this.t + 30;
        this.deliver(tr);
      } else if (s.status === 'atSite' && this.t >= tr.awayUntil) {
        s.status = 'returning';
        s.eta = this.t + (project?.travelMinutes ?? 30);
        tr.awayUntil = s.eta;
      } else if (s.status === 'returning' && !s.onSite && this.t >= tr.awayUntil) {
        s.onSite = true;
        s.pos = { ...L.siteExit };
        tr.path = [{ x: tr.parking.x, z: L.roads[0]![0]!.z }, tr.parking];
      } else if (s.status === 'returning' && s.onSite) {
        s.status = 'parked';
        s.projectId = undefined;
        s.eta = undefined;
      }
      if (s.eta !== undefined && (s.status === 'enRoute' || s.status === 'returning')) {
        const leg = project?.travelMinutes ?? 30;
        s.progress = Math.min(1, 1 - (s.eta - this.t) / leg);
      }
    }
  }

  private deliver(tr: TruckRt) {
    for (const id of tr.state.pieceIds) {
      const p = this.pieces.get(id);
      if (!p) continue;
      const rec = p.history[p.history.length - 1];
      if (rec) rec.finishedAt = this.t;
      p.stage = 'delivered';
      p.status = 'done';
      p.stationId = undefined;
      p.truckId = undefined;
      p.late = this.t > p.dueAt;
      p.history.push({ stage: 'delivered', enteredAt: this.t, startedAt: this.t, finishedAt: this.t });
      const leadH = (this.t - p.releasedAt) / 60;
      this.recentDeliveries.push({ onTime: !p.late, leadH });
      this.stats.delivered += 1;
      this.stats.leadSumH += leadH;
      if (!p.late) this.stats.onTime += 1;
      this.deliveredToday += 1;
    }
    if (this.recentDeliveries.length > 200) this.recentDeliveries.splice(0, this.recentDeliveries.length - 200);
    const project = this.factory.projects.find((x) => x.id === tr.state.projectId);
    this.pushEvent('info', `${this.truckName(tr)} delivered ${tr.state.pieceIds.length} pieces to ${project?.name ?? 'site'}`, 'truck', tr.state.id);
    tr.state.pieceIds = [];
    tr.state.loadT = 0;
  }

  // -------------------------------------------------------------------------
  // Cranes, batching, utilization
  // -------------------------------------------------------------------------

  private moveCranes() {
    for (const c of this.cranes) {
      const def = this.factory.cranes.find((d) => d.id === c.state.id)!;
      const busy = c.busyUntil > this.t;
      if (!busy) {
        c.state.task = undefined;
        c.state.carryingPieceId = undefined;
        c.target = c.home;
      }
      const target = {
        x: Math.min(def.runway.xMax, Math.max(def.runway.xMin, c.target.x)),
        z: Math.min(def.runway.zMax, Math.max(def.runway.zMin, c.target.z)),
      };
      const next = moveToward(c.state, target, def.speedMPerMin);
      const moving = dist(next, c.state) > 0.01;
      c.state.x = next.x;
      c.state.z = next.z;
      c.state.status = !c.state.enabled ? 'idle' : busy ? (moving ? 'moving' : 'lifting') : moving ? 'moving' : 'idle';
      c.state.hookY = c.state.status === 'lifting' ? 2 : def.runway.height - 2;
      if (c.state.task) {
        c.state.task.progress = Math.min(1, (this.t - c.busyFrom) / Math.max(1, c.busyUntil - c.busyFrom));
      }
      c.state.utilization += ((busy ? 1 : 0) - c.state.utilization) / UTIL_TAU;
    }
  }

  private updateBatching() {
    const b = this.batching;
    if (b.status === 'mixing' && this.t >= b.until) {
      b.status = 'idle';
      b.pieceId = '';
    }
    b.util += ((b.status === 'mixing' ? 1 : 0) - b.util) / UTIL_TAU;
  }

  private updateUtil(on: boolean) {
    for (const st of this.stations.values()) {
      if (!on && st.def.kind !== 'curing') continue;
      const slots = st.def.kind === 'dispatch' ? 1 : Math.max(1, this.slots(st));
      st.util += (Math.min(1, st.active.length / slots) - st.util) / UTIL_TAU;
    }
    for (const m of this.molds) {
      m.state.utilization += ((m.state.status === 'free' ? 0 : 1) - m.state.utilization) / UTIL_TAU;
    }
  }

  private cleanup() {
    if (this.t % 60 !== 0) return;
    for (const [id, p] of this.pieces) {
      if (p.stage === 'delivered' && this.t - (p.history[p.history.length - 1]?.enteredAt ?? 0) > KEEP_DELIVERED_MIN) {
        this.pieces.delete(id);
      }
    }
  }

  private recordStats(on: boolean) {
    const s = this.stats;
    s.minutes += 1;
    s.wipSum += this.wip();
    if (on) {
      s.shiftMinutes += 1;
      for (const st of this.stations.values()) {
        s.stationUtilSum[st.def.id] = (s.stationUtilSum[st.def.id] ?? 0) + st.util;
      }
      const b = this.bottleneck();
      if (b) s.bottleneckCount[b.stationId] = (s.bottleneckCount[b.stationId] ?? 0) + 1;
      s.moldUtilSum += this.avg(this.molds.map((m) => m.state.utilization));
      s.craneUtilSum += this.avg(this.cranes.filter((c) => c.state.enabled).map((c) => c.state.utilization));
    }
  }

  // -------------------------------------------------------------------------
  // Derived values
  // -------------------------------------------------------------------------

  private avg(xs: number[]) {
    return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0;
  }

  private wip() {
    let n = 0;
    for (const p of this.pieces.values()) if (p.stage !== 'delivered') n += 1;
    return n;
  }

  private bottleneck(): Bottleneck | null {
    let best: Bottleneck | null = null;
    for (const st of this.stations.values()) {
      if (st.def.kind === 'storage' || st.def.kind === 'dispatch') continue;
      const q = st.queue.length;
      const score = Math.min(1, 0.6 * st.util + 0.4 * Math.min(1, q / 12));
      if (best && score <= best.score) continue;
      let reason = `${Math.round(st.util * 100)}% busy, ${q} waiting`;
      if (st.def.kind === 'moldPrep' && st.note) {
        const busy = this.molds.filter((m) => m.state.status !== 'free').length;
        const cure = this.scenario.steamCuring ? 'steam curing' : 'curing takes ~14 h';
        reason = `${busy}/${this.molds.length} molds busy, ${cure}; ${q} pieces wait for a mold`;
      } else if (st.note) {
        reason = `${st.note}; ${q} waiting`;
      }
      best = { stationId: st.def.id, reason, score };
    }
    return best;
  }

  private pushEvent(level: EventLevel, text: string, kind?: SelectionKind, id?: string) {
    this.events.unshift({ id: `ev-${++this.eventSeq}`, t: this.t, level, text, ref: kind && id ? { kind, id } : undefined });
    if (this.events.length > 50) this.events.length = 50;
  }

  // -------------------------------------------------------------------------
  // Snapshot
  // -------------------------------------------------------------------------

  /** Place every piece in the world for drawing. */
  private layoutPieces() {
    const L = this.factory.layout;
    for (const st of this.stations.values()) {
      const fp = st.def.footprint;
      const spec = (p: Piece) => this.factory.pieceTypes[p.type];
      if (st.def.kind === 'storage') {
        st.queue.forEach((id, i) => {
          const p = this.pieces.get(id)!;
          const slot = L.yardSlots[i % L.yardSlots.length]!;
          const level = Math.floor(i / L.yardSlots.length);
          p.pos = { x: slot.x, y: level * (spec(p).dims.height + 0.15), z: slot.z };
        });
        continue;
      }
      // Queue: a line extending from queueAt.
      st.queue.forEach((id, i) => {
        const p = this.pieces.get(id)!;
        const row = Math.floor(i / 4);
        p.pos = { x: st.def.queueAt.x + (i % 4) * 1.6 - 2.4, y: row * 0.4, z: st.def.queueAt.z + row * 0.1 };
      });
      // Active: a grid inside the footprint.
      const cols = st.def.kind === 'curing' ? 4 : Math.max(1, st.def.capacity);
      const rows = Math.ceil(st.def.capacity / cols);
      st.active.forEach((job, i) => {
        const p = this.pieces.get(job.pieceId)!;
        const c = i % cols;
        const r = Math.floor(i / cols) % Math.max(1, rows);
        const x = fp.x - fp.w / 2 + ((c + 0.5) * fp.w) / cols;
        const z = st.def.kind === 'curing' ? fp.z - fp.d / 2 + ((r + 0.5) * fp.d) / rows : fp.z - fp.d / 2 + ((c + 0.5) * fp.d) / cols;
        const lifted = p.craneId && (st.def.kind === 'demolding' || st.def.kind === 'dispatch');
        p.pos = { x, y: lifted ? 1 + 3 * p.progress : st.def.kind === 'curing' ? r * 0.2 : 0.4, z };
        if (lifted) {
          const c2 = this.cranes.find((cr) => cr.state.id === p.craneId);
          if (c2) p.pos = { x: c2.state.x, y: 1 + 3 * p.progress, z: c2.state.z };
        }
        p.rotY = st.def.kind === 'curing' || st.def.kind === 'dispatch' ? 0 : Math.PI / 2;
      });
    }
    for (const tr of this.trucks) {
      tr.state.pieceIds.forEach((id, i) => {
        const p = this.pieces.get(id);
        if (p) p.pos = { x: tr.state.pos.x, y: 1.4 + i * 0.4, z: tr.state.pos.z };
      });
    }
    // Molds follow their piece; free molds sit in the mold store.
    const store = L.moldStore;
    let free = 0;
    for (const m of this.molds) {
      if (m.state.pieceId) {
        const p = this.pieces.get(m.state.pieceId);
        if (p) m.state.pos = { x: p.pos.x, z: p.pos.z };
      } else {
        m.state.pos = { x: store.x - store.w / 2 + 2 + (free % 4) * 4, z: store.z - store.d / 2 + 2 + Math.floor(free / 4) * 2 };
        free += 1;
      }
    }
  }

  snapshot(): SimSnapshot {
    this.layoutPieces();
    const on = this.shiftOn();
    const stations: Record<string, StationState> = {};
    for (const st of this.stations.values()) {
      const q = st.queue.length;
      const works = this.works(st, on);
      let status: StationState['status'] = 'idle';
      if (st.downUntil > 0) status = 'down';
      else if (!works) status = 'offShift';
      else if (st.active.length > 0) status = 'working';
      else if (q > 0 && st.note) status = 'starved';
      if (status === 'working' && st.note && q > 0) status = 'starved';
      stations[st.def.id] = {
        id: st.def.id,
        status,
        queue: [...st.queue],
        active: st.active.map((j) => j.pieceId),
        slots: this.slots(st),
        utilization: st.util,
        avgWaitMin: st.waitAvg,
        processedToday: st.processedToday,
        defectsToday: st.defectsToday,
        queueAlert: st.def.kind === 'storage' ? 'ok' : q >= 10 ? 'critical' : q >= 5 ? 'warn' : 'ok',
        downForMin: st.downUntil > 0 ? st.downUntil - this.t : undefined,
        note: st.note,
      };
    }

    const crewStates: SimSnapshot['crews'] = {};
    for (const c of this.factory.crews) {
      const st = this.stations.get(c.stationId)!;
      const idx = this.factory.crews.filter((x) => x.stationId === c.stationId).indexOf(c);
      const enabled = idx < this.slots(st);
      const job = enabled ? st.active[idx] : undefined;
      crewStates[c.id] = {
        id: c.id,
        stationId: c.stationId,
        busy: !!job,
        pieceId: job?.pieceId,
        onShift: on && enabled,
        utilization: enabled ? st.util : 0,
      };
    }

    const delivered = this.recentDeliveries;
    const onTimePct = delivered.length ? (100 * delivered.filter((d) => d.onTime).length) / delivered.length : 100;
    const late = [...this.pieces.values()].filter((p) => p.stage !== 'delivered' && this.t > p.dueAt).length;
    const storage = this.stationOfStage.get('storage')!;

    return structuredClone({
      t: this.t,
      day: dayOf(this.t),
      minuteOfDay: minuteOfDay(this.t),
      shiftActive: on,
      pieces: [...this.pieces.values()],
      stations,
      cranes: Object.fromEntries(this.cranes.map((c) => [c.state.id, c.state])),
      molds: Object.fromEntries(this.molds.map((m) => [m.def.id, m.state])),
      crews: crewStates,
      trucks: Object.fromEntries(this.trucks.map((t) => [t.state.id, t.state])),
      batching: {
        id: this.factory.batchingPlant.id,
        status: this.batching.status,
        forStationId: this.batching.status === 'mixing' ? this.stationOfStage.get('casting')!.def.id : undefined,
        forPieceId: this.batching.pieceId || undefined,
        progress: this.batching.status === 'mixing' ? Math.max(0, 1 - (this.batching.until - this.t) / 12) : 0,
        batchesToday: this.batching.batchesToday,
        m3Today: Math.round(this.batching.m3Today * 10) / 10,
        utilization: this.batching.util,
      },
      kpis: {
        finishedToday: this.finishedToday,
        deliveredToday: this.deliveredToday,
        targetPerDay: this.scenario.demandPerDay,
        onTimePct,
        wip: this.wip(),
        inYard: storage.queue.length,
        avgLeadTimeHours: this.avg(delivered.map((d) => d.leadH)),
        moldUtilization: this.avg(this.molds.map((m) => m.state.utilization)),
        craneUtilization: this.avg(this.cranes.filter((c) => c.state.enabled).map((c) => c.state.utilization)),
        latePieces: late,
        concreteM3Today: Math.round(this.batching.m3Today * 10) / 10,
      },
      bottleneck: this.bottleneck(),
      events: this.events,
    } satisfies SimSnapshot);
  }
}

export const createSim: CreateSim & ((f: FactoryDef, s: Scenario, seed?: number, opts?: SimOptions) => Sim) = (
  factory,
  scenario,
  seed = 1,
  opts?: SimOptions,
) => new StubSim(factory, scenario, seed, opts);

export const runScenario: RunScenario = (factory, scenario, days, seed = 1): ScenarioResult => {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  // Warm up to the start of a day so day buckets line up.
  const sim = new StubSim(factory, scenario, seed, { warmupMinutes: 2 * MIN_PER_DAY - factory.shifts.dayStartHour * 60 });
  sim.step(days * MIN_PER_DAY);
  const s = sim.stats;
  const perDay = s.finishedPerDay.slice(0, days);
  const finished = perDay.reduce((a, b) => a + b, 0);
  const shiftMin = Math.max(1, s.shiftMinutes);
  const stationUtilization = Object.fromEntries(Object.entries(s.stationUtilSum).map(([k, v]) => [k, v / shiftMin]));
  const bottleneckShare = Object.fromEntries(Object.entries(s.bottleneckCount).map(([k, v]) => [k, v / shiftMin]));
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
    bottleneckStationId: top ? top[0] : null,
    moldUtilization: s.moldUtilSum / shiftMin,
    craneUtilization: s.craneUtilSum / shiftMin,
    truckTrips: s.truckTrips,
    runtimeMs: (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0,
  };
};
