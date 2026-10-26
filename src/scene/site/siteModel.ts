/**
 * The 3D model of a building site, built once per site from the design export: each casting as a
 * lofted low-poly mesh, each piece's installed pose, and the site layout around the building
 * (excavation, laydown, road, gate, crane spot, fence).
 *
 * Design coordinates (x, y in plan, z up) map to the scene as X = x - cx, Y = z, Z = -(y - cy),
 * so the building is centred on the origin and plan north (+y) points to -Z like the plant.
 */
import * as THREE from 'three';
import type { Footprint, SiteDef, SitePieceKind } from '@/types/factory';
import { projectData, type ProjectData, type ProjectShape } from '@/data/projectData';

export interface SiteLayout {
  /** Fence line (and the painted site area). */
  bounds: Footprint;
  /** Excavation under the building: footprint and floor depth (negative). */
  pit: Footprint & { depth: number };
  /** Building footprint. */
  building: Footprint;
  height: number;
  laydown: Footprint;
  /** Which side the laydown is on (the camera-facing long side). */
  side: 's' | 'e';
  crane: { x: number; z: number; jib: number; height: number };
  /** Site road: from the gate to past the unloading spot. */
  road: { x: number; z: number }[];
  gate: { x: number; z: number };
  /** Where a delivery truck stands while it is unloaded (and its heading). */
  unload: { x: number; z: number; heading: number };
  office: Footprint;
  grid: { name: string; axis: 'x' | 'z'; pos: number; from: number; to: number }[];
}

export interface SiteModel {
  def: SiteDef;
  data: ProjectData;
  /** One mesh geometry per distinct casting. */
  geometries: THREE.BufferGeometry[];
  /** Piece index -> geometry index. */
  shapeOf: number[];
  /** Pieces per geometry. */
  byShape: number[][];
  /** Installed pose of each piece (scene space). */
  pose: THREE.Matrix4[];
  /** Scene-space box of each installed piece: centre and size. */
  centre: THREE.Vector3[];
  /** Lying length and width (for the laydown) and height above its base when laid down. */
  lying: { length: number; width: number; height: number; upright: boolean }[];
  layout: SiteLayout;
}

/** Design -> scene: X = x, Y = z, Z = -y (a rotation; translation added separately). */
const P = new THREE.Matrix4().set(1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1);

