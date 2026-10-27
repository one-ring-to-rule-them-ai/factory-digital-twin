/**
 * Precast plant simulation: fine time-step (<= 1 sim minute per sub-step), seeded and
 * deterministic.
 *
 * Flow of one piece through the seven steps:
 *   plan (backlog) -> 1 receiving & sorting (bars picked and tagged; rebar trucks unload here too)
 *   -> 2 cutting & bending -> 3 cage assembly -> cage buffer -> 4 into mold ([mold claimed] clean &
 *   oil, crane lifts the cage in, embeds) -> 5 pouring (concrete batches, crane bucket) -> 6 curing
 *   (hours, no crew, runs off shift) -> 7 out & stacking (strip and check, some patching; crane
 *   lifts the piece out onto the outbound cart, mold returns to the store; carried out and stacked)
 *   -> yard -> gantry loads a truck -> building site.
 *
 * Shared resources: crews per station (only on shift), molds per kind, hall cranes, the yard
 * gantry, the batching plant and the trucks.
 */
import type {
  Bottleneck,
  CycleTime,
  EventLevel,
  FactoryDef,
  MoldKind,
  Piece,
  PieceStatus,
  Scenario,
  SelectionKind,
  SiteDef,
  Sim,
  SimEvent,
  SimSnapshot,
  StageKind,
  StationDef,
  Vec2,
  Vec3,
} from '@/types/factory';
import { MOLD_KINDS, STAGE_ORDER } from '@/types/factory';
import { makeMolds } from '@/data/samplePlant';
import { createRng, type Rng } from '@/lib/rng';
import { MIN_PER_DAY, dayOf, formatDuration, isShiftActive, minuteOfDay } from '@/lib/time';
import { type Candidate, bottleneckTitle, moldKindPlural, pickBottleneck, piecesOfKind } from './bottleneck';
import { assignCrane, makeCranes, stepCrane } from './cranes';
import {
  benchSlot,
  dist2,
  lerp3,
  moldQueuePos,
  moldStorePos,
  rackSlot,
  stackPos,
  stationSlot,
  v3,
} from './geometry';
import {
  type BatchReq,
  type BatchingRt,
  C,
  type CraneReq,
  type CraneRt,
  type Failure,
  type Job,
  type MoldRt,
  type PieceRt,
  type StationRt,
  type TruckRt,
} from './model';
import { buildSnapshot } from './snapshot';
import { SiteRt } from './site';
import { sitePieceLabel } from '@/data/sites';
import { RollingMean, ewma, mean } from './stats';

/** Crane requests for loading trucks use this id (the yard is not a numbered step). */
export const YARD = 'yard';
const DEFAULT_LOADING: CycleTime = { minutes: { default: 6 }, cv: 0.2 };

export interface SimOptions {
  /** Minutes simulated before the first snapshot so the plant is busy. Default: to Day 3 09:00. */
  warmupMinutes?: number;
}

/** Height of a mold's deck: a piece in a mold is drawn this far above the mold's base. */
const MOLD_DECK = 0.35;

/** Run statistics collected while `recording` (used by runScenario). */
export interface RunStats {
  finishedPerDay: number[];
  delivered: number;
  onTime: number;
  leadSumH: number;
  wipSum: number;
  minutes: number;
  shiftMinutes: number;
  stationBusy: Record<string, number>;
  moldBusy: number;
  craneBusy: number;
  /** Bottleneck samples by station id, and by `stationId|cause|resourceId` key. */
  bnCount: Record<string, number>;
  bnKeyCount: Record<string, number>;
  /** Latest reason per key. */
  bnReason: Record<string, string>;
  bnSamples: number;
  truckTrips: number;
  truckLoadSum: number;
  factorySumH: number;
  turnedAway: number;
}

const emptyStats = (): RunStats => ({
  finishedPerDay: [],
  delivered: 0,
  onTime: 0,
  leadSumH: 0,
  wipSum: 0,
  minutes: 0,
  shiftMinutes: 0,
  stationBusy: {},
  moldBusy: 0,
  craneBusy: 0,
  bnCount: {},
  bnKeyCount: {},
  bnReason: {},
  bnSamples: 0,
  truckTrips: 0,
  truckLoadSum: 0,
  factorySumH: 0,
  turnedAway: 0,
});

/** Key of a bottleneck: where, what kind of limit, and which resource. */
export const bottleneckKey = (b: { stationId: string; cause?: string; resourceId?: string }) =>
  `${b.stationId}|${b.cause ?? ''}|${b.resourceId ?? ''}`;

