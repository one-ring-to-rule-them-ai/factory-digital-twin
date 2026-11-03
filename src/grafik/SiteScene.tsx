/**
 * The world around a project's building, so it stands somewhere and not in empty space: sky, grass,
 * the site's gravel pad with its fence, cabins and gate, a road out, tower cranes, trucks and trees.
 * Scenery only (nothing here is picked); the same low-poly style as the plant's replay.
 */
import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { createRng } from '@/lib/rng';
import { mat } from '@/scene/materials';
import { Box } from '@/scene/primitives';
import { SiteCamp, type Area } from './Scenery';
import { quality } from './quality';

/** The haze at the horizon: the fog and the sky's bottom are this colour, so the ground fades into it. */
export const SKY = '#d3e2ea';

const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide,
  depthWrite: false,
  fog: false,
  uniforms: { top: { value: new THREE.Color('#5f9fd6') }, mid: { value: new THREE.Color('#a9cbe6') }, bottom: { value: new THREE.Color(SKY) } },
  vertexShader: 'varying vec3 vp; void main() { vp = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader:
    'uniform vec3 top; uniform vec3 mid; uniform vec3 bottom; varying vec3 vp; void main() { float h = max(vp.y, 0.0); vec3 c = mix(bottom, mid, smoothstep(0.0, 0.12, h)); c = mix(c, top, smoothstep(0.12, 0.6, h)); gl_FragColor = vec4(c, 1.0); }',
});

/** A dome of sky around everything: deep blue up high, haze at the horizon. */
export function SkyDome({ at, r }: { at: THREE.Vector3; r: number }) {
  return (
    <mesh position={[at.x, 0, at.z]} material={skyMat} renderOrder={-1} raycast={() => null}>
      <sphereGeometry args={[r, 32, 16]} />
    </mesh>
  );
}
const grassMat = new THREE.MeshLambertMaterial({ color: '#8fb46c' });
const padMat = new THREE.MeshLambertMaterial({ color: '#c9bba2' });
const roadMat = new THREE.MeshLambertMaterial({ color: '#7a7d80' });
const lineMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
const dashGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
const craneMat = new THREE.MeshLambertMaterial({ color: '#f2b705', flatShading: true });
const weightMat = new THREE.MeshLambertMaterial({ color: '#8e9296', flatShading: true });

const flat = (a: Area, y: number, m: THREE.Material, key: string) => (
  <mesh key={key} rotation={[-Math.PI / 2, 0, 0]} position={[(a.x0 + a.x1) / 2, y, (a.z0 + a.z1) / 2]} material={m} raycast={() => null}>
    <planeGeometry args={[a.x1 - a.x0, a.z1 - a.z0]} />
  </mesh>
);

/** A tower crane: mast, jib towards the building, counter-jib with its weights, the cab. */
function TowerCrane({ at, height, yaw, jib }: { at: [number, number]; height: number; yaw: number; jib: number }) {
  return (
    <group position={[at[0], 0, at[1]]} rotation-y={yaw}>
      <Box p={[0, 0, 0]} s={[5, 1, 5]} m={mat.concrete} />
      {[-1, 1].map((sx) => [-1, 1].map((sz) => <Box key={`${sx}${sz}`} p={[sx * 0.8, 1, sz * 0.8]} s={[0.25, height, 0.25]} m={craneMat} />))}
      {Array.from({ length: Math.floor(height / 4) }, (_, i) => (
        <Box key={i} p={[0, 2 + i * 4, 0]} s={[1.8, 0.15, 1.8]} m={craneMat} />
      ))}
      <Box p={[0, height + 1, 0]} s={[2, 2, 2]} m={craneMat} />
      <Box p={[1.4, height + 1.2, 0]} s={[1.2, 1.6, 1.6]} m={mat.windshield} />
      <Box p={[jib / 2, height + 3, 0]} s={[jib, 0.9, 1.1]} m={craneMat} />
      <Box p={[-7, height + 3, 0]} s={[14, 0.9, 1.6]} m={craneMat} />
      <Box p={[-12, height + 1.2, 0]} s={[3, 2.4, 2.2]} m={weightMat} />
      <Box p={[0, height + 3, 0]} s={[1, 6, 1]} m={craneMat} />
      <Box p={[jib * 0.6, height - 8, 0]} s={[0.05, 11, 0.05]} m={mat.charcoal} />
      <Box p={[jib * 0.6, height - 9, 0]} s={[0.8, 0.8, 0.8]} m={mat.orange} />
    </group>
  );
}

