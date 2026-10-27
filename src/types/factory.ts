/**
 * Shared contracts for the precast factory twin.
 *
 * Owned by nobody in particular: every agent reads these, changes must be ADDITIVE ONLY
 * (new optional fields / new types). Never rename or remove a field.
 *
 * Units, everywhere:
 *  - time: minutes of sim time. `t = 0` is Day 1 00:00; the sim starts at the first shift start.
 *  - distance: metres. three.js world: Y is up, the factory floor is the XZ plane.
 *    "Isometric" camera looks from +x/+z (south-east) toward the origin.
 */

// ---------------------------------------------------------------------------
// Geometry
// ---------------------------------------------------------------------------

/** A point on the floor (y = 0). */
export interface Vec2 {
  x: number;
  z: number;
}

/** A point in the world; y is height above the floor. */
export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** Axis-aligned rectangle on the floor, centred at (x, z). `w` spans x, `d` spans z. */
export interface Footprint {
  x: number;
  z: number;
  w: number;
  d: number;
}

// ---------------------------------------------------------------------------
// Pieces and process steps
// ---------------------------------------------------------------------------

export type PieceType = 'hollowCoreSlab' | 'wallPanel' | 'beam' | 'column' | 'stair';

export const PIECE_TYPES: readonly PieceType[] = [
  'hollowCoreSlab',
  'wallPanel',
  'beam',
  'column',
  'stair',
] as const;

export interface PieceTypeSpec {
  type: PieceType;
  label: string;
  /** Short code used in piece marks, e.g. "WP" -> "WP-0142". */
  code: string;
  /** Size as cast (lying in the mold): length along x, width along z, height along y. */
  dims: { length: number; width: number; height: number };
  weightT: number;
  concreteM3: number;
  /** Mold kind this piece is cast in. */
  moldKind: MoldKind;
}

/**
 * The seven numbered process steps every piece goes through, in order. Stations map 1:1 onto these.
 *  1 receiving  rebar receiving & sorting (bars for the element picked and tagged)
 *  2 cutting    rebar cutting & bending
 *  3 cage       cage assembly (the element's rebar cage / mesh)
 *  4 intoMold   mold cleaned & oiled, cage lifted in, embedded parts fixed
 *  5 pouring    concrete pour + vibration (concrete from the batching plant)
 *  6 curing     hours; steam curing is faster
 *  7 stacking   demold, crane lift, carry outside and stack in the yard
 */
export type StageKind = 'receiving' | 'cutting' | 'cage' | 'intoMold' | 'pouring' | 'curing' | 'stacking';

/**
 * Where a piece is. Besides the numbered steps: 'planned' = ordered, not started; 'stacked' = in the
 * yard waiting for a truck; 'shipping' = being loaded onto / riding on a truck; 'delivered' = on site.
 * Trucks are the end of the flow, not a numbered step.
 */
export type PieceStage = 'planned' | StageKind | 'stacked' | 'shipping' | 'delivered';

export const STAGE_ORDER: readonly StageKind[] = [
  'receiving',
  'cutting',
  'cage',
  'intoMold',
  'pouring',
  'curing',
  'stacking',
] as const;

/**
 * - waiting: in a station queue
 * - inProcess: being worked on at a station
 * - moving: being carried (crane, forklift, truck)
 * - rework: a defect found at demolding, being patched
 * - done: delivered
 */
export type PieceStatus = 'waiting' | 'inProcess' | 'moving' | 'rework' | 'done';

export interface StageRecord {
  stage: PieceStage;
  stationId?: string;
  /** Joined the queue. */
  enteredAt: number;
  /** Work started (left the queue). */
  startedAt?: number;
  finishedAt?: number;
  /** The crew that did the work (CrewState id), at manned steps. */
  crewId?: string;
}