/** Lofted mesh of a casting: rings at each station, joined where the outline keeps its points. */
export function loftGeometry(shape: ProjectShape): THREE.BufferGeometry {
  const pos: number[] = [];
  const secs = shape.sections;
  const tri = (a: number[], b: number[], c: number[]) => pos.push(...a, ...b, ...c);
  const P3 = (x: number, p: [number, number]) => [x, p[0], p[1]];
  const ccw = (pts: [number, number][]) => THREE.ShapeUtils.isClockWise(pts.map(([y, z]) => new THREE.Vector2(y, z))) ? [...pts].reverse() : pts;
  const cap = (x: number, pts: [number, number][], facing: 1 | -1) => {
    const ring = ccw(pts);
    const v2 = ring.map(([y, z]) => new THREE.Vector2(y, z));
    const tris = THREE.ShapeUtils.triangulateShape(v2, []);
    for (const [a, b, c] of tris) {
      const A = P3(x, ring[a]!);
      const B = P3(x, ring[b]!);
      const C = P3(x, ring[c]!);
      // Ring is counter-clockwise in (y, z): its normal is +x. Flip for a start cap.
      if (facing > 0) tri(A, B, C);
      else tri(A, C, B);
    }
  };
  // Segments: runs of consecutive sections with the same point count and increasing station.
  let start = 0;
  for (let i = 1; i <= secs.length; i++) {
    const a = secs[i - 1]!;
    const b = secs[i];
    const joins = b && b.pts.length === a.pts.length && b.x > a.x + 1e-6;
    if (joins) {
      const ra = ccw(a.pts);
      const rb = ccw(b.pts);
      const n = ra.length;
      for (let k = 0; k < n; k++) {
        const a0 = P3(a.x, ra[k]!);
        const a1 = P3(a.x, ra[(k + 1) % n]!);
        const b0 = P3(b.x, rb[k]!);
        const b1 = P3(b.x, rb[(k + 1) % n]!);
        tri(a0, b0, b1);
        tri(a0, b1, a1);
      }
      continue;
    }
    // A run ends at i - 1: cap both of its ends (a step in the outline gets two caps).
    const s0 = secs[start]!;
    cap(s0.x, s0.pts, -1);
    cap(a.x, a.pts, 1);
    start = i;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  // Planar UVs so the concrete speckle shows (scaled per metre).
  const uv: number[] = [];
  for (let i = 0; i < pos.length; i += 3) uv.push((pos[i]! + pos[i + 2]!) * 0.5, (pos[i + 1]! + pos[i + 2]!) * 0.5);
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeBoundingSphere();
  return g;
}

/** Point -> segment distance helper for the crane spot search. */
const far = (x: number, z: number, pts: { x: number; z: number }[]) => Math.max(...pts.map((p) => Math.hypot(p.x - x, p.z - z)));

const corners = (f: Footprint) => [
  { x: f.x - f.w / 2, z: f.z - f.d / 2 },
  { x: f.x + f.w / 2, z: f.z - f.d / 2 },
  { x: f.x - f.w / 2, z: f.z + f.d / 2 },
  { x: f.x + f.w / 2, z: f.z + f.d / 2 },
];

const LAYDOWN_DEPTH = 18;

export function buildSiteModel(def: SiteDef): SiteModel {
  const data = projectData[def.id]!;
  const [x0, y0, z0, x1, y1, z1] = data.bounds;
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const toScene = (x: number, y: number) => ({ x: x - cx, z: -(y - cy) });

  const shapeIdx = new Map(data.shapes.map((s, i) => [s.id, i]));
  const geometries = data.shapes.map(loftGeometry);
  const shapeOf = data.pieces.map((p) => shapeIdx.get(p.shape)!);
  const byShape: number[][] = data.shapes.map(() => []);
  shapeOf.forEach((s, i) => byShape[s]!.push(i));

  const pose: THREE.Matrix4[] = [];
  const centre: THREE.Vector3[] = [];
  const lying: SiteModel['lying'] = [];
  const box = new THREE.Box3();
  for (const p of data.pieces) {
    const R = p.R;
    const m = new THREE.Matrix4().set(R[0]!, R[1]!, R[2]!, p.origin[0], R[3]!, R[4]!, R[5]!, p.origin[1], R[6]!, R[7]!, R[8]!, p.origin[2], 0, 0, 0, 1);
    const world = new THREE.Matrix4().multiplyMatrices(P, m);
    world.elements[12] -= cx;
    world.elements[14] += cy;
    pose.push(world);
    const g = geometries[shapeIdx.get(p.shape)!]!;
    if (!g.boundingBox) g.computeBoundingBox();
    box.copy(g.boundingBox!).applyMatrix4(world);
    centre.push(box.getCenter(new THREE.Vector3()));
    const s = data.shapes[shapeIdx.get(p.shape)!]!.size;
    // Footings travel and wait standing as cast; everything else lies along its length.
    const upright = p.kind === 'footing';
    lying.push(upright ? { length: s[1], width: s[2], height: s[0], upright } : { length: s[0], width: s[1], height: s[2], upright });
  }

  // Layout around the building, in scene metres.
  const bw = x1 - x0;
  const bd = y1 - y0;
  const building: Footprint = { x: 0, z: 0, w: bw, d: bd };
  const side: 's' | 'e' = bw >= bd ? 's' : 'e';
  const pitPad = 2.5;
  const pit = { x: 0, z: 0, w: bw + pitPad * 2, d: bd + pitPad * 2, depth: Math.min(-1, z0 - 0.15) };
  const gap = pitPad + 6;
  const ldLen = Math.min(side === 's' ? bw : bd, 64);
  const laydown: Footprint =
    side === 's'
      ? { x: 0, z: bd / 2 + gap + LAYDOWN_DEPTH / 2, w: ldLen, d: LAYDOWN_DEPTH }
      : { x: bw / 2 + gap + LAYDOWN_DEPTH / 2, z: 0, w: LAYDOWN_DEPTH, d: ldLen };
  const roadOff = LAYDOWN_DEPTH / 2 + 5;
  const margin = { far: 14, near: gap + LAYDOWN_DEPTH + 18 };
  const bounds: Footprint =
    side === 's'
      ? { x: 0, z: (margin.near - margin.far) / 2, w: bw + 2 * margin.far + 16, d: bd + margin.far + margin.near }
      : { x: (margin.near - margin.far) / 2, z: 0, w: bw + margin.far + margin.near, d: bd + 2 * margin.far + 16 };
  const bx1 = bounds.x + bounds.w / 2;
  const bz1 = bounds.z + bounds.d / 2;
  let road: { x: number; z: number }[];
  let gate: { x: number; z: number };
  let unload: SiteLayout['unload'];
  if (side === 's') {
    const rz = laydown.z + roadOff;
    gate = { x: bx1, z: rz };
    road = [{ x: bx1 + 30, z: rz }, gate, { x: laydown.x - laydown.w / 2 - 6, z: rz }];
    unload = { x: laydown.x + 6, z: rz, heading: Math.PI };
  } else {
    const rx = laydown.x + roadOff;
    gate = { x: rx, z: bz1 };
    road = [{ x: rx, z: bz1 + 30 }, gate, { x: rx, z: laydown.z - laydown.d / 2 - 6 }];
    unload = { x: rx, z: laydown.z - 6, heading: Math.PI / 2 };
  }

  // Tower crane: the spot inside the building (off the grid lines) that reaches every corner and
  // the laydown with the shortest jib.
  const reach = [...corners(building), ...corners(laydown)];
  const gx = data.grid.x.map((g) => toScene(g.pos, 0).x);
  const gz = data.grid.y.map((g) => toScene(0, g.pos).z);
  let best = { x: 0, z: 0, d: Infinity };
  for (let x = -bw / 2 + 3; x <= bw / 2 - 3; x += 1) {
    if (gx.some((g) => Math.abs(g - x) < 2.5)) continue;
    for (let z = -bd / 2 + 3; z <= bd / 2 - 3; z += 1) {
      if (gz.some((g) => Math.abs(g - z) < 2.5)) continue;
      const d = far(x, z, reach);
      if (d < best.d) best = { x, z, d };
    }
  }
  const height = z1;
  const crane = { x: best.x, z: best.z, jib: Math.ceil(best.d + 3), height: Math.ceil(height + 13) };

  const office: Footprint =
    side === 's'
      ? { x: bx1 - 16, z: laydown.z + roadOff + 9, w: 14, d: 6 }
      : { x: laydown.x + roadOff + 9, z: bz1 - 16, w: 6, d: 14 };

  const grid: SiteLayout['grid'] = [
    ...data.grid.x.map((g) => ({ name: g.name, axis: 'x' as const, pos: toScene(g.pos, 0).x, from: -bd / 2, to: bd / 2 })),
    ...data.grid.y.map((g) => ({ name: g.name, axis: 'z' as const, pos: toScene(0, g.pos).z, from: -bw / 2, to: bw / 2 })),
  ];

  return {
    def,
    data,
    geometries,
    shapeOf,
    byShape,
    pose,
    centre,
    lying,
    layout: { bounds, pit, building, height, laydown, side, crane, road, gate, unload, office, grid },
  };
}

const cache = new Map<string, SiteModel>();
export function siteModel(def: SiteDef): SiteModel {
  let m = cache.get(def.id);
  if (!m) {
    m = buildSiteModel(def);
    cache.set(def.id, m);
  }
  return m;
}

/** Concrete with a faint pigment per kind (like the plant's pieces); steel reads as dark steel. */
export const sitePieceColor: Record<SitePieceKind, string> = {
  footing: '#b9b2a6',
  column: '#cf9f8c',
  groundBeam: '#a9a093',
  beam: '#a9bb98',
  roofBeam: '#9db3c2',
  gutter: '#a9bb98',
  purlin: '#dcc9a3',
  wall: '#c4beb3',
  slab: '#d8d3ca',
  girt: '#6e7480',
  steelColumn: '#5f6672',
  steelBeam: '#5f6672',
  plate: '#59606b',
};

/**
 * Laydown places for the pieces now on the laydown, in arrival order: rows along the laydown's
 * long side, each piece lying (footings standing) with a little gap. Returns scene positions of
 * each piece's base centre and its yaw.
 */
export function laydownSlots(model: SiteModel, pieces: readonly number[]): Map<number, { x: number; z: number; y: number; yaw: number }> {
  const L = model.layout.laydown;
  const along = model.layout.side === 's' ? 'x' : 'z';
  const len = along === 'x' ? L.w : L.d;
  const depth = along === 'x' ? L.d : L.w;
  const out = new Map<number, { x: number; z: number; y: number; yaw: number }>();
  let row = 0;
  let rowW = 0;
  let cursor = 0;
  let layer = 0;
  const gapL = 0.8;
  const gapW = 0.9;
  for (const i of pieces) {
    const ly = model.lying[i]!;
    const l = Math.min(ly.length, len - 1);
    if (cursor + l > len - 0.5) {
      row += rowW + gapW;
      cursor = 0;
      rowW = 0;
    }
    if (row + ly.width > depth - 0.5) {
      // Laydown full: stack a layer on top.
      layer += 1;
      row = 0;
      cursor = 0;
      rowW = 0;
    }
    const a = -len / 2 + cursor + l / 2 + 0.5;
    const b = -depth / 2 + row + ly.width / 2 + 0.5;
    const y = 0.15 + layer * 1.2;
    out.set(i, along === 'x' ? { x: L.x + a, z: L.z + b, y, yaw: 0 } : { x: L.x + b, z: L.z + a, y, yaw: Math.PI / 2 });
    cursor += l + gapL;
    rowW = Math.max(rowW, ly.width);
  }
  return out;
}

const tmpV = new THREE.Vector3();
const tmpL = new THREE.Vector3();
const tmpYaw = new THREE.Matrix4();
/** Lying: local x (length) along scene x, local z (up the section) up. Standing: local x up. */
const LYING_BASIS = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, 1, 0)] as const;
const UP_BASIS = [new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, -1)] as const;