/* ---------- Trees: soft leafy crowns and layered pines, each its own size, turn and green ---------- */

const leafGeo = new THREE.IcosahedronGeometry(1, 1);
const tierGeo = new THREE.ConeGeometry(1, 1.3, 9);
const trunkGeo = new THREE.CylinderGeometry(0.16, 0.24, 1, 7).translate(0, 0.5, 0);
const leafMat = quality() === 'low' ? new THREE.MeshLambertMaterial({ flatShading: true }) : new THREE.MeshStandardMaterial({ roughness: 0.95, flatShading: true });
const trunkMat = new THREE.MeshStandardMaterial({ color: '#7b5a3e', roughness: 1 });
const GREENS = ['#7fa35a', '#6e9550', '#8cad62', '#5f8a4a', '#94b56b'];
const PINES = ['#4f7a4a', '#466f43', '#5a8552'];

interface Part {
  geo: THREE.BufferGeometry;
  m: THREE.Matrix4;
  color: THREE.Color;
}

/** Many meshes of one geometry, each with its own matrix and colour, in one draw. */
function Parts({ geo, material, parts }: { geo: THREE.BufferGeometry; material: THREE.Material; parts: Part[] }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    parts.forEach((p, i) => {
      m.setMatrixAt(i, p.m);
      m.setColorAt(i, p.color);
    });
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }, [parts]);
  if (!parts.length) return null;
  return <instancedMesh ref={ref} args={[geo, material, parts.length]} frustumCulled={false} raycast={() => null} />;
}

const at = (x: number, y: number, z: number, sx: number, sy: number, sz: number, yaw = 0) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)), new THREE.Vector3(sx, sy, sz));

function Trees({ area, keepOut, band, count, seed }: { area: Area; keepOut: Area[]; band: number; count: number; seed: number }) {
  const parts = useMemo(() => {
    const rng = createRng(seed);
    const inside = (a: Area, x: number, z: number, pad: number) => x > a.x0 - pad && x < a.x1 + pad && z > a.z0 - pad && z < a.z1 + pad;
    const spots: { x: number; z: number }[] = [];
    let guard = 0;
    while (spots.length < count && guard++ < 20000) {
      // In clumps, as trees grow: near another tree more often than not.
      const near = spots.length && rng.next() < 0.6 ? rng.pick(spots) : null;
      const x = near ? near.x + rng.range(-9, 9) : rng.range(area.x0 - band, area.x1 + band);
      const z = near ? near.z + rng.range(-9, 9) : rng.range(area.z0 - band, area.z1 + band);
      if (inside(area, x, z, 6) || !inside(area, x, z, band) || keepOut.some((k) => inside(k, x, z, 4))) continue;
      if (spots.some((o) => Math.hypot(o.x - x, o.z - z) < 4.2)) continue;
      spots.push({ x, z });
    }
    const leaves: Part[] = [];
    const tiers: Part[] = [];
    const trunks: Part[] = [];
    for (const { x, z } of spots) {
      const s = rng.range(0.8, 1.35);
      const yaw = rng.range(0, Math.PI * 2);
      if (rng.next() < 0.3) {
        const c = new THREE.Color(rng.pick(PINES));
        trunks.push({ geo: trunkGeo, m: at(x, 0, z, s, 2 * s, s), color: new THREE.Color('#6d4f36') });
        [0, 1, 2].forEach((k) => tiers.push({ geo: tierGeo, m: at(x, (2.2 + k * 1.5) * s, z, (2.6 - k * 0.7) * s, 1.5 * s, (2.6 - k * 0.7) * s, yaw), color: c.clone().offsetHSL(0, 0, k * 0.03) }));
      } else {
        const c = new THREE.Color(rng.pick(GREENS));
        trunks.push({ geo: trunkGeo, m: at(x, 0, z, s, 2.6 * s, s), color: new THREE.Color('#7b5a3e') });
        leaves.push({ geo: leafGeo, m: at(x, 3.6 * s, z, 2.3 * s, 2 * s, 2.3 * s, yaw), color: c });
        leaves.push({ geo: leafGeo, m: at(x + 1.1 * s, 3.1 * s, z + 0.5 * s, 1.5 * s, 1.35 * s, 1.5 * s, yaw), color: c.clone().offsetHSL(0, 0, 0.04) });
        leaves.push({ geo: leafGeo, m: at(x - 0.8 * s, 4.4 * s, z - 0.6 * s, 1.4 * s, 1.25 * s, 1.4 * s, yaw), color: c.clone().offsetHSL(0, 0, -0.03) });
      }
    }
    return { leaves, tiers, trunks };
  }, [area.x0, area.x1, area.z0, area.z1, band, count, seed, keepOut]);
  return (
    <group>
      <Parts geo={trunkGeo} material={trunkMat} parts={parts.trunks} />
      <Parts geo={leafGeo} material={leafMat} parts={parts.leaves} />
      <Parts geo={tierGeo} material={leafMat} parts={parts.tiers} />
    </group>
  );
}

