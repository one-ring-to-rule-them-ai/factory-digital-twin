/**
 * Shared colours so the 3D scene and the UI panels agree.
 * Light, clean "strategy game" look: white/light-grey ground, blue accents, yellow machines.
 */
import type { AlertLevel, StationStatus, PieceType, MoldStatus, TruckStatus, CraneStatus } from '@/types/factory';

export const palette = {
  ground: '#dde3ec',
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

/**
 * Piece colours: one clear, muted tint per type so a wall panel never reads as a beam. Chosen away
 * from the status colours (blue working, green free, amber, red, purple curing).
 */
export const pieceColor: Record<PieceType, string> = {
  hollowCoreSlab: '#5fa9c2',
  wallPanel: '#e6b05c',
  beam: '#8db56d',
  column: '#d9805f',
  stair: '#df8fb0',
};

/** Mold base plate colour by what the mold is doing (rails stay dark steel). */
export const moldPhaseColor = {
  free: '#c3cad5',
  working: '#93b3ef',
  curing: '#b7a3ef',
  ready: '#84cf9f',
  down: '#f3a3a3',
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
