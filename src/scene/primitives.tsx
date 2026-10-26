/** Tiny building blocks for static low-poly models. */
import { useLayoutEffect, useRef, type ReactNode } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { blobMaterial, geo } from './materials';

type V3 = [number, number, number];

/** Box standing on `p` (its base centre), size `s`, turned `r` about Y. */
export function Box({ p, s, m, r = 0 }: { p: V3; s: V3; m: THREE.Material; r?: number }) {
  return <mesh geometry={geo.boxBase} material={m} position={p} scale={s} rotation-y={r} />;
}

/** Upright cylinder standing on `p`. `s` = [diameter, height]. */
export function Cyl({ p, s, m }: { p: V3; s: [number, number]; m: THREE.Material }) {
  return <mesh geometry={geo.cylinderBase} material={m} position={p} scale={[s[0], s[1], s[0]]} />;
}

const blobGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
const blobMats = new Map<number, THREE.Material>();
const blobMat = (opacity: number) => {
  let m = blobMats.get(opacity);
  if (!m) {
    m = blobMaterial.clone();
    m.opacity = opacity;
    blobMats.set(opacity, m);
  }
  return m;
};

/** Soft fake shadow on the ground (local y = 0.03), `w` x `d` metres. Not clickable. */
export function BlobShadow({
  w,
  d,
  x = 0,
  z = 0,
  opacity = blobMaterial.opacity,
}: {
  w: number;
  d: number;
  x?: number;
  z?: number;
  opacity?: number;
}) {
  return (
    <mesh geometry={blobGeo} material={blobMat(opacity)} position={[x, 0.03, z]} scale={[w, 1, d]} raycast={() => null} renderOrder={-1} />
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

const inv = new THREE.Matrix4();
const rel = new THREE.Matrix4();

/**
 * Static models drawn with few draw calls: after mount, every plain mesh inside is baked (in place)
 * into one merged mesh per material, and the originals are hidden. They stay in the tree, so
 * clicks and hovers still hit them (three raycasts hidden meshes too). Only for things that never
 * move or change: `version` re-merges when the content does change.
 */
export function MergeStatic({ children, version = '' }: { children: ReactNode; version?: string | number }) {
  const root = useRef<THREE.Group>(null);
  const merged = useRef<THREE.Group>(null);
  useLayoutEffect(() => {
    const g = root.current;
    const out = merged.current;
    if (!g || !out) return;
    g.updateWorldMatrix(true, true);
    inv.copy(g.matrixWorld).invert();
    const byMat = new Map<THREE.Material, THREE.BufferGeometry[]>();
    const hidden: THREE.Mesh[] = [];
    g.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || (m as THREE.InstancedMesh).isInstancedMesh || Array.isArray(m.material) || !m.visible) return;
      const geom = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
      for (const name of Object.keys(geom.attributes)) if (!['position', 'normal', 'uv'].includes(name)) geom.deleteAttribute(name);
      if (!geom.attributes.uv) return geom.dispose();
      rel.multiplyMatrices(inv, m.matrixWorld);
      geom.applyMatrix4(rel);
      const list = byMat.get(m.material) ?? [];
      list.push(geom);
      byMat.set(m.material, list);
      hidden.push(m);
    });
    const meshes: THREE.Mesh[] = [];
    for (const [material, list] of byMat) {
      const geom = mergeGeometries(list);
      list.forEach((l) => l.dispose());
      if (!geom) continue;
      const mesh = new THREE.Mesh(geom, material);
      mesh.raycast = () => {};
      meshes.push(mesh);
      out.add(mesh);
    }
    hidden.forEach((m) => (m.visible = false));
    return () => {
      for (const m of meshes) {
        out.remove(m);
        m.geometry.dispose();
      }
      hidden.forEach((m) => (m.visible = true));
    };
  }, [version]);
  return (
    <>
      <group ref={root}>{children}</group>
      <group ref={merged} />
    </>
  );
}
