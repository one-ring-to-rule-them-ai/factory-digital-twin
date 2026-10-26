import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useTwinStore } from '@/store/useTwinStore';
import { createFloorTexture, floorColors } from './floorTexture';
import { bakeContactShadows } from './bakedShadows';

/** How dark the baked shadows get where a model touches the floor (linear; the sRGB output makes it look lighter). */
const AO_STRENGTH = 0.55;

/** Bumps once the web fonts are ready, so the painted floor text uses them. */
function useFontsReady() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let on = true;
    document.fonts?.ready.then(() => on && setReady(true));
    return () => {
      on = false;
    };
  }, []);
  return ready;
}

/**
 * The painted ground under the whole site, plus a plain plane to the horizon. Both are unlit (the
 * floor is flat, so lighting would only make it uniformly darker); the floor carries the baked
 * contact shadows of the static models as its AO map.
 */
export default function Ground() {
  const factory = useTwinStore((s) => s.factory);
  const fonts = useFontsReady();
  const { texture, area } = useMemo(() => createFloorTexture(factory), [factory, fonts]);
  useEffect(() => () => texture.dispose(), [texture]);

  const material = useMemo(() => new THREE.MeshBasicMaterial({ map: texture, aoMapIntensity: AO_STRENGTH }), [texture]);
  useEffect(() => () => material.dispose(), [material]);

  // Bake a few frames after mount (static models are in place and merged by then).
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const invalidate = useThree((s) => s.invalidate);
  const bake = useRef({ frames: 0, done: false });
  useEffect(() => {
    bake.current = { frames: 0, done: false };
    invalidate();
  }, [material, invalidate]);
  useFrame(() => {
    const b = bake.current;
    if (b.done) return;
    if (++b.frames < 3) return invalidate();
    b.done = true;
    const old = material.aoMap;
    material.aoMap = bakeContactShadows(gl, scene, area);
    material.needsUpdate = true;
    old?.dispose();
    invalidate();
  });
  useEffect(() => () => material.aoMap?.dispose(), [material]);

  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} position={[area.x, -0.05, area.z]} raycast={() => null}>
        <planeGeometry args={[area.w * 6, area.d * 8]} />
        <meshBasicMaterial color={floorColors.outside} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position={[area.x, 0, area.z]} material={material}>
        <planeGeometry args={[area.w, area.d]} />
      </mesh>
    </group>
  );
}
