/**
 * The site crew as little figures (instanced, like the plant's workers): riggers at the laydown
 * while a piece is hooked on, the fixing gang at the piece's place while it is lowered and fixed,
 * the in-situ crew at a wall or slab being cast; otherwise they wait by the laydown. Off shift
 * they go home.
 */
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { liveSnapshot } from '@/store/useTwinStore';
import { damp, dampAngle } from '../util';
import type { SiteModel } from './siteModel';
import { siteAnim } from './siteAnim';

const MAX = 9;
const SCALE = 1.3;
const vest = [new THREE.Color('#f07a2a'), new THREE.Color('#e8c21c'), new THREE.Color('#b5cf3a')];
const tmp = new THREE.Object3D();

export default function SiteWorkers({ model }: { model: SiteModel }) {
  const parts = useMemo(
    () => ({
      legs: new THREE.CylinderGeometry(0.17, 0.15, 0.8, 6).translate(0, 0.4, 0),
      body: new THREE.CylinderGeometry(0.2, 0.26, 0.75, 6).translate(0, 1.15, 0),
      head: new THREE.SphereGeometry(0.17, 6, 4).translate(0, 1.72, 0),
      hat: new THREE.SphereGeometry(0.2, 6, 3, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 1.78, 0),
    }),
    [],
  );
  const mats = useMemo(
    () => ({
      legs: new THREE.MeshLambertMaterial({ color: '#3a3f47' }),
      body: new THREE.MeshLambertMaterial({ color: '#ffffff' }),
      head: new THREE.MeshLambertMaterial({ color: '#e7bf98' }),
      hat: new THREE.MeshLambertMaterial({ color: '#f6f3ec' }),
    }),
    [],
  );
  const refs = useRef<Record<keyof typeof parts, THREE.InstancedMesh | null>>({ legs: null, body: null, head: null, hat: null });
  const disp = useRef<{ x: number; y: number; z: number; r: number }[]>([]);
  const L = model.layout;
  const home = useMemo(() => {
    const ld = L.laydown;
    return L.side === 's' ? { x: ld.x - ld.w / 2 - 2, z: ld.z - ld.d / 2 - 2 } : { x: ld.x - ld.w / 2 - 2, z: ld.z - ld.d / 2 - 2 };
  }, [L]);

  useFrame(({ clock }, dt) => {
    const site = liveSnapshot().sites?.[model.def.id];
    const targets: { x: number; y: number; z: number; face?: { x: number; z: number } }[] = [];
    if (site?.onShift || site?.lift) {
      const crew = model.def.crewWorkers;
      const load = siteAnim.load.get(model.def.id);
      const lift = site.lift;
      if (lift && load) {
        const slot = siteAnim.getSlot(model.def.id, lift.index);
        const atPlace = lift.phase === 'lower' || lift.phase === 'fix' || lift.phase === 'slew';
        const fixers = atPlace ? 3 : 1;
        for (let k = 0; k < fixers; k++) {
          const a = (k / fixers) * Math.PI * 2 + 0.6;
          targets.push({ x: load.tx + Math.cos(a) * 1.6, y: load.ty, z: load.tz + Math.sin(a) * 1.6, face: { x: load.tx, z: load.tz } });
        }
        if (slot) {
          for (let k = 0; k < 2; k++) targets.push({ x: slot.x + (k ? 2.2 : -2.2), y: 0, z: slot.z + 1.4, face: { x: slot.x, z: slot.z } });
        }
      }
      if (site.casting) {
        const c = model.centre[site.casting.index]!;
        const g = model.geometries[model.shapeOf[site.casting.index]!]!;
        if (!g.boundingBox) g.computeBoundingBox();
        for (let k = 0; k < 3; k++) targets.push({ x: c.x + (k - 1) * 3, y: Math.max(L.pit.depth, c.y - 1), z: c.z + 1.6, face: { x: c.x, z: c.z } });
      }
      while (targets.length < crew + 3) {
        const k = targets.length;
        targets.push({ x: home.x - (k % 3) * 1.2, y: 0, z: home.z - Math.floor(k / 3) * 1.3 });
      }
    }
    const f = damp(2.5, dt);
    const d = disp.current;
    let n = 0;
    for (const t of targets.slice(0, MAX)) {
      let w = d[n];
      if (!w) w = d[n] = { x: t.x, y: t.y, z: t.z, r: 0 };
      const dist = Math.hypot(t.x - w.x, t.z - w.z);
      if (dist > 80) Object.assign(w, { x: t.x, y: t.y, z: t.z });
      w.x += (t.x - w.x) * f;
      w.z += (t.z - w.z) * f;
      w.y += (t.y - w.y) * f;
      const walking = dist > 0.6;
      const face = t.face ? Math.atan2(t.face.x - w.x, t.face.z - w.z) : w.r;
      w.r = dampAngle(w.r, walking ? Math.atan2(t.x - w.x, t.z - w.z) : face, 8, dt);
      const ph = clock.elapsedTime * (walking ? 9 : 3) + n * 1.7;
      const bob = walking ? Math.abs(Math.sin(ph)) * 0.12 : Math.sin(ph) * 0.04;
      tmp.position.set(w.x, w.y + bob, w.z);
      tmp.rotation.set(0, w.r, 0);
      tmp.scale.setScalar(SCALE);
      tmp.updateMatrix();
      for (const part of ['legs', 'body', 'head', 'hat'] as const) refs.current[part]?.setMatrixAt(n, tmp.matrix);
      refs.current.body?.setColorAt(n, vest[n % vest.length]!);
      n++;
    }
    for (const part of ['legs', 'body', 'head', 'hat'] as const) {
      const m = refs.current[part];
      if (!m) continue;
      m.count = n;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
      m.boundingSphere = null;
    }
  });

  return (
    <group>
      {(Object.keys(parts) as (keyof typeof parts)[]).map((k) => (
        <instancedMesh
          key={k}
          ref={(m) => {
            refs.current[k] = m;
            if (m && k === 'body' && !m.instanceColor) m.setColorAt(0, vest[0]!);
          }}
          args={[parts[k], mats[k], MAX]}
          frustumCulled={false}
          raycast={() => null}
        />
      ))}
    </group>
  );
}
