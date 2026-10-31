/** A casting's shape as a mesh. */
import * as THREE from 'three';
import type { ProjectShape } from '@/data/projectData';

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
