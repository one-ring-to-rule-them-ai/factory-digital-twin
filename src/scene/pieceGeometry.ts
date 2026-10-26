/**
 * Low-poly piece models. Every geometry is in piece-local space: length along x, width along z,
 * height along y, centred in x/z with its base at y = 0. Sizes come from the factory's PieceTypeSpec.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { PieceType, PieceTypeSpec } from '@/types/factory';

/** Thin pieces get a little extra thickness so they read from far away. */
export const visualHeight = (spec: PieceTypeSpec) => Math.max(spec.dims.height, 0.3);

function toBase(g: THREE.BufferGeometry) {
  g.computeBoundingBox();
  const bb = g.boundingBox!;
  g.translate(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2);
  g.computeVertexNormals();
  return g;
}

function hollowCore(L: number, W: number, H: number) {
  // Cross-section in (width, height), extruded along the length.
  const s = new THREE.Shape();
  s.moveTo(-W / 2, 0);
  s.lineTo(W / 2, 0);
  s.lineTo(W / 2 - 0.03, H);
  s.lineTo(-W / 2 + 0.03, H);
  s.closePath();
  const n = 5;
  const r = Math.min(H * 0.3, W / (n * 2.6));
  for (let i = 0; i < n; i++) {
    const hole = new THREE.Path();
    hole.absarc(-W / 2 + ((i + 0.5) * W) / n, H / 2, r, 0, Math.PI * 2, false);
    s.holes.push(hole);
  }
  const g = new THREE.ExtrudeGeometry(s, { depth: L, bevelEnabled: false, curveSegments: 6 });
  g.rotateY(Math.PI / 2);
  return toBase(g);
}

function wallPanel(L: number, W: number, H: number) {
  // Outline in (length, width) with a window opening, extruded upward by the thickness.
  const s = new THREE.Shape();
  s.moveTo(-L / 2, -W / 2);
  s.lineTo(L / 2, -W / 2);
  s.lineTo(L / 2, W / 2);
  s.lineTo(-L / 2, W / 2);
  s.closePath();
  const win = new THREE.Path();
  const ww = Math.min(1.6, L * 0.28);
  const wh = Math.min(1.3, W * 0.45);
  const cx = L * 0.18;
  win.moveTo(cx - ww / 2, -wh / 2 + W * 0.08);
  win.lineTo(cx + ww / 2, -wh / 2 + W * 0.08);
  win.lineTo(cx + ww / 2, wh / 2 + W * 0.08);
  win.lineTo(cx - ww / 2, wh / 2 + W * 0.08);
  win.closePath();
  s.holes.push(win);
  const g = new THREE.ExtrudeGeometry(s, { depth: H, bevelEnabled: false });
  g.rotateX(-Math.PI / 2);
  return toBase(g);
}

function beam(L: number, W: number, H: number) {
  // Inverted-T ledger beam profile.
  const s = new THREE.Shape();
  const lip = W * 0.35;
  const lipH = H * 0.35;
  s.moveTo(-W / 2 - lip, 0);
  s.lineTo(W / 2 + lip, 0);
  s.lineTo(W / 2 + lip, lipH);
  s.lineTo(W / 2, lipH);
  s.lineTo(W / 2, H);
  s.lineTo(-W / 2, H);
  s.lineTo(-W / 2, lipH);
  s.lineTo(-W / 2 - lip, lipH);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: L, bevelEnabled: false });
  g.rotateY(Math.PI / 2);
  return toBase(g);
}

function column(L: number, W: number, H: number) {
  const shaft = new THREE.BoxGeometry(L, H, W).translate(0, H / 2, 0);
  const corbel = new THREE.BoxGeometry(W * 1.1, H, W * 0.9).translate(L * 0.22, H / 2, W * 0.9);
  return toBase(mergeGeometries([shaft, corbel])!);
}

function stair(L: number, W: number, H: number) {
  // Side profile (run along length, rise up), extruded across the width.
  const steps = 6;
  const run = L / steps;
  const rise = H / steps;
  const s = new THREE.Shape();
  s.moveTo(-L / 2, 0);
  for (let i = 0; i < steps; i++) {
    s.lineTo(-L / 2 + i * run, (i + 1) * rise);
    s.lineTo(-L / 2 + (i + 1) * run, (i + 1) * rise);
  }
  s.lineTo(L / 2, H - rise * 1.6);
  s.lineTo(-L / 2 + run * 1.2, 0);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: W, bevelEnabled: false });
  return toBase(g);
}

