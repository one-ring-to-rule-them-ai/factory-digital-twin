/**
 * SAMPLE DATA. A made-up but plausible precast concrete plant, with the seven steps of the real
 * process (1 receiving & sorting, 2 cutting & bending, 3 cage assembly, 4 into mold, 5 pouring,
 * 6 curing, 7 out & stacking).
 *
 * Layout (metres, Y up, floor = XZ plane, north = -z, east = +x):
 *
 *                         [Batching plant]  (north, outside hall)
 *   +--------------------------------- HALL ---------------------------------+
 *   | [3 Cage]  -> 4 Into mold -> 5 Pouring -> [ 6 Curing rack ] -> 7 Out &   |  north line z = -8
 *   |    ^                                                        stacking    |
 *   | [2 Cutting]   <------------ mold return lane ------------      |        |
 *   |    ^          [Mold store]                                     v        |--> Yard (east)
 *   | [1 Receiving]                                            outbound cart  |      |
 *   +--||---------------------------------------------------------------------+      |
 *   ===||======================= site road (south, z = 36) ======================  Truck bay
 *     rebar deliveries
 *
 * Rebar goes up the west end (1 -> 2 -> 3), the cage turns east into the mold line, and the
 * finished piece leaves through the east door into the yard, where trucks pick it up.
 */
import type {
  CycleTime,
  CraneDef,
  CrewDef,
  FactoryDef,
  MoldDef,
  MoldKind,
  PieceType,
  PieceTypeSpec,
  Scenario,
  StationDef,
  TruckDef,
  Vec2,
} from '@/types/factory';
import { PIECE_TYPES } from '@/types/factory';

const pieceTypes: Record<PieceType, PieceTypeSpec> = {
  hollowCoreSlab: {
    type: 'hollowCoreSlab',
    label: 'Hollow-core slab',
    code: 'HC',
    dims: { length: 9.6, width: 1.2, height: 0.27 },
    weightT: 3.4,
    concreteM3: 1.4,
    moldKind: 'slabBed',
  },
  wallPanel: {
    type: 'wallPanel',
    label: 'Wall panel',
    code: 'WP',
    dims: { length: 6.0, width: 3.0, height: 0.2 },
    weightT: 9.0,
    concreteM3: 3.6,
    moldKind: 'tiltingTable',
  },
  beam: {
    type: 'beam',
    label: 'Beam',
    code: 'BM',
    dims: { length: 8.0, width: 0.4, height: 0.6 },
    weightT: 4.8,
    concreteM3: 1.9,
    moldKind: 'beamMold',
  },
  column: {
    type: 'column',
    label: 'Column',
    code: 'CL',
    dims: { length: 4.2, width: 0.4, height: 0.4 },
    weightT: 1.7,
    concreteM3: 0.7,
    moldKind: 'columnMold',
  },
  stair: {
    type: 'stair',
    label: 'Stair flight',
    code: 'ST',
    dims: { length: 3.6, width: 1.2, height: 1.1 },
    weightT: 2.9,
    concreteM3: 1.2,
    moldKind: 'stairMold',
  },
};

const NORTH_Z = -8;
const SOUTH_Z = 13;
/** Centre line of the rebar column at the west end of the hall. */
const REBAR_X = -43;

type Minutes = CycleTime['minutes'];
/** Sum of a step's parts, per piece type (the step's total cycle). */
function sumParts(parts: { minutes: Minutes }[]): Minutes {
  const out: Minutes = { default: 0 };
  for (const t of ['default', ...PIECE_TYPES] as const) {
    if (t !== 'default' && !parts.some((p) => p.minutes[t] !== undefined)) continue;
    out[t] = parts.reduce((a, p) => a + (p.minutes[t] ?? p.minutes.default), 0);
  }
  return out;
}

const intoMoldParts = [
  { label: 'Clean & oil mold', minutes: { default: 30, beam: 40, hollowCoreSlab: 35 } },
  { label: 'Cage in, embeds & shutters', minutes: { default: 40, hollowCoreSlab: 25, wallPanel: 45, column: 35, stair: 35 } },
];
const stackingParts = [
  { label: 'Strip mold & check', minutes: { default: 20, wallPanel: 25, beam: 22 } },
  { label: 'Carry out & stack', minutes: { default: 12, wallPanel: 14 } },
];