export interface Piece {
  id: string;
  /** Human readable mark, e.g. "WP-0142". */
  mark: string;
  type: PieceType;
  orderId: string;
  projectId: string;
  releasedAt: number;
  dueAt: number;
  stage: PieceStage;
  status: PieceStatus;
  /** Station currently holding the piece (queue or slot). */
  stationId?: string;
  /** Mold occupied from step 4 (into mold) until it is lifted out at step 7. */
  moldId?: string;
  craneId?: string;
  truckId?: string;
  /** 0..1 progress of the current stage's work. */
  progress: number;
  /** Where to draw it. y > 0 while lifted by a crane. */
  pos: Vec3;
  /** Rotation about Y in radians (0 = length along x). */
  rotY?: number;
  /** True if a defect was found (and patched) at demolding. */
  defect?: boolean;
  /** True if delivered (or will certainly be) after dueAt. */
  late: boolean;
  history: StageRecord[];
  /** True while the piece is off the map (on a truck away from the plant, or delivered). */
  hidden?: boolean;
  /** Real project piece made for a building site (see SiteDef): which site and which piece there. */
  site?: { siteId: string; index: number };
  /** Real weight / concrete when it differs from the piece type's sample values. */
  weightT?: number;
  concreteM3?: number;
  /** Plain name of what it is on the building, e.g. "Column", "Roof beam". */
  kindLabel?: string;
}

// ---------------------------------------------------------------------------
// Factory definition (static)
// ---------------------------------------------------------------------------

/** Minutes per piece, by piece type with a default, plus random spread. */
export interface CycleTime {
  minutes: Partial<Record<PieceType, number>> & { default: number };
  /** Coefficient of variation (sd / mean). 0 = deterministic. */
  cv: number;
}

export interface StationDef {
  id: string;
  name: string;
  kind: StageKind;
  /** 1-based position in the flow (matches STAGE_ORDER index + 1). */
  step: number;
  description: string;
  footprint: Footprint;
  /** Where waiting pieces are drawn (stacked / lined up from here). */
  queueAt: Vec2;
  /** Pieces worked on at the same time (benches, bays, curing slots...). */
  capacity: number;
  cycle: CycleTime;
  /** Curing only: cycle used when Scenario.steamCuring is on. */
  steamCycle?: CycleTime;
  /**
   * Parts of the work, in order, when a step does several things (e.g. clean & oil the mold, then
   * cage and embeds). `cycle` holds their sum. A crane lift happens between the first and second part
   * at steps that need one.
   */
  parts?: { label: string; minutes: CycleTime['minutes'] }[];
  /** Where finished work is set down by the crane (step 7: the outbound cart by the east door). */
  dropAt?: Vec2;
  /** Where the floating 3D label sits. Default: the middle of the footprint's south edge. */
  labelAt?: Vec2;
  /** Default number of crews (each crew handles one piece at a time). 0 = no crew needed. */
  crews: number;
  workersPerCrew: number;
  /** Plain list of equipment for the details card. */
  equipment: string[];
  needsMold?: boolean;
  needsCrane?: boolean;
  usesConcrete?: boolean;
  /** Fraction of pieces with a defect found here (patched before moving on). */
  defectRate?: number;
  /** Random breakdowns. */
  breakdown?: { mtbfHours: number; mttrMinutes: number };
  /** Rough cost per piece for the card (sample). */
  costPerPiece?: { labour: number; energy: number };
}

export type CraneKind = 'overhead' | 'gantry';

export interface CraneDef {
  id: string;
  name: string;
  kind: CraneKind;
  /**
   * The bridge travels along x within [xMin, xMax]; the trolley/hook moves along z within
   * [zMin, zMax]. `height` is rail/bridge height.
   */
  runway: { xMin: number; xMax: number; zMin: number; zMax: number; height: number };
  /** Station ids this crane serves. */
  serves: string[];
  capacityT: number;
  /** Travel speed in metres per minute (bridge and trolley). */
  speedMPerMin: number;
  /** Fixed time to hook / unhook a load, minutes. */
  hookMinutes: number;
  /** Starting position of the hook. */
  home: Vec2;
  /** Random breakdowns (optional). */
  breakdown?: { mtbfHours: number; mttrMinutes: number };
}

