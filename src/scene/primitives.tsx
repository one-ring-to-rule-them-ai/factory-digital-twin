/** Tiny building blocks for static low-poly models. */
import { useLayoutEffect, useRef } from 'react';
import * as THREE from 'three';
import { geo } from './materials';

type V3 = [number, number, number];

interface BoxProps {
  /** Position of the base centre. */
  p: V3;
  /** Size [x, y, z]. */
  s: V3;
  m: THREE.Material;
  r?: number;
  shadow?: boolean;
}

/** Box standing on `p` (its base centre). */
export function Box({ p, s, m, r = 0, shadow = true }: BoxProps) {
  return (
    <mesh
      geometry={geo.boxBase}
      material={m}
      position={p}
      scale={s}
      rotation-y={r}
      castShadow={shadow}
      receiveShadow
    />
  );
}

/** Upright cylinder standing on `p`. `s` = [diameter, height]. */
export function Cyl({ p, s, m, shadow = true }: { p: V3; s: [number, number]; m: THREE.Material; shadow?: boolean }) {
  return (
    <mesh
      geometry={geo.cylinderBase}
      material={m}
      position={p}
      scale={[s[0], s[1], s[0]]}
      castShadow={shadow}
      receiveShadow
    />
  );
}

export interface InstanceSpec {
  p: V3;
  s: V3;
  /** Rotation about Y. */
  r?: number;
}

const tmp = new THREE.Object3D();

/** Many copies of one geometry with fixed transforms (one draw call). */
export function StaticInstances({
  items,
  geometry = geo.boxBase,
  material,
  shadow = true,
}: {
  items: InstanceSpec[];
  geometry?: THREE.BufferGeometry;
  material: THREE.Material;
  shadow?: boolean;
}) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    items.forEach((it, i) => {
      tmp.position.set(...it.p);
      tmp.scale.set(...it.s);
      tmp.rotation.set(0, it.r ?? 0, 0);
      tmp.updateMatrix();
      mesh.setMatrixAt(i, tmp.matrix);
    });
    mesh.count = items.length;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [items]);
  return (
    <instancedMesh
      ref={ref}
      args={[geometry, material, Math.max(1, items.length)]}
      castShadow={shadow}
      receiveShadow
    />
  );
}
