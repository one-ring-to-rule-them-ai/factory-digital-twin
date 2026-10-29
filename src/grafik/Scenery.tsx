/**
 * The look of the places, in the style of the sample plant's 3D (flat-shaded low-poly, warm
 * concrete, safety yellow): the plant's hall walls of precast panels, its overhead crane, the
 * concrete plant's silos, the site's fence and cabins, and trees around both. Scenery only: what
 * is cast, stored, carried and put up is drawn by World3D from the flow.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { createRng } from '@/lib/rng';
import { palette } from '@/lib/theme';
import { geo, mat, texturedMaterial, wallPanelTexture } from '@/scene/materials';
import { Box, Cyl, StaticInstances, type InstanceSpec } from '@/scene/primitives';
import { useGrafikTime } from './time';

export interface Area {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

const crown = new THREE.IcosahedronGeometry(1, 0).translate(0, 1, 0);
const crownCone = new THREE.ConeGeometry(1, 2.2, 6).translate(0, 1.1, 0);
const inside = (a: Area, x: number, z: number, pad = 0) => x > a.x0 - pad && x < a.x1 + pad && z > a.z0 - pad && z < a.z1 + pad;

/** Low-poly trees in a band around `area`, kept out of `keepOut`. */
export function TreeRing({ area, keepOut = [], band = 40, count = 70, seed = 7 }: { area: Area; keepOut?: Area[]; band?: number; count?: number; seed?: number }) {
  const spots = useMemo(() => {
    const rng = createRng(seed);
    const out: { x: number; z: number; s: number; cone: boolean }[] = [];
    let guard = 0;
    while (out.length < count && guard++ < 6000) {
      const x = rng.range(area.x0 - band, area.x1 + band);
      const z = rng.range(area.z0 - band, area.z1 + band);
      if (inside(area, x, z, 4)) continue;
      if (keepOut.some((k) => inside(k, x, z, 5))) continue;
      if (out.some((o) => Math.hypot(o.x - x, o.z - z) < 6)) continue;
      out.push({ x, z, s: rng.range(1.8, 3.2), cone: rng.next() < 0.35 });
    }
    return out;
  }, [area.x0, area.x1, area.z0, area.z1, band, count, seed, keepOut]);
  const trunks = useMemo<InstanceSpec[]>(() => spots.map((t) => ({ p: [t.x, 0, t.z], s: [0.35 * t.s, 1.2 * t.s, 0.35 * t.s] })), [spots]);
  const round = useMemo<InstanceSpec[]>(() => spots.filter((t) => !t.cone).map((t) => ({ p: [t.x, 1 * t.s, t.z], s: [1.5 * t.s, 1.4 * t.s, 1.5 * t.s] })), [spots]);
  const cones = useMemo<InstanceSpec[]>(() => spots.filter((t) => t.cone).map((t) => ({ p: [t.x, 0.9 * t.s, t.z], s: [1.1 * t.s, 1.3 * t.s, 1.1 * t.s] })), [spots]);
  return (
    <group>
      <StaticInstances items={trunks} material={mat.trunk} />
      <StaticInstances items={round} geometry={crown} material={mat.tree} />
      <StaticInstances items={cones} geometry={crownCone} material={mat.treeDark} />
    </group>
  );
}

/** Ground, an apron of concrete and a patch of gravel (all flat, slightly above one another). */
export function Ground({ area, apron, gravel = [] }: { area: Area; apron?: Area; gravel?: Area[] }) {
  const plane = (a: Area, y: number, m: THREE.Material, key: string) => (
    <mesh key={key} rotation={[-Math.PI / 2, 0, 0]} position={[(a.x0 + a.x1) / 2, y, (a.z0 + a.z1) / 2]} material={m}>
      <planeGeometry args={[a.x1 - a.x0, a.z1 - a.z0]} />
    </mesh>
  );
  return (
    <group>
      {plane(area, -0.08, groundMat, 'g')}
      {apron && plane(apron, -0.05, apronMat, 'a')}
      {gravel.map((g, i) => plane(g, -0.04, gravelMat, `v${i}`))}
    </group>
  );
}

const groundMat = new THREE.MeshLambertMaterial({ color: '#d2d6c4' });
const apronMat = new THREE.MeshLambertMaterial({ color: '#e4e0d8' });
const gravelMat = new THREE.MeshLambertMaterial({ color: '#bfb8ac' });