export type MoldKind = 'tiltingTable' | 'slabBed' | 'beamMold' | 'columnMold' | 'stairMold';

export const MOLD_KINDS: readonly MoldKind[] = [
  'tiltingTable',
  'slabBed',
  'beamMold',
  'columnMold',
  'stairMold',
] as const;

export interface MoldDef {
  id: string;
  name: string;
  kind: MoldKind;
  fits: PieceType[];
  /** Outer size on the floor. */
  length: number;
  width: number;
}

export interface CrewDef {
  id: string;
  name: string;
  role: string;
  stationId: string;
  workers: number;
}

export interface TruckDef {
  id: string;
  name: string;
  capacityT: number;
  /** Plate-like label for cards, sample only. */
  plate: string;
}

export interface BatchingPlantDef {
  id: string;
  name: string;
  footprint: Footprint;
  /** Where concrete is handed over to casting. */
  deliveryPoint: Vec2;
  mixerM3: number;
  batchMinutes: number;
  /** Random breakdowns (optional). */
  breakdown?: { mtbfHours: number; mttrMinutes: number };
}

export interface ProjectDef {
  id: string;
  name: string;
  /** Building site label. */
  site: string;
  /** One-way truck travel time. */
  travelMinutes: number;
  /** Set when the project is a building site the twin follows (its pieces come from SiteDef). */
  siteId?: string;
}

export interface ShiftPattern {
  /** Hour of day the first shift starts. */
  dayStartHour: number;
  shiftHours: number;
  /** Default shifts per day (scenario may override). */
  shiftsPerDay: number;
}

export interface DemandDef {
  piecesPerDay: number;
  /** Share of each piece type in released orders; sums to ~1. */
  mix: Record<PieceType, number>;
  /** dueAt = releasedAt + leadTimeDays * 1440. */
  leadTimeDays: number;
}

export interface FactoryLayout {
  /** Whole site, for camera framing and the ground plane. */
  bounds: Footprint;
  hall: Footprint & { height: number };
  yard: Footprint;
  /** Free molds wait here. */
  moldStore: Footprint;
  /** Grid of yard stack positions (pieces in storage are drawn on these). */
  yardSlots: Vec2[];
  /** Where a truck stands while loading. */
  truckBay: Vec2;
  /** Where idle trucks park (one point per truck, reused round-robin). */
  truckParking: Vec2[];
  /** Trucks leave and return here (edge of the map). */
  siteExit: Vec2;
  /** Road centre lines, each a polyline. */
  roads: Vec2[][];
  /** Main piece flow path (for arrows / animation), polyline. */
  flowPath: Vec2[];
  /** Path of empty molds from step 7 (demolding) back to the mold store. */
  moldReturnPath: Vec2[];
  /** Rebar delivery truck: where it stands while unloading, and its road in from the site edge. */
  rebarDock?: { at: Vec2; path: Vec2[] };
  /** Hall doors on the outline, for drawing openings. */
  doors: { at: Vec2; width: number; facing: 'n' | 's' | 'e' | 'w' }[];
}

export interface FactoryDef {
  id: string;
  name: string;
  /** Always shown in the UI. */
  isSampleData: true;
  pieceTypes: Record<PieceType, PieceTypeSpec>;
  /** Ordered by `step`. */
  stations: StationDef[];
  cranes: CraneDef[];
  molds: MoldDef[];
  crews: CrewDef[];
  trucks: TruckDef[];
  batchingPlant: BatchingPlantDef;
  projects: ProjectDef[];
  shifts: ShiftPattern;
  demand: DemandDef;
  layout: FactoryLayout;
  /**
   * Hours when building sites accept deliveries; trucks are only loaded and sent inside these
   * windows (and while the yard crew is on shift). Missing = whole shift.
   */
  dispatchWindows?: { startHour: number; endHour: number }[];
  /** Securing one piece on a truck after the yard gantry set it down (not a numbered step). */
  truckLoading?: CycleTime;
  /** Rebar deliveries: a truck unloads at step 1 at these hours (on shift), taking one receiving crew. */
  rebarDeliveries?: { hours: number[]; unloadMinutes: number };
  /** Building sites erecting real projects from this plant's pieces (src/data/sites.ts). */
  sites?: SiteDef[];
}

