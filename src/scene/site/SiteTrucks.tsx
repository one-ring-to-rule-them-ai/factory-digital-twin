/**
 * Delivery trucks at the site: the plant's flatbeds (slate cab, orange band) and the steel
 * supplier's truck (charcoal cab, yellow band). Each drives in through the gate to the unloading
 * spot, its load goes down piece by piece while the crew unloads it, then it drives out.
 */
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { liveSnapshot, useTwinStore } from '@/store/useTwinStore';
import { geo, mat } from '../materials';
import { BlobShadow, Box, MergeStatic } from '../primitives';
import { selectHandlers } from '../util';
import type { SiteModel } from './siteModel';

const LENGTH = 11;
const BED_X = -1.5;
const LOAD_SLOTS = 4;
const wheelGeo = new THREE.CylinderGeometry(0.5, 0.5, 0.4, 14).rotateX(Math.PI / 2);

function along(path: { x: number; z: number }[], f: number) {
  const lens = path.slice(1).map((p, i) => Math.hypot(p.x - path[i]!.x, p.z - path[i]!.z));
  const total = lens.reduce((a, b) => a + b, 0) || 1;
  let d = Math.min(1, Math.max(0, f)) * total;
  for (let i = 0; i < lens.length; i++) {
    const a = path[i]!;
    const b = path[i + 1]!;
    const heading = Math.atan2(-(b.z - a.z), b.x - a.x);
    if (d <= lens[i]! || i === lens.length - 1) {
      const t = lens[i]! > 0 ? Math.min(1, d / lens[i]!) : 1;
      return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, heading };
    }
    d -= lens[i]!;
  }
  const last = path[path.length - 1]!;
  return { x: last.x, z: last.z, heading: 0 };
}

function SiteTruck({ model, id, supplier }: { model: SiteModel; id: string; supplier: boolean }) {
  const group = useRef<THREE.Group>(null);
  const loads = useRef<(THREE.Mesh | null)[]>([]);
  const L = model.layout;
  // In: from the road's outer end through the gate to the unloading spot.
  const path = useMemo(() => [L.road[0]!, L.gate, { x: L.unload.x, z: L.unload.z }], [L]);

  useFrame(() => {
    const g = group.current;
    if (!g) return;
    const d = liveSnapshot().sites?.[model.def.id]?.deliveries.find((x) => x.id === id);
    if (!d) {
      g.visible = false;
      return;
    }
    const p = d.progress;
    let at: { x: number; z: number; heading: number };
    if (p < 0.15) at = along(path, p / 0.15);
    else if (p > 0.85) {
      // Leaves the way it came (turned round).
      at = along([...path].reverse(), (p - 0.85) / 0.15);
    } else {
      const a = path[path.length - 2]!;
      const b = path[path.length - 1]!;
      at = { x: b.x, z: b.z, heading: Math.atan2(-(b.z - a.z), b.x - a.x) };
    }
    g.visible = true;
    g.position.set(at.x, 0, at.z);
    g.rotation.y = at.heading;
    const unloaded = p <= 0.15 ? 0 : p >= 0.85 ? 1 : (p - 0.15) / 0.7;
    const left = Math.ceil(Math.min(LOAD_SLOTS, d.pieces) * (1 - unloaded) - 1e-6);
    loads.current.forEach((m, i) => m && (m.visible = i < left));
  });

  const sel = supplier ? null : { kind: 'truck' as const, id };
  return (
    <group ref={group} visible={false} {...(sel ? selectHandlers(sel) : {})}>
      <BlobShadow w={LENGTH + 1.4} d={3.6} x={-0.3} />
      <MergeStatic>
        <Box p={[-0.3, 0.55, 0]} s={[LENGTH - 0.6, 0.35, 1.7]} m={mat.charcoal} />
        <Box p={[3.85, 0.8, 0]} s={[2.5, 2.3, 2.4]} m={supplier ? mat.charcoal : mat.slate} />
        <Box p={[3.85, 1.3, 0]} s={[2.52, 0.28, 2.42]} m={supplier ? mat.yellow : mat.orange} />
        <Box p={[5.12, 1.9, 0]} s={[0.06, 0.95, 2.1]} m={mat.windshield} />
        <Box p={[BED_X, 0.95, 0]} s={[7.6, 0.4, 2.5]} m={mat.steelLight} />
        {[3.9, -0.6, -1.9, -4.3].flatMap((x) =>
          [-1.05, 1.05].map((z) => <mesh key={`${x}${z}`} geometry={wheelGeo} material={mat.tyre} position={[x, 0.5, z]} />),
        )}
      </MergeStatic>
      {Array.from({ length: LOAD_SLOTS }, (_, i) => (
        <mesh
          key={i}
          ref={(m) => (loads.current[i] = m)}
          geometry={geo.boxBase}
          material={supplier ? mat.steel : mat.concrete}
          position={[BED_X, 1.15 + Math.floor(i / 2) * 0.5, i % 2 ? 0.6 : -0.6]}
          scale={supplier ? [7, 0.22, 0.9] : [7.2, 0.45, 1]}
        />
      ))}
    </group>
  );
}

export default function SiteTrucks({ model }: { model: SiteModel }) {
  const ids = useTwinStore((s) =>
    (s.snapshot.sites?.[model.def.id]?.deliveries ?? []).map((d) => `${d.id}|${d.source}`).join(','),
  );
  const list = ids ? ids.split(',').map((x) => x.split('|') as [string, string]) : [];
  return (
    <group>
      {list.map(([id, source]) => (
        <SiteTruck key={id} model={model} id={id} supplier={source === 'supplier'} />
      ))}
    </group>
  );
}
