/**
 * Shared colours so the 3D scene and the UI panels agree.
 * Light, clean "strategy game" look: white/light-grey ground, blue accents, yellow machines.
 */
import type { AlertLevel, StationStatus, PieceType, MoldStatus, TruckStatus, CraneStatus } from '@/types/factory';

export const palette = {
  ground: '#eef1f6',
  groundLine: '#dfe4ec',
  road: '#d9dee7',
  roadMarking: '#f7c948',
  hallWall: '#e4e9f1',
  hallRoof: '#2f6bff',
  hallTrim: '#2453d6',
  concrete: '#c9ccd2',
  concreteDark: '#a9adb5',
  steel: '#8a94a6',
  machineYellow: '#f5b301',
  accent: '#2f6bff',
  accentSoft: '#e7eeff',
  text: '#0f172a',
  textMuted: '#64748b',
  card: '#ffffff',
  cardBorder: '#e5e9f0',
  tree: '#58c48a',
} as const;

export const statusColor: Record<'ok' | 'busy' | 'warn' | 'bad' | 'off' | 'info', string> = {
  ok: '#16a34a', // green: free / fine
  busy: '#2f6bff', // blue: working
  warn: '#f59e0b', // amber: backing up
  bad: '#ef4444', // red: blocked / down / critical
  off: '#94a3b8', // grey: idle / off shift
  info: '#0ea5e9',
};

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
  prep: statusColor.info,
  inUse: statusColor.busy,
  curing: '#8b5cf6',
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
  loading: statusColor.ok,
  enRoute: statusColor.busy,
  atSite: statusColor.info,
  returning: statusColor.busy,
};

/** Piece colours: concrete greys with a light tint per type so types are distinguishable. */
export const pieceColor: Record<PieceType, string> = {
  hollowCoreSlab: '#cfd4dc',
  wallPanel: '#d8d2c8',
  beam: '#c5cbd6',
  column: '#bfc6d2',
  stair: '#d3cdc3',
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