// ---------------------------------------------------------------------------
// Building sites (real projects erected from factory pieces)
// ---------------------------------------------------------------------------

/** What a piece is on the building (a small set read from the design). */
export type SitePieceKind =
  | 'footing'
  | 'column'
  | 'groundBeam'
  | 'beam'
  | 'roofBeam'
  | 'gutter'
  | 'purlin'
  | 'wall'
  | 'slab'
  | 'girt'
  | 'steelColumn'
  | 'steelBeam'
  | 'plate';

/**
 * Where a site piece comes from: the precast plant (made, trucked), a steel supplier (bought in,
 * delivered) or the site itself (cast in place: walls and slabs too big to be one precast piece).
 */
export type SitePieceSource = 'factory' | 'supplier' | 'site';

export interface SitePieceDef {
  /** Occurrence id in the design ("o123"). */
  id: string;
  mark: string;
  kind: SitePieceKind;
  source: SitePieceSource;
  /** Factory piece type (and so mold) it is cast as, for factory pieces. */
  type?: PieceType;
  weightT: number;
  concreteM3: number;
  /** Indices of the pieces it stands or bears on (installed before it). */
  restsOn: number[];
  /** Erection zone (bay along the building's long side), index into SiteDef.zones. */
  zone: number;
  /** Size as it lies in the yard and on trucks (footings stand as cast), metres. */
  dims?: { length: number; width: number; height: number };
}

export interface SiteDef {
  id: string;
  name: string;
  /** The ProjectDef trucks deliver to. */
  projectId: string;
  /** Where the design came from (read-only export). */
  source: { system: string; id: string; revision: number };
  pieces: SitePieceDef[];
  /** Erection sequence: piece indices; each piece comes after everything it rests on. */
  order: number[];
  zones: { name: string }[];
  /** Site crane: minutes per lift (hook on, hoist, slew, set, release) by piece kind. */
  crane: { name: string; liftMinutes: Partial<Record<SitePieceKind, number>> & { default: number } };
  /** Site working hours (one shift). */
  shift: { startHour: number; endHour: number };
  crewWorkers: number;
  /** Pieces the site keeps called off from the plant / supplier ahead of erection. */
  pipeline: { factory: number; supplier: number };
  /** Delivered pieces the laydown area holds; trucks wait to ship beyond this. */
  laydownCap: number;
  /** Work done before the twin started: the first `installed` pieces of the order, the next `delivered` on the laydown. */
  before?: { installed: number; delivered: number };
  /** The site is closed until the project comes in (the company's world opens it: PrecastSim.openSite). */
  closed?: boolean;
  /**
   * A production plan from the planner (src/plan): per piece, the sim minute it is called off from
   * the plant and the minute the crane needs it (null for pieces the plan does not schedule). With a
   * plan, plant pieces are called off by `callOffAt` and made and shipped in `needAt` order; without
   * one the site keeps `pipeline.factory` pieces called off in erection order.
   */
  plan?: { callOffAt: readonly (number | null)[]; needAt: readonly (number | null)[] };
}

/**
 * Where a site piece is: planned (not called off) -> ordered (from the plant or supplier; cast in
 * place pieces stay planned until cast) -> inFactory (released to the floor or in the yard) ->
 * onTruck -> laydown (delivered, on the site) -> lifting (on the crane hook, or being cast in
 * place) -> installed.
 */
export type SitePieceStage = 'planned' | 'ordered' | 'inFactory' | 'onTruck' | 'laydown' | 'lifting' | 'installed';

