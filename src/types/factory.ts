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

/** A point in the world; y is height above the floor. */
export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export type PieceType = 'hollowCoreSlab' | 'wallPanel' | 'beam' | 'column' | 'stair';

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
  /** Real weight / concrete when it differs from the piece type's usual values. */
  weightT?: number;
  concreteM3?: number;
  /** Plain name of what it is on the building, e.g. "Column", "Roof beam". */
  kindLabel?: string;
}

// ---------------------------------------------------------------------------
// Factory definition (static)
// ---------------------------------------------------------------------------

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

export type CraneStatus = 'idle' | 'moving' | 'lifting' | 'down';

export type MoldStatus = 'free' | 'prep' | 'inUse' | 'curing' | 'down';

export interface CrewState {
  id: string;
  stationId: string;
  busy: boolean;
  pieceId?: string;
  onShift: boolean;
  utilization: number;
}

export type TruckStatus = 'parked' | 'loading' | 'enRoute' | 'atSite' | 'returning';
