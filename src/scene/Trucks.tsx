/**
 * Low-poly flatbed trucks: slate cab with an orange stripe, grey flatbed, soft blob shadow. Model faces +x (heading 0). Trucks away at a
 * building site (`onSite: false`) are hidden; they reappear at the site exit.
 */
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { liveSnapshot, useTwinStore } from '@/store/useTwinStore';
import { palette, truckStatusColor } from '@/lib/theme';
import { geo, mat } from './materials';
import { BlobShadow, Box, MergeStatic } from './primitives';
import { displayed } from './registry';
import { damp, dampAngle, selectHandlers } from './util';
import { TRUCK_BED } from './Pieces';

const accent = new THREE.Color(palette.orange);
const LENGTH = 11;

const wheelGeo = new THREE.CylinderGeometry(0.5, 0.5, 0.4, 14).rotateX(Math.PI / 2);

function Wheels({ xs }: { xs: number[] }) {
  return (
    <>
      {xs.flatMap((x) =>
        [-1.05, 1.05].map((z) => <mesh key={`${x}${z}`} geometry={wheelGeo} material={mat.tyre} position={[x, 0.5, z]} />),
      )}
    </>
  );
}

function Truck({ id }: { id: string }) {
  const group = useRef<THREE.Group>(null);
  const light = useRef<THREE.MeshBasicMaterial>(null);
  const s = useRef<{ x: number; z: number; h: number; init: boolean }>({ x: 0, z: 0, h: 0, init: false });
  const cab = useMemo(() => {
    const m = mat.slate.clone();
    m.emissive = new THREE.Color(0);
    return m;
  }, []);

  useFrame((_, dt) => {
    const st = useTwinStore.getState();
    const t = liveSnapshot().trucks[id];
    const g = group.current;
    if (!g) return;
    const reg = displayed('truck', id);
    if (!t || !t.onSite) {
      g.visible = false;
      reg.visible = false;
      s.current.init = false;
      return;
    }
    const cur = s.current;
    if (!cur.init || Math.hypot(t.pos.x - cur.x, t.pos.z - cur.z) > 60) {
      Object.assign(cur, { x: t.pos.x, z: t.pos.z, h: t.heading, init: true });
    } else {
      const f = damp(5, dt);
      cur.x += (t.pos.x - cur.x) * f;
      cur.z += (t.pos.z - cur.z) * f;
      cur.h = dampAngle(cur.h, t.heading, 6, dt);
    }
    g.visible = true;
    g.position.set(cur.x, 0, cur.z);
    g.rotation.y = cur.h;
    if (light.current) light.current.color.set(truckStatusColor[t.status]);
    const isSel = st.selection?.kind === 'truck' && st.selection.id === id;
    const isHov = st.hover?.kind === 'truck' && st.hover.id === id;
    cab.emissive.copy(accent).multiplyScalar(isSel ? 0.3 : isHov ? 0.15 : 0);

    Object.assign(reg, { x: cur.x, y: 0.05, z: cur.z, w: LENGTH + 0.8, d: 3.4, rotY: cur.h, top: 4.4, visible: true });
    reg.pinX = undefined;
    reg.pinZ = undefined;
  }, -2);

  const bedLen = 7.6;
  const bedX = TRUCK_BED.x;
  return (
    <group ref={group} visible={false} {...selectHandlers({ kind: 'truck', id })}>
      <BlobShadow w={LENGTH + 1.4} d={3.6} x={-0.3} />
      <MergeStatic>
        {/* Chassis */}
        <Box p={[-0.3, 0.55, 0]} s={[LENGTH - 0.6, 0.35, 1.7]} m={mat.charcoal} />
        {/* Cab with an orange band */}
        <Box p={[3.85, 0.8, 0]} s={[2.5, 2.3, 2.4]} m={cab} />
        <Box p={[3.85, 1.3, 0]} s={[2.52, 0.28, 2.42]} m={mat.orange} />
        <Box p={[4.2, 3.1, 0]} s={[1.6, 0.3, 2.2]} m={mat.charcoal} />
        <Box p={[5.12, 1.9, 0]} s={[0.06, 0.95, 2.1]} m={mat.windshield} />
        {[-1.21, 1.21].map((z) => (
          <Box key={z} p={[4.55, 1.95, z]} s={[0.9, 0.75, 0.04]} m={mat.windshield} />
        ))}
        <Box p={[5.12, 0.85, 0]} s={[0.1, 0.5, 2.3]} m={mat.steelLight} />
        {/* Status light on the roof */}
        <mesh position={[3.4, 3.35, 0]} geometry={geo.sphere} scale={0.38}>
          <meshBasicMaterial ref={light} color={truckStatusColor.parked} toneMapped={false} />
        </mesh>
        {/* Flatbed with a low A-frame for panels */}
        <Box p={[bedX, 0.95, 0]} s={[bedLen, 0.4, 2.5]} m={mat.steelLight} />
        <Box p={[bedX, 1.3, 1.2]} s={[bedLen, 0.12, 0.08]} m={mat.charcoal} />
        <Box p={[bedX, 1.3, -1.2]} s={[bedLen, 0.12, 0.08]} m={mat.charcoal} />
        <Box p={[bedX + bedLen / 2 - 0.15, 1.35, 0]} s={[0.25, 1.2, 2.4]} m={mat.steelLight} />
        <Wheels xs={[3.9, -0.6, -1.9, -4.3]} />
      </MergeStatic>
    </group>
  );
}