export type SiteLiftPhase = 'hook' | 'hoist' | 'slew' | 'lower' | 'fix';

export interface SiteState {
  id: string;
  /** False until the project comes in (the company's world opens the site). */
  opened?: boolean;
  openedAt?: number | null;
  /** Per piece (index into SiteDef.pieces). Arrays are shared between snapshots while nothing changes. */
  stage: readonly SitePieceStage[];
  castAt: readonly (number | null)[];
  stackedAt: readonly (number | null)[];
  deliveredAt: readonly (number | null)[];
  installedAt: readonly (number | null)[];
  /** Mold it was cast in, and its factory piece id. */
  mold: readonly (string | null)[];
  /** The truck that brought each plant piece (optional: older snapshots). */
  truck?: readonly (string | null)[];
  /** When each plant piece was loaded onto its truck. */
  shippedAt?: readonly (number | null)[];
  factoryId: readonly (string | null)[];
  /** True for pieces made / delivered / installed before the twin started. */
  before: readonly boolean[];
  /** Laydown pieces in arrival order. */
  laydown: readonly number[];
  /** The crane lift in progress. */
  lift?: { index: number; phase: SiteLiftPhase; progress: number; phaseProgress: number };
  crane: { status: 'idle' | 'lifting' | 'waiting' | 'offShift'; liftsToday: number; utilization: number };
  /** Cast-in-place work in progress (in-situ crew). */
  casting?: { index: number; progress: number };
  onShift: boolean;
  /** Trucks unloading at the site gate now. */
  deliveries: { id: string; name: string; source: 'factory' | 'supplier'; pieces: number; progress: number }[];
  counts: Record<SitePieceStage, number>;
  installedToday: number;
  installedYesterday: number;
  /** Share of pieces installed, 0..1 (by count). */
  complete: number;
  /** Share of weight installed, 0..1. */
  completeWeight: number;
  /** Sim minute the site is forecast to finish at its recent pace (null until it has a pace). */
  forecastAt: number | null;
  /** Set while the crane has nothing it may lift: what it is waiting for. */
  waiting: { text: string; factory: number; supplier: number; kinds: { kind: SitePieceKind; n: number; from: 'factory' | 'supplier' }[] } | null;
  /** Pieces the site needs next that are still at the plant (not delivered). */
  waitingOnFactory: number;
  /** Minutes the crane stood idle on shift today because what it needed next was still at the plant. */
  waitedTodayMin: number;
  /** Minutes the crane stood idle waiting for the plant, since the start. */
  waitedTotalMin?: number;
  /** Sim minute the last piece was installed (null while building). */
  finishedAt?: number | null;
  zones: { name: string; installed: number; total: number }[];
  byKind: { kind: SitePieceKind; installed: number; total: number }[];
  events: SimEvent[];
  /** Bumps on every change of a piece's stage. */
  version: number;
}

// ---------------------------------------------------------------------------
// Scenario (what-if knobs)
// ---------------------------------------------------------------------------

export interface Scenario {
  id: string;
  name: string;
  /** Number of molds of each kind (sim clones/omits MoldDefs to match). */
  molds: Record<MoldKind, number>;
  /** Number of hall overhead cranes in use (0..factory hall cranes). */
  hallCranes: number;
  /** Number of yard gantry cranes in use. */
  yardCranes: number;
  /** Crews per station id (any of the 7 steps that has crews). Missing = station default. */
  crews: Record<string, number>;
  shiftsPerDay: 1 | 2 | 3;
  steamCuring: boolean;
  trucks: number;
  demandPerDay: number;
  /** Random breakdowns on/off. */
  breakdowns: boolean;
}

// ---------------------------------------------------------------------------
// Live state (snapshot)
// ---------------------------------------------------------------------------

