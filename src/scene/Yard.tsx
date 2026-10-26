/** Yard fence (with gates toward the hall and the loading bay) and a gatehouse at the site exit. */
import { useMemo } from 'react';
import { useTwinStore } from '@/store/useTwinStore';
import type { FactoryDef, Vec2 } from '@/types/factory';
import { mat } from './materials';
import { Box, MergeStatic, StaticInstances, type InstanceSpec } from './primitives';

const POST_STEP = 3;
const FENCE_H = 2;

interface Run {
  a: Vec2;
  b: Vec2;
}

/** Fence runs around the yard, leaving gaps where pieces or trucks pass. */
function fenceRuns(f: FactoryDef): Run[] {
  const { yard, hall, truckBay } = f.layout;
  const x0 = yard.x - yard.w / 2 - 1;
  const x1 = yard.x + yard.w / 2 + 1;
  const z0 = yard.z - yard.d / 2 - 1;
  const z1 = yard.z + yard.d / 2 + 1;
  const hallEast = hall.x + hall.w / 2;
  const runs: Run[] = [
    { a: { x: x0, z: z0 }, b: { x: x1, z: z0 } }, // north
    { a: { x: x1, z: z0 }, b: { x: x1, z: z1 } }, // east
  ];
  // South side: gate in front of the loading bay.
  const gate = 18;
  runs.push({ a: { x: x0, z: z1 }, b: { x: truckBay.x - gate / 2, z: z1 } });
  runs.push({ a: { x: truckBay.x + gate / 2, z: z1 }, b: { x: x1, z: z1 } });
  // West side: open where the hall's east door leads into the yard.
  const door = f.layout.doors.find((d) => d.facing === 'e');
  if (door && x0 > hallEast) {
    runs.push({ a: { x: x0, z: z0 }, b: { x: x0, z: door.at.z - door.width } });
    runs.push({ a: { x: x0, z: door.at.z + door.width }, b: { x: x0, z: z1 } });
  } else {
    runs.push({ a: { x: x0, z: z0 }, b: { x: x0, z: z1 } });
  }
  return runs.filter((r) => Math.hypot(r.b.x - r.a.x, r.b.z - r.a.z) > 0.5);
}

export default function Yard() {
  const f = useTwinStore((s) => s.factory);
  const { posts, rails, panels } = useMemo(() => {
    const posts: InstanceSpec[] = [];
    const rails: InstanceSpec[] = [];
    const panels: InstanceSpec[] = [];
    for (const r of fenceRuns(f)) {
      const len = Math.hypot(r.b.x - r.a.x, r.b.z - r.a.z);
      const ang = Math.atan2(-(r.b.z - r.a.z), r.b.x - r.a.x);
      const n = Math.max(1, Math.round(len / POST_STEP));
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        posts.push({ p: [r.a.x + (r.b.x - r.a.x) * t, 0, r.a.z + (r.b.z - r.a.z) * t], s: [0.14, FENCE_H, 0.14] });
      }
      const mid: [number, number, number] = [(r.a.x + r.b.x) / 2, 0, (r.a.z + r.b.z) / 2];
      rails.push({ p: [mid[0], FENCE_H - 0.08, mid[2]], s: [len, 0.08, 0.08], r: ang });
      panels.push({ p: [mid[0], 0.1, mid[2]], s: [len, FENCE_H - 0.2, 0.03], r: ang });
    }
    return { posts, rails, panels };
  }, [f]);

  const exit = f.layout.siteExit;
  return (
    <group>
      <StaticInstances items={posts} material={mat.steelLight} />
      <StaticInstances items={rails} material={mat.steelLight} />
      <StaticInstances items={panels} material={mat.fence} />
      {/* Gatehouse + striped barrier at the site exit */}
      <MergeStatic>
        <group position={[exit.x - 8, 0, exit.z - 6]}>
          <Box p={[0, 0, 0]} s={[3.2, 2.6, 2.6]} m={mat.paper} />
          <Box p={[0, 2.6, 0]} s={[3.8, 0.3, 3.2]} m={mat.charcoal} />
          <Box p={[-1.62, 1, 0]} s={[0.04, 1, 1.8]} m={mat.windshield} />
          <Box p={[2.2, 0, 2]} s={[0.4, 1.1, 0.4]} m={mat.charcoal} />
          <Box p={[2.2, 1, 4.5]} s={[0.2, 0.2, 5]} m={mat.hazard} />
        </group>
      </MergeStatic>
    </group>
  );
}
