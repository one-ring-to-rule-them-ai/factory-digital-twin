/** A sprinkle of low-poly trees around the site edge, kept off roads and buildings. */
import { useMemo } from 'react';
import * as THREE from 'three';
import { useTwinStore } from '@/store/useTwinStore';
import type { FactoryDef, Footprint } from '@/types/factory';
import { createRng } from '@/lib/rng';
import { geo, mat } from './materials';
import { StaticInstances, type InstanceSpec } from './primitives';

const crown = new THREE.IcosahedronGeometry(1, 0).translate(0, 1, 0);
const crownCone = new THREE.ConeGeometry(1, 2.2, 6).translate(0, 1.1, 0);

const inside = (fp: Footprint, x: number, z: number, pad: number) =>
  Math.abs(x - fp.x) < fp.w / 2 + pad && Math.abs(z - fp.z) < fp.d / 2 + pad;

function treeSpots(f: FactoryDef) {
  const rng = createRng(7);
  const { bounds, hall, yard, roads, truckParking, siteExit } = f.layout;
  const blocked: Footprint[] = [
    hall,
    yard,
    f.batchingPlant.footprint,
    { x: f.layout.truckBay.x, z: f.layout.truckBay.z, w: 34, d: 12 },
    { x: siteExit.x - 8, z: siteExit.z - 6, w: 8, d: 8 },
    ...truckParking.map((p) => ({ x: p.x, z: p.z, w: 8, d: 7 })),
  ];
  const nearRoad = (x: number, z: number) =>
    roads.some((r) =>
      r.slice(1).some((b, i) => {
        const a = r[i]!;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)));
        return Math.hypot(x - (a.x + dx * t), z - (a.z + dz * t)) < 6.5;
      }),
    );
  const out: { x: number; z: number; s: number; cone: boolean }[] = [];
  let guard = 0;
  while (out.length < 46 && guard++ < 3000) {
    const x = rng.range(bounds.x - bounds.w / 2 - 10, bounds.x + bounds.w / 2 + 10);
    const z = rng.range(bounds.z - bounds.d / 2 - 10, bounds.z + bounds.d / 2 + 10);
    // Keep to the edges of the site.
    if (inside({ ...bounds, w: bounds.w - 30, d: bounds.d - 24 }, x, z, 0)) continue;
    if (blocked.some((b) => inside(b, x, z, 4))) continue;
    if (nearRoad(x, z)) continue;
    if (out.some((o) => Math.hypot(o.x - x, o.z - z) < 4.5)) continue;
    out.push({ x, z, s: rng.range(1.3, 2.1), cone: rng.next() < 0.35 });
  }
  return out;
}

export default function Trees() {
  const f = useTwinStore((s) => s.factory);
  const { trunks, round, cones } = useMemo(() => {
    const spots = treeSpots(f);
    const trunks: InstanceSpec[] = spots.map((t) => ({ p: [t.x, 0, t.z], s: [0.35 * t.s, 1.3 * t.s, 0.35 * t.s] }));
    const round: InstanceSpec[] = spots
      .filter((t) => !t.cone)
      .map((t) => ({ p: [t.x, 1.1 * t.s, t.z], s: [1.25 * t.s, 1.35 * t.s, 1.25 * t.s], r: t.x }));
    const cones: InstanceSpec[] = spots
      .filter((t) => t.cone)
      .map((t) => ({ p: [t.x, 1.1 * t.s, t.z], s: [1.1 * t.s, 1.3 * t.s, 1.1 * t.s], r: t.z }));
    return { trunks, round, cones };
  }, [f]);
  return (
    <group>
      <StaticInstances items={trunks} geometry={geo.cylinderBase} material={mat.trunk} />
      <StaticInstances items={round} geometry={crown} material={mat.tree} />
      <StaticInstances items={cones} geometry={crownCone} material={mat.treeDark} />
    </group>
  );
}
