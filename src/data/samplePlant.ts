/**
 * SAMPLE DATA. A made-up but plausible precast concrete plant.
 *
 * Layout (metres, Y up, floor = XZ plane, north = -z, east = +x):
 *
 *            [Batching plant]  (north, outside hall)
 *   +------------------------------- HALL --------------------------------+
 *   |  Mold prep -> Placement -> Casting -> [  Curing chamber  ] -> Demold |  north line z = -8
 *   |       ^                                                         |    |
 *   |  [Rebar shop]   [Mold store]   <---- mold return lane ----      v    |
 *   |                                                       Finishing & QC |--> Yard (east)
 *   +----------------------------------------------------------------------+     |
 *   ======================= site road (south, z = 36) ======================  Truck bay
 *
 * Pieces read left-to-right along the north line, turn south at demolding, and leave east
 * into the yard. Trucks load south of the yard and drive off east.
 */
import type {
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

const stations: StationDef[] = [
  {
    id: 'rebar',
    name: 'Rebar shop',
    kind: 'rebar',
    step: 1,
    description: 'Cut, bend and tie rebar cages and mesh; prepare strands and embedded parts.',
    footprint: { x: -40, z: SOUTH_Z, w: 20, d: 12 },
    queueAt: { x: -49, z: SOUTH_Z + 4 },
    capacity: 3,
    cycle: { minutes: { default: 60, hollowCoreSlab: 25, wallPanel: 55, beam: 85, column: 70, stair: 50 }, cv: 0.2 },
    crews: 3,
    workersPerCrew: 2,
    equipment: ['Rebar bending machine', 'Mesh welding machine', 'Tying benches x3'],
    breakdown: { mtbfHours: 60, mttrMinutes: 45 },
    costPerPiece: { labour: 38, energy: 4 },
  },
  {
    id: 'moldPrep',
    name: 'Mold preparation',
    kind: 'moldPrep',
    step: 2,
    description: 'Clean the mold, set shutters, spray release oil.',
    footprint: { x: -40, z: NORTH_Z, w: 16, d: 14 },
    queueAt: { x: -40, z: NORTH_Z + 9 },
    capacity: 3,
    cycle: { minutes: { default: 30, beam: 40, hollowCoreSlab: 35 }, cv: 0.15 },
    crews: 2,
    workersPerCrew: 2,
    equipment: ['Mold cleaning brush unit', 'Release-oil sprayer', 'Shutter magnets'],
    needsMold: true,
    costPerPiece: { labour: 18, energy: 1 },
  },
  {
    id: 'placement',
    name: 'Rebar & embeds placement',
    kind: 'placement',
    step: 3,
    description: 'Lift rebar cage into the mold, fix spacers, embedded plates, sleeves and lifting anchors.',
    footprint: { x: -22, z: NORTH_Z, w: 16, d: 14 },
    queueAt: { x: -22, z: NORTH_Z + 9 },
    capacity: 3,
    cycle: { minutes: { default: 40, hollowCoreSlab: 25, wallPanel: 45, beam: 40, column: 35, stair: 35 }, cv: 0.25 },
    crews: 2,
    workersPerCrew: 3,
    equipment: ['Hall crane (shared)', 'Spacer and anchor kits'],
    needsMold: true,
    costPerPiece: { labour: 30, energy: 1 },
  },
  {
    id: 'casting',
    name: 'Casting & vibration',
    kind: 'casting',
    step: 4,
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
    name: 'Curing chamber',
    kind: 'curing',
    step: 5,
    description: 'Molds rest in the rack until concrete reaches demolding strength. Steam curing shortens it.',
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
    id: 'demolding',
    name: 'Demolding',
    kind: 'demolding',
    step: 6,
    description: 'Strip the mold and lift the piece out with the hall crane. Empty mold returns to preparation.',
    footprint: { x: 40, z: NORTH_Z, w: 16, d: 14 },
    queueAt: { x: 31, z: NORTH_Z + 9 },
    capacity: 2,
    cycle: { minutes: { default: 20, wallPanel: 25, beam: 22 }, cv: 0.2 },
    crews: 1,
    workersPerCrew: 2,
    equipment: ['Hall crane OC-2', 'Tilting table hydraulics', 'Lifting clutches'],
    needsMold: true,
    needsCrane: true,
    costPerPiece: { labour: 12, energy: 2 },
  },
  {
    id: 'finishing',
    name: 'Finishing & QC',
    kind: 'finishing',
    step: 7,
    description: 'Patch, grind and clean surfaces; check dimensions, cover and embeds. Failures go to rework.',
    footprint: { x: 40, z: SOUTH_Z, w: 16, d: 12 },
    queueAt: { x: 31, z: SOUTH_Z },
    capacity: 3,
    cycle: { minutes: { default: 35, hollowCoreSlab: 25, wallPanel: 40, stair: 45 }, cv: 0.3 },
    crews: 2,
    workersPerCrew: 2,
    equipment: ['Grinders', 'Patch mortar station', 'QC tablet and tape'],
    defectRate: 0.04,
    costPerPiece: { labour: 20, energy: 1 },
  },
  {
    id: 'storage',
    name: 'Yard storage',
    kind: 'storage',
    step: 8,
    description: 'Finished pieces wait in the yard, grouped by project, until their truck is ready.',
    footprint: { x: 80, z: 0, w: 44, d: 44 },
    queueAt: { x: 60, z: SOUTH_Z },
    capacity: 240,
    cycle: { minutes: { default: 0 }, cv: 0 },
    crews: 0,
    workersPerCrew: 0,
    equipment: ['Yard gantry GC-1', 'Timber bearers', 'A-frames for wall panels'],
    costPerPiece: { labour: 2, energy: 0 },
  },
  {
    id: 'dispatch',
    name: 'Truck dispatch',
    kind: 'dispatch',
    step: 9,
    description: 'Load pieces onto trucks in delivery order and send them to building sites.',
    footprint: { x: 80, z: 30, w: 28, d: 8 },
    queueAt: { x: 80, z: 24 },
    capacity: 1,
    // Securing the load after the gantry has set the piece on the truck.
    cycle: { minutes: { default: 6, wallPanel: 8, hollowCoreSlab: 5 }, cv: 0.2 },
    crews: 1,
    workersPerCrew: 2,
    equipment: ['Yard gantry GC-1', 'Load straps and frames'],
    needsCrane: true,
    costPerPiece: { labour: 8, energy: 1 },
  },
];

const cranes: CraneDef[] = [
  {
    id: 'oc1',
    name: 'OC-1 Hall crane west',
    kind: 'overhead',
    runway: { xMin: -50, xMax: 12, zMin: -20, zMax: 20, height: 9 },
    serves: ['rebar', 'moldPrep', 'placement', 'casting'],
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
    serves: ['curing', 'demolding', 'finishing'],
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
    serves: ['storage', 'dispatch'],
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

/** 6 x 5 grid of stack positions in the yard. */
function yardGrid(): Vec2[] {
  const out: Vec2[] = [];
  for (let row = 0; row < 5; row++) {
    for (let col = 0; col < 6; col++) {
      out.push({ x: 64 + col * 6.5, z: -16 + row * 7 });
    }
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
    ],
    flowPath: [
      { x: -49, z: SOUTH_Z },
      { x: -40, z: SOUTH_Z },
      { x: -40, z: NORTH_Z },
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
      { x: 40, z: 2 },
      { x: -40, z: 2 },
      { x: -40, z: NORTH_Z + 6 },
    ],
    doors: [
      { at: { x: 52, z: SOUTH_Z }, width: 8, facing: 'e' },
      { at: { x: -4, z: -22 }, width: 4, facing: 'n' },
      { at: { x: -40, z: 22 }, width: 8, facing: 's' },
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
