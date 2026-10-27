/** Name, status and look-up helpers for the HUD. Pure functions; no React. */
import type {
  CraneState,
  FactoryDef,
  MoldKind,
  MoldState,
  Piece,
  PieceStage,
  Selection,
  SimSnapshot,
  StageKind,
  StationState,
  TruckState,
} from '@/types/factory';
import { MOLD_KINDS, STAGE_ORDER } from '@/types/factory';
import { makeMolds, moldKindLabel } from '@/data/samplePlant';
import { CURING_COLOR, moldStatusColor, statusColor, stationStatusColor, truckStatusColor } from '@/lib/theme';
import { currentRoster, personById } from '@/people/useRoster';

/** A status pill: short label plus the theme colour it is drawn in. */
export interface PillSpec {
  label: string;
  color: string;
}

/** Short step names for compact labels and timelines. */
export const stageShortLabel: Record<PieceStage, string> = {
  planned: 'Planned',
  receiving: 'Receiving',
  cutting: 'Cutting',
  cage: 'Cage',
  intoMold: 'Into mold',
  pouring: 'Pouring',
  curing: 'Curing',
  stacking: 'Stacking',
  stacked: 'Stacked',
  shipping: 'On truck',
  delivered: 'Delivered',
};

/** Step names for lists, knobs and tables (the plant's own words for its steps). */
export const stageLabel: Record<PieceStage, string> = {
  ...stageShortLabel,
  receiving: 'Receiving & sorting',
  cutting: 'Cutting & bending',
  cage: 'Cage assembly',
  intoMold: 'Into mold',
  pouring: 'Pouring',
  curing: 'Curing',
  stacking: 'Out & stacking',
};

/** Labels on the piece journey timeline (narrow columns). */
export const journeyLabel: Record<PieceStage, string> = {
  ...stageShortLabel,
  stacking: 'Out & stacking',
};

/** What goes in and out of each step (sample wording for the step card). */
export const stepIO: Record<StageKind, { inputs: string; outputs: string }> = {
  receiving: { inputs: 'Rebar deliveries (bars by diameter)', outputs: 'Sorted, tagged bars per element' },
  cutting: { inputs: 'Tagged bars', outputs: 'Bars cut and bent to shape' },
  cage: { inputs: 'Cut and bent bars, spacers', outputs: 'Rebar cage or mesh' },
  intoMold: { inputs: 'Empty mold, cage, embeds', outputs: 'Mold ready to pour' },
  pouring: { inputs: 'Fresh concrete, ready mold', outputs: 'Cast element in mold' },
  curing: { inputs: 'Cast element', outputs: 'Element at lifting strength' },
  stacking: { inputs: 'Cured element in its mold', outputs: 'Element stacked in the yard, free mold' },
};

/** Where this number would come from in a real plant (the plan's "data source" field). */
export const stepDataSource: Record<StageKind, string> = {
  receiving: 'Delivery notes + rack count',
  cutting: 'Machine counters',
  cage: 'Camera + worker confirm',
  intoMold: 'Camera',
  pouring: 'Batching plant log',
  curing: 'Chamber sensors',
  stacking: 'Crane log + yard scan',
};

export function stationName(f: FactoryDef, id: string | null | undefined): string {
  if (!id) return '—';
  return f.stations.find((s) => s.id === id)?.name ?? id;
}

export function shortStationName(f: FactoryDef, id: string | null | undefined): string {
  if (!id) return '—';
  const st = f.stations.find((s) => s.id === id);
  return st ? stageShortLabel[st.kind] : id;
}

/** Plain name of something a crane serves: a step, or the yard (truck loading). */
export function servedName(f: FactoryDef, id: string): string {
  const st = f.stations.find((s) => s.id === id);
  return st ? stageLabel[st.kind] : id === 'yard' ? 'Yard & trucks' : id;
}

const moldNames = new Map<string, string>();
/** "TT-03 Tilting table" for "tiltingTable-3". Works for scenario-added molds too. */
export function moldName(id: string): string {
  const hit = moldNames.get(id);
  if (hit) return hit;
  const dash = id.lastIndexOf('-');
  const kind = id.slice(0, dash) as MoldKind;
  const n = Number(id.slice(dash + 1));
  const name = MOLD_KINDS.includes(kind) && n > 0 ? makeMolds(kind, n)[n - 1]!.name : id;
  moldNames.set(id, name);
  return name;
}

/** "TT-03" for "tiltingTable-3". */
export const moldCode = (id: string) => moldName(id).split(' ')[0]!;

export const moldKindName = (k: MoldKind) => moldKindLabel[k] ?? k;

export function craneName(f: FactoryDef, id: string): string {
  return f.cranes.find((c) => c.id === id)?.name ?? id;
}

/** "OC-1" from "OC-1 Hall crane west". */
export const craneCode = (f: FactoryDef, id: string) => craneName(f, id).split(' ')[0]!;

export function truckName(f: FactoryDef, id: string): string {
  return f.trucks.find((t) => t.id === id)?.name ?? id;
}

export function projectName(f: FactoryDef, id: string | undefined): string {
  if (!id) return '—';
  return f.projects.find((p) => p.id === id)?.name ?? id;
}

export function crewName(f: FactoryDef, id: string): string {
  return f.crews.find((c) => c.id === id)?.name ?? id;
}

