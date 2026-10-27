/**
 * Molds and rebar cages shaped like a real casting. From the casting as the plant lays it (length
 * along x, base on y = 0, centred), its footprint on the floor is traced on a 5 cm grid, column by
 * column along x (so corbels and steps show). From that:
 * - the form: a steel base plate a little larger than the footprint (y 0..MOLD_H) and side forms
 *   that follow the outline, as high as the piece (from MOLD_H up), open on top;
 * - the cage: stirrups every 30 cm around each column's outline and long bars at the corners, set
 *   in by the concrete cover, as thin bars.
 * The piece itself sits at y = MOLD_H in the form.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const CELL = 0.05;
/** Side form thickness and how far the base plate reaches past it. */
const WALL = 0.1;
const PLATE_MARGIN = 0.25;
const COVER = 0.05;
const BAR = 0.035;
const STIRRUP_STEP = 0.3;

interface Footprint {
  x0: number;
  /** Per column (CELL wide, from x0): z extent and height; NaN where the piece is absent. */
  zmin: number[];
  zmax: number[];
  ymax: number[];
}

/** Trace a casting's footprint on the floor. */
function footprint(g: THREE.BufferGeometry): Footprint {
  g.computeBoundingBox();
  const bb = g.boundingBox!;
  const x0 = bb.min.x;
  const n = Math.max(1, Math.ceil((bb.max.x - bb.min.x) / CELL));
  const zmin = new Array<number>(n).fill(NaN);
  const zmax = new Array<number>(n).fill(NaN);
  const ymax = new Array<number>(n).fill(0);
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const idx = g.getIndex();
  const tri = idx ? idx.count / 3 : pos.count / 3;
  const v = (k: number) => (idx ? idx.getX(k) : k);
  for (let t = 0; t < tri; t++) {
    const a = v(t * 3);
    const b = v(t * 3 + 1);
    const c = v(t * 3 + 2);
    const ax = pos.getX(a), az = pos.getZ(a);
    const bx = pos.getX(b), bz = pos.getZ(b);
    const cx = pos.getX(c), cz = pos.getZ(c);
    const top = Math.max(pos.getY(a), pos.getY(b), pos.getY(c));
    const lo = Math.max(0, Math.floor((Math.min(ax, bx, cx) - x0) / CELL));
    const hi = Math.min(n - 1, Math.floor((Math.max(ax, bx, cx) - x0) / CELL));
    for (let i = lo; i <= hi; i++) {
      // The triangle's z range across this column: clip each edge to the column's x span.
      const xa = x0 + i * CELL;
      const xb = xa + CELL;
      let z1 = Infinity;
      let z2 = -Infinity;
      const edge = (px: number, pz: number, qx: number, qz: number) => {
        const l = Math.max(xa, Math.min(px, qx));
        const r = Math.min(xb, Math.max(px, qx));
        if (l > r) return;
        for (const x of [l, r]) {
          const f = qx === px ? 0 : (x - px) / (qx - px);
          const z = pz + (qz - pz) * Math.max(0, Math.min(1, f));
          z1 = Math.min(z1, z);
          z2 = Math.max(z2, z);
        }
      };
      edge(ax, az, bx, bz);
      edge(bx, bz, cx, cz);
      edge(cx, cz, ax, az);
      if (z1 > z2) continue;
      zmin[i] = Number.isNaN(zmin[i]!) ? z1 : Math.min(zmin[i]!, z1);
      zmax[i] = Number.isNaN(zmax[i]!) ? z2 : Math.max(zmax[i]!, z2);
      ymax[i] = Math.max(ymax[i]!, top);
    }
  }
  // Fill gaps (columns no triangle crossed) from the neighbours.
  for (let i = 0; i < n; i++)
    if (Number.isNaN(zmin[i]!)) {
      const j = i > 0 ? i - 1 : i + 1;
      zmin[i] = zmin[j] ?? 0;
      zmax[i] = zmax[j] ?? 0;
      ymax[i] = ymax[j] ?? 0;
    }
  return { x0, zmin, zmax, ymax };
}

/** Grow a footprint by `d` metres in every direction (columns added at both ends). */
function grow(fp: Footprint, d: number): Footprint {
  const k = Math.max(1, Math.round(d / CELL));
  const n = fp.zmin.length;
  const zmin: number[] = [];
  const zmax: number[] = [];
  const ymax: number[] = [];
  for (let i = -k; i < n + k; i++) {
    let lo = Infinity;
    let hi = -Infinity;
    let y = 0;
    for (let j = Math.max(0, i - k); j <= Math.min(n - 1, i + k); j++) {
      lo = Math.min(lo, fp.zmin[j]!);
      hi = Math.max(hi, fp.zmax[j]!);
      y = Math.max(y, fp.ymax[j]!);
    }
    zmin.push(lo - d);
    zmax.push(hi + d);
    ymax.push(y);
  }
  return { x0: fp.x0 - k * CELL, zmin, zmax, ymax };
}

