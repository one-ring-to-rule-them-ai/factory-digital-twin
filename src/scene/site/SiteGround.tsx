/**
 * The site's ground: a painted texture (compacted site area inside the fence, site road, laydown
 * with timber dunnage lines, crane base, grid axes with bubbles) with the excavation under the
 * building cut out of it, plus the pit (floor and earth walls) the footings sit in.
 *
 * Contact shadows are baked into the ground like the plant's floor, and baked again (throttled)
 * while the building grows.
 */
import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { Footprint } from '@/types/factory';
import { liveSnapshot, useTwinStore } from '@/store/useTwinStore';
import { bakeContactShadows } from '../bakedShadows';
import { floorColors } from '../floorTexture';
import type { SiteModel } from './siteModel';

const PPM = 6;
const MARGIN = 60;
const AO_STRENGTH = 0.55;
/** Re-bake at most this often while pieces go in (real ms). */
const REBAKE_MS = 1200;

export const siteColors = {
  site: '#d3cbbd',
  siteEdge: '#c7bdab',
  road: '#b4aea5',
  roadEdge: '#efe9de',
  laydown: '#c8bfaf',
  dunnage: 'rgba(120, 88, 52, 0.45)',
  pitFloor: '#b7aa94',
  pitWall: '#a8987d',
  slab: '#e4dfd6',
  grid: 'rgba(80, 74, 66, 0.35)',
  text: 'rgba(80, 74, 66, 0.55)',
  hazard: '#e3ac16',
} as const;