export function selectionTitle(f: FactoryDef, snap: SimSnapshot, sel: Selection): string {
  switch (sel.kind) {
    case 'station':
      return stationName(f, sel.id);
    case 'crane':
      return craneName(f, sel.id);
    case 'mold':
      return moldName(sel.id);
    case 'truck':
      return truckName(f, sel.id);
    case 'crew':
      return crewName(f, sel.id);
    case 'batchingPlant':
      return f.batchingPlant.name;
    case 'piece':
      return snap.pieces.find((p) => p.id === sel.id)?.mark ?? sel.id;
    case 'sitePiece': {
      const [siteId, idx] = sel.id.split(':');
      return f.sites?.find((s) => s.id === siteId)?.pieces[Number(idx)]?.mark ?? sel.id;
    }
    case 'siteCrane':
      return `${f.sites?.find((s) => s.id === sel.id)?.name ?? sel.id} crane`;
    case 'person':
      return personById(currentRoster(), sel.id)?.name ?? 'Person';
  }
}

// ---------------------------------------------------------------------------
// Status pills
// ---------------------------------------------------------------------------

export function stationPill(st: StationState | undefined, kind?: StageKind): PillSpec {
  if (!st) return { label: 'Unknown', color: statusColor.off };
  if (st.status === 'working' && kind === 'curing') return { label: 'Curing', color: CURING_COLOR };
  if (st.status === 'starved') return { label: 'Waiting', color: statusColor.warn };
  const label: Record<StationState['status'], string> = {
    idle: 'Idle',
    working: 'Working',
    blocked: 'Blocked',
    starved: 'Waiting',
    down: 'Down',
    offShift: 'Off shift',
  };
  return { label: label[st.status], color: stationStatusColor[st.status] };
}

export function cranePill(c: CraneState | undefined): PillSpec {
  if (!c) return { label: 'Unknown', color: statusColor.off };
  if (!c.enabled) return { label: 'Not in use', color: statusColor.off };
  if (c.status === 'down') return { label: 'Down', color: statusColor.bad };
  if (c.status === 'lifting') return { label: 'Lifting', color: statusColor.busy };
  if (c.status === 'moving') return { label: c.task ? 'Moving' : 'Returning', color: statusColor.busy };
  // Idle with a lift in hand: the sim pauses cranes off shift mid-lift.
  if (c.task) return { label: 'Paused', color: statusColor.off };
  if (c.queueLength > 0) return { label: 'Waiting', color: statusColor.warn };
  return { label: 'Idle', color: statusColor.ok };
}

export function moldPill(m: MoldState | undefined): PillSpec {
  if (!m) return { label: 'Unknown', color: statusColor.off };
  const label: Record<MoldState['status'], string> = {
    free: 'Free',
    prep: 'Prep',
    inUse: 'Working',
    curing: 'Curing',
    down: 'Down',
  };
  return { label: label[m.status], color: moldStatusColor[m.status] };
}

export function truckPill(t: TruckState | undefined): PillSpec {
  if (!t) return { label: 'Unknown', color: statusColor.off };
  const label: Record<TruckState['status'], string> = {
    parked: 'Parked',
    loading: 'Loading',
    enRoute: 'En route',
    atSite: 'At site',
    returning: 'Returning',
  };
  return { label: label[t.status], color: truckStatusColor[t.status] };
}

export function piecePill(p: Piece | undefined): PillSpec {
  if (!p) return { label: 'Unknown', color: statusColor.off };
  if (p.stage === 'delivered') return { label: p.late ? 'Delivered late' : 'Delivered', color: statusColor.ok };
  if (p.status === 'rework') return { label: 'Patching', color: statusColor.bad };
  if (p.stage === 'stacked') return { label: 'In yard', color: statusColor.ok };
  if (p.stage === 'shipping') return { label: p.status === 'moving' ? 'On truck' : 'Loading', color: statusColor.info };
  if (p.stage === 'curing') return { label: 'Curing', color: CURING_COLOR };
  if (p.status === 'moving') return { label: 'Moving', color: statusColor.info };
  if (p.status === 'waiting') return { label: 'Waiting', color: statusColor.warn };
  if (p.stage === 'planned') return { label: 'Planned', color: statusColor.off };
  return { label: 'Working', color: statusColor.busy };
}

// ---------------------------------------------------------------------------
// Pieces
// ---------------------------------------------------------------------------

/** The journey of a piece: the seven steps, then waiting stacked in the yard, then delivered by truck. */
export const JOURNEY: readonly PieceStage[] = [...STAGE_ORDER, 'stacked', 'delivered'];

/** Index of a stage on the journey; planned = -1, on a truck counts as the last (delivery) stop. */
export function stageIndex(stage: PieceStage): number {
  if (stage === 'planned') return -1;
  if (stage === 'shipping') return JOURNEY.length - 1;
  return JOURNEY.indexOf(stage);
}

/** The piece to show when nothing is selected: the started piece due soonest. */
export function nextDuePiece(snap: SimSnapshot): Piece | undefined {
  let best: Piece | undefined;
  for (const p of snap.pieces) {
    if (p.stage === 'planned' || p.stage === 'delivered') continue;
    if (!best || p.dueAt < best.dueAt) best = p;
  }
  return best;
}

/** Pieces stacked in the yard (step 7 done) in the last `window` sim minutes. */
export function finishedWithin(snap: SimSnapshot, window: number): number {
  const since = snap.t - window;
  let n = 0;
  for (const p of snap.pieces) {
    const rec = p.history.find((h) => h.stage === 'stacking');
    if (rec?.finishedAt !== undefined && rec.finishedAt > since) n++;
  }
  return n;
}

/** Compact duration for tight spots: "45 min", "21 h", "2 d 3 h". */
export function shortDuration(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  if (m < 60) return `${m} min`;
  if (m < 48 * 60) return `${Math.round(m / 60)} h`;
  const d = Math.floor(m / 1440);
  const h = Math.round((m % 1440) / 60);
  return h ? `${d} d ${h} h` : `${d} d`;
}
