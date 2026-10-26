/** Positions for drawing: station slots, queues, curing racks, the mold store and the yard. */
import type { Footprint, MoldKind, Vec2, Vec3 } from '@/types/factory';
import { MOLD_KINDS } from '@/types/factory';

export const v3 = (p: Vec2, y = 0): Vec3 => ({ x: p.x, y, z: p.z });

export const dist2 = (a: Vec2, b: Vec2): number => Math.hypot(a.x - b.x, a.z - b.z);

export const lerp3 = (a: Vec3, b: Vec3, f: number): Vec3 => ({
  x: a.x + (b.x - a.x) * f,
  y: a.y + (b.y - a.y) * f,
  z: a.z + (b.z - a.z) * f,
});

/** Move one axis toward a target by at most `step`. */
export const approach = (cur: number, target: number, step: number): number =>
  Math.abs(target - cur) <= step ? target : cur + Math.sign(target - cur) * step;

/** Work slot `i` of `n` inside a station: slots side by side along z, element length along x. */
export function stationSlot(fp: Footprint, i: number, n: number): Vec2 {
  const count = Math.max(1, n);
  return { x: fp.x, z: fp.z - fp.d / 2 + ((i % count) + 0.5) * (fp.d / count) };
}

/** Rebar benches: side by side along x, cages lying along z. */
export function benchSlot(fp: Footprint, i: number, n: number): Vec2 {
  const count = Math.max(1, n);
  return { x: fp.x - fp.w / 2 + ((i % count) + 0.5) * (fp.w / count), z: fp.z };
}

/** Curing rack: 2 columns x 4 rows per level, stacked in levels 1.3 m apart. */
export function rackSlot(fp: Footprint, i: number): Vec3 {
  const perLevel = 8;
  const level = Math.floor(i / perLevel);
  const k = i % perLevel;
  const col = k % 2;
  const row = Math.floor(k / 2);
  return {
    x: fp.x + (col === 0 ? -fp.w / 4 : fp.w / 4),
    y: level * 1.3,
    z: fp.z - fp.d / 2 + (row + 0.5) * (fp.d / 4),
  };
}

export interface StackOpts {
  /** Positions per layer. */
  perLayer: number;
  /** Spacing between positions in a layer (along z, unless `alongX`). */
  spacing: number;
  /** Layer height. */
  dy: number;
  alongX?: boolean;
}

/** Item `i` of a small stack/line centred on `origin`. */
export function stackPos(origin: Vec2, i: number, o: StackOpts): Vec3 {
  const k = i % o.perLayer;
  const layer = Math.floor(i / o.perLayer);
  const off = (k - (o.perLayer - 1) / 2) * o.spacing;
  return o.alongX
    ? { x: origin.x + off, y: layer * o.dy, z: origin.z }
    : { x: origin.x, y: layer * o.dy, z: origin.z + off };
}

/** Waiting molds per row before the next ones go up onto a buffer rack level. */
const QUEUE_ROW = 3;

/**
 * Waiting molds: a short line running south (+z) from the queue point; longer queues stack on
 * buffer rack levels above it, so extra molds stay inside the hall instead of spilling onto the road.
 */
export function moldQueuePos(origin: Vec2, i: number): Vec3 {
  const k = i % QUEUE_ROW;
  const level = Math.floor(i / QUEUE_ROW);
  return { x: origin.x, y: level * 1.3, z: origin.z + k * 4.2 };
}

/** Widths used to band the mold store by kind (one row per kind, molds stacked in a row). */
const STORE_BAND: Record<MoldKind, number> = {
  tiltingTable: 3.9,
  slabBed: 1.9,
  beamMold: 1.1,
  columnMold: 1.1,
  stairMold: 1.9,
};

/** Free molds wait in the store: one row per kind, stacked `level` high. */
export function moldStorePos(store: Footprint, kind: MoldKind, level: number): Vec3 {
  const total = MOLD_KINDS.reduce((s, k) => s + STORE_BAND[k], 0);
  const gap = Math.max(0, (store.d - total) / (MOLD_KINDS.length + 1));
  let z = store.z - store.d / 2 + gap;
  for (const k of MOLD_KINDS) {
    if (k === kind) break;
    z += STORE_BAND[k] + gap;
  }
  return { x: store.x, y: level * 0.45, z: z + STORE_BAND[kind] / 2 };
}
