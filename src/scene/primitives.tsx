/** Tiny building blocks for static low-poly models. */
import { useLayoutEffect, useRef } from 'react';
import * as THREE from 'three';
import { geo } from './materials';

type V3 = [number, number, number];

/** Box standing on `p` (its base centre), size `s`, turned `r` about Y. */
export function Box({ p, s, m, r = 0 }: { p: V3; s: V3; m: THREE.Material; r?: number }) {
  return <mesh geometry={geo.boxBase} material={m} position={p} scale={s} rotation-y={r} />;
}

/** Upright cylinder standing on `p`. `s` = [diameter, height]. */
export function Cyl({ p, s, m }: { p: V3; s: [number, number]; m: THREE.Material }) {
  return <mesh geometry={geo.cylinderBase} material={m} position={p} scale={[s[0], s[1], s[0]]} />;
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
}: {
  items: InstanceSpec[];
  geometry?: THREE.BufferGeometry;
  material: THREE.Material;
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
  return <instancedMesh ref={ref} args={[geometry, material, Math.max(1, items.length)]} />;
}
