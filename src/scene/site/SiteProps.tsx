/**
 * Static site furniture: the fence (with a gate where the road comes in), site office containers,
 * a toilet block, a skip, stacks of timber dunnage and the trees outside the fence.
 */
import { useMemo } from 'react';
import * as THREE from 'three';
import { createRng } from '@/lib/rng';
import { geo, mat } from '../materials';
import { Box, MergeStatic, StaticInstances, type InstanceSpec } from '../primitives';
import type { SiteModel } from './siteModel';

const FENCE_H = 2;
const POST_STEP = 3.5;
const GATE_W = 12;

const crown = new THREE.IcosahedronGeometry(1, 0).translate(0, 1, 0);
const crownCone = new THREE.ConeGeometry(1, 2.2, 6).translate(0, 1.1, 0);

export default function SiteProps({ model }: { model: SiteModel }) {
  const L = model.layout;
  const { posts, rails, panels, trunks, round, cones } = useMemo(() => {
    const b = L.bounds;
    const x0 = b.x - b.w / 2;
    const x1 = b.x + b.w / 2;
    const z0 = b.z - b.d / 2;
    const z1 = b.z + b.d / 2;
    const corners = [
      { x: x0, z: z0 },
      { x: x1, z: z0 },
      { x: x1, z: z1 },
      { x: x0, z: z1 },
    ];
    // Fence runs around the site, with a gap for the gate.
    const runs: { a: { x: number; z: number }; b: { x: number; z: number } }[] = [];
    for (let i = 0; i < 4; i++) {
      const a = corners[i]!;
      const c = corners[(i + 1) % 4]!;
      const g = L.gate;
      const onRun = Math.abs((c.x - a.x) * (g.z - a.z) - (c.z - a.z) * (g.x - a.x)) < 1e-3;
      if (!onRun) {
        runs.push({ a, b: c });
        continue;
      }
      const len = Math.hypot(c.x - a.x, c.z - a.z);
      const t = ((g.x - a.x) * (c.x - a.x) + (g.z - a.z) * (c.z - a.z)) / (len * len);
      const h = GATE_W / 2 / len;
      runs.push({ a, b: { x: a.x + (c.x - a.x) * (t - h), z: a.z + (c.z - a.z) * (t - h) } });
      runs.push({ a: { x: a.x + (c.x - a.x) * (t + h), z: a.z + (c.z - a.z) * (t + h) }, b: c });
    }
    const posts: InstanceSpec[] = [];
    const rails: InstanceSpec[] = [];
    const panels: InstanceSpec[] = [];
    for (const r of runs) {
      const len = Math.hypot(r.b.x - r.a.x, r.b.z - r.a.z);
      if (len < 0.5) continue;
      const ang = Math.atan2(-(r.b.z - r.a.z), r.b.x - r.a.x);
      const n = Math.max(1, Math.round(len / POST_STEP));
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        posts.push({ p: [r.a.x + (r.b.x - r.a.x) * t, 0, r.a.z + (r.b.z - r.a.z) * t], s: [0.12, FENCE_H, 0.12] });
      }
      const mid: [number, number, number] = [(r.a.x + r.b.x) / 2, 0, (r.a.z + r.b.z) / 2];
      rails.push({ p: [mid[0], FENCE_H - 0.08, mid[2]], s: [len, 0.08, 0.08], r: ang });
      panels.push({ p: [mid[0], 0.1, mid[2]], s: [len, FENCE_H - 0.2, 0.03], r: ang });
    }
    // Trees outside the fence.
    const rng = createRng(model.def.id.length * 13 + 5);
    const spots: { x: number; z: number; s: number; cone: boolean }[] = [];
    let guard = 0;
    while (spots.length < 40 && guard++ < 4000) {
      const x = rng.range(x0 - 40, x1 + 40);
      const z = rng.range(z0 - 40, z1 + 40);
      if (x > x0 - 8 && x < x1 + 8 && z > z0 - 8 && z < z1 + 8) continue;
      if (L.road.some((p, i) => i > 0 && segDist(x, z, L.road[i - 1]!, p) < 8)) continue;
      if (spots.some((o) => Math.hypot(o.x - x, o.z - z) < 6)) continue;
      spots.push({ x, z, s: rng.range(1.4, 2.3), cone: rng.next() < 0.35 });
    }
    const trunks: InstanceSpec[] = spots.map((t) => ({ p: [t.x, 0, t.z], s: [0.35 * t.s, 1.3 * t.s, 0.35 * t.s] }));
    const round: InstanceSpec[] = spots.filter((t) => !t.cone).map((t) => ({ p: [t.x, 1.1 * t.s, t.z], s: [1.25 * t.s, 1.35 * t.s, 1.25 * t.s], r: t.x }));
    const cones: InstanceSpec[] = spots.filter((t) => t.cone).map((t) => ({ p: [t.x, 1.1 * t.s, t.z], s: [1.1 * t.s, 1.3 * t.s, 1.1 * t.s], r: t.z }));
    return { posts, rails, panels, trunks, round, cones };
  }, [L, model.def.id]);

  const o = L.office;
  const along = L.side === 's';
  // Containers: two stacked offices and a canteen, along the office footprint's long side.
  const cont = (k: number, y: number, m: THREE.Material) =>
    along ? (
      <Box key={`${k}-${y}`} p={[o.x - o.w / 2 + 3 + k * 6.2, y, o.z]} s={[6, 2.6, 2.4]} m={m} />
    ) : (
      <Box key={`${k}-${y}`} p={[o.x, y, o.z - o.d / 2 + 3 + k * 6.2]} s={[2.4, 2.6, 6]} m={m} />
    );
  const ld = L.laydown;
  const dunnage = along ? [ld.x - ld.w / 2 - 3, ld.z] : [ld.x, ld.z - ld.d / 2 - 3];
  return (
    <group>
      <StaticInstances items={posts} material={mat.steelLight} />
      <StaticInstances items={rails} material={mat.steelLight} />
      <StaticInstances items={panels} material={mat.fence} />
      <StaticInstances items={trunks} geometry={geo.cylinderBase} material={mat.trunk} />
      <StaticInstances items={round} geometry={crown} material={mat.tree} />
      <StaticInstances items={cones} geometry={crownCone} material={mat.treeDark} />
      <MergeStatic>
        {cont(0, 0, mat.paper)}
        {cont(1, 0, mat.paper)}
        {cont(0, 2.6, mat.slate)}
        {/* Orange band and roof edges so the site office reads from far. */}
        {along ? (
          <Box p={[o.x - o.w / 2 + 6.1, 2.3, o.z + 1.21]} s={[12.2, 0.25, 0.04]} m={mat.orange} />
        ) : (
          <Box p={[o.x + 1.21, 2.3, o.z - o.d / 2 + 6.1]} s={[0.04, 0.25, 12.2]} m={mat.orange} />
        )}
        {/* Toilet block and a skip. */}
        <Box p={along ? [o.x + o.w / 2 + 1.5, 0, o.z] : [o.x, 0, o.z + o.d / 2 + 1.5]} s={[1.3, 2.3, 1.3]} m={mat.slate} />
        <Box p={along ? [o.x + o.w / 2 + 5, 0, o.z] : [o.x, 0, o.z + o.d / 2 + 5]} s={along ? [4, 1.4, 2] : [2, 1.4, 4]} m={mat.orangeDark} />
        {/* Timber dunnage stacks by the laydown. */}
        <Box p={[dunnage[0]!, 0, dunnage[1]!]} s={along ? [1.2, 0.6, 4] : [4, 0.6, 1.2]} m={mat.timber} />
        {/* Gate barrier posts. */}
        <Box p={[L.gate.x + (along ? 0 : GATE_W / 2 + 0.3), 0, L.gate.z + (along ? GATE_W / 2 + 0.3 : 0)]} s={[0.4, 1.1, 0.4]} m={mat.charcoal} />
      </MergeStatic>
    </group>
  );
}

function segDist(x: number, z: number, a: { x: number; z: number }, b: { x: number; z: number }) {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - (a.x + dx * t), z - (a.z + dz * t));
}