const stations: StationDef[] = [
  {
    id: 'receiving',
    name: 'Receiving & sorting',
    kind: 'receiving',
    step: 1,
    description: 'Rebar deliveries are unloaded and sorted by diameter; the bars each element needs are picked and tagged.',
    footprint: { x: REBAR_X, z: 16, w: 16, d: 11 },
    queueAt: { x: REBAR_X + 5.5, z: 16 },
    // Nudged east of the corner so the label stays on screen in the home view.
    labelAt: { x: REBAR_X + 5, z: 20.9 },
    capacity: 2,
    cycle: { minutes: { default: 20, hollowCoreSlab: 10, wallPanel: 18, beam: 26, column: 24, stair: 16 }, cv: 0.25 },
    crews: 1,
    workersPerCrew: 2,
    equipment: ['Bar stock racks (12 m bars)', 'Sorting racks by diameter', 'Forklift with bar clamps', 'Tag printer'],
    costPerPiece: { labour: 6, energy: 0 },
  },
  {
    id: 'cutting',
    name: 'Cutting & bending',
    kind: 'cutting',
    step: 2,
    description: 'Bars are cut to length on the shear line and bent into stirrups and shapes.',
    footprint: { x: REBAR_X, z: 4, w: 16, d: 11 },
    queueAt: { x: REBAR_X + 5.5, z: 4 },
    capacity: 3,
    cycle: { minutes: { default: 40, hollowCoreSlab: 15, wallPanel: 38, beam: 55, column: 50, stair: 35 }, cv: 0.2 },
    crews: 2,
    workersPerCrew: 1,
    equipment: ['Bar shear line', 'Bending machine', 'Stirrup bender'],
    breakdown: { mtbfHours: 50, mttrMinutes: 40 },
    costPerPiece: { labour: 12, energy: 3 },
  },
  {
    id: 'cage',
    name: 'Cage assembly',
    kind: 'cage',
    step: 3,
    description: "Cut and bent bars are tied and welded into the element's rebar cage or mesh on the assembly benches.",
    footprint: { x: REBAR_X, z: -9, w: 16, d: 13 },
    queueAt: { x: REBAR_X + 6, z: -8 },
    capacity: 3,
    cycle: { minutes: { default: 45, hollowCoreSlab: 18, wallPanel: 42, beam: 65, column: 55, stair: 40 }, cv: 0.2 },
    crews: 2,
    workersPerCrew: 2,
    equipment: ['Assembly benches x3', 'Mesh welding machine', 'Tying tools and spacers'],
    costPerPiece: { labour: 22, energy: 1 },
  },
  {
    id: 'intoMold',
    name: 'Into mold',
    kind: 'intoMold',
    step: 4,
    description: 'The mold is cleaned and oiled, the crane lifts the cage in, then embedded plates, sleeves, lifting anchors and shutters are fixed.',
    footprint: { x: -22, z: NORTH_Z, w: 18, d: 16 },
    // Finished cages wait in the aisle in front of the step.
    queueAt: { x: -22, z: NORTH_Z + 11 },
    // A little east of centre, clear of the Cutting & bending label.
    labelAt: { x: -20, z: NORTH_Z + 7.4 },
    capacity: 4,
    parts: intoMoldParts,
    cycle: { minutes: sumParts(intoMoldParts), cv: 0.2 },
    crews: 3,
    workersPerCrew: 3,
    equipment: ['Mold cleaning unit', 'Release-oil sprayer', 'Shutter magnets', 'Hall crane OC-1 (cage lift)', 'Embed and anchor kits'],
    needsMold: true,
    costPerPiece: { labour: 48, energy: 2 },
  },
  {
    id: 'pouring',
    name: 'Pouring',
    kind: 'pouring',
    step: 5,
    description: 'Concrete from the batching plant is poured by bucket and compacted on the vibrating table.',
    footprint: { x: -4, z: NORTH_Z, w: 16, d: 14 },
    queueAt: { x: -4, z: NORTH_Z + 9 },
    capacity: 2,
    cycle: { minutes: { default: 30, hollowCoreSlab: 30, wallPanel: 25, beam: 35, column: 30, stair: 25 }, cv: 0.15 },
    crews: 2,
    workersPerCrew: 3,
    equipment: ['Concrete distributor bucket', 'Vibrating table', 'Poker vibrators'],
    needsMold: true,
    usesConcrete: true,
    breakdown: { mtbfHours: 40, mttrMinutes: 30 },
    costPerPiece: { labour: 22, energy: 6 },
  },
  {
    id: 'curing',
    name: 'Curing',
    kind: 'curing',
    step: 6,
    description: 'Molds rest in the curing rack until the concrete reaches demolding strength. Steam curing shortens it.',
    footprint: { x: 17, z: NORTH_Z, w: 22, d: 16 },
    queueAt: { x: 7, z: NORTH_Z + 10 },
    capacity: 30,
    // Heated hall with accelerator: ~10 h to demolding strength. Steam (pre-set, ramp, hold, cool): ~7 h.
    cycle: { minutes: { default: 600, hollowCoreSlab: 560, beam: 660 }, cv: 0.06 },
    steamCycle: { minutes: { default: 420, beam: 450 }, cv: 0.06 },
    crews: 0,
    workersPerCrew: 0,
    equipment: ['Curing rack, 30 places', 'Steam generator (optional)'],
    needsMold: true,
    costPerPiece: { labour: 0, energy: 14 },
  },
  {
    id: 'stacking',
    name: 'Out & stacking',
    kind: 'stacking',
    step: 7,
    description:
      'The crew strips the mold and checks the piece, the hall crane lifts it out onto the outbound cart, and it is carried outside and stacked in the yard. Trucks pick it up there.',
    // Demolding bays in the north half, the outbound cart by the east door in the south half.
    footprint: { x: 40, z: 2.5, w: 16, d: 37 },
    queueAt: { x: 31, z: NORTH_Z + 9 },
    capacity: 3,
    parts: stackingParts,
    cycle: { minutes: sumParts(stackingParts), cv: 0.2 },
    crews: 2,
    workersPerCrew: 2,
    equipment: ['Hall crane OC-2', 'Tilting table hydraulics', 'Lifting clutches', 'Outbound cart and forklift', 'Timber bearers, A-frames'],
    needsMold: true,
    needsCrane: true,
    defectRate: 0.04,
    dropAt: { x: 44, z: SOUTH_Z },
    costPerPiece: { labour: 26, energy: 2 },
  },
];

