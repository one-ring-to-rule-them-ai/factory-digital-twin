/**
 * Blue map-pin over the selected object (like the reference UI) and an outline under the hovered /
 * selected object. Both follow moving objects via the display registry and keep a constant size on screen.
 */
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Line } from '@react-three/drei';
import * as THREE from 'three';
import { useTwinStore } from '@/store/useTwinStore';
import { palette } from '@/lib/theme';
import { anchorOf } from './anchors';

const PIN_PX = 42;

const dir = new THREE.Vector3();

const UNIT_RECT: [number, number, number][] = [
  [-0.5, 0, -0.5],
  [0.5, 0, -0.5],
  [0.5, 0, 0.5],
  [-0.5, 0, 0.5],
  [-0.5, 0, -0.5],
];

function Outline({ which }: { which: 'hover' | 'selection' }) {
  const group = useRef<THREE.Group>(null);
  const fill = useRef<THREE.MeshBasicMaterial>(null);
  useFrame(({ clock }) => {
    const st = useTwinStore.getState();
    const g = group.current;
    if (!g) return;
    const sel = which === 'hover' ? st.hover : st.selection;
    // Stations draw their own zone outline; skip them here.
    const a = sel && sel.kind !== 'station' && sel.kind !== 'crew' ? anchorOf(sel, st.factory) : undefined;
    if (!a || !a.visible || (which === 'hover' && sel && st.selection && sel.kind === st.selection.kind && sel.id === st.selection.id)) {
      g.visible = false;
      return;
    }
    g.visible = true;
    g.position.set(a.x, a.y + 0.07, a.z);
    g.rotation.set(0, a.rotY, 0);
    const pulse = which === 'selection' ? 1 + 0.03 * Math.sin(clock.elapsedTime * 4) : 1;
    g.scale.set(a.w * pulse, 1, a.d * pulse);
    // Cranes are outlined in the air; a fill there would tint the girders.
    if (fill.current) fill.current.opacity = sel?.kind === 'crane' ? 0 : which === 'selection' ? 0.16 : 0.1;
  });
  return (
    <group ref={group} visible={false}>
      <mesh rotation-x={-Math.PI / 2} raycast={() => null}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial ref={fill} color={palette.accent} transparent depthWrite={false} toneMapped={false} />
      </mesh>
      <Line
        points={UNIT_RECT}
        color={palette.accent}
        lineWidth={which === 'selection' ? 2.6 : 1.8}
        dashed={which === 'hover'}
        dashSize={0.08}
        gapSize={0.05}
        raycast={() => null}
      />
    </group>
  );
}

/** Classic map pin: blue head with a white dot, tapering to a point. Tip at the origin. */
function Pin() {
  const group = useRef<THREE.Group>(null);
  const inner = useRef<THREE.Group>(null);
  const factory = useTwinStore((s) => s.factory);
  const geom = useMemo(
    () => ({
      head: new THREE.SphereGeometry(1, 24, 16),
      tip: new THREE.ConeGeometry(0.72, 1.7, 24).rotateX(Math.PI).translate(0, 0.85, 0),
      dot: new THREE.CircleGeometry(0.42, 24),
      shadow: new THREE.CircleGeometry(0.6, 24),
    }),
    [],
  );
  useFrame(({ camera, clock }) => {
    const g = group.current;
    if (!g) return;
    const sel = useTwinStore.getState().selection;
    const a = sel ? anchorOf(sel, factory) : undefined;
    if (!a || !a.visible) {
      g.visible = false;
      return;
    }
    g.visible = true;
    const k = PIN_PX / ((camera as THREE.OrthographicCamera).zoom || 1) / 2.6;
    g.position.set(a.pinX ?? a.x, a.top, a.pinZ ?? a.z);
    g.scale.setScalar(k);
    if (inner.current) {
      inner.current.position.y = 0.35 + Math.abs(Math.sin(clock.elapsedTime * 2.4)) * 0.5;
      // Face the camera around Y so the white dot is always visible.
      camera.getWorldDirection(dir);
      inner.current.rotation.y = Math.atan2(-dir.x, -dir.z);
    }
  });
  return (
    <group ref={group} visible={false}>
      <mesh geometry={geom.shadow} rotation-x={-Math.PI / 2} position={[0, 0.02, 0]} raycast={() => null}>
        <meshBasicMaterial color="#1e3a8a" transparent opacity={0.25} depthWrite={false} />
      </mesh>
      <group ref={inner}>
        <mesh geometry={geom.tip} raycast={() => null}>
          <meshStandardMaterial color={palette.accent} roughness={0.4} />
        </mesh>
        <mesh geometry={geom.head} position={[0, 2.35, 0]} raycast={() => null}>
          <meshStandardMaterial color={palette.accent} roughness={0.35} />
        </mesh>
        <mesh geometry={geom.dot} position={[0, 2.35, 1.001]} raycast={() => null}>
          <meshBasicMaterial color="#ffffff" toneMapped={false} />
        </mesh>
      </group>
    </group>
  );
}

export default function SelectionMarkers() {
  return (
    <group>
      <Outline which="hover" />
      <Outline which="selection" />
      <Pin />
    </group>
  );
}