/** Point at fraction `f` along a polyline, and the heading of that segment (0 = facing +x). */
function along(path: { x: number; z: number }[], f: number): { x: number; z: number; heading: number; last: boolean } {
  const lens = path.slice(1).map((p, i) => Math.hypot(p.x - path[i]!.x, p.z - path[i]!.z));
  const total = lens.reduce((a, b) => a + b, 0) || 1;
  let d = Math.min(1, Math.max(0, f)) * total;
  for (let i = 0; i < lens.length; i++) {
    const a = path[i]!;
    const b = path[i + 1]!;
    const heading = Math.atan2(-(b.z - a.z), b.x - a.x);
    if (d <= lens[i]! || i === lens.length - 1) {
      const t = lens[i]! > 0 ? Math.min(1, d / lens[i]!) : 1;
      return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, heading, last: i === lens.length - 1 };
    }
    d -= lens[i]!;
  }
  const last = path[path.length - 1]!;
  return { x: last.x, z: last.z, heading: 0, last: true };
}

const BUNDLES = 4;

/**
 * Rebar delivery truck at step 1: drives in along the road, backs up to the receiving door, is
 * unloaded (its bar bundles disappear one by one) and drives off. Clicking it opens step 1.
 */
function RebarTruck() {
  const dock = useTwinStore((s) => s.factory.layout.rebarDock);
  const stationId = useTwinStore((s) => s.factory.stations.find((d) => d.kind === 'receiving')?.id ?? '');
  const group = useRef<THREE.Group>(null);
  const bundles = useRef<(THREE.Group | null)[]>([]);
  const s = useRef({ x: 0, z: 0, h: 0, init: false });

  useFrame((_, dt) => {
    const g = group.current;
    if (!g || !dock) return;
    const d = liveSnapshot().rebarDelivery;
    if (!d) {
      g.visible = false;
      s.current.init = false;
      return;
    }
    const path = dock.path;
    let at: { x: number; z: number; heading: number; last?: boolean };
    if (d.phase === 'arriving') {
      at = along(path, d.progress);
      // Backs up to the door on the last leg, so it faces away from the hall.
      if (at.last) at.heading += Math.PI;
    } else if (d.phase === 'leaving') {
      at = along([...path].reverse(), d.progress);
    } else {
      const a = path[path.length - 2]!;
      const b = path[path.length - 1]!;
      at = { x: b.x, z: b.z, heading: Math.atan2(-(a.z - b.z), a.x - b.x) };
    }
    const cur = s.current;
    if (!cur.init) Object.assign(cur, { x: at.x, z: at.z, h: at.heading, init: true });
    else {
      const f = damp(6, dt);
      cur.x += (at.x - cur.x) * f;
      cur.z += (at.z - cur.z) * f;
      cur.h = dampAngle(cur.h, at.heading, 5, dt);
    }
    g.visible = true;
    g.position.set(cur.x, 0, cur.z);
    g.rotation.y = cur.h;
    const left = d.phase === 'leaving' ? 0 : d.phase === 'unloading' ? Math.ceil(BUNDLES * (1 - d.progress) - 1e-6) : BUNDLES;
    bundles.current.forEach((b, i) => b && (b.visible = i < left));
  }, -2);

  if (!dock) return null;
  const bedLen = 7.6;
  const bedX = TRUCK_BED.x;
  return (
    <group ref={group} visible={false} {...selectHandlers({ kind: 'station', id: stationId })}>
      <BlobShadow w={LENGTH + 1.4} d={3.6} x={-0.3} />
      <MergeStatic>
        <Box p={[-0.3, 0.55, 0]} s={[LENGTH - 0.6, 0.35, 1.7]} m={mat.charcoal} />
        <Box p={[3.85, 0.8, 0]} s={[2.5, 2.3, 2.4]} m={mat.paper} />
        <Box p={[3.85, 2.55, 0]} s={[2.5, 0.55, 2.42]} m={mat.yellow} />
        <Box p={[5.12, 1.9, 0]} s={[0.06, 0.95, 2.1]} m={mat.windshield} />
        {[-1.21, 1.21].map((z) => (
          <Box key={z} p={[4.55, 1.95, z]} s={[0.9, 0.75, 0.04]} m={mat.windshield} />
        ))}
        <Box p={[bedX, 0.95, 0]} s={[bedLen, 0.4, 2.5]} m={mat.steelLight} />
        {/* Stakes along the bed */}
        {[-3, -1, 1, 3].map((dx) =>
          [-1.2, 1.2].map((dz) => <Box key={`${dx}${dz}`} p={[bedX + dx, 1.35, dz]} s={[0.12, 0.9, 0.12]} m={mat.charcoal} />),
        )}
        <Wheels xs={[3.9, -0.6, -1.9, -4.3]} />
      </MergeStatic>
      {/* Bundles of 12 m bars (shown shortened) */}
      {Array.from({ length: BUNDLES }, (_, i) => (
        <group key={i} ref={(g) => (bundles.current[i] = g)}>
          <Box p={[bedX, 1.35 + Math.floor(i / 2) * 0.32, i % 2 ? 0.55 : -0.55]} s={[bedLen - 0.2, 0.3, 0.9]} m={mat.rebar} />
        </group>
      ))}
    </group>
  );
}

export default function Trucks() {
  const ids = useTwinStore((s) => s.factory.trucks.map((t) => t.id).join(','));
  const extra = useTwinStore((s) => Object.keys(s.snapshot.trucks).join(','));
  const all = useMemo(() => Array.from(new Set([...ids.split(','), ...extra.split(',')].filter(Boolean))), [ids, extra]);
  return (
    <group>
      {all.map((id) => (
        <Truck key={id} id={id} />
      ))}
      <RebarTruck />
    </group>
  );
}