const cranes: CraneDef[] = [
  {
    id: 'oc1',
    name: 'OC-1 Hall crane west',
    kind: 'overhead',
    runway: { xMin: -50, xMax: 12, zMin: -20, zMax: 20, height: 9 },
    serves: ['receiving', 'cutting', 'cage', 'intoMold', 'pouring'],
    capacityT: 12.5,
    speedMPerMin: 40,
    hookMinutes: 3,
    home: { x: -30, z: 2 },
    breakdown: { mtbfHours: 70, mttrMinutes: 40 },
  },
  {
    id: 'oc2',
    name: 'OC-2 Hall crane east',
    kind: 'overhead',
    runway: { xMin: -10, xMax: 50, zMin: -20, zMax: 20, height: 9 },
    serves: ['curing', 'stacking'],
    capacityT: 16,
    speedMPerMin: 40,
    hookMinutes: 3,
    home: { x: 34, z: 2 },
    breakdown: { mtbfHours: 70, mttrMinutes: 40 },
  },
  {
    id: 'gc1',
    name: 'GC-1 Yard gantry',
    kind: 'gantry',
    runway: { xMin: 60, xMax: 100, zMin: -20, zMax: 30, height: 10 },
    // Loads trucks in the yard (not a numbered step).
    serves: ['yard'],
    capacityT: 20,
    speedMPerMin: 30,
    hookMinutes: 4,
    home: { x: 70, z: 10 },
    breakdown: { mtbfHours: 90, mttrMinutes: 50 },
  },
];