const isDown = (f?: Failure): boolean => !!f && f.downUntil > 0;
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export class PrecastSim implements Sim {
  readonly factory: FactoryDef;
  readonly scenario: Scenario;
  readonly seed: number;

  t = 0;
  private readonly rngDemand: Rng;
  private readonly rngProcess: Rng;
  private readonly rngFail: Rng;
  private readonly rngTrucks: Rng;
  private readonly rngRebar: Rng;

  /** Released pieces (on the floor, on trucks) and recently delivered ones. */
  readonly pieces = new Map<string, PieceRt>();
  /** Ordered, not yet released (in due order). */
  readonly backlog: PieceRt[] = [];
  readonly st: Record<StageKind, StationRt>;
  readonly stationList: StationRt[];
  private readonly downstream: StationRt[];
  readonly molds: MoldRt[];
  readonly cranes: CraneRt[];
  readonly trucks: TruckRt[];
  readonly batching: BatchingRt;
  /** Building sites erecting real projects from this plant's pieces. */
  readonly sites: SiteRt[];
  readonly siteById = new Map<string, SiteRt>();
  /** Finished cages waiting to be lifted into a mold, in order. */
  readonly cageBuffer: PieceRt[] = [];
  /** Yard stacks, one per layout yard slot. */
  readonly yard: PieceRt[][];
  /** Pieces stacked in the yard and free to ship, oldest first. */
  readonly yardStock: PieceRt[] = [];
  /** The piece being loaded onto the truck at the bay (the gantry lifts it, then it is strapped down). */
  loadJob?: Job;
  /** Rebar delivery truck at step 1, while one is at the plant. */
  delivery?: {
    phase: 'arriving' | 'waiting' | 'unloading' | 'leaving';
    from: number;
    to: number;
    tonnes: number;
    /** Unloading minutes left and in all. */
    left: number;
    total: number;
  };
  /** Per mold kind: on-shift wait for a free mold at step 4, wait in the plan backlog, and how long cured molds wait for step 7. */
  readonly moldWaits: Record<MoldKind, RollingMean>;
  readonly backlogWaits: Record<MoldKind, RollingMean>;
  readonly readyWaits: Record<MoldKind, RollingMean>;
  readonly moldWaitAll = new RollingMean(C.waitWindow);
  /** Per station: crane request waits, and queue waits behind slots blocked by a crane. */
  readonly craneWaitsAt: Record<string, RollingMean> = {};
  readonly craneQueueWaitsAt: Record<string, RollingMean> = {};
  /** Casting queue waits behind slots blocked by missing concrete. */
  readonly concreteQueueWaits = new RollingMean(C.waitWindow);
  private readonly releaseCap: Record<MoldKind, number>;
  private readonly rackUsed = new Set<number>();
  /** Pieces per day the floor takes, per mold kind (admission control for the plan). */
  private readonly bookRate: Record<MoldKind, number>;
  private releasedSincePlan: Record<MoldKind, number>;
  /** Per mold kind: share of ordered pieces turned away lately (smoothed over plans). */
  readonly lostShare: Record<MoldKind, number>;
  private plans = 0;
  /** Pieces that came due: due minute, and whether they were delivered by then. */
  readonly dueLog: { at: number; ok: boolean }[] = [];
  /** Set during a tick when a load was ready but no truck was parked. */
  private noTruck = false;

  events: SimEvent[] = [];
  bottleneck: Bottleneck | null = null;
  /** Share of time an eligible load found no parked truck (rolling). */
  truckShort = 0;
  truckUtil = 0;

  /** Projects the random market orders go to (building sites order their own pieces). */
  private get marketProjects() {
    const list = this.factory.projects.filter((p) => !p.siteId);
    return list.length ? list : this.factory.projects;
  }

  // counters
  private pieceSeq = 0;
  private orderSeq = 0;
  private eventSeq = 0;
  private reqSeq = 0;
  private planAcc = 0;
  createdTotal = 0;
  releasedTotal = 0;
  deliveredTotal = 0;
  purgedTotal = 0;
  reworkTotal = 0;
  finishedToday = 0;
  finishedYesterday = 0;
  deliveredToday = 0;
  bookedToday = 0;
  turnedAwayToday = 0;
  turnedAwayTotal = 0;
  readonly leadRecent = new RollingMean(200);
  readonly factoryRecent = new RollingMean(200);
  readonly truckLoads = new RollingMean(30);
  private wasOn = false;
  private lastBnAt = -Infinity;

  recording = false;
  stats: RunStats = emptyStats();

  constructor(factory: FactoryDef, scenario: Scenario, seed = 1, opts: SimOptions = {}) {
    this.factory = factory;
    this.scenario = scenario;
    this.seed = seed;
    const s = (seed >>> 0) * 7919;
    this.rngDemand = createRng(s + 1);
    this.rngProcess = createRng(s + 2);
    this.rngFail = createRng(s + 3);
    this.rngTrucks = createRng(s + 4);
    this.rngRebar = createRng(s + 5);

    const moldDefs = MOLD_KINDS.flatMap((k) => makeMolds(k, Math.max(0, Math.round(scenario.molds[k] ?? 0))));
    this.molds = moldDefs.map((def, index) => ({
      def,
      index,
      phase: 'empty',
      readyAt: 0,
      fromT: 0,
      toT: 0,
      pos: { x: 0, y: 0, z: 0 },
      cyclesToday: 0,
      util: 0,
      effUtil: 0,
    }));

    const stations = {} as Record<StageKind, StationRt>;
    for (const def of factory.stations) {
      const manual = def.crews > 0;
      const crews = manual ? Math.max(1, Math.round(scenario.crews[def.id] ?? def.crews)) : 0;
      // Curing: the rack has its physical number of places; more molds than places wait outside.
      const slots = manual ? Math.min(def.capacity, crews) : def.capacity;
      stations[def.kind] = {
        def,
        kind: def.kind,
        queue: [],
        active: [],
        slots,
        crews,
        manual,
        util: 0,
        waits: new RollingMean(C.waitWindow),
        ownWaits: new RollingMean(C.waitWindow),
        processedToday: 0,
        defectsToday: 0,
        failure: this.makeFailure(def.breakdown),
      };
    }
    for (const k of STAGE_ORDER) if (!stations[k]) throw new Error(`Factory has no station for stage ${k}`);
    this.st = stations;
    this.stationList = STAGE_ORDER.map((k) => stations[k]);
    this.downstream = [...this.stationList].reverse();

    const perKind = () =>
      Object.fromEntries(MOLD_KINDS.map((k) => [k, new RollingMean(C.waitWindow)])) as Record<MoldKind, RollingMean>;
    this.moldWaits = perKind();
    this.backlogWaits = perKind();
    this.readyWaits = perKind();
    this.bookRate = Object.fromEntries(MOLD_KINDS.map((k) => [k, Math.max(0, scenario.demandPerDay) * this.kindShare(k)])) as Record<
      MoldKind,
      number
    >;
    this.releasedSincePlan = this.zeroKinds();
    this.lostShare = this.zeroKinds();
    this.releaseCap = Object.fromEntries(
      MOLD_KINDS.map((k) => {
        const n = this.molds.filter((m) => m.def.kind === k).length;
        return [k, n === 0 ? 0 : Math.ceil(n / 2) + 1];
      }),
    ) as Record<MoldKind, number>;

    this.cranes = makeCranes(factory, scenario);
    for (const c of this.cranes) c.failure = this.makeFailure(c.def.breakdown);

    const L = factory.layout;
    const nTrucks = Math.min(factory.trucks.length, Math.max(0, Math.round(scenario.trucks)));
    this.trucks = factory.trucks.slice(0, nTrucks).map((def, i) => {
      const parking = L.truckParking[i % L.truckParking.length] ?? L.truckBay;
      return {
        def,
        phase: 'parked',
        pos: { ...parking },
        heading: 0,
        path: [],
        parking,
        pieces: [],
        loadT: 0,
        legStart: 0,
        legEnd: 0,
        tripsToday: 0,
      };
    });

    this.batching = {
      status: 'idle',
      queue: [],
      mixLeft: 0,
      mixTotal: 1,
      batchesToday: 0,
      m3Today: 0,
      util: 0,
      waits: new RollingMean(C.waitWindow),
      failure: this.makeFailure(factory.batchingPlant.breakdown),
    };

    this.yard = L.yardSlots.map(() => []);
    this.sites = (factory.sites ?? []).map((def) => new SiteRt(def, seed));
    for (const site of this.sites) this.siteById.set(site.id, site);
    this.seedStock();

    const warm = opts.warmupMinutes ?? 2 * MIN_PER_DAY + 9 * 60;
    this.advance(warm);
    this.pushEvent('info', 'Simulation running on sample data');
  }

  // ---------------------------------------------------------------------------
  // Time
  // ---------------------------------------------------------------------------

  step(minutes: number): void {
    this.advance(minutes);
  }

  // ---------------------------------------------------------------------------
  // The company's world: changes that happen while it runs
  // ---------------------------------------------------------------------------

  /** A project comes in: its building site opens (call-offs and crane work start). */
  openSite(id: string): void {
    const site = this.siteById.get(id);
    if (!site || site.opened) return;
    site.open(this);
    this.pushEvent('info', `${site.def.name}: the project came in`, 'siteCrane', id);
  }

  /**
   * A plan comes into use for a site (null: the old way, no plan). Pieces not called off yet follow
   * it; pieces in the plant's plan are re-ordered by when the crane now needs them.
   */
  setSitePlan(id: string, plan: SiteDef['plan'] | null): void {
    const site = this.siteById.get(id);
    if (!site) return;
    site.plan = plan ?? undefined;
    const ranked = this.backlog.map((pr, k) => ({ pr, k, r: this.rank(pr) }));
    ranked.sort((a, b) => a.r - b.r || a.k - b.k);
    ranked.forEach((x, k) => (this.backlog[k] = x.pr));
  }

  /** A mold breaks (it finishes the piece it holds, then takes no more) or is back in service. */
  setMoldBroken(id: string, broken: boolean): void {
    const m = this.molds.find((x) => x.def.id === id);
    if (!m || !!m.broken === broken) return;
    m.broken = broken;
    this.pushEvent(broken ? 'warn' : 'info', broken ? `${m.def.name} broke: out of service` : `${m.def.name} back in service`, 'mold', id);
  }

  private advance(minutes: number) {
    let left = Math.max(0, minutes);
    while (left > 1e-9) {
      const dt = Math.min(C.maxDt, left);
      left -= dt;
      this.tick(dt);
    }
  }

  shiftOn(t = this.t): boolean {
    const s = this.factory.shifts;
    return isShiftActive(t, s.dayStartHour, s.shiftHours, this.scenario.shiftsPerDay);
  }

  private windows(): { startHour: number; endHour: number }[] {
    const s = this.factory.shifts;
    return (
      this.factory.dispatchWindows ?? [
        { startHour: s.dayStartHour, endHour: s.dayStartHour + s.shiftHours * this.scenario.shiftsPerDay },
      ]
    );
  }

  /** Minutes left in the current delivery window (0 when outside every window). */
  windowLeft(t = this.t): number {
    const m = minuteOfDay(t);
    for (const w of this.windows()) {
      if (m >= w.startHour * 60 && m < w.endHour * 60) return w.endHour * 60 - m;
    }
    return 0;
  }

  /** Start (absolute minute) of the next delivery window after the current one ends. */
  nextWindowStart(t = this.t): number {
    const ws = this.windows();
    const day0 = Math.floor(t / MIN_PER_DAY) * MIN_PER_DAY;
    const m = minuteOfDay(t);
    let after = t;
    for (const w of ws) if (m >= w.startHour * 60 && m < w.endHour * 60) after = day0 + w.endHour * 60;
    let best = Infinity;
    for (let d = 0; d <= 2; d++) {
      for (const w of ws) {
        const start = day0 + d * MIN_PER_DAY + w.startHour * 60;
        if (start >= after && start < best) best = start;
      }
    }
    return best;
  }

  /** Minutes until the current shift ends (0 off shift, Infinity when the plant runs round the clock). */
  shiftLeft(t = this.t): number {
    const s = this.factory.shifts;
    const len = s.shiftHours * this.scenario.shiftsPerDay * 60;
    if (len >= MIN_PER_DAY) return Infinity;
    const since = (minuteOfDay(t) - s.dayStartHour * 60 + MIN_PER_DAY) % MIN_PER_DAY;
    return since < len ? len - since : 0;
  }

  private tick(dt: number) {
    const prev = this.t;
    this.t += dt;
    if (Math.floor(this.t / MIN_PER_DAY) !== Math.floor(prev / MIN_PER_DAY)) this.newDay();
    const planAt = this.factory.shifts.dayStartHour * 60;
    if (Math.floor((this.t - planAt) / MIN_PER_DAY) !== Math.floor((prev - planAt) / MIN_PER_DAY)) this.planDay();

    const on = this.shiftOn();
    if (on !== this.wasOn) {
      this.wasOn = on;
      this.pushEvent(
        'info',
        on ? 'Shift started — crews back at work' : 'Shift over — manual work paused, curing continues',
      );
    }

    this.failures(dt, on);
    this.rebarDelivery(prev, on);
    if (on) this.release();
    this.progressStations(dt, on);
    this.startCuring();
    this.progressCranes(dt, on);
    this.progressBatching(dt, on);
    for (const st of this.downstream) this.startJobs(st, on);
    this.progressLoading(dt, on);
    this.dispatch(on);
    this.moveTrucks(dt);
    for (const site of this.sites) site.tick(this, dt, prev);
    this.accountWaits(dt, on);
    this.updateUtil(dt, on);
    if (this.t - this.lastBnAt >= C.bottleneckEvery) {
      this.lastBnAt = this.t;
      this.updateBottleneck(on);
    }
    if (Math.floor(this.t / 60) !== Math.floor(prev / 60)) this.cleanup();
    if (this.recording) this.record(dt);
  }

  /**
   * Rebar trucks: one arrives at each delivery hour that falls on shift, waits for a free receiving
   * crew, is unloaded (that crew sorts no pieces meanwhile) and drives off.
   */
  private rebarDelivery(prev: number, on: boolean) {
    const plan = this.factory.rebarDeliveries;
    if (!plan) return;
    const d = this.delivery;
    if (!d) {
      if (!on) return;
      for (const h of plan.hours) {
        const at = h * 60;
        if (Math.floor((this.t - at) / MIN_PER_DAY) === Math.floor((prev - at) / MIN_PER_DAY)) continue;
        const tonnes = Math.round(this.rngRebar.around(22, 0.12));
        this.delivery = { phase: 'arriving', from: this.t, to: this.t + C.rebarTruckDrive, tonnes, left: 0, total: 1 };
        this.pushEvent('info', `Rebar delivery arriving (${tonnes} t of bars)`, 'station', this.st.receiving.def.id);
        return;
      }
      return;
    }
    const recv = this.st.receiving;
    switch (d.phase) {
      case 'arriving':
        if (this.t >= d.to) d.phase = 'waiting';
        return;
      case 'waiting':
        if (on && !isDown(recv.failure) && recv.active.length < recv.slots) {
          d.phase = 'unloading';
          d.total = d.left = Math.max(10, this.rngRebar.around(plan.unloadMinutes, 0.2));
          d.from = this.t;
        }
        return;
      case 'unloading':
        if (on) d.left -= this.t - prev;
        if (d.left <= 0) {
          d.phase = 'leaving';
          d.from = this.t;
          d.to = this.t + C.rebarTruckDrive;
          this.pushEvent('info', `Rebar delivery unloaded and sorted into the racks`, 'station', recv.def.id);
        }
        return;
      case 'leaving':
        if (this.t >= d.to) this.delivery = undefined;
        return;
    }
  }

  private newDay() {
    if (this.recording) this.stats.finishedPerDay.push(this.finishedToday);
    this.finishedYesterday = this.finishedToday;
    this.finishedToday = 0;
    this.deliveredToday = 0;
    this.batching.batchesToday = 0;
    this.batching.m3Today = 0;
    for (const s of this.stationList) {
      s.processedToday = 0;
      s.defectsToday = 0;
    }
    for (const m of this.molds) m.cyclesToday = 0;
    for (const c of this.cranes) c.liftsToday = 0;
    for (const tr of this.trucks) tr.tripsToday = 0;
    const late = this.countLate();
    if (late > 0) this.pushEvent('warn', `${plural(late, 'piece')} ${late === 1 ? 'is' : 'are'} past the due date`);
  }

  // ---------------------------------------------------------------------------
  // Plan and release
  // ---------------------------------------------------------------------------

  /** Share of the demand mix that needs molds of kind `k`. */
  private kindShare(k: MoldKind): number {
    const f = this.factory;
    let share = 0;
    for (const [type, w] of Object.entries(f.demand.mix)) if (f.pieceTypes[type as Piece['type']].moldKind === k) share += w;
    return share;
  }

  private zeroKinds(): Record<MoldKind, number> {
    return Object.fromEntries(MOLD_KINDS.map((k) => [k, 0])) as Record<MoldKind, number>;
  }

  /**
   * Orders of 3–7 pieces for one project each, `n` pieces in all. `accept` decides per piece
   * whether the plant takes it; `add` receives the accepted ones. Returns the number of orders.
   */
  private makeOrders(n: number, orderedAt: number, dueAt: number, accept: (k: MoldKind) => boolean, add: (pr: PieceRt) => void): number {
    const f = this.factory;
    let orders = 0;
    while (n > 0) {
      const size = Math.min(n, this.rngDemand.int(3, 7));
      n -= size;
      const orderId = `ORD-${String(1000 + this.orderSeq + 1)}`;
      const project = this.rngDemand.pick(this.marketProjects);
      let taken = 0;
      for (let i = 0; i < size; i++) {
        const type = this.rngDemand.weighted(f.demand.mix);
        const spec = f.pieceTypes[type];
        if (!accept(spec.moldKind)) continue;
        taken += 1;
        const num = ++this.pieceSeq;
        const p: Piece = {
          id: `pc-${num}`,
          mark: `${spec.code}-${String(num).padStart(4, '0')}`,
          type,
          orderId,
          projectId: project.id,
          releasedAt: orderedAt,
          dueAt,
          stage: 'planned',
          status: 'waiting',
          progress: 0,
          pos: v3(this.st.receiving.def.queueAt),
          late: false,
          history: [{ stage: 'planned', enteredAt: orderedAt }],
        };
        add({ p, moldKind: spec.moldKind, orderedAt, readyAt: orderedAt, fromT: 0, toT: 0, waitOwn: 0, waitInput: 0 });
        this.createdTotal += 1;
      }
      if (taken > 0) {
        this.orderSeq += 1;
        orders += 1;
      }
    }
    return orders;
  }

  /**
   * The day's production plan. The market asks for `demandPerDay` pieces; the planner books a mold
   * kind only up to ~1.3 days of what the floor has been taking of it, and turns the rest away.
   * That keeps the order book (and so lead times and on-time delivery) steady instead of growing
   * without limit when demand is above capacity.
   */
  private planDay() {
    if (this.plans > 0) {
      for (const k of MOLD_KINDS) this.bookRate[k] = 0.5 * this.bookRate[k] + 0.5 * this.releasedSincePlan[k];
    }
    this.plans += 1;
    this.releasedSincePlan = this.zeroKinds();

    this.planAcc += Math.max(0, this.scenario.demandPerDay);
    let n = Math.floor(this.planAcc);
    this.planAcc -= n;
    // Building sites call off their next pieces first; the market fills the rest of the day's plan.
    const siteBooked = this.callOffSites();
    n = Math.max(0, n - siteBooked);
    const room = this.zeroKinds();
    for (const k of MOLD_KINDS) room[k] = Math.ceil(this.bookRate[k] * C.bookAheadDays) + 1;
    for (const pr of this.backlog) room[pr.moldKind] -= 1;
    let booked = 0;
    let turned = 0;
    const bookedK = this.zeroKinds();
    const turnedK = this.zeroKinds();
    const accept = (k: MoldKind) => {
      if (room[k] <= 0) {
        turned += 1;
        turnedK[k] += 1;
        return false;
      }
      room[k] -= 1;
      booked += 1;
      bookedK[k] += 1;
      return true;
    };
    const orders = this.makeOrders(n, this.t, this.t + this.factory.demand.leadTimeDays * MIN_PER_DAY, accept, (pr) =>
      this.backlog.push(pr),
    );
    for (const k of MOLD_KINDS) {
      const asked = bookedK[k] + turnedK[k];
      if (asked > 0) this.lostShare[k] = 0.5 * this.lostShare[k] + 0.5 * (turnedK[k] / asked);
    }
    this.bookedToday = booked + siteBooked;
    this.turnedAwayToday = turned;
    this.turnedAwayTotal += turned;
    if (this.recording) this.stats.turnedAway += turned;
    if (siteBooked > 0) n += siteBooked;
    if (n > 0) {
      const away = turned > 0 ? ` · ${plural(turned, 'piece')} turned away, plant booked full` : '';
      const sites = siteBooked > 0 ? ` + ${siteBooked} for building sites` : '';
      this.pushEvent(
        turned > 0 ? 'warn' : 'info',
        `Day ${dayOf(this.t)} plan: ${plural(booked, 'piece')} in ${plural(orders, 'order')}${sites}${away}`,
      );
    }
  }

  /** Each site's call-offs become plant pieces in the plan (never turned away). Returns how many. */
  private callOffSites(): number {
    let booked = 0;
    const lead = this.factory.demand.leadTimeDays * MIN_PER_DAY;
    for (const site of this.sites) {
      const project = this.factory.projects.find((p) => p.id === site.def.projectId);
      const plan = site.plan;
      for (const i of site.callOff(this)) {
        const d = site.def.pieces[i]!;
        const type = d.type ?? 'beam';
        const spec = this.factory.pieceTypes[type];
        const num = ++this.pieceSeq;
        const p: Piece = {
          id: `pc-${num}`,
          mark: d.mark,
          type,
          orderId: `${project?.name ?? site.def.name} call-off`,
          projectId: site.def.projectId,
          releasedAt: this.t,
          // Due when the crane needs it (under a plan, pieces are called off well ahead of that).
          dueAt: Math.max(this.t + lead, plan?.needAt[i] ?? 0),
          stage: 'planned',
          status: 'waiting',
          progress: 0,
          pos: v3(this.st.receiving.def.queueAt),
          late: false,
          history: [{ stage: 'planned', enteredAt: this.t }],
          site: { siteId: site.id, index: i },
          weightT: d.weightT,
          concreteM3: d.concreteM3 || spec.concreteM3,
          kindLabel: sitePieceLabel[d.kind],
        };
        const pr: PieceRt = { p, moldKind: spec.moldKind, orderedAt: this.t, readyAt: this.t, fromT: 0, toT: 0, waitOwn: 0, waitInput: 0 };
        if (plan) {
          // Planned pieces join the plan in the order the cranes need them.
          let at = this.backlog.length;
          const rank = this.rank(pr);
          while (at > 0 && this.rank(this.backlog[at - 1]!) > rank) at--;
          this.backlog.splice(at, 0, pr);
        } else this.backlog.push(pr);
        this.createdTotal += 1;
        booked += 1;
      }
    }
    return booked;
  }

  /**
   * Which piece goes first (made, shipped): when a site's crane needs it under a plan, else its due
   * date. The due date stays the customer's, so on-time delivery means the same with or without a plan.
   */
  private rank(pr: PieceRt): number {
    const s = pr.p.site;
    const need = s ? this.siteById.get(s.siteId)?.plan?.needAt[s.index] : undefined;
    return need ?? pr.p.dueAt;
  }

  private siteOf(pr: PieceRt): SiteRt | undefined {
    return pr.p.site ? this.siteById.get(pr.p.site.siteId) : undefined;
  }

  /** Real size of a piece (site pieces: as it lies in the yard), else its type's. */
  dimsOf(p: Piece): { length: number; width: number; height: number } {
    const s = p.site ? this.siteById.get(p.site.siteId)?.def.pieces[p.site.index]?.dims : undefined;
    return s ?? this.factory.pieceTypes[p.type].dims;
  }

  /** Real weight of a piece (site pieces), else its type's. */
  weightOf(p: Piece): number {
    return p.weightT ?? this.factory.pieceTypes[p.type].weightT;
  }

  /**
   * Finished stock already in the yard when the sim starts: orders placed before Day 1 and due over
   * the first days, so trucks have loads while the empty floor fills up.
   */
  private seedStock() {
    const f = this.factory;
    const perDay = Math.round(Math.max(0, this.scenario.demandPerDay) * C.startStockShare);
    if (perDay <= 0 || this.yard.length === 0) return;
    for (let day = 1; day <= Math.max(1, Math.round(f.demand.leadTimeDays) - 1); day++) {
      const due = day * MIN_PER_DAY + f.shifts.dayStartHour * 60;
      this.makeOrders(perDay, due - f.demand.leadTimeDays * MIN_PER_DAY, due, () => true, (pr) => {
        this.pieces.set(pr.p.id, pr);
        this.releasedTotal += 1;
        this.placeInYard(pr);
        this.toYard(pr);
      });
    }
  }

  /**
   * Release planned pieces to rebar receiving in due order. Rebar is only prepared a little ahead
   * of the molds: per mold kind at most `releaseCap` pieces are in steps 1-3 or wait (as a cage)
   * for step 4.
   */
  private release() {
    const recv = this.st.receiving;
    if (this.backlog.length === 0 || recv.queue.length >= recv.slots * 2 + 1) return;
    const ahead = Object.fromEntries(MOLD_KINDS.map((k) => [k, 0])) as Record<MoldKind, number>;
    for (const st of [this.st.receiving, this.st.cutting, this.st.cage]) {
      for (const pr of st.queue) ahead[pr.moldKind] += 1;
      for (const j of st.active) ahead[j.pr.moldKind] += 1;
    }
    for (const pr of this.st.intoMold.queue) ahead[pr.moldKind] += 1;
    for (let i = 0; i < this.backlog.length && recv.queue.length < recv.slots * 2 + 1; ) {
      const pr = this.backlog[i]!;
      if (ahead[pr.moldKind] >= this.releaseCap[pr.moldKind]) {
        i += 1;
        continue;
      }
      this.backlog.splice(i, 1);
      ahead[pr.moldKind] += 1;
      this.releasedSincePlan[pr.moldKind] += 1;
      this.backlogWaits[pr.moldKind].push(this.t - pr.orderedAt);
      pr.p.releasedAt = this.t;
      this.pieces.set(pr.p.id, pr);
      this.releasedTotal += 1;
      this.toStation(pr, 'receiving', this.t);
      if (pr.p.site) this.siteOf(pr)?.onReleased(pr.p.site.index, pr.p.id);
    }
  }

  /** Close the piece's current stage record and open a new one. */
  private pushStage(pr: PieceRt, stage: Piece['stage'], stationId?: string) {
    const h = pr.p.history;
    const last = h[h.length - 1];
    if (last && last.finishedAt === undefined) last.finishedAt = this.t;
    pr.p.stage = stage;
    pr.p.stationId = stationId;
    h.push({ stage, stationId, enteredAt: this.t });
  }

  /** Step 7 done: the piece is stacked in the yard (its stack place is already reserved). */
  private toYard(pr: PieceRt) {
    this.pushStage(pr, 'stacked');
    pr.p.status = 'waiting';
    pr.p.progress = 0;
    pr.readyAt = this.t;
    this.yardStock.push(pr);
    if (pr.p.site) this.siteOf(pr)?.onStacked(pr.p.site.index, this.t);
  }

  /** Put a piece in a station's queue (closing its previous stage record). */
  private toStation(pr: PieceRt, kind: StageKind, readyAt: number, status: PieceStatus = 'waiting') {
    const st = this.st[kind];
    this.pushStage(pr, kind, st.def.id);
    pr.p.status = readyAt > this.t ? 'moving' : status;
    pr.p.progress = 0;
    pr.readyAt = readyAt;
    pr.waitOwn = 0;
    pr.waitInput = 0;
    pr.waitCrane = 0;
    pr.waitConcrete = 0;
    if (pr.mold) pr.mold.stationId = st.def.id;
    st.queue.push(pr);
  }

  // ---------------------------------------------------------------------------
  // Stations
  // ---------------------------------------------------------------------------

  cycleMinutes(def: StationDef, type: Piece['type']): number {
    const c = def.kind === 'curing' && this.scenario.steamCuring && def.steamCycle ? def.steamCycle : def.cycle;
    return this.sample(c, type);
  }

  private sample(c: CycleTime, type: Piece['type']): number {
    const m = c.minutes[type] ?? c.minutes.default;
    return Math.max(1, this.rngProcess.around(m, c.cv));
  }

  /** Work of a step with parts: total minutes and when the crane lift happens (after the first part). */
  private partsWork(def: StationDef, type: Piece['type']): { work: number; craneAt?: number } {
    if (!def.parts?.length) return { work: this.cycleMinutes(def, type) };
    const mins = def.parts.map((p) => Math.max(1, this.rngProcess.around(p.minutes[type] ?? p.minutes.default, def.cycle.cv)));
    return { work: mins.reduce((a, b) => a + b, 0), craneAt: def.needsCrane || def.kind === 'intoMold' ? mins[0] : undefined };
  }

  private freeSlot(st: StationRt): number {
    for (let i = 0; ; i++) if (!st.active.some((j) => j.slot === i)) return i;
  }

  private freeCrew(st: StationRt): number {
    if (!st.manual) return -1;
    for (let i = 0; ; i++) if (!st.active.some((j) => j.crew === i)) return i;
  }

  private freeRack(): number {
    for (let i = 0; ; i++) if (!this.rackUsed.has(i)) return i;
  }

  /** Move cast molds into free curing-rack places, first come first served. */
  private startCuring() {
    const st = this.st.curing;
    while (st.queue.length > 0 && this.rackUsed.size < st.def.capacity) {
      const pr = st.queue[0]!;
      pr.rackSlot = this.freeRack();
      this.rackUsed.add(pr.rackSlot);
      if (pr.mold) this.markMold(pr.mold, C.rackTransfer);
      this.startJob(st, pr, this.cycleMinutes(st.def, pr.p.type), this.t + C.rackTransfer, 'work');
    }
  }

  private startJob(st: StationRt, pr: PieceRt, work: number, arriveAt: number, phase: Job['phase'] = 'arrive'): Job {
    const qi = st.queue.indexOf(pr);
    if (qi >= 0) st.queue.splice(qi, 1);
    const rec = pr.p.history[pr.p.history.length - 1];
    if (rec) {
      rec.startedAt = this.t;
      st.waits.push(this.t - rec.enteredAt);
    }
    st.ownWaits.push(pr.waitOwn);
    if (st.kind === 'intoMold') {
      this.moldWaits[pr.moldKind].push(pr.waitInput);
      this.moldWaitAll.push(pr.waitInput);
    }
    if (st.def.needsCrane || st.kind === 'intoMold' || st.kind === 'pouring')
      (this.craneQueueWaitsAt[st.def.id] ??= new RollingMean(C.waitWindow)).push(pr.waitCrane ?? 0);
    if (st.kind === 'pouring') this.concreteQueueWaits.push(pr.waitConcrete ?? 0);
    const crew = this.freeCrew(st);
    // Who did it: the piece's record names the crew (people are mapped to crews in src/people).
    if (rec && st.manual && crew >= 0) rec.crewId = `crew-${st.def.id}-${crew + 1}`;
    const job: Job = {
      pr,
      slot: this.freeSlot(st),
      crew,
      phase,
      arriveAt,
      progressed: false,
      work,
      done: 0,
      batches: 0,
      batchesIn: 0,
      rework: false,
    };
    st.active.push(job);
    pr.job = job;
    pr.p.status = 'inProcess';
    pr.p.progress = 0;
    return job;
  }

  private finishJob(st: StationRt, job: Job) {
    st.active.splice(st.active.indexOf(job), 1);
    st.processedToday += 1;
    const rec = job.pr.p.history[job.pr.p.history.length - 1];
    if (rec) rec.finishedAt = this.t;
    job.pr.job = undefined;
    job.pr.p.progress = 1;
  }

  /**
   * Crews free for pieces: at receiving one crew is kept for a rebar truck that is waiting (it takes
   * the next crew to finish a piece) and is busy while the truck is unloaded.
   */
  slotsFor(st: StationRt): number {
    const ph = this.delivery?.phase;
    return st.kind === 'receiving' && (ph === 'waiting' || ph === 'unloading') ? Math.max(0, st.slots - 1) : st.slots;
  }

  private startJobs(st: StationRt, on: boolean) {
    if (!st.manual) return;
    if (!on || isDown(st.failure)) return;
    const slots = this.slotsFor(st);
    for (let i = 0; i < st.queue.length && st.active.length < slots; ) {
      const pr = st.queue[i]!;
      if (pr.readyAt > this.t || !this.tryStart(st, pr)) {
        i += 1;
        continue;
      }
      // tryStart removed it from the queue; keep i.
    }
  }

  /** Start `pr` at `st` if its inputs are there. */
  private tryStart(st: StationRt, pr: PieceRt): boolean {
    switch (st.kind) {
      case 'intoMold': {
        const m = this.molds.find((x) => x.def.kind === pr.moldKind && x.phase === 'empty' && !x.broken);
        if (!m) return false;
        const { work, craneAt } = this.partsWork(st.def, pr.p.type);
        this.markMold(m, C.moldTransfer);
        const job = this.startJob(st, pr, work, this.t + C.moldTransfer);
        job.craneAt = craneAt;
        m.piece = pr;
        m.stationId = st.def.id;
        m.phase = 'cleaning';
        pr.mold = m;
        pr.p.moldId = m.def.id;
        return true;
      }
      case 'stacking': {
        if (pr.curedAt !== undefined) this.readyWaits[pr.moldKind].push(this.t - pr.curedAt);
        const { work, craneAt } = this.partsWork(st.def, pr.p.type);
        if (pr.mold) this.markMold(pr.mold, C.rackTransfer);
        const job = this.startJob(st, pr, work, this.t + C.rackTransfer);
        job.craneAt = craneAt;
        if (pr.rackSlot !== undefined) this.rackUsed.delete(pr.rackSlot);
        pr.rackSlot = undefined;
        if (pr.mold) pr.mold.stationId = st.def.id;
        return true;
      }
      default: {
        // Never start a pour that would be cut off by the end of the shift.
        if (st.kind === 'pouring' && this.shiftLeft() < C.castCutoffMin) return false;
        const work = this.cycleMinutes(st.def, pr.p.type);
        if (pr.mold) this.markMold(pr.mold, 1);
        else this.markPiece(pr, C.rebarMove);
        this.startJob(st, pr, work, this.t + (pr.mold ? 1 : C.rebarMove));
        if (pr.mold) pr.mold.stationId = st.def.id;
        return true;
      }
    }
  }

  private progressStations(dt: number, on: boolean) {
    for (const st of this.downstream) {
      if (st.active.length === 0) continue;
      for (const job of [...st.active]) {
        job.progressed = false;
        // A pour that has started is finished in overtime: concrete cannot wait for the morning.
        const overtime = !on && st.kind === 'pouring' && job.batches > 0;
        const canWork = st.manual ? (on || overtime) && !isDown(st.failure) : true;
        if (!canWork) continue;
        if (job.phase === 'arrive') {
          if (this.t < job.arriveAt) continue;
          this.enterWork(st, job);
        }
        if (job.phase !== 'work') continue;
        let limit = job.batches > 0 ? (job.work * job.batchesIn) / job.batches : job.work;
        // Work stops at the crane point until the lift is done.
        if (job.craneAt !== undefined && !job.craneDone) limit = Math.min(limit, job.craneAt);
        if (job.done < limit) {
          job.done = Math.min(limit, job.done + dt);
          job.progressed = true;
        }
        job.pr.p.progress = Math.min(1, job.done / job.work);
        if (job.craneAt !== undefined && !job.craneDone && !job.craneAsked && job.done >= job.craneAt - 1e-9) {
          this.atCranePoint(st, job);
          continue;
        }
        if (job.done >= job.work - 1e-9 && job.batchesIn >= job.batches) this.completeWork(st, job);
      }
    }
  }

  private enterWork(st: StationRt, job: Job) {
    const pr = job.pr;
    pr.p.status = 'inProcess';
    job.phase = 'work';
    switch (st.kind) {
      case 'pouring':
        if (pr.mold) pr.mold.phase = 'casting';
        this.requestConcrete(job);
        break;
      case 'stacking':
        if (pr.mold) pr.mold.phase = 'demolding';
        break;
      default:
        break;
    }
  }

  /** The first part of a step's work is done and the crane is needed. */
  private atCranePoint(st: StationRt, job: Job) {
    const pr = job.pr;
    if (st.kind === 'intoMold') {
      if (pr.mold) pr.mold.phase = 'prepared';
      job.craneAsked = true;
      job.phase = 'crane';
      this.requestCage(job);
      return;
    }
    if (st.kind === 'stacking') {
      // Check after stripping: a small share of pieces need a patch before they leave.
      const rate = st.def.defectRate ?? 0;
      if (!job.rework && rate > 0 && this.rngProcess.next() < rate) {
        job.rework = true;
        const patch = Math.max(5, (st.def.parts?.[0]?.minutes.default ?? 20) * C.reworkFactor * this.rngProcess.around(1, 0.3));
        job.work += patch;
        job.craneAt = (job.craneAt ?? 0) + patch;
        pr.p.defect = true;
        pr.p.status = 'rework';
        st.defectsToday += 1;
        this.reworkTotal += 1;
        this.pushEvent('warn', `${pr.p.mark}: surface defect found at demolding — patching`, 'piece', pr.p.id);
        return;
      }
      job.craneAsked = true;
      job.phase = 'crane';
      pr.p.status = 'inProcess';
      this.requestDemold(job);
      return;
    }
    job.craneDone = true;
  }

  private completeWork(st: StationRt, job: Job) {
    const pr = job.pr;
    const m = pr.mold;
    switch (st.kind) {
      case 'receiving':
        this.markPiece(pr, C.rebarMove);
        this.finishJob(st, job);
        this.toStation(pr, 'cutting', this.t + C.rebarMove);
        return;
      case 'cutting':
        this.markPiece(pr, C.rebarMove);
        this.finishJob(st, job);
        this.toStation(pr, 'cage', this.t + C.rebarMove);
        return;
      case 'cage':
        this.markPiece(pr, C.cageToBuffer);
        this.finishJob(st, job);
        this.toStation(pr, 'intoMold', this.t + C.cageToBuffer);
        this.cageBuffer.push(pr);
        return;
      case 'intoMold':
        if (m) this.markMold(m, C.moldTransfer);
        this.finishJob(st, job);
        this.toStation(pr, 'pouring', this.t + C.moldTransfer);
        return;
      case 'pouring': {
        if (pr.p.site) this.siteOf(pr)?.onCast(pr.p.site.index, this.t, m?.def.id);
        if (m) this.markMold(m, C.rackTransfer);
        this.finishJob(st, job);
        this.toStation(pr, 'curing', this.t + C.rackTransfer);
        if (m) {
          m.phase = 'curing';
          m.stationId = this.st.curing.def.id;
        }
        // Curing starts as soon as the pour ends, if the rack has a free place.
        this.startCuring();
        return;
      }
      case 'curing':
        pr.curedAt = this.t;
        this.finishJob(st, job);
        if (m) m.phase = 'ready';
        this.toStation(pr, 'stacking', this.t);
        return;
      case 'stacking':
        // Carried out and set down on its yard stack.
        pr.outFrom = undefined;
        this.finishJob(st, job);
        this.finishedToday += 1;
        this.toYard(pr);
        return;
    }
  }

  // ---------------------------------------------------------------------------
  // Cranes and concrete
  // ---------------------------------------------------------------------------

  private lift(
    base: Omit<CraneReq, 'id' | 'createdAt' | 'phase' | 'phaseT' | 'attached' | 'released' | 'from' | 'startedAt' | 'pickMin' | 'dropMin'>,
    pickExtra: number,
    dropMin?: number,
  ) {
    const req: CraneReq = {
      ...base,
      id: ++this.reqSeq,
      createdAt: this.t,
      phase: 'toPick',
      phaseT: 0,
      attached: false,
      released: false,
      from: { x: 0, z: 0 },
      startedAt: 0,
      pickMin: 1,
      dropMin: 1,
    };
    const crane = assignCrane(this.cranes, req);
    if (!crane) {
      // No crane can reach the station: the lift happens "by other means" instantly.
      req.onAttach?.(this.cranes[0]!);
      req.onRelease?.(this.cranes[0]!);
      return;
    }
    req.pickMin = crane.def.hookMinutes + pickExtra;
    req.dropMin = dropMin ?? crane.def.hookMinutes;
  }

  private requestCage(job: Job) {
    const pr = job.pr;
    const into = this.st.intoMold;
    this.lift(
      {
        kind: 'cage',
        taskKind: 'move',
        cargo: 'cage',
        priority: 1,
        stationId: into.def.id,
        pieceId: pr.p.id,
        pick: () => this.piecePos(pr),
        drop: () => this.slotPos(into, job.slot),
        onAttach: (c) => {
          pr.carriedBy = c;
          pr.p.craneId = c.def.id;
          pr.p.status = 'moving';
          const i = this.cageBuffer.indexOf(pr);
          if (i >= 0) this.cageBuffer.splice(i, 1);
        },
        onRelease: () => {
          pr.carriedBy = undefined;
          pr.p.craneId = undefined;
          pr.p.status = 'inProcess';
          if (pr.mold) pr.mold.phase = 'rebar';
          job.phase = 'work';
          job.craneDone = true;
        },
      },
      0,
    );
  }

  /** Step 7: the hall crane lifts the stripped piece out of its mold onto the outbound cart. */
  private requestDemold(job: Job) {
    const pr = job.pr;
    const st = this.st.stacking;
    const drop = st.def.dropAt ?? st.def.queueAt;
    this.lift(
      {
        kind: 'demold',
        taskKind: 'demold',
        cargo: 'piece',
        priority: 2,
        stationId: st.def.id,
        pieceId: pr.p.id,
        pick: () => this.slotPos(st, job.slot),
        drop: () => drop,
        onAttach: (c) => {
          const m = pr.mold;
          if (m) {
            this.markMold(m, C.moldReturn);
            m.piece = undefined;
            m.stationId = undefined;
            m.phase = 'returning';
            m.readyAt = this.t + C.moldReturn;
            m.cyclesToday += 1;
          }
          pr.mold = undefined;
          pr.p.moldId = undefined;
          pr.carriedBy = c;
          pr.p.craneId = c.def.id;
          pr.p.status = 'moving';
        },
        onRelease: () => {
          pr.carriedBy = undefined;
          pr.p.craneId = undefined;
          pr.p.status = 'inProcess';
          // The crew now carries it out to the stack it will sit on.
          pr.outFrom = v3(drop);
          this.placeInYard(pr);
          job.phase = 'work';
          job.craneDone = true;
        },
      },
      C.demoldLift,
    );
  }

  private requestLoad(job: Job, truck: TruckRt) {
    const pr = job.pr;
    this.lift(
      {
        kind: 'load',
        taskKind: 'load',
        cargo: 'piece',
        priority: 2,
        stationId: YARD,
        pieceId: pr.p.id,
        pick: () => this.piecePos(pr),
        drop: () => truck.pos,
        onAttach: (c) => {
          this.removeFromYard(pr);
          pr.carriedBy = c;
          pr.p.craneId = c.def.id;
          pr.p.status = 'moving';
        },
        onRelease: () => {
          pr.carriedBy = undefined;
          pr.p.craneId = undefined;
          pr.truck = truck;
          pr.p.truckId = truck.def.id;
          truck.pieces.push(pr);
          pr.p.status = 'inProcess';
          job.phase = 'work';
        },
      },
      0,
    );
  }

  private requestConcrete(job: Job) {
    const m3 = job.pr.p.concreteM3 ?? this.factory.pieceTypes[job.pr.p.type].concreteM3;
    const bp = this.factory.batchingPlant;
    const batches = Math.max(1, Math.ceil(m3 / bp.mixerM3 - 1e-9));
    job.batches = batches;
    job.batchesIn = 0;
    this.batching.queue.push({ job, batches, m3PerBatch: m3 / batches, queuedAt: this.t, started: false });
  }

  private requestBucket(r: BatchReq) {
    const job = r.job;
    const casting = this.st.pouring;
    const b = this.batching;
    this.lift(
      {
        kind: 'bucket',
        taskKind: 'move',
        cargo: 'bucket',
        priority: 3,
        stationId: casting.def.id,
        pieceId: job.pr.p.id,
        pick: () => this.factory.batchingPlant.deliveryPoint,
        drop: () => this.slotPos(casting, job.slot),
        onAttach: () => {
          b.status = 'idle';
          b.cur = undefined;
          r.batches -= 1;
          if (r.batches <= 0) b.queue.splice(b.queue.indexOf(r), 1);
          b.batchesToday += 1;
        },
        onRelease: () => {
          job.batchesIn += 1;
          b.m3Today += r.m3PerBatch;
        },
      },
      0,
      C.pourPerBatch,
    );
  }

  private progressCranes(dt: number, on: boolean) {
    for (const c of this.cranes) {
      if (!c.enabled) {
        c.status = 'idle';
        continue;
      }
      if (isDown(c.failure)) {
        c.status = 'down';
        continue;
      }
      const waits = (sid: string, w: number) => (this.craneWaitsAt[sid] ??= new RollingMean(C.waitWindow)).push(w);
      // Off shift a crane finishes the lift in hand and serves pours in progress, nothing else.
      if (on) stepCrane(c, dt, this.t, waits);
      else stepCrane(c, dt, this.t, waits, (r) => r.kind === 'bucket');
    }
  }

  private progressBatching(dt: number, on: boolean) {
    const b = this.batching;
    if (isDown(b.failure)) {
      if (b.status !== 'delivering') b.status = 'down';
      return;
    }
    if (b.status === 'down') b.status = b.cur ? 'mixing' : 'idle';
    // Every queued batch belongs to a pour in progress, so off shift the plant still mixes those.
    if (!on && !b.cur && b.queue.length === 0) return;
    if (b.status === 'idle') {
      const r = b.queue[0];
      if (!r) return;
      if (!r.started) {
        r.started = true;
        b.waits.push(this.t - r.queuedAt);
      }
      b.cur = r;
      b.status = 'mixing';
      b.mixTotal = b.mixLeft = this.rngProcess.around(this.factory.batchingPlant.batchMinutes, 0.1);
    }
    if (b.status === 'mixing') {
      b.mixLeft -= dt;
      if (b.mixLeft <= 0 && b.cur) {
        b.status = 'delivering';
        this.requestBucket(b.cur);
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Yard, dispatch and trucks
  // ---------------------------------------------------------------------------

  private placeInYard(pr: PieceRt) {
    let best = -1;
    let bestScore = Infinity;
    for (let i = 0; i < this.yard.length; i++) {
      const s = this.yard[i]!;
      if (s.length >= this.stackMax(pr)) continue;
      const same = s.length > 0 && s[0]!.p.projectId === pr.p.projectId && s[0]!.p.type === pr.p.type;
      const score = (same ? 0 : s.length === 0 ? 1 : 3) + s.length * 0.1;
      if (score < bestScore) {
        best = i;
        bestScore = score;
      }
    }
    if (best < 0) {
      // Yard full: stack on the lowest pile.
      best = this.yard.reduce((bi, s, i) => (s.length < this.yard[bi]!.length ? i : bi), 0);
    }
    if (this.yard.length === 0) return;
    this.yard[best]!.push(pr);
    pr.yardSlot = best;
  }

  /** How high pieces like this one may be stacked: tall pieces (standing footings) one per place. */
  private stackMax(pr: PieceRt): number {
    const h = this.dimsOf(pr.p).height;
    return Math.max(1, Math.min(C.yardStackMax, Math.floor(2.6 / Math.max(0.1, h))));
  }

  private removeFromYard(pr: PieceRt) {
    if (pr.yardSlot === undefined) return;
    const s = this.yard[pr.yardSlot];
    if (s) s.splice(s.indexOf(pr), 1);
    pr.yardSlot = undefined;
  }

  private truckAtBay(): TruckRt | undefined {
    return this.trucks.find((t) => t.phase === 'toBay' || t.phase === 'atBay');
  }

  /** In the yard, free, and due soon enough that the building site wants it (or overdue). */
  private shippable(pr: PieceRt): boolean {
    if (pr.reserved || pr.readyAt > this.t) return false;
    // A building site takes its pieces as soon as its laydown has room.
    const site = this.siteOf(pr);
    if (site) return site.takes(pr.p.site!.index);
    return pr.p.dueAt - this.t <= C.shipAheadMin;
  }

  /**
   * Project to load next. Precast loads are planned full: a truck goes once a project has a good
   * load waiting, or when waiting for the next delivery window would make its earliest piece late.
   */
  private pickProject(capT: number): string | undefined {
    const groups = new Map<string, { t: number; due: number }>();
    for (const pr of this.yardStock) {
      if (!this.shippable(pr)) continue;
      const g = groups.get(pr.p.projectId) ?? { t: 0, due: Infinity };
      g.t += this.weightOf(pr.p);
      g.due = Math.min(g.due, this.rank(pr));
      groups.set(pr.p.projectId, g);
    }
    const next = this.nextWindowStart();
    // A site with a plan gets planned loads: its pieces wait for a fuller truck until the crane
    // would soon need them (or the window closes), instead of going one by one.
    const hold = this.windowLeft() > C.planHoldMin ? this.t + C.planHoldMin : next;
    let best: string | undefined;
    let bestDue = Infinity;
    for (const [pid, g] of groups) {
      const travel = this.factory.projects.find((p) => p.id === pid)?.travelMinutes ?? 30;
      const planned = this.sites.some((s) => s.def.projectId === pid && s.plan);
      const lastChance = g.due <= (planned ? Math.min(hold, next) : next) + travel + C.lastChanceMarginMin;
      const ok = g.t >= C.minLoadShare * capT || lastChance;
      if (ok && g.due < bestDue) {
        best = pid;
        bestDue = g.due;
      }
    }
    return best;
  }

  private dispatch(on: boolean) {
    const L = this.factory.layout;
    const roadZ = L.roads[0]?.[0]?.z ?? L.truckBay.z;
    const open = on && this.windowLeft() > 0;
    const truck = this.truckAtBay();
    if (!truck) {
      if (!open) return;
      const parked = this.trucks.find((t) => t.phase === 'parked');
      const project = this.pickProject(parked?.def.capacityT ?? 24);
      if (!project) return;
      if (!parked) {
        this.noTruck = true;
        return;
      }
      parked.phase = 'toBay';
      parked.projectId = project;
      parked.path = [
        { x: parked.parking.x, z: roadZ },
        { x: L.truckBay.x, z: roadZ },
        { ...L.truckBay },
      ];
      return;
    }
    if (truck.phase !== 'atBay' || this.loadJob) return;
    if (!open) {
      if (truck.pieces.length > 0) this.depart(truck);
      else this.sendToParking(truck);
      return;
    }
    const cap = truck.def.capacityT;
    let next: PieceRt | undefined;
    for (const pr of this.yardStock) {
      if (!this.shippable(pr) || pr.p.projectId !== truck.projectId) continue;
      if (truck.loadT + this.weightOf(pr.p) > cap + 1e-9) continue;
      if (!next || this.rank(pr) < this.rank(next)) next = pr;
    }
    if (!next) {
      if (truck.pieces.length > 0) this.depart(truck);
      else this.sendToParking(truck);
      return;
    }
    next.reserved = true;
    truck.loadT += this.weightOf(next.p);
    if (next.p.site) this.siteOf(next)?.onLoaded(next.p.site.index, this.t);
    // Leaves the free stock now; it stays on its yard stack until the gantry lifts it.
    this.yardStock.splice(this.yardStock.indexOf(next), 1);
    this.pushStage(next, 'shipping');
    next.p.status = 'waiting';
    next.p.progress = 0;
    const job: Job = {
      pr: next,
      slot: 0,
      crew: 0,
      phase: 'crane',
      arriveAt: this.t,
      progressed: false,
      work: this.sample(this.factory.truckLoading ?? DEFAULT_LOADING, next.p.type),
      done: 0,
      batches: 0,
      batchesIn: 0,
      rework: false,
    };
    this.loadJob = job;
    next.job = job;
    this.requestLoad(job, truck);
  }

  /** Strapping the piece down once the gantry has set it on the truck (yard crew, on shift). */
  private progressLoading(dt: number, on: boolean) {
    const job = this.loadJob;
    if (!job || job.phase !== 'work') return;
    job.progressed = false;
    if (!on) return;
    job.done = Math.min(job.work, job.done + dt);
    job.progressed = true;
    job.pr.p.progress = job.done / job.work;
    if (job.done >= job.work - 1e-9) {
      job.pr.job = undefined;
      job.pr.p.status = 'moving';
      this.loadJob = undefined;
    }
  }

  private depart(tr: TruckRt) {
    const L = this.factory.layout;
    const roadZ = L.roads[0]?.[0]?.z ?? L.truckBay.z;
    tr.phase = 'toExit';
    tr.path = [{ x: L.truckBay.x, z: roadZ }, { ...L.siteExit }];
    tr.tripsToday += 1;
    const load = tr.loadT / tr.def.capacityT;
    this.truckLoads.push(load);
    if (this.recording) {
      this.stats.truckTrips += 1;
      this.stats.truckLoadSum += load;
    }
    for (const pr of tr.pieces) pr.p.status = 'moving';
    const project = this.factory.projects.find((p) => p.id === tr.projectId);
    this.pushEvent(
      'info',
      `${tr.def.name} left for ${project?.name ?? 'site'} with ${plural(tr.pieces.length, 'piece')} (${tr.loadT.toFixed(1)} t)`,
      'truck',
      tr.def.id,
    );
  }

  private sendToParking(tr: TruckRt) {
    const L = this.factory.layout;
    const roadZ = L.roads[0]?.[0]?.z ?? L.truckBay.z;
    tr.phase = 'toPark';
    tr.projectId = undefined;
    tr.loadT = 0;
    tr.path = [{ x: tr.pos.x, z: roadZ }, { x: tr.parking.x, z: roadZ }, { ...tr.parking }];
  }

  private moveTrucks(dt: number) {
    for (const tr of this.trucks) {
      if (tr.path.length > 0) {
        let budget = C.truckSpeed * dt;
        while (budget > 0 && tr.path.length > 0) {
          const target = tr.path[0]!;
          const d = dist2(tr.pos, target);
          if (d > 1e-6) tr.heading = Math.atan2(-(target.z - tr.pos.z), target.x - tr.pos.x);
          if (d <= budget) {
            tr.pos = { x: target.x, z: target.z };
            tr.path.shift();
            budget -= d;
          } else {
            tr.pos = { x: tr.pos.x + ((target.x - tr.pos.x) / d) * budget, z: tr.pos.z + ((target.z - tr.pos.z) / d) * budget };
            budget = 0;
          }
        }
        if (tr.path.length === 0) this.arrive(tr);
        continue;
      }
      if (this.t < tr.legEnd) continue;
      const project = this.factory.projects.find((p) => p.id === tr.projectId);
      const travel = project?.travelMinutes ?? 30;
      if (tr.phase === 'away') {
        this.deliver(tr);
        tr.phase = 'atSite';
        tr.legStart = this.t;
        tr.legEnd = this.t + C.siteUnloadFixed + C.siteUnloadPerPiece * tr.pieces.length;
      } else if (tr.phase === 'atSite') {
        this.finishUnload(tr);
        tr.phase = 'back';
        tr.legStart = this.t;
        tr.legEnd = this.t + this.rngTrucks.around(travel, 0.15);
      } else if (tr.phase === 'back') {
        const L = this.factory.layout;
        const roadZ = L.roads[0]?.[0]?.z ?? L.truckBay.z;
        tr.phase = 'toPark';
        tr.projectId = undefined;
        tr.pos = { ...L.siteExit };
        tr.path = [{ x: tr.parking.x, z: roadZ }, { ...tr.parking }];
      }
    }
  }

  private arrive(tr: TruckRt) {
    if (tr.phase === 'toBay') tr.phase = 'atBay';
    else if (tr.phase === 'toPark') tr.phase = 'parked';
    else if (tr.phase === 'toExit') {
      const project = this.factory.projects.find((p) => p.id === tr.projectId);
      tr.phase = 'away';
      tr.legStart = this.t;
      tr.legEnd = this.t + this.rngTrucks.around(project?.travelMinutes ?? 30, 0.15);
    }
  }

  /** Truck reached the building site: pieces count as delivered on arrival. */
  private deliver(tr: TruckRt) {
    let late = 0;
    for (const pr of tr.pieces) {
      const p = pr.p;
      const rec = p.history[p.history.length - 1];
      if (rec && rec.finishedAt === undefined) rec.finishedAt = this.t;
      p.stage = 'delivered';
      p.status = 'done';
      p.stationId = undefined;
      p.progress = 1;
      p.late = this.t > p.dueAt;
      p.history.push({ stage: 'delivered', enteredAt: this.t, startedAt: this.t, finishedAt: this.t });
      pr.deliveredAt = this.t;
      if (p.site) this.siteOf(pr)?.receive(p.site.index, this.t, tr.def.id);
      // Lead time runs from the order; factory time from release to the floor.
      const leadH = (this.t - pr.orderedAt) / 60;
      const floorH = (this.t - p.releasedAt) / 60;
      if (!pr.dueLogged) {
        pr.dueLogged = true;
        this.dueLog.push({ at: p.dueAt, ok: !p.late });
      }
      this.leadRecent.push(leadH);
      this.factoryRecent.push(floorH);
      this.deliveredTotal += 1;
      this.deliveredToday += 1;
      if (p.late) late += 1;
      if (this.recording) {
        this.stats.delivered += 1;
        this.stats.leadSumH += leadH;
        this.stats.factorySumH += floorH;
        if (!p.late) this.stats.onTime += 1;
      }
    }
    const project = this.factory.projects.find((p) => p.id === tr.projectId);
    this.pushEvent(
      late > 0 ? 'warn' : 'info',
      `${tr.def.name} delivered ${plural(tr.pieces.length, 'piece')} to ${project?.name ?? 'site'}${late ? ` (${late} late)` : ''}`,
      'truck',
      tr.def.id,
    );
  }

  private finishUnload(tr: TruckRt) {
    for (const pr of tr.pieces) {
      pr.truck = undefined;
      pr.p.truckId = undefined;
      pr.reserved = false;
    }
    tr.pieces = [];
    tr.loadT = 0;
  }

  // ---------------------------------------------------------------------------
  // Waits, utilization, failures, bottleneck
  // ---------------------------------------------------------------------------

  private accountWaits(dt: number, on: boolean) {
    const freeKinds = new Set<MoldKind>();
    for (const m of this.molds) if (m.phase === 'empty') freeKinds.add(m.def.kind);
    for (const st of this.stationList) {
      if (st.queue.length === 0) continue;
      const full = st.active.length >= this.slotsFor(st) || isDown(st.failure);
      // When every slot is taken, blame the wait on what holds the slots up.
      let blame: 'own' | 'crane' | 'concrete' = 'own';
      if (full && !isDown(st.failure)) {
        if (st.active.some((j) => j.phase === 'crane')) blame = 'crane';
        else if (st.active.some((j) => j.phase === 'work' && !j.progressed && j.batches > j.batchesIn)) blame = 'concrete';
      }
      for (const pr of st.queue) {
        if (pr.readyAt > this.t) continue;
        if (pr.p.status === 'moving' && !pr.carriedBy) pr.p.status = 'waiting';
        if (!on || !st.manual) continue;
        if (st.kind === 'intoMold' && !freeKinds.has(pr.moldKind)) pr.waitInput += dt;
        else if (!full) continue;
        else if (blame === 'crane') pr.waitCrane = (pr.waitCrane ?? 0) + dt;
        else if (blame === 'concrete') pr.waitConcrete = (pr.waitConcrete ?? 0) + dt;
        else pr.waitOwn += dt;
      }
    }
  }

  /**
   * Mold is held only because its piece waits for a crew, a crane or concrete before curing.
   * Cured molds waiting for demolding count as busy: that wait comes from the curing / shift
   * rhythm (everything cured overnight is demolded in the morning).
   */
  private moldWaiting(m: MoldRt): boolean {
    const pr = m.piece;
    if (!pr || pr.p.stage === 'curing' || pr.p.stage === 'stacking') return false;
    if (pr.job) return pr.job.phase !== 'arrive' && !pr.job.progressed;
    return pr.readyAt <= this.t;
  }

  private updateUtil(dt: number, on: boolean) {
    const tau = C.utilTau;
    for (const m of this.molds) {
      if (m.phase === 'returning' && this.t >= m.readyAt) m.phase = 'empty';
    }
    for (const st of this.stationList) {
      if (st.manual && !on) continue;
      let busy: number;
      if (st.kind === 'curing') busy = st.active.length / Math.max(1, st.slots);
      else {
        let n = 0;
        for (const j of st.active) if (j.progressed || j.phase === 'arrive') n += 1;
        // Unloading a rebar truck keeps a receiving crew busy.
        if (st.kind === 'receiving' && this.delivery?.phase === 'unloading') n += 1;
        busy = n / Math.max(1, st.slots);
      }
      busy = Math.min(1, busy);
      st.util = ewma(st.util, busy, dt, tau);
      if (this.recording && on) this.stats.stationBusy[st.def.id] = (this.stats.stationBusy[st.def.id] ?? 0) + busy * dt;
    }
    if (!on) return;
    let moldBusy = 0;
    for (const m of this.molds) {
      const busy = m.phase !== 'empty' && m.phase !== 'returning' ? 1 : 0;
      moldBusy += busy;
      m.util = ewma(m.util, busy, dt, tau);
      m.effUtil = ewma(m.effUtil, busy && !this.moldWaiting(m) ? 1 : 0, dt, tau);
    }
    let craneBusy = 0;
    let cranesOn = 0;
    for (const c of this.cranes) {
      if (!c.enabled) continue;
      cranesOn += 1;
      const busy = c.cur ? 1 : 0;
      craneBusy += busy;
      c.util = ewma(c.util, busy, dt, tau);
    }
    const b = this.batching;
    b.util = ewma(b.util, b.status === 'mixing' || b.status === 'delivering' ? 1 : 0, dt, tau);
    if (this.trucks.length) {
      const out = this.trucks.filter((t) => t.phase !== 'parked').length / this.trucks.length;
      this.truckUtil = ewma(this.truckUtil, out, dt, tau);
    }
    this.truckShort = ewma(this.truckShort, this.noTruck ? 1 : 0, dt, tau / 4);
    this.noTruck = false;
    if (this.recording) {
      this.stats.shiftMinutes += dt;
      this.stats.moldBusy += (this.molds.length ? moldBusy / this.molds.length : 0) * dt;
      this.stats.craneBusy += (cranesOn ? craneBusy / cranesOn : 0) * dt;
    }
  }

  private makeFailure(b?: { mtbfHours: number; mttrMinutes: number }): Failure | undefined {
    if (!b || !this.scenario.breakdowns) return undefined;
    const mtbfMin = b.mtbfHours * 60;
    return { mtbfMin, mttrMin: b.mttrMinutes, clock: 0, nextAt: this.expo(mtbfMin), downUntil: 0 };
  }

  private expo(meanMin: number): number {
    return -meanMin * Math.log(1 - this.rngFail.next());
  }

  private stepFailure(f: Failure | undefined, dt: number, operating: boolean, name: string, kind: SelectionKind, id: string) {
    if (!f) return;
    if (f.downUntil > 0) {
      if (this.t >= f.downUntil) {
        f.downUntil = 0;
        this.pushEvent('info', `${name} repaired`, kind, id);
      }
      return;
    }
    if (!operating) return;
    f.clock += dt;
    if (f.clock < f.nextAt) return;
    const repair = Math.max(5, this.rngFail.around(f.mttrMin, 0.4));
    f.downUntil = this.t + repair;
    f.nextAt = f.clock + this.expo(f.mtbfMin);
    this.pushEvent('alert', `${name} broke down — repair about ${formatDuration(repair)}`, kind, id);
  }

  private failures(dt: number, on: boolean) {
    for (const st of this.stationList) {
      const working = on && st.active.some((j) => j.progressed);
      this.stepFailure(st.failure, dt, working, st.def.name, 'station', st.def.id);
    }
    for (const c of this.cranes) {
      this.stepFailure(c.failure, dt, on && c.enabled && !!c.cur, c.def.name, 'crane', c.def.id);
    }
    const b = this.batching;
    this.stepFailure(b.failure, dt, on && b.status === 'mixing', this.factory.batchingPlant.name, 'batchingPlant', this.factory.batchingPlant.id);
  }

  /** Every limiting resource, scored by bottleneck.ts. */
  candidates(): Candidate[] {
    const out: Candidate[] = [];
    for (const st of this.stationList) {
      if (!st.manual) continue;
      const name = st.def.name;
      const down = isDown(st.failure);
      out.push({
        stationId: st.def.id,
        cause: 'station',
        util: st.util,
        waitMin: st.ownWaits.mean,
        waitScale: 240,
        describe: (pct, wait) =>
          `${name} busy ${pct}% — pieces wait ${wait} for a free crew${down ? ' (station is down now)' : ''}`,
      });
    }
    // Each mold kind is its own resource: wall panels can only be cast on tilting tables.
    const curingId = this.st.curing.def.id;
    for (const k of MOLD_KINDS) {
      const ms = this.molds.filter((m) => m.def.kind === k);
      const kindName = moldKindPlural(k);
      const what = piecesOfKind(this.factory, k);
      if (ms.length === 0) {
        if (this.kindShare(k) > 0 && this.scenario.demandPerDay > 0) {
          out.push({
            stationId: curingId,
            cause: 'molds',
            resourceId: k,
            util: 1,
            waitMin: 1,
            waitScale: 1,
            describe: () => `No ${kindName.toLowerCase()} — ${what} cannot be made`,
          });
        }
        continue;
      }
      const type = this.factory.molds.find((d) => d.kind === k)?.fits[0] ?? 'wallPanel';
      const cureDef = this.scenario.steamCuring && this.st.curing.def.steamCycle ? this.st.curing.def.steamCycle : this.st.curing.def.cycle;
      const cureH = Math.round((cureDef.minutes[type] ?? cureDef.minutes.default) / 60);
      const readyMin = this.readyWaits[k].mean;
      out.push({
        stationId: curingId,
        cause: 'molds',
        resourceId: k,
        util: mean(ms.map((m) => m.effUtil)),
        shownUtil: mean(ms.map((m) => m.util)),
        // Orders wait in the plan for this kind, then for a free mold at step 4.
        waitMin: this.backlogWaits[k].mean + this.moldWaits[k].mean,
        waitScale: 720,
        // Pressure: orders of this kind turned away because it is booked full, or pieces queuing for a mold.
        pressure: Math.max(Math.min(1, this.lostShare[k] * 1.5), Math.min(1, this.moldWaits[k].mean / 600)),
        describe: (pct, wait) =>
          readyMin >= 90
            ? `${kindName} (${what}) busy ${pct}% — curing takes ~${cureH} h, then they stand cured ~${Math.round(readyMin / 60)} h until the stacking crew is on shift`
            : `${kindName} (${what}) busy ${pct}% — orders wait ${wait} for a free one; curing takes ~${cureH} h`,
      });
    }
    // The curing rack has a fixed number of places.
    {
      const st = this.st.curing;
      out.push({
        stationId: curingId,
        cause: 'station',
        resourceId: 'rack',
        util: this.rackUsed.size / Math.max(1, st.def.capacity),
        shownUtil: st.util,
        waitMin: Math.max(0, st.waits.mean - C.rackTransfer),
        waitScale: 120,
        describe: (pct, wait) => `Curing rack ${pct}% full — cast molds wait ${wait} for a free place`,
      });
    }
    for (const c of this.cranes) {
      if (!c.enabled) continue;
      let sid = '';
      let worst = -1;
      for (const s of c.serves) {
        const a = this.craneWaitsAt[s];
        if (!a || a.count === 0) continue;
        const w = a.mean + (this.craneQueueWaitsAt[s]?.mean ?? 0);
        if (w > worst) {
          worst = w;
          sid = s;
        }
      }
      if (!sid) sid = [...c.serves].find((s) => this.factory.stations.some((d) => d.id === s && d.needsCrane)) ?? [...c.serves][0] ?? '';
      if (!sid) continue;
      // Truck loading in the yard counts against the last step (where stacked pieces wait).
      if (!this.factory.stations.some((d) => d.id === sid)) sid = this.st.stacking.def.id;
      const name = c.def.name.split(' ')[0];
      let queueWait = 0;
      for (const s of c.serves) queueWait = Math.max(queueWait, this.craneQueueWaitsAt[s]?.mean ?? 0);
      out.push({
        stationId: sid,
        cause: 'crane',
        resourceId: c.def.id,
        util: c.util,
        waitMin: c.waits.mean + queueWait,
        waitScale: 45,
        describe: (pct, wait) => `Crane ${name} busy ${pct}% — work waits ${wait} for the crane`,
      });
    }
    out.push({
      stationId: this.st.pouring.def.id,
      cause: 'concrete',
      resourceId: this.factory.batchingPlant.id,
      util: this.batching.util,
      waitMin: this.batching.waits.mean + this.concreteQueueWaits.mean,
      waitScale: 30,
      describe: (pct, wait) => `Batching plant busy ${pct}% — pouring waits ${wait} for concrete`,
    });
    {
      // Pressure on the fleet: loads that had to go found no truck, and finished pieces going late in the yard.
      let lateInYard = 0;
      for (const pr of this.yardStock) if (pr.p.dueAt < this.t) lateInYard += 1;
      out.push({
        stationId: this.st.stacking.def.id,
        cause: 'trucks',
        resourceId: 'trucks',
        util: this.trucks.length ? this.truckUtil : 1,
        // Share of time a load that had to go found no truck, as minutes per hour.
        waitMin: this.truckShort * 60,
        waitScale: 30,
        pressure: Math.max(Math.min(1, this.truckShort * 2), Math.min(1, lateInYard / 4)),
        describe: (pct) => `Trucks out ${pct}% of the time — ready loads wait for a free truck`,
      });
    }
    return out;
  }

  private updateBottleneck(on: boolean) {
    const prev = this.bottleneck;
    const next = pickBottleneck(this.candidates(), prev);
    this.bottleneck = next;
    if (next && on && prev && bottleneckKey(prev) !== bottleneckKey(next)) {
      this.pushEvent('warn', `Bottleneck moved to ${bottleneckTitle(this.factory, next)}: ${next.reason}`, 'station', next.stationId);
    }
    if (this.recording && on) {
      this.stats.bnSamples += 1;
      if (next) {
        const key = bottleneckKey(next);
        this.stats.bnCount[next.stationId] = (this.stats.bnCount[next.stationId] ?? 0) + 1;
        this.stats.bnKeyCount[key] = (this.stats.bnKeyCount[key] ?? 0) + 1;
        this.stats.bnReason[key] = next.reason;
      }
    }
  }

  /** Log pieces that passed their due date undelivered (each piece is logged once). */
  logOverdue() {
    const miss = (pr: PieceRt) => {
      if (pr.dueLogged || pr.deliveredAt !== undefined || this.t <= pr.p.dueAt) return;
      pr.dueLogged = true;
      this.dueLog.push({ at: pr.p.dueAt, ok: false });
    };
    for (const pr of this.pieces.values()) miss(pr);
    for (const pr of this.backlog) miss(pr);
  }

  /** On-time delivery over pieces that came due in (from, to]: how many, and how many were delivered by then. */
  onTimeIn(from: number, to: number): { due: number; ok: number } {
    let due = 0;
    let ok = 0;
    for (const e of this.dueLog) {
      if (e.at <= from || e.at > to) continue;
      due += 1;
      if (e.ok) ok += 1;
    }
    return { due, ok };
  }

  private cleanup() {
    this.logOverdue();
    const keepFrom = this.t - 12 * MIN_PER_DAY;
    if (this.dueLog.some((e) => e.at < keepFrom)) {
      const kept = this.dueLog.filter((e) => e.at >= keepFrom);
      this.dueLog.length = 0;
      this.dueLog.push(...kept);
    }
    for (const [id, pr] of this.pieces) {
      if (pr.deliveredAt !== undefined && this.t - pr.deliveredAt > C.keepDeliveredMin && !pr.truck) {
        this.pieces.delete(id);
        this.purgedTotal += 1;
      }
    }
  }

  private record(dt: number) {
    this.stats.minutes += dt;
    this.stats.wipSum += this.wip() * dt;
  }

  // ---------------------------------------------------------------------------
  // Derived values
  // ---------------------------------------------------------------------------

  wip(): number {
    return this.releasedTotal - this.deliveredTotal;
  }

  countLate(): number {
    let n = 0;
    for (const pr of this.pieces.values()) if (pr.deliveredAt === undefined && this.t > pr.p.dueAt) n += 1;
    for (const pr of this.backlog) if (this.t > pr.p.dueAt) n += 1;
    return n;
  }

  pushEvent(level: EventLevel, text: string, kind?: SelectionKind, id?: string) {
    this.events.unshift({ id: `ev-${++this.eventSeq}`, t: this.t, level, text, ref: kind && id ? { kind, id } : undefined });
    if (this.events.length > 50) this.events.length = 50;
  }

  // ---------------------------------------------------------------------------
  // Positions (for drawing)
  // ---------------------------------------------------------------------------

  private markPiece(pr: PieceRt, minutes: number) {
    pr.from = this.piecePos(pr);
    pr.fromT = this.t;
    pr.toT = this.t + minutes;
  }

  private markMold(m: MoldRt, minutes: number) {
    m.from = this.moldPos(m);
    m.fromT = this.t;
    m.toT = this.t + minutes;
  }

  slotPos(st: StationRt, slot: number): Vec2 {
    const fp = st.def.footprint;
    switch (st.kind) {
      case 'cage':
        // Assembly benches side by side along x, cages lying along z; waiting bars at the east end.
        return benchSlot({ ...fp, x: fp.x - 2, z: fp.z + 1, w: 12 }, slot, st.def.capacity);
      case 'receiving':
      case 'cutting':
        // Sorting places / machines in a row along z (bars lying along x); waiting bars at the east end.
        return stationSlot({ ...fp, x: fp.x - 2, d: fp.d - 2 }, slot, st.def.capacity);
      case 'stacking':
        // Demolding bays in the north part of the step (the south part is the outbound area).
        return stationSlot({ x: fp.x, z: -8, w: fp.w, d: 14 }, slot, st.def.capacity);
      default:
        return stationSlot(fp, slot, st.def.capacity);
    }
  }

  piecePos(pr: PieceRt): Vec3 {
    const target = this.pieceTarget(pr);
    if (pr.from && this.t < pr.toT && pr.toT > pr.fromT) return lerp3(pr.from, target, (this.t - pr.fromT) / (pr.toT - pr.fromT));
    return target;
  }

  /** Bars waiting at a rebar step: small bundles stacked at the east end of the station. */
  private rebarQueuePos(st: StationRt, pr: PieceRt): Vec3 {
    const i = Math.max(0, st.queue.indexOf(pr));
    return st.kind === 'cage'
      ? stackPos(st.def.queueAt, i, { perLayer: 3, spacing: 0.9, dy: 0.25, alongX: true })
      : stackPos(st.def.queueAt, i, { perLayer: 3, spacing: 1, dy: 0.25 });
  }

  private pieceTarget(pr: PieceRt): Vec3 {
    const L = this.factory.layout;
    const p = pr.p;
    if (pr.carriedBy) {
      const c = pr.carriedBy;
      return { x: c.x, y: Math.max(0, c.hookY - 1.2), z: c.z };
    }
    if (pr.truck) return this.onTruckPos(pr.truck, pr.truck.pieces.indexOf(pr));
    const stage = p.stage;
    if (stage === 'planned' || stage === 'receiving' || stage === 'cutting' || stage === 'cage') {
      const st = this.st[stage === 'planned' ? 'receiving' : stage];
      if (pr.job) return v3(this.slotPos(st, pr.job.slot), stage === 'cage' ? 0.8 : 0.9);
      return this.rebarQueuePos(st, pr);
    }
    if (stage === 'intoMold' && !(pr.job?.craneDone && pr.mold)) return this.bufferPos(pr);
    if (stage === 'intoMold' || stage === 'pouring' || stage === 'curing' || stage === 'stacking') {
      if (pr.mold) {
        const m = this.moldPos(pr.mold);
        return { x: m.x, y: m.y + MOLD_DECK, z: m.z };
      }
      if (stage === 'stacking' && pr.job && pr.outFrom) {
        // Carried from the outbound cart to its yard stack as the last part of the work.
        const job = pr.job;
        const start = job.craneAt ?? 0;
        const f = Math.min(1, Math.max(0, (job.done - start) / Math.max(1e-6, job.work - start)));
        return lerp3(pr.outFrom, this.yardPos(pr), f);
      }
      return v3(this.st[stage].def.queueAt);
    }
    if (stage === 'stacked' || stage === 'shipping') return this.yardPos(pr);
    return v3(L.siteExit);
  }

  private bufferPos(pr: PieceRt): Vec3 {
    const i = Math.max(0, this.cageBuffer.indexOf(pr));
    return stackPos(this.st.intoMold.def.queueAt, i, { perLayer: 2, spacing: 2.4, dy: 0.45 });
  }

  private yardPos(pr: PieceRt): Vec3 {
    const L = this.factory.layout;
    if (pr.yardSlot === undefined) return v3(L.yard);
    const slot = L.yardSlots[pr.yardSlot]!;
    const stack = this.yard[pr.yardSlot]!;
    let y = 0;
    for (const o of stack) {
      if (o === pr) break;
      y += this.dimsOf(o.p).height + 0.12;
    }
    return { x: slot.x, y, z: slot.z };
  }

  private onTruckPos(tr: TruckRt, i: number): Vec3 {
    const dx = Math.cos(tr.heading);
    const dz = -Math.sin(tr.heading);
    const back = -1.2;
    return { x: tr.pos.x + dx * back, y: 1.3 + Math.max(0, i) * 0.35, z: tr.pos.z + dz * back };
  }

  moldPos(m: MoldRt): Vec3 {
    const target = this.moldTarget(m);
    if (m.from && this.t < m.toT && m.toT > m.fromT) return lerp3(m.from, target, (this.t - m.fromT) / (m.toT - m.fromT));
    return target;
  }

  private moldTarget(m: MoldRt): Vec3 {
    const pr = m.piece;
    if (!pr) {
      let level = 0;
      for (const o of this.molds) {
        if (o === m) break;
        if (o.def.kind === m.def.kind && !o.piece) level += 1;
      }
      return moldStorePos(this.factory.layout.moldStore, m.def.kind, level);
    }
    const stage = pr.p.stage;
    if (stage === 'curing' || (stage === 'stacking' && !pr.job)) return rackSlot(this.st.curing.def.footprint, pr.rackSlot ?? 0);
    if (stage === 'intoMold' || stage === 'pouring' || stage === 'stacking') {
      const st = this.st[stage];
      if (pr.job) return v3(this.slotPos(st, pr.job.slot));
      return moldQueuePos(st.def.queueAt, Math.max(0, st.queue.indexOf(pr)));
    }
    return moldStorePos(this.factory.layout.moldStore, m.def.kind, 0);
  }

  // ---------------------------------------------------------------------------
  // Snapshot and checks
  // ---------------------------------------------------------------------------

  snapshot(): SimSnapshot {
    return buildSnapshot(this);
  }

  /** Where every piece is; used by tests to prove nothing is lost or duplicated. */
  audit(): { created: number; backlog: number; live: number; delivered: number; purged: number; problems: string[] } {
    const problems: string[] = [];
    const seen = new Map<string, number>();
    const mark = (pr: PieceRt, where: string) => {
      seen.set(pr.p.id, (seen.get(pr.p.id) ?? 0) + 1);
      if ((seen.get(pr.p.id) ?? 0) > 1) problems.push(`${pr.p.id} also in ${where}`);
    };
    for (const pr of this.backlog) mark(pr, 'backlog');
    for (const st of this.stationList) {
      for (const pr of st.queue) mark(pr, `${st.kind} queue`);
      for (const j of st.active) mark(j.pr, `${st.kind} active`);
    }
    for (const pr of this.yardStock) mark(pr, 'yard');
    if (this.loadJob) mark(this.loadJob.pr, 'loading');
    for (const tr of this.trucks) for (const pr of tr.pieces) if (!pr.job && pr.deliveredAt === undefined) mark(pr, `truck ${tr.def.id}`);
    let live = 0;
    let delivered = 0;
    for (const pr of this.pieces.values()) {
      if (pr.deliveredAt !== undefined) {
        delivered += 1;
        continue;
      }
      live += 1;
      const n = seen.get(pr.p.id) ?? 0;
      if (n !== 1) problems.push(`${pr.p.id} (${pr.p.stage}) found in ${n} places`);
    }
    for (const m of this.molds) {
      if (m.piece && m.piece.mold !== m) problems.push(`mold ${m.def.id} and piece ${m.piece.p.id} disagree`);
    }
    for (const pr of this.pieces.values()) {
      if (pr.mold && pr.mold.piece !== pr) problems.push(`piece ${pr.p.id} points at mold ${pr.mold.def.id} that holds another`);
    }
    return { created: this.createdTotal, backlog: this.backlog.length, live, delivered, purged: this.purgedTotal, problems };
  }
}
