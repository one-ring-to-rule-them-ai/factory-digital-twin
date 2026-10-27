/** Runtime (mutable, engine-internal) state. Snapshots copy what the UI needs out of these. */
import type {
  CraneCargo,
  CraneDef,
  CranePhase,
  CraneStatus,
  CraneTask,
  MoldDef,
  MoldKind,
  MoldPhase,
  Piece,
  StageKind,
  StationDef,
  TruckDef,
  Vec2,
  Vec3,
} from '@/types/factory';
import { RollingMean } from './stats';

/** Tuning constants (sample values). */
export const C = {
  /** Largest internal time step, minutes. */
  maxDt: 1,
  /** Utilization rolling window, on-shift minutes. */
  utilTau: 480,
  /** How many recent pieces the wait averages use. */
  waitWindow: 30,
  /** Transfer times, minutes. */
  cageToBuffer: 1,
  /** Moving bars between the rebar steps (forklift / roller table). */
  rebarMove: 1,
  /** Rebar truck driving in from the road to the receiving door, and out again. */
  rebarTruckDrive: 6,
  moldTransfer: 2,
  rackTransfer: 3,
  moldReturn: 4,
  forklift: 5,
  /** Extra time for a careful first lift out of the mold. */
  demoldLift: 3,
  /** Discharging one bucket of concrete into the mold. */
  pourPerBatch: 4,
  /** Defect found at demolding: the patch takes about this multiple of the stripping time. */
  reworkFactor: 1.5,
  /** Truck speed on the plant roads, m/min (walking pace so trucks are visible). */
  truckSpeed: 80,
  /** Unloading at the building site: fixed + per piece, minutes. */
  siteUnloadFixed: 15,
  siteUnloadPerPiece: 5,
  /** Pieces ship at most this long before their due date (sites take them just in time). */
  shipAheadMin: 24 * 60,
  /** A truck is sent once this share of its capacity is waiting for one project... */
  minLoadShare: 0.7,
  /** ...or when the next delivery window would be too late for the earliest piece (plus this margin). */
  lastChanceMarginMin: 45,
  /** Planned sites: hold a part load at most this long before the crane needs its first piece. */
  planHoldMin: 3 * 60,
  /** On-time delivery is measured over pieces that came due in this window. */
  onTimeWindowMin: 5 * 1440,
  /** No casting starts this close to the end of a shift (a pour is never left half done). */
  castCutoffMin: 40,
  /** The planner books at most this many days of a mold kind's recent output ahead (the rest is turned away). */
  bookAheadDays: 1.3,
  /** Finished stock in the yard when the sim starts, as a share of a day's demand per due day. */
  startStockShare: 0.6,
  /** Delivered pieces stay in the snapshot this long (for the journey card). */
  keepDeliveredMin: 60,
  /** Bottleneck: recomputed every N sim minutes. */
  bottleneckEvery: 10,
  /** Stack height in the yard. */
  yardStackMax: 7,
} as const;

export type JobPhase = 'arrive' | 'crane' | 'work';

export interface Job {
  pr: PieceRt;
  /** Slot index at the station (where it is drawn). */
  slot: number;
  /** Crew index at the station, -1 for unmanned steps. */
  crew: number;
  phase: JobPhase;
  /** Phase 'arrive' ends at this minute (mold or piece transferred into the slot). */
  arriveAt: number;
  /** Work advanced during the last tick (for utilization and status). */
  progressed: boolean;
  /** Minutes of work needed and done. */
  work: number;
  done: number;
  /** Casting: concrete batches needed / delivered. */
  batches: number;
  batchesIn: number;
  /** Set after a defect was found (the piece is patched). */
  rework: boolean;
  /** Steps with a crane lift mid-way: work done before the lift, and the lift's progress. */
  craneAt?: number;
  craneAsked?: boolean;
  craneDone?: boolean;
}