/**
 * Pose of a piece lying (or standing, footings) at a laydown place. The piece's local box sits on
 * the ground with its long axis along the laydown row.
 */
export function laydownPose(model: SiteModel, i: number, at: { x: number; y: number; z: number; yaw: number }, out = new THREE.Matrix4()) {
  const ly = model.lying[i]!;
  const g = model.geometries[model.shapeOf[i]!]!;
  if (!g.boundingBox) g.computeBoundingBox();
  const bb = g.boundingBox!;
  // Lying: local x -> scene x, local y -> scene -z, local z -> scene y. Standing: local x -> y.
  // Proper rotations (no mirroring, or the faces would turn inside out).
  out.makeBasis(ly.upright ? UP_BASIS[0] : LYING_BASIS[0], ly.upright ? UP_BASIS[1] : LYING_BASIS[1], ly.upright ? UP_BASIS[2] : LYING_BASIS[2]);
  if (at.yaw) out.premultiply(tmpYaw.makeRotationY(at.yaw));
  // Shift so the local box's bottom centre sits at `at`.
  const c = bb.getCenter(tmpV);
  const local = ly.upright ? tmpL.set(bb.min.x, c.y, c.z) : tmpL.set(c.x, c.y, bb.min.z);
  local.applyMatrix4(out);
  out.setPosition(at.x - local.x, at.y - local.y, at.z - local.z);
  return out;
}
