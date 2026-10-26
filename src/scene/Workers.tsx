/**
 * Little worker figures around the piece each busy crew is working on. Instanced (4 parts per
 * figure); they walk (glide) to the next piece and bob slightly while working.
 */
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useTwinStore } from '@/store/useTwinStore';
import { peekDisplayed } from './registry';
import { damp, dampAngle, selectHandlers } from './util';

const MAX = 120;
const SCALE = 1.3;
const MAX_PER_CREW = 3;

interface W {
  x: number;
  z: number;
  r: number;
}

const tmp = new THREE.Object3D();
const vestColors = [new THREE.Color('#f97316'), new THREE.Color('#2f6bff'), new THREE.Color('#16a34a')];

export default function Workers() {
  const factory = useTwinStore((s) => s.factory);
  const parts = useMemo(
    () => ({
      legs: new THREE.CylinderGeometry(0.17, 0.15, 0.8, 8).translate(0, 0.4, 0),
      body: new THREE.CylinderGeometry(0.2, 0.26, 0.75, 8).translate(0, 1.15, 0),
      head: new THREE.SphereGeometry(0.17, 10, 8).translate(0, 1.72, 0),
      hat: new THREE.SphereGeometry(0.2, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 1.78, 0),
    }),
    [],
  );
  const mats = useMemo(
    () => ({
      legs: new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.9 }),
      body: new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.8 }),
      head: new THREE.MeshStandardMaterial({ color: '#f1c7a0', roughness: 0.9 }),
      hat: new THREE.MeshStandardMaterial({ color: '#facc15', roughness: 0.5 }),
    }),
    [],
  );
  const refs = useRef<Record<keyof typeof parts, THREE.InstancedMesh | null>>({ legs: null, body: null, head: null, hat: null });
  const disp = useRef(new Map<string, W>());
  const stationIds = useRef<string[]>([]);

  const workersOf = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of factory.crews) m.set(c.id, c.workers);
    return m;
  }, [factory]);
  const stationIndex = useMemo(() => new Map(factory.stations.map((s, i) => [s.id, i])), [factory]);

  useFrame(({ clock }, dt) => {
    const snap = useTwinStore.getState().snapshot;
    const f = damp(3.5, dt);
    let n = 0;
    const seen = new Set<string>();
    for (const crew of Object.values(snap.crews)) {
      if (!crew.busy || !crew.onShift || !crew.pieceId) continue;
      const pd = peekDisplayed('piece', crew.pieceId);
      if (!pd) continue;
      const st = factory.stations.find((s) => s.id === crew.stationId);
      const count = Math.min(MAX_PER_CREW, workersOf.get(crew.id) ?? st?.workersPerCrew ?? 2);
      const c = Math.cos(pd.rotY);
      const s = Math.sin(pd.rotY);
      for (let k = 0; k < count && n < MAX; k++) {
        const side = k % 2 === 0 ? 1 : -1;
        const lx = (Math.floor(k / 2) - 0.3) * Math.min(2.2, pd.w * 0.3);
        const lz = side * (pd.d / 2 + 0.25);
        const gx = pd.x + lx * c + lz * s;
        const gz = pd.z - lx * s + lz * c;
        const faceR = Math.atan2(pd.x - gx, pd.z - gz);
        const key = `${crew.id}:${k}`;
        seen.add(key);
        let w = disp.current.get(key);
        if (!w) {
          w = { x: gx, z: gz, r: faceR };
          disp.current.set(key, w);
        }
        const dist = Math.hypot(gx - w.x, gz - w.z);
        if (dist > 70) Object.assign(w, { x: gx, z: gz });
        w.x += (gx - w.x) * f;
        w.z += (gz - w.z) * f;
        const walking = dist > 0.6;
        w.r = dampAngle(w.r, walking ? Math.atan2(gx - w.x, gz - w.z) : faceR, 8, dt);
        const t = clock.elapsedTime * (walking ? 9 : 3) + n * 1.7;
        const bob = walking ? Math.abs(Math.sin(t)) * 0.12 : Math.sin(t) * 0.04;

        tmp.position.set(w.x, bob, w.z);
        tmp.rotation.set(walking ? 0 : Math.sin(t * 0.5) * 0.08, w.r, 0);
        tmp.scale.setScalar(SCALE);
        tmp.updateMatrix();
        for (const part of ['legs', 'body', 'head', 'hat'] as const) refs.current[part]?.setMatrixAt(n, tmp.matrix);
        const si = stationIndex.get(crew.stationId) ?? 0;
        refs.current.body?.setColorAt(n, vestColors[si % vestColors.length]!);
        stationIds.current[n] = crew.stationId;
        n++;
      }
    }
    for (const part of ['legs', 'body', 'head', 'hat'] as const) {
      const m = refs.current[part];
      if (!m) continue;
      m.count = n;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
      m.boundingSphere = null;
    }
    for (const k of disp.current.keys()) if (!seen.has(k)) disp.current.delete(k);
  });

  // Clicking a worker selects their station.
  const pick = (e: { instanceId?: number; stopPropagation: () => void }) => {
    const id = e.instanceId !== undefined ? stationIds.current[e.instanceId] : undefined;
    return id;
  };

  return (
    <group
      onClick={(e) => {
        const id = pick(e);
        if (id) selectHandlers({ kind: 'station', id }).onClick(e);
      }}
    >
      {(Object.keys(parts) as (keyof typeof parts)[]).map((k) => (
        <instancedMesh
          key={k}
          ref={(m) => {
            refs.current[k] = m;
            if (m && k === 'body' && !m.instanceColor) m.setColorAt(0, vestColors[0]!);
          }}
          args={[parts[k], mats[k], MAX]}
          castShadow
          frustumCulled={false}
        />
      ))}
    </group>
  );
}
