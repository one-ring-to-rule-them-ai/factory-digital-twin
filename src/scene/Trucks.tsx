/**
 * Cute low-poly flatbed trucks with a blue cab. Model faces +x (heading 0). Trucks away at a
 * building site (`onSite: false`) are hidden; they reappear at the site exit.
 */
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { liveSnapshot, useTwinStore } from '@/store/useTwinStore';
import { palette, truckStatusColor } from '@/lib/theme';
import { geo, mat } from './materials';
import { Box } from './primitives';
import { displayed } from './registry';
import { damp, dampAngle, selectHandlers } from './util';
import { TRUCK_BED } from './Pieces';

const accent = new THREE.Color(palette.accent);
const LENGTH = 11;

const wheelGeo = new THREE.CylinderGeometry(0.5, 0.5, 0.4, 14).rotateX(Math.PI / 2);

function Wheels({ xs }: { xs: number[] }) {
  return (
    <>
      {xs.flatMap((x) =>
        [-1.05, 1.05].map((z) => (
          <mesh key={`${x}${z}`} geometry={wheelGeo} material={mat.tyre} position={[x, 0.5, z]} castShadow />
        )),
      )}
    </>
  );
}

function Truck({ id }: { id: string }) {
  const group = useRef<THREE.Group>(null);
  const light = useRef<THREE.MeshBasicMaterial>(null);
  const s = useRef<{ x: number; z: number; h: number; init: boolean }>({ x: 0, z: 0, h: 0, init: false });
  const cab = useMemo(() => {
    const m = mat.accent.clone();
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
      {/* Chassis */}
      <Box p={[-0.3, 0.55, 0]} s={[LENGTH - 0.6, 0.35, 1.7]} m={mat.dark} />
      {/* Cab */}
      <Box p={[3.85, 0.8, 0]} s={[2.5, 2.3, 2.4]} m={cab} />
      <Box p={[4.2, 3.1, 0]} s={[1.6, 0.3, 2.2]} m={mat.white} />
      <Box p={[5.12, 1.9, 0]} s={[0.06, 0.95, 2.1]} m={mat.windshield} shadow={false} />
      {[-1.21, 1.21].map((z) => (
        <Box key={z} p={[4.55, 1.95, z]} s={[0.9, 0.75, 0.04]} m={mat.windshield} shadow={false} />
      ))}
      <Box p={[5.12, 0.85, 0]} s={[0.1, 0.5, 2.3]} m={mat.steelLight} shadow={false} />
      {/* Status light on the roof */}
      <mesh position={[3.4, 3.35, 0]} geometry={geo.sphere} scale={0.38}>
        <meshBasicMaterial ref={light} color={truckStatusColor.parked} toneMapped={false} />
      </mesh>
      {/* Flatbed with a low A-frame for panels */}
      <Box p={[bedX, 0.95, 0]} s={[bedLen, 0.4, 2.5]} m={mat.white} />
      <Box p={[bedX, 1.3, 1.2]} s={[bedLen, 0.12, 0.08]} m={mat.accent} shadow={false} />
      <Box p={[bedX, 1.3, -1.2]} s={[bedLen, 0.12, 0.08]} m={mat.accent} shadow={false} />
      <Box p={[bedX + bedLen / 2 - 0.15, 1.35, 0]} s={[0.25, 1.2, 2.4]} m={mat.steelLight} />
      <Wheels xs={[3.9, -0.6, -1.9, -4.3]} />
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
    </group>
  );
}
