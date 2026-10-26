/**
 * A small orange survey marker (an inverted pyramid) floating above the selected object, and an
 * orange outline with a light fill on the ground under the hovered / selected object, so the selection shows on the
 * object itself without covering it. Both follow moving objects via the display registry; the pin
 * keeps a constant size on screen. Stations are highlighted by their own zone, so they get no pin.
 */
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Line } from '@react-three/drei';
import * as THREE from 'three';
import { useTwinStore } from '@/store/useTwinStore';
import { palette } from '@/lib/theme';
import { anchorOf } from './anchors';

const PIN_PX = 24;
/** Gap between the object's top and the pin tip, in screen pixels. */
const PIN_GAP_PX = 10;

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
    if (fill.current) fill.current.opacity = sel?.kind === 'crane' ? 0 : which === 'selection' ? 0.22 : 0.1;
  });
  return (
    <group ref={group} visible={false}>
      <mesh rotation-x={-Math.PI / 2} raycast={() => null}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial ref={fill} color={palette.orange} transparent depthWrite={false} toneMapped={false} />
      </mesh>
      <Line
        points={UNIT_RECT}
        color={palette.orange}
        lineWidth={which === 'selection' ? 2.6 : 1.8}
        dashed={which === 'hover'}
        dashSize={0.08}
        gapSize={0.05}
        raycast={() => null}
      />
    </group>
  );
}

/** Survey marker: an orange inverted pyramid with a charcoal cap, tip at the origin, slowly turning. */
function Pin() {
  const group = useRef<THREE.Group>(null);
  const inner = useRef<THREE.Group>(null);
  const factory = useTwinStore((s) => s.factory);
  const geom = useMemo(
    () => ({
      body: new THREE.ConeGeometry(1, 2.6, 4).rotateX(Math.PI).translate(0, 1.3, 0),
      cap: new THREE.CylinderGeometry(1.02, 1.02, 0.36, 4).translate(0, 2.78, 0),
    }),
    [],
  );
  useFrame(({ camera, clock }) => {
    const g = group.current;
    if (!g) return;
    const sel = useTwinStore.getState().selection;
    const a = sel && sel.kind !== 'station' && sel.kind !== 'crew' ? anchorOf(sel, factory) : undefined;
    if (!a || !a.visible) {
      g.visible = false;
      return;
    }
    g.visible = true;
    const zoom = (camera as THREE.OrthographicCamera).zoom || 1;
    const k = PIN_PX / zoom / 2.6;
    g.position.set(a.pinX ?? a.x, a.top + PIN_GAP_PX / zoom, a.pinZ ?? a.z);
    g.scale.setScalar(k);
    if (inner.current) {
      inner.current.position.y = 0.3 + Math.abs(Math.sin(clock.elapsedTime * 2.4)) * 0.5;
      inner.current.rotation.y = clock.elapsedTime * 0.8;
    }
  });
  return (
    <group ref={group} visible={false}>
      <group ref={inner}>
        <mesh geometry={geom.body} raycast={() => null}>
          <meshLambertMaterial color={palette.orange} flatShading />
        </mesh>
        <mesh geometry={geom.cap} raycast={() => null}>
          <meshLambertMaterial color={palette.charcoal} flatShading />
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