export interface PieceRt {
  p: Piece;
  moldKind: MoldKind;
  orderedAt: number;
  /** Can be started at its current station from this minute (transfer finished). */
  readyAt: number;
  /** Transfer animation of the piece itself (cages, forklift to the yard). */
  from?: Vec3;
  fromT: number;
  toT: number;
  carriedBy?: CraneRt;
  /** Mold carrying the piece (from step 4 until it is lifted out at step 7). */
  mold?: MoldRt;
  /** Place in the curing rack while curing / waiting for demolding. */
  rackSlot?: number;
  /** Yard stack index (reserved when the piece is set on the outbound cart). */
  yardSlot?: number;
  /** Step 7: where the crew picked it up to carry it out to the yard. */
  outFrom?: Vec3;
  /** On-shift minutes waited at the current station because its crews were busy / it was down. */
  waitOwn: number;
  /** On-shift minutes waited for an input (a free mold). */
  waitInput: number;
  /** On-shift minutes waited because the station's slots were held by jobs waiting for a crane / concrete. */
  waitCrane?: number;
  waitConcrete?: number;
  job?: Job;
  truck?: TruckRt;
  /** Reserved for a truck that is loading. */
  reserved?: boolean;
  deliveredAt?: number;
  /** Curing finished (cured, waiting for demolding). */
  curedAt?: number;
  /** Counted in the on-time log (delivered by due, or passed due undelivered). */
  dueLogged?: boolean;
}

export interface Failure {
  mtbfMin: number;
  mttrMin: number;
  /** Operating minutes so far and the operating minute of the next failure. */
  clock: number;
  nextAt: number;
  downUntil: number;
}

export interface StationRt {
  def: StationDef;
  kind: StageKind;
  queue: PieceRt[];
  active: Job[];
  /** Effective parallel slots (min of capacity and crews; capacity for unmanned steps). */
  slots: number;
  crews: number;
  manual: boolean;
  util: number;
  waits: RollingMean;
  ownWaits: RollingMean;
  processedToday: number;
  defectsToday: number;
  failure?: Failure;
  note?: string;
}

export interface MoldRt {
  def: MoldDef;
  index: number;
  phase: MoldPhase;
  piece?: PieceRt;
  stationId?: string;
  /** Becomes claimable when it is back in the store. */
  readyAt: number;
  from?: Vec3;
  fromT: number;
  toT: number;
  /** Last drawn position. */
  pos: Vec3;
  cyclesToday: number;
  util: number;
  /** Utilization that ignores time spent waiting in a station queue on shift. */
  effUtil: number;
  /** Out of service (broken): it finishes the piece it holds, then takes no more. */
  broken?: boolean;
}

export interface CraneReq {
  id: number;
  kind: 'cage' | 'bucket' | 'demold' | 'load';
  taskKind: CraneTask['kind'];
  cargo: CraneCargo;
  priority: number;
  stationId: string;
  pieceId?: string;
  pick: () => Vec2;
  drop: () => Vec2;
  pickMin: number;
  dropMin: number;
  /** Load attached to the hook (halfway through the pick). */
  onAttach?: (crane: CraneRt) => void;
  /** Load set down (halfway through the drop). */
  onRelease?: (crane: CraneRt) => void;
  createdAt: number;
  // progress
  phase: CranePhase;
  phaseT: number;
  attached: boolean;
  released: boolean;
  from: Vec2;
  startedAt: number;
}

export interface CraneRt {
  def: CraneDef;
  enabled: boolean;
  /** Effective runway and served stations in this scenario. */
  runway: { xMin: number; xMax: number; zMin: number; zMax: number; height: number };
  serves: Set<string>;
  x: number;
  z: number;
  hookY: number;
  status: CraneStatus;
  queue: CraneReq[];
  cur?: CraneReq;
  util: number;
  waits: RollingMean;
  liftsToday: number;
  failure?: Failure;
}

export type TruckPhase = 'parked' | 'toBay' | 'atBay' | 'toExit' | 'away' | 'atSite' | 'back' | 'toPark';

export interface TruckRt {
  def: TruckDef;
  phase: TruckPhase;
  pos: Vec2;
  heading: number;
  path: Vec2[];
  parking: Vec2;
  projectId?: string;
  pieces: PieceRt[];
  loadT: number;
  legStart: number;
  legEnd: number;
  tripsToday: number;
}

export interface BatchReq {
  job: Job;
  /** Batches still to mix for this pour. */
  batches: number;
  m3PerBatch: number;
  queuedAt: number;
  started: boolean;
}

export interface BatchingRt {
  status: 'idle' | 'mixing' | 'delivering' | 'down';
  queue: BatchReq[];
  cur?: BatchReq;
  mixLeft: number;
  mixTotal: number;
  batchesToday: number;
  m3Today: number;
  util: number;
  waits: RollingMean;
  failure?: Failure;
}