/* ---------- Trucks: a cab with windows, round wheels, a flatbed with a precast beam on it ---------- */

const wheelGeo = new THREE.CylinderGeometry(0.5, 0.5, 0.38, 16).rotateZ(Math.PI / 2);
const hubGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.4, 10).rotateZ(Math.PI / 2);
const std = (color: string, extra: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...extra });
const truckMat = {
  cab: std('#f4f2ee', { roughness: 0.45 }),
  stripe: std('#e8641c'),
  glass: std('#33404d', { roughness: 0.15, metalness: 0.3 }),
  chassis: std('#2f3236'),
  tyre: std('#1d1e20', { roughness: 0.9 }),
  hub: std('#b8bcc2', { metalness: 0.5, roughness: 0.35 }),
  deck: std('#585d63'),
  load: std('#c8c5bf', { roughness: 0.9 }),
  light: std('#ffd27a', { emissive: '#ffb648', emissiveIntensity: 0.4 }),
};

function M({ g, m, p, s, r }: { g?: THREE.BufferGeometry; m: THREE.Material; p: [number, number, number]; s?: [number, number, number]; r?: [number, number, number] }) {
  return <mesh geometry={g ?? boxGeo} material={m} position={p} scale={s} rotation={r} raycast={() => null} />;
}
const boxGeo = new THREE.BoxGeometry(1, 1, 1);

/** A truck facing +z: cab at the front, trailer behind, carrying `load` metres of beam. */
function Truck({ p, yaw = 0, load = true }: { p: [number, number]; yaw?: number; load?: boolean }) {
  const wheels: [number, number][] = [
    [-1.05, 5.1], [1.05, 5.1], [-1.05, 1.7], [1.05, 1.7], [-1.05, 0.6], [1.05, 0.6],
    [-1.05, -5.4], [1.05, -5.4], [-1.05, -6.5], [1.05, -6.5],
  ];
  return (
    <group position={[p[0], 0, p[1]]} rotation-y={yaw}>
      {/* cab */}
      <M m={truckMat.cab} p={[0, 2.05, 5.2]} s={[2.4, 2.5, 2.1]} />
      <M m={truckMat.cab} p={[0, 1.15, 6.45]} s={[2.4, 0.9, 0.5]} />
      <M m={truckMat.glass} p={[0, 2.6, 6.27]} s={[2.1, 1.0, 0.06]} r={[-0.12, 0, 0]} />
      {[-1, 1].map((sx) => (
        <M key={sx} m={truckMat.glass} p={[sx * 1.21, 2.65, 5.55]} s={[0.04, 0.8, 1.1]} />
      ))}
      <M m={truckMat.stripe} p={[0, 1.55, 5.2]} s={[2.44, 0.28, 2.14]} />
      {[-0.85, 0.85].map((x) => (
        <M key={x} m={truckMat.light} p={[x, 1.05, 6.71]} s={[0.4, 0.22, 0.04]} />
      ))}
      {/* chassis and trailer */}
      <M m={truckMat.chassis} p={[0, 0.75, 1]} s={[1.4, 0.35, 11]} />
      <M m={truckMat.deck} p={[0, 1.3, -2.8]} s={[2.5, 0.25, 10.5]} />
      {load && <M m={truckMat.load} p={[0, 1.85, -2.8]} s={[0.6, 0.85, 9.8]} />}
      {load && <M m={truckMat.load} p={[0, 1.6, -2.8]} s={[1.0, 0.25, 9.8]} />}
      {wheels.map(([x, z], i) => (
        <group key={i} position={[x, 0.5, z]}>
          <M g={wheelGeo} m={truckMat.tyre} p={[0, 0, 0]} />
          <M g={hubGeo} m={truckMat.hub} p={[0, 0, 0]} />
        </group>
      ))}
    </group>
  );
}