function paint(model: SiteModel) {
  const L = model.layout;
  const area: Footprint = { x: L.bounds.x, z: L.bounds.z, w: L.bounds.w + MARGIN * 2, d: L.bounds.d + MARGIN * 2 };
  const minX = area.x - area.w / 2;
  const minZ = area.z - area.d / 2;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(area.w * PPM);
  canvas.height = Math.round(area.d * PPM);
  const g = canvas.getContext('2d')!;
  const px = (x: number) => (x - minX) * PPM;
  const pz = (z: number) => (z - minZ) * PPM;
  const m = (v: number) => v * PPM;
  const rect = (f: Footprint, fill: string) => {
    g.fillStyle = fill;
    g.fillRect(px(f.x - f.w / 2), pz(f.z - f.d / 2), m(f.w), m(f.d));
  };
  const text = (s: string, x: number, z: number, size: number, color: string = siteColors.text, rot = 0, weight = 700) => {
    g.save();
    g.translate(px(x), pz(z));
    g.rotate(rot);
    g.font = `${weight} ${m(size)}px Inter, system-ui, sans-serif`;
    g.fillStyle = color;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.letterSpacing = `${m(size * 0.12)}px`;
    g.fillText(s, 0, 0);
    g.restore();
  };

  g.fillStyle = floorColors.outside;
  g.fillRect(0, 0, canvas.width, canvas.height);
  // Site area inside the fence: compacted gravel with a faint speckle.
  rect(L.bounds, siteColors.site);
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < (L.bounds.w * L.bounds.d) / 3; i++) {
    const x = L.bounds.x - L.bounds.w / 2 + rnd() * L.bounds.w;
    const z = L.bounds.z - L.bounds.d / 2 + rnd() * L.bounds.d;
    g.fillStyle = rnd() < 0.5 ? 'rgba(120,105,85,0.10)' : 'rgba(255,255,255,0.18)';
    g.fillRect(px(x), pz(z), m(0.25 + rnd() * 0.3), m(0.2));
  }
  // Road: in from the gate, past the unloading spot.
  g.strokeStyle = siteColors.road;
  g.lineWidth = m(7);
  g.lineCap = 'butt';
  g.beginPath();
  L.road.forEach((p, i) => (i ? g.lineTo(px(p.x), pz(p.z)) : g.moveTo(px(p.x), pz(p.z))));
  g.stroke();
  g.strokeStyle = siteColors.roadEdge;
  g.lineWidth = m(0.18);
  g.setLineDash([m(2.5), m(2.5)]);
  g.beginPath();
  L.road.forEach((p, i) => (i ? g.lineTo(px(p.x), pz(p.z)) : g.moveTo(px(p.x), pz(p.z))));
  g.stroke();
  g.setLineDash([]);
  // Laydown: lighter hardstanding with dunnage rows, painted name.
  const ld = L.laydown;
  rect(ld, siteColors.laydown);
  g.strokeStyle = siteColors.hazard;
  g.lineWidth = m(0.25);
  g.strokeRect(px(ld.x - ld.w / 2), pz(ld.z - ld.d / 2), m(ld.w), m(ld.d));
  g.fillStyle = siteColors.dunnage;
  const alongX = L.side === 's';
  const len = alongX ? ld.w : ld.d;
  const dep = alongX ? ld.d : ld.w;
  // Timber bearers: one row of short sleepers every few metres along each laydown row.
  for (let a = -len / 2 + 2.5; a < len / 2 - 1; a += 5) {
    for (let r = -dep / 2 + 1.2; r < dep / 2 - 0.8; r += 3.4) {
      const x = alongX ? ld.x + a : ld.x + r;
      const z = alongX ? ld.z + r : ld.z + a;
      g.fillRect(px(x) - m(alongX ? 0.12 : 0.9), pz(z) - m(alongX ? 0.9 : 0.12), m(alongX ? 0.24 : 1.8), m(alongX ? 1.8 : 0.24));
    }
  }
  if (alongX) text('LAYDOWN', ld.x, ld.z + ld.d / 2 + 2, 2.2);
  else text('LAYDOWN', ld.x - ld.w / 2 - 2, ld.z, 2.2, siteColors.text, -Math.PI / 2);
  // Unloading bay on the road.
  g.strokeStyle = 'rgba(255,255,255,0.7)';
  g.lineWidth = m(0.2);
  const u = L.unload;
  const uw = alongX ? 14 : 4.5;
  const ud = alongX ? 4.5 : 14;
  g.strokeRect(px(u.x - uw / 2), pz(u.z - ud / 2), m(uw), m(ud));
  // Building slab line and grid axes with bubbles around the excavation.
  const b = L.building;
  g.strokeStyle = siteColors.grid;
  g.lineWidth = m(0.12);
  g.setLineDash([m(1.6), m(0.8), m(0.3), m(0.8)]);
  for (const ax of L.grid) {
    g.beginPath();
    if (ax.axis === 'x') {
      g.moveTo(px(ax.pos), pz(-b.d / 2 - 8));
      g.lineTo(px(ax.pos), pz(b.d / 2 + 5));
    } else {
      g.moveTo(px(-b.w / 2 - 8), pz(ax.pos));
      g.lineTo(px(b.w / 2 + 5), pz(ax.pos));
    }
    g.stroke();
  }
  g.setLineDash([]);
  for (const ax of L.grid) {
    const [x, z] = ax.axis === 'x' ? [ax.pos, -b.d / 2 - 10] : [-b.w / 2 - 10, ax.pos];
    g.beginPath();
    g.arc(px(x), pz(z), m(1.6), 0, Math.PI * 2);
    g.fillStyle = 'rgba(246,244,240,0.9)';
    g.fill();
    g.strokeStyle = 'rgba(58,56,53,0.6)';
    g.lineWidth = m(0.14);
    g.stroke();
    text(ax.name, x, z + 0.1, 1.7, 'rgba(31,29,26,0.9)', 0, 800);
  }
  // Crane base: a hazard-edged square (drawn on the pit floor too, see Pit).
  // Site name painted by the gate.
  const name = model.def.name.toUpperCase();
  if (alongX) text(name, L.bounds.x + L.bounds.w / 2 - 22, L.bounds.z + L.bounds.d / 2 - 4, 2.6);
  else text(name, L.bounds.x + L.bounds.w / 2 - 4, L.bounds.z + L.bounds.d / 2 - 22, 2.6, siteColors.text, -Math.PI / 2);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return { texture, area };
}

/** Ground plane with a rectangular hole for the excavation; UVs map the painted area. */
function groundGeometry(area: Footprint, hole: Footprint) {
  const s = new THREE.Shape();
  const x0 = area.x - area.w / 2;
  const z0 = area.z - area.d / 2;
  // Shape coordinates are (x, -z) so the plane can be rotated -90° about x like a PlaneGeometry.
  s.moveTo(x0, -z0);
  s.lineTo(x0 + area.w, -z0);
  s.lineTo(x0 + area.w, -(z0 + area.d));
  s.lineTo(x0, -(z0 + area.d));
  s.closePath();
  const h = new THREE.Path();
  const hx0 = hole.x - hole.w / 2;
  const hz0 = hole.z - hole.d / 2;
  h.moveTo(hx0, -hz0);
  h.lineTo(hx0, -(hz0 + hole.d));
  h.lineTo(hx0 + hole.w, -(hz0 + hole.d));
  h.lineTo(hx0 + hole.w, -hz0);
  h.closePath();
  s.holes.push(h);
  const geo = new THREE.ShapeGeometry(s);
  // UV: u along x, v = 1 at the north edge (canvas row 0 = min z), like the plant floor.
  const pos = geo.attributes.position!;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = -pos.getY(i);
    uv[i * 2] = (x - x0) / area.w;
    uv[i * 2 + 1] = 1 - (z - z0) / area.d;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.rotateX(-Math.PI / 2);
  return geo;
}

