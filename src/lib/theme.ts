/**
 * Shared colours so the 3D scene and the UI panels agree. "Concrete & orange": warm concrete greys,
 * charcoal steel, safety orange as the one signature colour.
 *
 * Colour meaning, everywhere:
 *   orange  active / working / selected (attention)
 *   ochre   waiting / backing up
 *   red     problem: blocked, down, late, the bottleneck
 *   green   done / free / fine
 *   grey    idle / off shift
 *   steel   curing (time passing), moving / on the road
 */
import type { AlertLevel, StationStatus, PieceType, MoldStatus, TruckStatus, CraneStatus } from '@/types/factory';

export const palette = {
  /** Background behind the site (also the canvas clear colour). */
  ground: '#d9d4cc',
  concrete: '#cdc8bf',
  concreteDark: '#a8a298',
  concreteLight: '#e6e2db',
  steel: '#7c7a76',
  steelLight: '#b4b0a9',
  charcoal: '#3a3835',
  orange: '#ee6a1f',
  safetyYellow: '#efb917',
  ink: '#1f1d1a',
  inkMuted: '#6f6a62',
  paper: '#f6f4f0',
  tree: '#8ea97d',
  treeDark: '#748f66',
} as const;

export const statusColor: Record<'ok' | 'busy' | 'warn' | 'bad' | 'off' | 'info', string> = {
  ok: '#3f8a57', // green: free / fine / done
  busy: palette.orange, // orange: working
  warn: '#c08a0c', // ochre: backing up / waiting
  bad: '#d0303c', // red: blocked / down / critical
  off: '#9b958b', // grey: idle / off shift
  info: '#5d7a96', // steel blue: moving, on the road
};

/** Curing: a cool steel blue, so a curing piece never reads as "working" or "problem". */
export const CURING_COLOR = '#5679a4';

export const alertColor: Record<AlertLevel, string> = {
  ok: statusColor.ok,
  warn: statusColor.warn,
  critical: statusColor.bad,
};

export const stationStatusColor: Record<StationStatus, string> = {
  idle: statusColor.off,
  working: statusColor.busy,
  blocked: statusColor.bad,
  starved: statusColor.warn,
  down: statusColor.bad,
  offShift: statusColor.off,
};

export const moldStatusColor: Record<MoldStatus, string> = {
  free: statusColor.ok,
  prep: statusColor.busy,
  inUse: statusColor.busy,
  curing: CURING_COLOR,
  down: statusColor.bad,
};

export const craneStatusColor: Record<CraneStatus, string> = {
  idle: statusColor.ok,
  moving: statusColor.busy,
  lifting: statusColor.busy,
  down: statusColor.bad,
};

export const truckStatusColor: Record<TruckStatus, string> = {
  parked: statusColor.off,
  loading: statusColor.busy,
  enRoute: statusColor.info,
  atSite: statusColor.info,
  returning: statusColor.info,
};

/**
 * Piece colours: concrete with a faint pigment per type, so a wall panel never reads as a beam
 * while the pieces still look like concrete. Kept muted so orange (selection) and red pop.
 */
export const pieceColor: Record<PieceType, string> = {
  hollowCoreSlab: '#9db3c2',
  wallPanel: '#dcc9a3',
  beam: '#a9bb98',
  column: '#cf9f8c',
  stair: '#b6a6c7',
};

/** Rebar (cages and bar bundles). */
export const rebarColor = '#9a5a3c';

/** Mold base plate colour by what the mold is doing (rails stay dark steel). */
export const moldPhaseColor = {
  free: '#c9c4bb',
  working: '#f2a46e',
  curing: '#9fb6d2',
  ready: '#9ccaa8',
  down: '#e99a9a',
} as const;

export const moldPhaseLabel: Record<keyof typeof moldPhaseColor, string> = {
  free: 'Empty',
  working: 'Being prepared / cast',
  curing: 'Curing',
  ready: 'Cured, ready to demold',
  down: 'Down',
};

/** Human labels. */
export const stationStatusLabel: Record<StationStatus, string> = {
  idle: 'Idle',
  working: 'Working',
  blocked: 'Blocked',
  starved: 'Waiting for input',
  down: 'Down',
  offShift: 'Off shift',
};