/**
 * The hall around their layout (x across -w/2..w/2, z along -l/2..l/2): precast back walls (the far
 * long side and the far end) with a dark door portal, open front sides with a low curb, columns
 * every 6 m, the crane runway on both long sides and the overhead crane, which runs along the hall
 * through the day.
 */
export function PlantHall({ w, l }: { w: number; l: number }) {
  const H = 9;
  const panelsLong = useMemo(() => texturedMaterial(wallPanelTexture, palette.concreteLight, l / 3), [l]);
  const panelsEnd = useMemo(() => texturedMaterial(wallPanelTexture, palette.concreteLight, w / 3), [w]);
  useEffect(() => () => void [panelsLong, panelsEnd].forEach((m) => (m.map?.dispose(), m.dispose())), [panelsLong, panelsEnd]);
  const cols = useMemo<InstanceSpec[]>(() => {
    const out: InstanceSpec[] = [];
    for (let z = -l / 2; z <= l / 2 + 0.01; z += 6) out.push({ p: [-w / 2, 0, z], s: [0.6, H, 0.6] }, { p: [w / 2, 0, z], s: [0.6, H, 0.6] });
    return out;
  }, [w, l]);
  return (
    <group>
      <Box p={[-w / 2 - 0.3, 0, 0]} s={[0.4, H, l]} m={panelsLong} />
      <Box p={[0, 0, -l / 2 - 0.3]} s={[w + 0.8, H, 0.4]} m={panelsEnd} />
      <Box p={[-w / 2 - 0.3, H, 0]} s={[0.7, 0.35, l + 0.6]} m={mat.charcoal} />
      <Box p={[0, H, -l / 2 - 0.3]} s={[w + 1.2, 0.35, 0.7]} m={mat.charcoal} />
      <Box p={[-w / 2 - 0.35, 0, l * 0.18]} s={[0.5, 6, 6]} m={mat.charcoal} />
      <Box p={[w / 2 + 0.2, 0, 0]} s={[0.4, 1, l]} m={mat.hazard} />
      <Box p={[0, 0, l / 2 + 0.2]} s={[w * 0.35, 1, 0.4]} m={mat.hazard} />
      <StaticInstances items={cols} material={mat.concrete} />
      <Box p={[-w / 2, H - 0.8, 0]} s={[0.7, 0.8, l]} m={mat.yellowDark} />
      <Box p={[w / 2, H - 0.8, 0]} s={[0.7, 0.8, l]} m={mat.yellowDark} />
      <OverheadCrane w={w} l={l} y={H} />
    </group>
  );
}

/** The overhead crane: a yellow bridge across the hall with its trolley; it runs the hall's length once a day. */
function OverheadCrane({ w, l, y }: { w: number; l: number; y: number }) {
  const g = useRef<THREE.Group>(null);
  const trolley = useRef<THREE.Group>(null);
  useFrame(() => {
    const { p, k } = useGrafikTime.getState();
    const t = (Math.sin((p + k * 0.37) * Math.PI * 2) + 1) / 2;
    if (g.current) g.current.position.z = -l / 2 + 6 + t * (l - 12);
    if (trolley.current) trolley.current.position.x = (Math.sin((p + k * 0.21) * Math.PI * 4) * w) / 3;
  });
  return (
    <group ref={g}>
      <Box p={[0, y - 0.2, -0.6]} s={[w + 1.4, 1, 0.5]} m={mat.yellow} />
      <Box p={[0, y - 0.2, 0.6]} s={[w + 1.4, 1, 0.5]} m={mat.yellow} />
      <group ref={trolley}>
        <Box p={[0, y + 0.8, 0]} s={[1.8, 0.8, 2]} m={mat.orange} />
        <mesh geometry={geo.cylinder} material={mat.charcoal} position={[0, y - 2.5, 0]} scale={[0.05, 6, 0.05]} />
        <Box p={[0, y - 5.6, 0]} s={[0.6, 0.4, 0.6]} m={mat.charcoal} />
      </group>
    </group>
  );
}