export default function SiteGround({ model }: { model: SiteModel }) {
  const { texture, area } = useMemo(() => paint(model), [model]);
  useEffect(() => () => texture.dispose(), [texture]);
  const pit = model.layout.pit;
  const geometry = useMemo(() => groundGeometry(area, pit), [area, pit]);
  const material = useMemo(() => new THREE.MeshBasicMaterial({ map: texture, aoMapIntensity: AO_STRENGTH }), [texture]);
  useEffect(() => () => material.dispose(), [material]);
  const pitFloor = useMemo(() => new THREE.MeshBasicMaterial({ color: siteColors.pitFloor, aoMapIntensity: AO_STRENGTH }), []);
  const pitWall = useMemo(() => new THREE.MeshLambertMaterial({ color: siteColors.pitWall, flatShading: true }), []);

  // Bake contact shadows a few frames after mount, and again (throttled) as the building grows.
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const invalidate = useThree((s) => s.invalidate);
  const bake = useRef<{ frames: number; version: number; at: number; sim?: unknown }>({ frames: 0, version: -1, at: 0 });
  useEffect(() => {
    bake.current = { frames: 0, version: -1, at: 0 };
    invalidate();
  }, [material, invalidate]);
  useFrame(() => {
    const b = bake.current;
    if (b.frames < 3) {
      b.frames++;
      return invalidate();
    }
    const sim = useTwinStore.getState().sim;
    const v = (liveSnapshot().sites?.[model.def.id]?.version ?? 0) + (sim === b.sim ? 0 : 0.5);
    b.sim = sim;
    const now = performance.now();
    if (v === b.version || now - b.at < REBAKE_MS) return;
    b.version = v;
    b.at = now;
    const ao = bakeContactShadows(gl, scene, area);
    const old = material.aoMap;
    material.aoMap = ao;
    material.needsUpdate = true;
    // The pit floor shares the bake: its own UVs map the same area.
    pitFloor.aoMap = ao;
    pitFloor.needsUpdate = true;
    old?.dispose();
    invalidate();
  });
  useEffect(() => () => material.aoMap?.dispose(), [material]);

  // Pit floor with UVs into the same painted area (for the shadow bake), and four earth walls.
  const floorGeo = useMemo(() => {
    const geo = new THREE.PlaneGeometry(pit.w, pit.d);
    geo.rotateX(-Math.PI / 2);
    geo.translate(pit.x, pit.depth, pit.z);
    const pos = geo.attributes.position!;
    const uv = geo.attributes.uv!;
    const x0 = area.x - area.w / 2;
    const z0 = area.z - area.d / 2;
    for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) - x0) / area.w, 1 - (pos.getZ(i) - z0) / area.d);
    return geo;
  }, [pit, area]);
  const d = -pit.depth;
  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} position={[area.x, -0.06, area.z]} raycast={() => null}>
        <planeGeometry args={[area.w * 6, area.d * 8]} />
        <meshBasicMaterial color={floorColors.outside} />
      </mesh>
      <mesh geometry={geometry} material={material} raycast={() => null} />
      <mesh geometry={floorGeo} material={pitFloor} raycast={() => null} />
      {/* Earth walls of the excavation. */}
      <mesh material={pitWall} position={[pit.x, pit.depth / 2, pit.z - pit.d / 2]} scale={[pit.w, d, 0.05]} raycast={() => null}>
        <boxGeometry />
      </mesh>
      <mesh material={pitWall} position={[pit.x, pit.depth / 2, pit.z + pit.d / 2]} scale={[pit.w, d, 0.05]} raycast={() => null}>
        <boxGeometry />
      </mesh>
      <mesh material={pitWall} position={[pit.x - pit.w / 2, pit.depth / 2, pit.z]} scale={[0.05, d, pit.d]} raycast={() => null}>
        <boxGeometry />
      </mesh>
      <mesh material={pitWall} position={[pit.x + pit.w / 2, pit.depth / 2, pit.z]} scale={[0.05, d, pit.d]} raycast={() => null}>
        <boxGeometry />
      </mesh>
    </group>
  );
}

export const siteArea = (model: SiteModel): Footprint => ({
  x: model.layout.bounds.x,
  z: model.layout.bounds.z,
  w: model.layout.bounds.w + MARGIN * 2,
  d: model.layout.bounds.d + MARGIN * 2,
});
