/**
 * Overhead hall cranes and the yard gantry. The bridge travels along x, the trolley along z, and the
 * hook drops to `hookY`; all three glide toward the snapshot values.
 */
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { liveSnapshot, useTwinStore } from '@/store/useTwinStore';
import type { CraneDef } from '@/types/factory';
import { craneStatusColor, palette } from '@/lib/theme';
import { geo, hazardTexture, mat, texturedMaterial } from './materials';
import { BlobShadow, Box, MergeStatic } from './primitives';
import { displayed, hookPos } from './registry';
import { damp, selectHandlers } from './util';

const accent = new THREE.Color(palette.orange);
/** Yellow / black striped end carriages (about 0.8 m per stripe). */
const carriage = texturedMaterial(hazardTexture, '#ffffff', 4, 1);

function Crane({ def }: { def: CraneDef }) {
  const enabled = useTwinStore((s) => s.snapshot.cranes[def.id]?.enabled ?? true);
  const { runway } = def;
  const gantry = def.kind === 'gantry';
  const z0 = runway.zMin - (gantry ? 1.5 : 1);
  const z1 = runway.zMax + (gantry ? 3 : 1);
  const span = z1 - z0;
  const zc = (z0 + z1) / 2;
  const H = runway.height;

  const bridge = useRef<THREE.Group>(null);
  const trolley = useRef<THREE.Group>(null);
  const cable = useRef<THREE.Mesh>(null);
  const hook = useRef<THREE.Group>(null);
  const light = useRef<THREE.MeshBasicMaterial>(null);
  const state = useRef({ x: def.home.x, z: def.home.z, hookY: H - 2 });

  const body = useMemo(() => {
    const m = (enabled ? mat.yellow : mat.steelLight).clone();
    m.emissive = new THREE.Color(0x000000);
    return m;
  }, [enabled]);
  useEffect(() => () => body.dispose(), [body]);

  useFrame((_, dt) => {
    const st = useTwinStore.getState();
    const c = liveSnapshot().cranes[def.id];
    const s = state.current;
    const f = damp(4, dt);
    if (c) {
      s.x += (c.x - s.x) * f;
      s.z += (c.z - s.z) * f;
      s.hookY += (c.hookY - s.hookY) * damp(3, dt);
    }
    bridge.current?.position.set(s.x, 0, 0);
    trolley.current?.position.set(0, 0, s.z);
    const hookTop = Math.max(0.6, s.hookY);
    hook.current?.position.set(0, hookTop, 0);
    if (cable.current) {
      const top = H + 0.9; // underside of the trolley
      cable.current.position.y = hookTop + 0.6;
      cable.current.scale.set(0.09, Math.max(0.1, top - hookTop - 0.6), 0.09);
    }
    if (light.current && c) light.current.color.set(c.enabled ? craneStatusColor[c.status] : palette.steelLight);

    const isSel = st.selection?.kind === 'crane' && st.selection.id === def.id;
    const isHov = st.hover?.kind === 'crane' && st.hover.id === def.id;
    body.emissive.copy(accent).multiplyScalar(isSel ? 0.35 : isHov ? 0.18 : 0);

    hookPos.set(def.id, { x: s.x, y: hookTop, z: s.z });
    const reg = displayed('crane', def.id);
    reg.x = s.x;
    reg.y = gantry ? 0.05 : H + 0.6;
    reg.z = zc;
    reg.w = 3.4;
    reg.d = span + 1;
    reg.rotY = 0;
    reg.top = H + 2.2;
    reg.visible = true;
    reg.pinX = s.x;
    reg.pinZ = s.z;
  }, -2);

  const handlers = selectHandlers({ kind: 'crane', id: def.id });

  return (
    <group {...handlers}>
      {gantry && (
        // Ground rails for the gantry legs.
        <group>
          {[z0, z1].map((z) => (
            <Box key={z} p={[(runway.xMin + runway.xMax) / 2, 0, z]} s={[runway.xMax - runway.xMin + 4, 0.08, 0.3]} m={mat.steelLight} />
          ))}
        </group>
      )}
      <group ref={bridge}>
        <MergeStatic version={String(enabled)}>
          {/* Twin box girders */}
          <Box p={[-0.7, H, zc]} s={[0.55, 0.9, span]} m={body} />
          <Box p={[0.7, H, zc]} s={[0.55, 0.9, span]} m={body} />
          {/* Hit area filling the gap between the girders, so the bridge is easy to click (hidden: never drawn, still hit). */}
          <mesh position={[0, H, zc]} visible={false}>
            <boxGeometry args={[2, 0.9, span]} />
            <meshBasicMaterial transparent opacity={0} depthWrite={false} />
          </mesh>
          {/* End carriages, hazard-striped */}
          {[z0, z1].map((z) => (
            <Box key={z} p={[0, H - 0.3, z]} s={[3.2, 0.7, 0.9]} m={carriage} />
          ))}
          {gantry &&
            [z0, z1].map((z) =>
              [-1.3, 1.3].map((dx) => (
                <mesh key={`${z}${dx}`} position={[dx * 0.6, H / 2, z]} rotation-z={dx > 0 ? -0.12 : 0.12} material={body}>
                  <boxGeometry args={[0.45, H, 0.45]} />
                </mesh>
              )),
            )}
          {gantry && [z0, z1].map((z) => <Box key={`f${z}`} p={[0, 0, z]} s={[3.6, 0.5, 0.8]} m={carriage} />)}
        </MergeStatic>
        {/* Soft shade of the bridge on the floor */}
        <BlobShadow w={gantry ? 4.5 : 3.2} d={span + 2} z={zc} opacity={gantry ? 0.2 : 0.13} />
        <group ref={trolley}>
          <MergeStatic>
            <Box p={[0, H + 0.9, 0]} s={[2.4, 0.8, 1.8]} m={mat.charcoal} />
            <Box p={[0, H + 1.7, 0.2]} s={[1.2, 0.5, 0.9]} m={mat.steel} />
            <mesh position={[0, H + 2.35, -0.4]} geometry={geo.sphere} scale={0.42}>
              <meshBasicMaterial ref={light} color={craneStatusColor.idle} toneMapped={false} />
            </mesh>
          </MergeStatic>
          <BlobShadow w={1.8} d={1.8} opacity={0.22} />
          <mesh ref={cable} geometry={geo.cylinderBase} material={mat.charcoal} />
          <group ref={hook}>
            <MergeStatic>
              <Box p={[0, 0, 0]} s={[0.7, 0.6, 0.5]} m={mat.orange} />
              <Box p={[0, -0.35, 0]} s={[0.18, 0.35, 0.18]} m={mat.charcoal} />
            </MergeStatic>
          </group>
        </group>
      </group>
    </group>
  );
}

export default function Cranes() {
  const cranes = useTwinStore((s) => s.factory.cranes);
  return (
    <group>
      {cranes.map((c) => (
        <Crane key={c.id} def={c} />
      ))}
    </group>
  );
}