export function solidGeometry(spec: PieceTypeSpec): THREE.BufferGeometry {
  const { length: L, width: W } = spec.dims;
  const H = visualHeight(spec);
  switch (spec.type) {
    case 'hollowCoreSlab':
      return hollowCore(L, W, H);
    case 'wallPanel':
      return wallPanel(L, W, H);
    case 'beam':
      return beam(L, W, H);
    case 'column':
      return column(L, W, H);
    case 'stair':
      return stair(L, W, spec.dims.height);
  }
}

/** A rebar cage / mesh made of thin bars (merged into one geometry). */
function cage(L: number, W: number, H: number, opts: { long: number; spacing: number; mesh: boolean }) {
  const bar = 0.06;
  const parts: THREE.BufferGeometry[] = [];
  const add = (sx: number, sy: number, sz: number, x: number, y: number, z: number) =>
    parts.push(new THREE.BoxGeometry(sx, sy, sz).translate(x, y, z));
  const y0 = bar / 2;
  const y1 = Math.max(H - bar / 2, y0);
  const layers = H > 0.25 ? [y0, y1] : [y0];
  // Longitudinal bars.
  for (const y of layers) {
    for (let i = 0; i < opts.long; i++) {
      const z = opts.long === 1 ? 0 : -W / 2 + (i * W) / (opts.long - 1);
      add(L, bar, bar, 0, y, z);
    }
  }
  // Transverse bars / stirrups.
  const n = Math.max(2, Math.round(L / opts.spacing));
  for (let i = 0; i <= n; i++) {
    const x = -L / 2 + (i * L) / n;
    for (const y of layers) add(bar, bar, W, x, y, 0);
    if (!opts.mesh && layers.length > 1) {
      add(bar, H, bar, x, H / 2, -W / 2);
      add(bar, H, bar, x, H / 2, W / 2);
    }
  }
  return toBase(mergeGeometries(parts)!);
}

export function cageGeometry(spec: PieceTypeSpec): THREE.BufferGeometry {
  const L = spec.dims.length * 0.94;
  const W = spec.dims.width * 0.86;
  const H = visualHeight(spec) * 0.8;
  switch (spec.type) {
    case 'hollowCoreSlab':
      return cage(L, W, 0.06, { long: 7, spacing: 2.4, mesh: true });
    case 'wallPanel':
      return cage(L, W, H, { long: Math.round(W / 0.35), spacing: 0.4, mesh: true });
    case 'beam':
      return cage(L, W * 1.4, H, { long: 3, spacing: 0.35, mesh: false });
    case 'column':
      return cage(L, W, H, { long: 3, spacing: 0.3, mesh: false });
    case 'stair':
      return cage(L, W, Math.max(0.3, H * 0.6), { long: 5, spacing: 0.3, mesh: true });
  }
}

/**
 * A bundle of straight bars, unit length along x (scale x to the bundle length), with two tie
 * bands and a small tag. Base at y = 0.
 */
export function barBundleGeometry(): THREE.BufferGeometry {
  const bar = 0.055;
  const parts: THREE.BufferGeometry[] = [];
  // 3 + 4 + 3 bars in two layers, slightly staggered.
  const layers = [
    { y: bar / 2, zs: [-0.18, -0.06, 0.06, 0.18] },
    { y: bar * 1.5, zs: [-0.12, 0, 0.12] },
    { y: bar * 2.5, zs: [-0.06, 0.06] },
  ];
  for (const l of layers) for (const z of l.zs) parts.push(new THREE.BoxGeometry(1, bar, bar).translate(0, l.y, z));
  for (const x of [-0.3, 0.3]) parts.push(new THREE.BoxGeometry(0.025, bar * 3.4, 0.46).translate(x, bar * 1.6, 0));
  return toBase(mergeGeometries(parts)!);
}

export type PieceGeometries = Record<PieceType, { solid: THREE.BufferGeometry; cage: THREE.BufferGeometry }>;

export function buildPieceGeometries(specs: Record<PieceType, PieceTypeSpec>): PieceGeometries {
  const out = {} as PieceGeometries;
  for (const spec of Object.values(specs)) {
    out[spec.type] = { solid: solidGeometry(spec), cage: cageGeometry(spec) };
  }
  return out;
}