/** The outline as a closed polygon in (x, z): along the far side, back along the near side. */
function outline(fp: Footprint): [number, number][] {
  const n = fp.zmin.length;
  const pts: [number, number][] = [];
  const push = (x: number, z: number) => {
    const last = pts[pts.length - 1];
    if (last && Math.abs(last[0] - x) < 1e-6 && Math.abs(last[1] - z) < 1e-6) return;
    pts.push([x, z]);
  };
  for (let i = 0; i < n; i++) {
    push(fp.x0 + i * CELL, fp.zmax[i]!);
    push(fp.x0 + (i + 1) * CELL, fp.zmax[i]!);
  }
  for (let i = n - 1; i >= 0; i--) {
    push(fp.x0 + (i + 1) * CELL, fp.zmin[i]!);
    push(fp.x0 + i * CELL, fp.zmin[i]!);
  }
  // Drop points in the middle of straight runs.
  return pts.filter((p, i) => {
    const a = pts[(i - 1 + pts.length) % pts.length]!;
    const b = pts[(i + 1) % pts.length]!;
    return !((Math.abs(a[0] - p[0]) < 1e-6 && Math.abs(b[0] - p[0]) < 1e-6) || (Math.abs(a[1] - p[1]) < 1e-6 && Math.abs(b[1] - p[1]) < 1e-6));
  });
}

/** A (x, z) polygon as a THREE.Shape, for extruding up (see `upright`). */
const shapeOf = (pts: [number, number][]) => new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z)));

/** Extruded along +z, turned so it rises along +y from `y0`. */
function upright(g: THREE.BufferGeometry, y0: number) {
  g.rotateX(-Math.PI / 2);
  g.translate(0, y0, 0);
  return g;
}

export interface FormGeometry {
  /** Base plate, y 0..moldH: takes the mold's state colour. */
  plate: THREE.BufferGeometry;
  /** Side forms, from moldH up to the top of the piece: steel. */
  walls: THREE.BufferGeometry;
  /** Rebar cage in the piece's own frame (base at y = 0). */
  cage: THREE.BufferGeometry;
  /** Length and width of the form (for selection outlines). */
  length: number;
  width: number;
}

export function buildForm(piece: THREE.BufferGeometry, moldH: number): FormGeometry {
  const fp = footprint(piece);
  const height = Math.max(...fp.ymax);
  const inner = outline(fp);
  const outerFp = grow(fp, WALL);
  const outer = outline(outerFp);
  const plateFp = grow(fp, WALL + PLATE_MARGIN);

  const wallShape = shapeOf(outer);
  wallShape.holes.push(new THREE.Path(shapeOf(inner).getPoints()));
  // Side forms a little lower than the piece, so its top shows from the usual camera angle.
  const walls = upright(new THREE.ExtrudeGeometry(wallShape, { depth: Math.max(0.12, height * 0.7), bevelEnabled: false }), moldH);
  const plate = upright(new THREE.ExtrudeGeometry(shapeOf(outline(plateFp)), { depth: moldH, bevelEnabled: false }), 0);

  // Cage: stirrups around each column's outline, long bars at the four corners.
  const bars: THREE.BufferGeometry[] = [];
  const box = (x: number, y: number, z: number, sx: number, sy: number, sz: number) =>
    bars.push(new THREE.BoxGeometry(sx, sy, sz).translate(x, y, z));
  const n = fp.zmin.length;
  const step = Math.max(1, Math.round(STIRRUP_STEP / CELL));
  for (let i = Math.floor(step / 2); i < n; i += step) {
    const x = fp.x0 + (i + 0.5) * CELL;
    const z1 = fp.zmin[i]! + COVER;
    const z2 = fp.zmax[i]! - COVER;
    const y1 = COVER;
    const y2 = Math.max(y1 + 0.05, fp.ymax[i]! - COVER);
    const w = z2 - z1;
    const h = y2 - y1;
    if (w <= 0) continue;
    box(x, y1, (z1 + z2) / 2, BAR, BAR, w);
    box(x, y2, (z1 + z2) / 2, BAR, BAR, w);
    box(x, (y1 + y2) / 2, z1, BAR, h, BAR);
    box(x, (y1 + y2) / 2, z2, BAR, h, BAR);
  }
  // Long bars: four, along the main body (the narrowest column outline keeps them inside).
  const zlo = Math.max(...fp.zmin) + COVER;
  const zhi = Math.min(...fp.zmax) - COVER;
  const ytop = Math.min(...fp.ymax) - COVER;
  const len = n * CELL - 2 * COVER;
  const xc = fp.x0 + (n * CELL) / 2;
  if (zhi > zlo)
    for (const z of [zlo, zhi]) for (const y of [COVER, ytop]) box(xc, y, z, len, BAR * 1.2, BAR * 1.2);
  const cage = bars.length ? mergeGeometries(bars, false)! : new THREE.BufferGeometry();
  for (const g of bars) g.dispose();

  for (const g of [walls, plate, cage]) {
    g.computeVertexNormals();
    g.computeBoundingSphere();
  }
  return {
    plate,
    walls,
    cage,
    length: plateFp.zmin.length * CELL,
    width: Math.max(...plateFp.zmax) - Math.min(...plateFp.zmin),
  };
}