/**
 * - idle: free, nothing waiting
 * - working: at least one slot busy
 * - blocked: finished work cannot move on (next step full / no crane)
 * - starved: waiting for an input (mold, concrete, crew) while pieces queue
 * - down: broken down
 * - offShift: outside working hours
 */
export type StationStatus = 'idle' | 'working' | 'blocked' | 'starved' | 'down' | 'offShift';

/** Queue colour level: ok (normal), warn (amber), critical (red). */
export type AlertLevel = 'ok' | 'warn' | 'critical';

export interface StationState {
  id: string;
  status: StationStatus;
  /** Piece ids waiting, in order. */
  queue: string[];
  /** Piece ids being worked on. */
  active: string[];
  /** Effective parallel slots right now (min of capacity and crews). */
  slots: number;
  /** 0..1 busy fraction, rolling over the recent working hours. */
  utilization: number;
  /** Average queue wait of pieces that started here recently, minutes. */
  avgWaitMin: number;
  processedToday: number;
  defectsToday: number;
  queueAlert: AlertLevel;
  /** Minutes until repaired when status is 'down'. */
  downForMin?: number;
  /** Short human reason for the current status, e.g. "Waiting for free mold". */
  note?: string;
}

export type CraneStatus = 'idle' | 'moving' | 'lifting' | 'down';

export interface CraneTask {
  kind: 'demold' | 'move' | 'load' | 'unload';
  pieceId?: string;
  from: Vec2;
  to: Vec2;
  /** 0..1 */
  progress: number;
  /** What hangs on the hook: a concrete element, a rebar cage, or the concrete bucket. */
  cargo?: CraneCargo;
  /** Current phase: travelling empty, hooking on, carrying, setting down. */
  phase?: CranePhase;
  /** Station that asked for this lift. */
  stationId?: string;
}

export type CraneCargo = 'piece' | 'cage' | 'bucket';
export type CranePhase = 'toPick' | 'pick' | 'carry' | 'drop';

export interface CraneState {
  id: string;
  status: CraneStatus;
  /** Bridge position along x (and hook position along z). */
  x: number;
  z: number;
  /** Hook height above floor. */
  hookY: number;
  task?: CraneTask;
  carryingPieceId?: string;
  utilization: number;
  liftsToday: number;
  /** Tasks waiting for this crane. */
  queueLength: number;
  enabled: boolean;
  /** Minutes until repaired when status is 'down'. */
  downForMin?: number;
  /** Effective runway in this scenario (one hall crane covers the whole hall when the other is off). */
  runway?: { xMin: number; xMax: number; zMin: number; zMax: number };
}

export type MoldStatus = 'free' | 'prep' | 'inUse' | 'curing' | 'down';

/**
 * Finer mold state for drawing:
 * empty (in store) -> cleaning (step 4) -> prepared (waiting for the cage) -> rebar (cage in, embeds)
 * -> casting (step 5) -> curing (step 6) -> ready (cured, waiting for step 7) -> demolding ->
 * returning (empty, on the way back to the store).
 */
export type MoldPhase =
  | 'empty'
  | 'cleaning'
  | 'prepared'
  | 'rebar'
  | 'casting'
  | 'curing'
  | 'ready'
  | 'demolding'
  | 'returning';

export interface MoldState {
  id: string;
  kind: MoldKind;
  status: MoldStatus;
  pieceId?: string;
  stationId?: string;
  pos: Vec2;
  cyclesToday: number;
  utilization: number;
  phase?: MoldPhase;
  /** 0..1 progress of the current phase (curing: share of curing time done). */
  phaseProgress?: number;
  /** Height of the mold's base above the floor (curing racks have levels, the store stacks molds). */
  y?: number;
  /** Rotation about Y in radians (0 = length along x). */
  rotY?: number;
  /** Sim minute when curing finishes (while curing). */
  readyAt?: number;
}

export interface CrewState {
  id: string;
  stationId: string;
  busy: boolean;
  pieceId?: string;
  onShift: boolean;
  utilization: number;
}