const MOLD_SPECS: Record<MoldKind, { label: string; prefix: string; fits: PieceType[]; length: number; width: number; count: number }> = {
  tiltingTable: { label: 'Tilting table', prefix: 'TT', fits: ['wallPanel'], length: 7.5, width: 3.8, count: 6 },
  slabBed: { label: 'Slab bed', prefix: 'SB', fits: ['hollowCoreSlab'], length: 10.5, width: 1.8, count: 8 },
  beamMold: { label: 'Beam mold', prefix: 'BM', fits: ['beam'], length: 9, width: 1.0, count: 5 },
  columnMold: { label: 'Column mold', prefix: 'CM', fits: ['column'], length: 5, width: 1.0, count: 4 },
  stairMold: { label: 'Stair mold', prefix: 'SM', fits: ['stair'], length: 4.4, width: 1.8, count: 4 },
};

export const moldKindLabel: Record<MoldKind, string> = Object.fromEntries(
  Object.entries(MOLD_SPECS).map(([k, v]) => [k, v.label]),
) as Record<MoldKind, string>;

/** Build `count` molds of a kind. The sim uses this to match Scenario.molds. */
export function makeMolds(kind: MoldKind, count: number): MoldDef[] {
  const s = MOLD_SPECS[kind];
  return Array.from({ length: count }, (_, i) => ({
    id: `${kind}-${i + 1}`,
    name: `${s.prefix}-${String(i + 1).padStart(2, '0')} ${s.label}`,
    kind,
    fits: s.fits,
    length: s.length,
    width: s.width,
  }));
}

const molds: MoldDef[] = (Object.keys(MOLD_SPECS) as MoldKind[]).flatMap((k) => makeMolds(k, MOLD_SPECS[k].count));

const crews: CrewDef[] = stations
  .filter((s) => s.crews > 0)
  .flatMap((s) =>
    Array.from({ length: s.crews }, (_, i) => ({
      id: `crew-${s.id}-${i + 1}`,
      name: `${s.name} crew ${String.fromCharCode(65 + i)}`,
      role: s.name,
      stationId: s.id,
      workers: s.workersPerCrew,
    })),
  );

const trucks: TruckDef[] = Array.from({ length: 6 }, (_, i) => ({
  id: `truck-${i + 1}`,
  name: `TR-${String(i + 1).padStart(2, '0')}`,
  capacityT: 24,
  plate: `SMP-${100 + i * 17}`,
}));

/**
 * Stack positions in the yard: three lanes (pieces lie along x, so 12 m columns, beams and
 * purlins fit one stack each) of 10 stacks, 4 m apart.
 */
function yardGrid(): Vec2[] {
  const out: Vec2[] = [];
  for (let row = 0; row < 10; row++) {
    for (const x of [64.5, 77.5, 90.5]) out.push({ x, z: -18.5 + row * 4 });
  }
  return out;
}