/** `x0..x1` by `z0..z1`: the building's footprint in the scene (metres, y up, ground at 0). */
export default function SiteScene({ x0, x1, z0, z1, height }: { x0: number; x1: number; z0: number; z1: number; height: number }) {
  const w = x1 - x0;
  const l = z1 - z0;
  const size = Math.max(w, l);
  const pad: Area = { x0: x0 - 14, x1: x1 + 14, z0: z0 - 14, z1: z1 + 26 };
  const gate: [number, number] = [pad.x0 + 30, pad.z1];
  const road: Area = { x0: gate[0] - 4, x1: gate[0] + 4, z0: pad.z1, z1: pad.z1 + size * 2 };
  const roadAlong: Area = { x0: pad.x0 - size * 2, x1: pad.x1 + size * 2, z0: pad.z1 + 40, z1: pad.z1 + 49 };
  const dashes = useMemo(() => {
    const out: Part[] = [];
    const white = new THREE.Color('#f2efe6');
    for (let x = roadAlong.x0; x < roadAlong.x1; x += 9) out.push({ geo: dashGeo, m: at(x + 2.25, -0.05, roadAlong.z0 + 4.5, 4.5, 1, 0.3), color: white });
    return out;
  }, [roadAlong.x0, roadAlong.x1, roadAlong.z0]);
  const keepRoads = useMemo(() => [road, roadAlong], [road.x0, roadAlong.z0]);
  const craneH = Math.max(32, height + 16);
  // Everything here throws a shadow and takes one.
  const root = useRef<THREE.Group>(null);
  useLayoutEffect(() => {
    root.current?.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
  }, []);
  return (
    <group ref={root}>
      {flat({ x0: pad.x0 - size * 4, x1: pad.x1 + size * 4, z0: pad.z0 - size * 4, z1: pad.z1 + size * 4 }, -0.12, grassMat, 'grass')}
      {flat(pad, -0.08, padMat, 'pad')}
      {flat(road, -0.06, roadMat, 'road')}
      {flat(roadAlong, -0.07, roadMat, 'road2')}
      <Parts geo={dashGeo} material={lineMat} parts={dashes} />
      <SiteCamp area={pad} gate={gate} />
      <Truck p={[gate[0] + 14, pad.z1 - 14]} yaw={Math.PI / 2} />
      <Truck p={[gate[0] + 14, pad.z1 - 22]} yaw={Math.PI / 2} load={false} />
      <Truck p={[gate[0], pad.z1 + 22]} yaw={Math.PI} />
      <TowerCrane at={[x0 + w * 0.3, z1 + 12]} height={craneH} yaw={Math.PI / 2 + 0.5} jib={Math.min(60, l * 0.9)} />
      {w > 120 && <TowerCrane at={[x0 + w * 0.75, z0 - 12]} height={craneH + 4} yaw={-Math.PI / 2 - 0.4} jib={Math.min(60, l * 0.9)} />}
      <Trees area={pad} keepOut={keepRoads} band={80} count={Math.round((w + l) / (quality() === 'low' ? 4.5 : 2.2))} seed={5} />
    </group>
  );
}