export type TruckStatus = 'parked' | 'loading' | 'enRoute' | 'atSite' | 'returning';

export interface TruckState {
  id: string;
  status: TruckStatus;
  pos: Vec2;
  /** Heading in radians about Y (0 = facing +x). */
  heading: number;
  projectId?: string;
  pieceIds: string[];
  loadT: number;
  /** Sim minute of expected arrival at the current destination. */
  eta?: number;
  /** 0..1 progress of the current leg / loading. */
  progress: number;
  tripsToday: number;
  /** Visible in the 3D scene (false while away at a building site). */
  onSite: boolean;
}

export type BatchingStatus = 'idle' | 'mixing' | 'delivering' | 'down';

export interface BatchingState {
  id: string;
  status: BatchingStatus;
  /** Station currently being supplied. */
  forStationId?: string;
  forPieceId?: string;
  progress: number;
  batchesToday: number;
  m3Today: number;
  utilization: number;
}

export type BottleneckCause = 'station' | 'molds' | 'crane' | 'concrete' | 'trucks';

export interface Bottleneck {
  stationId: string;
  /** Plain-language reason, e.g. "All 18 molds busy, curing takes 14 h". */
  reason: string;
  /** 0..1 how strongly this station limits output. */
  score: number;
  /** What limits output: the station's own crews, molds, a crane, concrete supply or trucks. */
  cause?: BottleneckCause;
  /** Crane id, mold kind or truck fleet id behind the cause, when there is one. */
  resourceId?: string;
  /** Busy share of the limiting resource, 0..1. */
  utilization?: number;
  /** Average minutes pieces wait because of it. */
  waitMin?: number;
}

export type EventLevel = 'info' | 'warn' | 'alert';

export interface SimEvent {
  id: string;
  t: number;
  level: EventLevel;
  text: string;
  ref?: Selection;
}

export interface Kpis {
  /** Pieces finished today: demolded and stacked in the yard (step 7 done). */
  finishedToday: number;
  deliveredToday: number;
  /** Planned output per day (scenario demand). */
  targetPerDay: number;
  /** Rolling on-time delivery, 0..100. */
  onTimePct: number;
  /** Pieces released but not delivered. */
  wip: number;
  /** Pieces stacked in the yard, waiting for a truck. */
  inYard: number;
  /** Rolling average order-to-delivery, hours. */
  avgLeadTimeHours: number;
  moldUtilization: number;
  craneUtilization: number;
  latePieces: number;
  /** Concrete poured today. */
  concreteM3Today: number;
  /** Ordered pieces not yet released to the floor (production plan backlog). */
  backlog?: number;
  /** Pieces stacked yesterday. */
  finishedYesterday?: number;
  /** Pieces that came due in the on-time window (the on-time % is over these; 0 = no data yet). */
  onTimeDue?: number;
  /** Length of the on-time window, days. */
  onTimeWindowDays?: number;
  /** Rolling average release-to-delivery (time on the factory floor), hours. */
  factoryTimeHours?: number;
  /** Pieces booked into today's plan, and pieces turned away because the plant was full. */
  bookedToday?: number;
  turnedAwayToday?: number;
  /** Rolling average truck load, share of capacity 0..1. */
  truckLoadShare?: number;
}

export interface SimSnapshot {
  t: number;
  /** 1-based day number. */
  day: number;
  /** Minutes since midnight. */
  minuteOfDay: number;
  shiftActive: boolean;
  /** Active pieces (released, not yet delivered) plus recently delivered ones. */
  pieces: Piece[];
  stations: Record<string, StationState>;
  cranes: Record<string, CraneState>;
  molds: Record<string, MoldState>;
  crews: Record<string, CrewState>;
  trucks: Record<string, TruckState>;
  batching: BatchingState;
  kpis: Kpis;
  bottleneck: Bottleneck | null;
  /** Newest first, capped (~50). */
  events: SimEvent[];
  /** Pieces stacked in the yard (waiting for a truck), oldest first. */
  yard?: string[];
  /** Rebar delivery truck at step 1, while one is at the plant. */
  rebarDelivery?: RebarDeliveryState;
  /** Building sites, by SiteDef id. */
  sites?: Record<string, SiteState>;
}