export const samplePlant: FactoryDef = {
  id: 'sample-precast-plant',
  name: 'Sample precast plant',
  isSampleData: true,
  pieceTypes,
  stations,
  cranes,
  molds,
  crews,
  trucks,
  batchingPlant: {
    id: 'batching',
    name: 'Concrete batching plant',
    footprint: { x: -4, z: -34, w: 14, d: 10 },
    deliveryPoint: { x: -4, z: -21 },
    mixerM3: 2.25,
    batchMinutes: 6,
    breakdown: { mtbfHours: 30, mttrMinutes: 35 },
  },
  projects: [
    { id: 'p-riverside', name: 'Riverside Residences', site: 'Site A · 11 km', travelMinutes: 35 },
    { id: 'p-hilltop', name: 'Hilltop Business Centre', site: 'Site B · 24 km', travelMinutes: 55 },
    { id: 'p-logistics', name: 'North Logistics Park', site: 'Site C · 38 km', travelMinutes: 80 },
    { id: 'p-school', name: 'Old Town School', site: 'Site D · 7 km', travelMinutes: 25 },
  ],
  shifts: { dayStartHour: 6, shiftHours: 8, shiftsPerDay: 2 },
  // Strapping a piece down after the gantry set it on the truck.
  truckLoading: { minutes: { default: 6, wallPanel: 8, hollowCoreSlab: 5 }, cv: 0.2 },
  // A rebar truck at 07:00 and 15:00 (when that shift runs); unloading ties up a receiving crew.
  rebarDeliveries: { hours: [7, 15], unloadMinutes: 40 },
  demand: {
    piecesPerDay: 30,
    mix: { hollowCoreSlab: 0.28, wallPanel: 0.38, beam: 0.12, column: 0.12, stair: 0.1 },
    leadTimeDays: 4,
  },
  // Building sites take deliveries 06:00-12:00 and 13:00-19:00.
  dispatchWindows: [
    { startHour: 6, endHour: 12 },
    { startHour: 13, endHour: 19 },
  ],
  layout: {
    bounds: { x: 30, z: 4, w: 180, d: 100 },
    hall: { x: 0, z: 0, w: 104, d: 44, height: 12 },
    yard: { x: 80, z: 0, w: 44, d: 44 },
    moldStore: { x: -18, z: SOUTH_Z, w: 16, d: 10 },
    yardSlots: yardGrid(),
    truckBay: { x: 80, z: 30 },
    truckParking: [
      { x: 30, z: 42 },
      { x: 38, z: 42 },
      { x: 46, z: 42 },
      { x: 54, z: 42 },
      { x: 22, z: 42 },
      { x: 14, z: 42 },
    ],
    siteExit: { x: 120, z: 36 },
    roads: [
      [
        { x: -60, z: 36 },
        { x: 120, z: 36 },
      ],
      [
        { x: -4, z: 36 },
        { x: -4, z: -44 },
      ],
      // Spur to the rebar receiving door.
      [
        { x: REBAR_X, z: 36 },
        { x: REBAR_X, z: 23 },
      ],
    ],
    flowPath: [
      { x: REBAR_X, z: 22 },
      { x: REBAR_X, z: NORTH_Z },
      { x: -22, z: NORTH_Z },
      { x: -4, z: NORTH_Z },
      { x: 17, z: NORTH_Z },
      { x: 40, z: NORTH_Z },
      { x: 40, z: SOUTH_Z },
      { x: 60, z: SOUTH_Z },
      { x: 80, z: 0 },
      { x: 80, z: 30 },
    ],
    moldReturnPath: [
      { x: 36, z: 2 },
      { x: -8, z: 2 },
      { x: -8, z: SOUTH_Z - 4 },
    ],
    rebarDock: {
      at: { x: REBAR_X, z: 29 },
      path: [
        { x: -90, z: 36 },
        { x: REBAR_X, z: 36 },
        { x: REBAR_X, z: 29 },
      ],
    },
    doors: [
      { at: { x: 52, z: SOUTH_Z }, width: 8, facing: 'e' },
      { at: { x: -4, z: -22 }, width: 4, facing: 'n' },
      { at: { x: REBAR_X, z: 22 }, width: 8, facing: 's' },
    ],
  },
};

/** Baseline what-if: the plant as it is today. */
export const baselineScenario: Scenario = {
  id: 'baseline',
  name: 'Today',
  molds: Object.fromEntries((Object.keys(MOLD_SPECS) as MoldKind[]).map((k) => [k, MOLD_SPECS[k].count])) as Record<
    MoldKind,
    number
  >,
  hallCranes: 2,
  yardCranes: 1,
  crews: Object.fromEntries(stations.map((s) => [s.id, s.crews])),
  shiftsPerDay: 2,
  steamCuring: false,
  trucks: trucks.length,
  demandPerDay: 30,
  breakdowns: true,
};

/** A couple of ready-made what-ifs for the comparison panel. */
export const presetScenarios: Scenario[] = [
  baselineScenario,
  { ...baselineScenario, id: 'steam', name: 'Steam curing', steamCuring: true },
  {
    ...baselineScenario,
    id: 'more-molds',
    name: '+4 tilting tables',
    molds: { ...baselineScenario.molds, tiltingTable: baselineScenario.molds.tiltingTable + 4 },
  },
  { ...baselineScenario, id: 'three-shifts', name: '3 shifts', shiftsPerDay: 3 },
];

/** Look-ups used across the app. */
export const stationById = (f: FactoryDef, id: string) => f.stations.find((s) => s.id === id);
export const stationByKind = (f: FactoryDef, kind: StationDef['kind']) => f.stations.find((s) => s.kind === kind)!;