/** The concrete plant: silos and the mixer house, with a conveyor towards the hall. */
export function BatchingPlant({ at }: { at: [number, number] }) {
  const [x, z] = at;
  return (
    <group position={[x, 0, z]}>
      {[0, 3.6, 7.2].map((dx) => (
        <group key={dx}>
          <Cyl p={[dx, 2.5, 0]} s={[3, 10]} m={mat.steelLight} />
          <mesh geometry={new THREE.ConeGeometry(1.5, 2, 12)} material={mat.steelLight} position={[dx, 1.5, 0]} rotation={[Math.PI, 0, 0]} />
          {[-1, 1].map((sx) => [-1, 1].map((sz) => <Box key={`${sx}${sz}`} p={[dx + sx * 1.1, 0, sz * 1.1]} s={[0.2, 2.6, 0.2]} m={mat.steel} />))}
        </group>
      ))}
      <Box p={[3.6, 0, 5]} s={[7, 5, 5]} m={mat.orange} />
      <Box p={[3.6, 5, 5]} s={[7.2, 0.3, 5.2]} m={mat.charcoal} />
      <mesh geometry={geo.box} material={mat.steel} position={[-4, 4, 5]} rotation={[0, 0, 0.35]} scale={[10, 0.6, 1.2]} />
    </group>
  );
}

/** The site: a light fence around it, the gravel laydown, the cabins at the gate. */
export function SiteCamp({ area, gate }: { area: Area; gate: [number, number] }) {
  const posts = useMemo<InstanceSpec[]>(() => {
    const out: InstanceSpec[] = [];
    const step = 6;
    for (let x = area.x0; x <= area.x1; x += step) out.push({ p: [x, 0, area.z0], s: [0.15, 2, 0.15] }, { p: [x, 0, area.z1], s: [0.15, 2, 0.15] });
    for (let z = area.z0; z <= area.z1; z += step) out.push({ p: [area.x0, 0, z], s: [0.15, 2, 0.15] }, { p: [area.x1, 0, z], s: [0.15, 2, 0.15] });
    return out;
  }, [area.x0, area.x1, area.z0, area.z1]);
  const [gx, gz] = gate;
  return (
    <group>
      <StaticInstances items={posts} material={mat.steelLight} />
      {[
        [(area.x0 + area.x1) / 2, area.z0, area.x1 - area.x0, 0.05],
        [(area.x0 + area.x1) / 2, area.z1, area.x1 - area.x0, 0.05],
        [area.x0, (area.z0 + area.z1) / 2, 0.05, area.z1 - area.z0],
        [area.x1, (area.z0 + area.z1) / 2, 0.05, area.z1 - area.z0],
      ].map(([x, z, sw, sd], i) => (
        <Box key={i} p={[x!, 0, z!]} s={[sw!, 1.9, sd!]} m={mat.fence} />
      ))}
      {[0, 3].map((dz) => (
        <group key={dz}>
          <Box p={[gx - 8, 0, gz - 10 + dz]} s={[6, 2.6, 2.5]} m={mat.slate} />
          <Box p={[gx - 8, 2.6, gz - 10 + dz]} s={[6.2, 0.15, 2.7]} m={mat.charcoal} />
        </group>
      ))}
      <Box p={[gx - 8, 0, gz - 4]} s={[2.5, 2.6, 2.5]} m={mat.orange} />
    </group>
  );
}

/** Trucks waiting at the plant: cab, flatbed, wheels, in a row. */
export function ParkedTrucks({ at, n }: { at: [number, number]; n: number }) {
  return (
    <group position={[at[0], 0, at[1]]}>
      {Array.from({ length: n }, (_, i) => (
        <group key={i} position={[i * 4.2, 0, 0]}>
          <Box p={[0, 0.9, 4.4]} s={[2.5, 2.6, 2.2]} m={mat.orange} />
          <Box p={[0, 3.5, 4.4]} s={[2.3, 0.1, 1.6]} m={mat.windshield} />
          <Box p={[0, 0.9, -1]} s={[2.5, 0.4, 9]} m={mat.charcoal} />
          {[-3.5, 0, 3.6].map((z) => [-1, 1].map((sx) => <Box key={`${z}${sx}`} p={[sx * 1.15, 0, z]} s={[0.4, 0.9, 0.9]} m={mat.tyre} />))}
        </group>
      ))}
    </group>
  );
}