export interface RebarDeliveryState {
  /** arriving -> waiting (for a free receiving crew) -> unloading -> leaving. */
  phase: 'arriving' | 'waiting' | 'unloading' | 'leaving';
  /** 0..1 progress of the current phase. */
  progress: number;
  /** Tonnes of bars on the truck (sample). */
  tonnes: number;
}

// ---------------------------------------------------------------------------
// Headless runs for comparison
// ---------------------------------------------------------------------------

export interface ScenarioResult {
  scenarioId: string;
  scenarioName: string;
  scenario: Scenario;
  days: number;
  seed: number;
  /** Pieces finished (stacked in the yard) per day, length = days. */
  finishedPerDay: number[];
  piecesFinished: number;
  piecesDelivered: number;
  /** Average finished per day. */
  throughputPerDay: number;
  onTimePct: number;
  avgLeadTimeHours: number;
  avgWip: number;
  /** Station id -> average utilization 0..1. */
  stationUtilization: Record<string, number>;
  /** Station id -> share of time it was the bottleneck 0..1. */
  bottleneckShare: Record<string, number>;
  bottleneckStationId: string | null;
  moldUtilization: number;
  craneUtilization: number;
  truckTrips: number;
  /** Wall-clock ms the run took (for info). */
  runtimeMs: number;
  /** Plain-language reason of the most frequent bottleneck (at the end of the run). */
  bottleneckReason?: string;
  /** Plan backlog left at the end of the run. */
  backlogEnd?: number;
  /** Cause and resource of the most frequent bottleneck. */
  bottleneckCause?: BottleneckCause;
  bottleneckResourceId?: string;
  /** Plain name of the most frequent bottleneck, e.g. "Tilting tables", "Crane OC-1", "Stacking crew". */
  bottleneckName?: string;
  /** Pieces whose due date fell inside the run (on-time % is over these). */
  piecesDue?: number;
  /** Average delivered per day. */
  deliveredPerDay?: number;
  /** Ordered pieces turned away because the plant was booked full. */
  piecesTurnedAway?: number;
  /** Average truck load, share of capacity 0..1. */
  truckLoadShare?: number;
  /** Average release-to-delivery time on the factory floor, hours. */
  factoryTimeHours?: number;
  /** Number of seeds averaged into this result. */
  seeds?: number;
}

// ---------------------------------------------------------------------------
// Sim API (implemented in src/sim)
// ---------------------------------------------------------------------------

export interface Sim {
  readonly factory: FactoryDef;
  readonly scenario: Scenario;
  readonly seed: number;
  /** Advance sim time by `minutes` (may be fractional; implementation sub-steps). */
  step(minutes: number): void;
  /** A fresh, self-contained snapshot. Safe to keep; never mutated afterwards. */
  snapshot(): SimSnapshot;
}

export type CreateSim = (factory: FactoryDef, scenario: Scenario, seed?: number) => Sim;

export type RunScenario = (
  factory: FactoryDef,
  scenario: Scenario,
  days: number,
  seed?: number,
) => ScenarioResult;

// ---------------------------------------------------------------------------
// UI selection
// ---------------------------------------------------------------------------

export type SelectionKind =
  | 'station'
  | 'crane'
  | 'mold'
  | 'crew'
  | 'truck'
  | 'batchingPlant'
  | 'piece'
  /** A piece of a building site: id is `${siteId}:${index}`. */
  | 'sitePiece'
  /** A building site's crane: id is the site id. */
  | 'siteCrane'
  /** One person (sample people, src/people/roster.ts): id is `p:<plant | site id>:...`. */
  | 'person';

export interface Selection {
  kind: SelectionKind;
  id: string;
}