/** The yard's gantry crane: two yellow A-frames on rails across the yard and the bridge between them; it runs along the yard. */
export function YardGantry({ area }: { area: Area }) {
  const g = useRef<THREE.Group>(null);
  const span = area.x1 - area.x0;
  const H = 9;
  useFrame(() => {
    const { p, k } = useGrafikTime.getState();
    const t = (Math.sin((p * 0.8 + k * 0.53) * Math.PI * 2) + 1) / 2;
    if (g.current) g.current.position.z = area.z0 + 4 + t * (area.z1 - area.z0 - 8);
  });
  return (
    <group>
      {[area.x0, area.x1].map((x) => (
        <Box key={x} p={[x, 0, (area.z0 + area.z1) / 2]} s={[0.4, 0.15, area.z1 - area.z0]} m={mat.steel} />
      ))}
      <group ref={g}>
        {[area.x0, area.x1].map((x) => (
          <group key={x}>
            <Box p={[x, 0, -2]} s={[0.6, H, 0.6]} m={mat.yellow} />
            <Box p={[x, 0, 2]} s={[0.6, H, 0.6]} m={mat.yellow} />
            <Box p={[x, 0.2, 0]} s={[0.9, 0.5, 5]} m={mat.yellowDark} />
          </group>
        ))}
        <Box p={[(area.x0 + area.x1) / 2, H, 0]} s={[span + 1.5, 1.1, 1.4]} m={mat.yellow} />
        <Box p={[(area.x0 + area.x1) / 2, H + 1.1, 0]} s={[2.2, 1, 2]} m={mat.orange} />
      </group>
    </group>
  );
}

/** Stencilled name on a wall (canvas text), facing +x. */
export function WallSign({ at, text, width = 30 }: { at: [number, number, number]; text: string; width?: number }) {
  // Drawn again once the Georgian web font is in (a canvas does not wait for it).
  const [fontsIn, setFontsIn] = useState(false);
  useEffect(() => void document.fonts?.ready.then(() => setFontsIn(true)), []);
  const texture = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 1024;
    c.height = 96;
    const g = c.getContext('2d')!;
    g.font = "800 58px 'Noto Sans Georgian', Inter, system-ui, sans-serif";
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = palette.charcoal;
    g.fillText(text, 512, 52);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, fontsIn]);
  useEffect(() => () => texture.dispose(), [texture]);
  return (
    <mesh position={at} rotation={[0, Math.PI / 2, 0]} raycast={() => null}>
      <planeGeometry args={[width, (width * 96) / 1024]} />
      <meshBasicMaterial map={texture} transparent opacity={0.85} toneMapped={false} depthWrite={false} />
    </mesh>
  );
}

const laneMat = new THREE.MeshBasicMaterial({ color: '#e0b21c' });

/** Yellow dashed walkways along the hall and across its ends. */
export function FloorMarks({ w, l }: { w: number; l: number }) {
  const dashes = useMemo<InstanceSpec[]>(() => {
    const out: InstanceSpec[] = [];
    for (const x of [-w / 2 + 1.2, w / 2 - 1.2]) for (let z = -l / 2 + 2; z < l / 2 - 2; z += 3) out.push({ p: [x, 0.02, z], s: [0.18, 0.02, 1.8] });
    for (const z of [-l / 2 + 2.5, l / 2 - 2.5]) for (let x = -w / 2 + 2; x < w / 2 - 2; x += 3) out.push({ p: [x, 0.02, z], s: [1.8, 0.02, 0.18] });
    return out;
  }, [w, l]);
  return <StaticInstances items={dashes} material={laneMat} />;
}

const vestMat = new THREE.MeshLambertMaterial({ color: '#ff7a1a', flatShading: true });
const skinMat = new THREE.MeshLambertMaterial({ color: '#d9a77f', flatShading: true });
const helmetMat = new THREE.MeshLambertMaterial({ color: '#f5f2ea', flatShading: true });
const legMat = new THREE.MeshLambertMaterial({ color: '#3b4652', flatShading: true });
const headGeo = new THREE.SphereGeometry(0.2, 8, 6);

/** People at work: hi-vis vest, helmet; they sway a little while they work. */
export function Workers({ spots }: { spots: { x: number; z: number; r: number }[] }) {
  const g = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    g.current?.children.forEach((c, i) => {
      c.rotation.y = spots[i]!.r + Math.sin(clock.elapsedTime * 1.3 + i) * 0.5;
    });
  });
  return (
    <group ref={g}>
      {spots.map((sp, i) => (
        <group key={i} position={[sp.x, 0, sp.z]} rotation={[0, sp.r, 0]}>
          <Box p={[0, 0, 0]} s={[0.42, 0.85, 0.28]} m={legMat} />
          <Box p={[0, 0.85, 0]} s={[0.5, 0.65, 0.32]} m={vestMat} />
          <mesh geometry={headGeo} material={skinMat} position={[0, 1.7, 0]} />
          <mesh geometry={headGeo} material={helmetMat} position={[0, 1.8, 0]} scale={[1.1, 0.6, 1.1]} />
        </group>
      ))}
    </group>
  );
}
