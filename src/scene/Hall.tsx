/**
 * The production hall as a cut-away (no roof): full-height back walls (north, west) of precast
 * concrete panels with charcoal door portals and the lettering, a low hazard-striped curb on the
 * open front sides (south, east), and the crane runway. The front runway beam and its thin posts fade out as the camera zooms in, so they
 * never cut across the work in close-ups.
 */
import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useTwinStore } from '@/store/useTwinStore';
import type { FactoryDef } from '@/types/factory';
import { palette } from '@/lib/theme';
import { Box, MergeStatic, StaticInstances, type InstanceSpec } from './primitives';
import { mat, texturedMaterial, wallPanelTexture, hazardTexture } from './materials';

const BACK_WALL_H = 9;
const FRONT_WALL_H = 1;
const WALL_T = 0.4;
const COL = 0.7;
const FRONT_POST = 0.32;
const BAY = 8;
/** Front structure is solid up to this zoom and fades to FADE_MIN by FADE_TO. */
const FADE_FROM = 11;
const FADE_TO = 17;
const FADE_MIN = 0.1;

/** Precast wall panels (3 m wide), one material per wall segment so the joints stay 3 m apart. */
const PANEL_W = 3;
function usePanels(lengths: number[]) {
  const key = lengths.join(',');
  const mats = useMemo(() => lengths.map((len) => texturedMaterial(wallPanelTexture, palette.concreteLight, len / PANEL_W)), [key]);
  useEffect(() => () => mats.forEach((m) => (m.map?.dispose(), m.dispose())), [mats]);
  return mats;
}

/** Hazard-striped curb tops, one material per segment (stripes about 0.8 m apart). */
function useHazard(lengths: number[]) {
  const key = lengths.join(',');
  const mats = useMemo(() => lengths.map((len) => texturedMaterial(hazardTexture, '#ffffff', len / 0.8, 0.5)), [key]);
  useEffect(() => () => mats.forEach((m) => (m.map?.dispose(), m.dispose())), [mats]);
  return mats;
}

interface Seg {
  /** Start and end along the wall axis. */
  a: number;
  b: number;
}

/** Split [min, max] around openings. */
function segments(min: number, max: number, openings: { at: number; width: number }[]): Seg[] {
  const out: Seg[] = [];
  let cur = min;
  for (const o of [...openings].sort((p, q) => p.at - q.at)) {
    const a = o.at - o.width / 2;
    const b = o.at + o.width / 2;
    if (a > cur) out.push({ a: cur, b: a });
    cur = Math.max(cur, b);
  }
  if (cur < max) out.push({ a: cur, b: max });
  return out;
}

function hallGeometry(f: FactoryDef) {
  const { hall, doors } = f.layout;
  const x0 = hall.x - hall.w / 2;
  const x1 = hall.x + hall.w / 2;
  const z0 = hall.z - hall.d / 2;
  const z1 = hall.z + hall.d / 2;
  const open = (facing: 'n' | 's' | 'e' | 'w') =>
    doors.filter((d) => d.facing === facing).map((d) => ({ at: facing === 'n' || facing === 's' ? d.at.x : d.at.z, width: d.width }));

  // Pilasters on the solid back walls; thin steel posts carry the front runway beam.
  const runwayH = Math.max(0, ...f.cranes.filter((c) => c.kind === 'overhead').map((c) => c.runway.height));
  const columns: InstanceSpec[] = [];
  const front: InstanceSpec[] = [];
  for (let x = x0; x <= x1 + 0.01; x += BAY) {
    columns.push({ p: [x, 0, z0 + WALL_T / 2 + COL / 2], s: [COL, BACK_WALL_H + 0.25, COL] });
    front.push({ p: [x, FRONT_WALL_H, z1], s: [FRONT_POST, Math.max(1, runwayH - 0.9 - FRONT_WALL_H), FRONT_POST] });
  }
  for (const z of [z0 + hall.d / 4, hall.z, z1 - hall.d / 4]) {
    columns.push({ p: [x0 + WALL_T / 2 + COL / 2, 0, z], s: [COL, BACK_WALL_H + 0.25, COL] });
  }

  return {
    x0,
    x1,
    z0,
    z1,
    columns,
    front,
    north: segments(x0, x1, open('n')),
    south: segments(x0, x1, open('s')),
    east: segments(z0, z1, open('e')),
    west: segments(z0, z1, open('w')),
    doors,
  };
}

/** One runway beam (with its rail) along the hall at z. */
function RunwayBeam({ f, z, beam, rail }: { f: FactoryDef; z: number; beam: THREE.Material; rail: THREE.Material }) {
  const hallCranes = f.cranes.filter((c) => c.kind === 'overhead');
  if (!hallCranes.length) return null;
  const { hall } = f.layout;
  const h = Math.max(...hallCranes.map((c) => c.runway.height));
  return (
    <group>
      <Box p={[hall.x, h - 0.9, z]} s={[hall.w, 0.7, 0.5]} m={beam} />
      <Box p={[hall.x, h - 0.2, z]} s={[hall.w, 0.2, 0.25]} m={rail} />
    </group>
  );
}

/** Materials for the open front: faded by camera zoom in one place. */
function useFadingFront() {
  const mats = useMemo(
    () => ({
      post: mat.steelLight.clone(),
      beam: mat.charcoal.clone(),
      rail: mat.steel.clone(),
    }),
    [],
  );
  useEffect(() => () => Object.values(mats).forEach((m) => m.dispose()), [mats]);
  useFrame(({ camera }) => {
    const zoom = (camera as THREE.OrthographicCamera).zoom || 1;
    const k = THREE.MathUtils.clamp((zoom - FADE_FROM) / (FADE_TO - FADE_FROM), 0, 1);
    const opacity = 1 - k * (1 - FADE_MIN);
    for (const m of Object.values(mats)) {
      const transparent = opacity < 0.999;
      if (m.transparent !== transparent) {
        m.transparent = transparent;
        m.depthWrite = !transparent;
        m.needsUpdate = true;
      }
      m.opacity = opacity;
    }
  });
  return mats;
}

/** Stencilled plant name on the back wall. */
function Sign({ x, y, z, text }: { x: number; y: number; z: number; text: string }) {
  const texture = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 1024;
    c.height = 96;
    const g = c.getContext('2d')!;
    g.font = '900 60px Inter, system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = palette.charcoal;
    g.letterSpacing = '10px';
    g.fillText(text.toUpperCase(), 512, 50);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  }, [text]);
  useEffect(() => () => texture.dispose(), [texture]);
  return (
    <mesh position={[x, y, z]} raycast={() => null}>
      <planeGeometry args={[24, 2.25]} />
      <meshBasicMaterial map={texture} transparent opacity={0.85} toneMapped={false} depthWrite={false} />
    </mesh>
  );
}

export default function Hall() {
  const f = useTwinStore((s) => s.factory);
  const g = useMemo(() => hallGeometry(f), [f]);
  const { hall } = f.layout;
  const northMats = usePanels(g.north.map((s) => s.b - s.a));
  const westMats = usePanels(g.west.map((s) => s.b - s.a));
  const southCurb = useHazard(g.south.map((s) => s.b - s.a));
  const eastCurb = useHazard(g.east.map((s) => s.b - s.a));
  const fade = useFadingFront();
  const hallCranes = f.cranes.filter((c) => c.kind === 'overhead');
  const runZ0 = hallCranes.length ? Math.min(...hallCranes.map((c) => c.runway.zMin)) - 1 : g.z0;
  const runZ1 = hallCranes.length ? Math.max(...hallCranes.map((c) => c.runway.zMax)) + 1 : g.z1;

  return (
    <group>
      <MergeStatic version={f.name}>
        {/* North (back) wall: precast panels, charcoal cap */}
        {g.north.map((s, i) => (
          <group key={`n${i}`}>
            <Box p={[(s.a + s.b) / 2, 0, g.z0]} s={[s.b - s.a, BACK_WALL_H, WALL_T]} m={northMats[i]!} />
            <Box p={[(s.a + s.b) / 2, BACK_WALL_H, g.z0]} s={[s.b - s.a, 0.45, WALL_T + 0.3]} m={mat.charcoal} />
          </group>
        ))}
        {/* West (back) wall */}
        {g.west.map((s, i) => (
          <group key={`w${i}`}>
            <Box p={[g.x0, 0, (s.a + s.b) / 2]} s={[WALL_T, BACK_WALL_H, s.b - s.a]} m={westMats[i]!} />
            <Box p={[g.x0, BACK_WALL_H, (s.a + s.b) / 2]} s={[WALL_T + 0.3, 0.45, s.b - s.a]} m={mat.charcoal} />
          </group>
        ))}
        {/* South and east: a low concrete curb with a hazard-striped top, so the hall stays open to the camera */}
        {g.south.map((s, i) => (
          <group key={`s${i}`}>
            <Box p={[(s.a + s.b) / 2, 0, g.z1]} s={[s.b - s.a, FRONT_WALL_H, WALL_T]} m={mat.concrete} />
            <Box p={[(s.a + s.b) / 2, FRONT_WALL_H, g.z1]} s={[s.b - s.a, 0.14, WALL_T + 0.1]} m={southCurb[i]!} />
          </group>
        ))}
        {g.east.map((s, i) => (
          <group key={`e${i}`}>
            <Box p={[g.x1, 0, (s.a + s.b) / 2]} s={[WALL_T, FRONT_WALL_H, s.b - s.a]} m={mat.concrete} />
            <Box p={[g.x1, FRONT_WALL_H, (s.a + s.b) / 2]} s={[WALL_T + 0.1, 0.14, s.b - s.a]} m={eastCurb[i]!} />
          </group>
        ))}

        {/* Doors: charcoal portal frames in the back walls, yellow bollards in the open front */}
        {g.doors.map((d, i) => {
          const alongX = d.facing === 'n' || d.facing === 's';
          const back = d.facing === 'n' || d.facing === 'w';
          const h = back ? Math.min(BACK_WALL_H - 2, 6) : 1.4;
          const posts = [-d.width / 2, d.width / 2].map((o) =>
            alongX ? ([d.at.x + o, 0, d.at.z] as const) : ([d.at.x, 0, d.at.z + o] as const),
          );
          return (
            <group key={`d${i}`}>
              {posts.map((p, j) => (
                <Box key={j} p={[p[0], p[1], p[2]]} s={back ? [0.6, h, 0.6] : [0.45, h, 0.45]} m={back ? mat.charcoal : mat.yellow} />
              ))}
              {back && (
                <>
                  <Box p={[d.at.x, h, d.at.z]} s={alongX ? [d.width + 0.6, 0.6, 0.7] : [0.7, 0.6, d.width + 0.6]} m={mat.charcoal} />
                  <Box
                    p={[d.at.x, h + 0.6, d.at.z]}
                    s={alongX ? [d.width, BACK_WALL_H - h - 0.6, WALL_T] : [WALL_T, BACK_WALL_H - h - 0.6, d.width]}
                    m={mat.concreteLight}
                  />
                </>
              )}
            </group>
          );
        })}
        <RunwayBeam f={f} z={runZ0} beam={mat.charcoal} rail={mat.steel} />
      </MergeStatic>

      <StaticInstances items={g.columns} material={mat.concrete} />
      {/* Open front: thin posts and the south runway beam, faded when zoomed in */}
      <StaticInstances items={g.front} material={fade.post} />
      <RunwayBeam f={f} z={runZ1} beam={fade.beam} rail={fade.rail} />
      {/* In front of the pilasters so they do not cut through the lettering */}
      <Sign x={hall.x - 28} y={BACK_WALL_H - 2.1} z={g.z0 + WALL_T / 2 + COL + 0.06} text={f.name} />
    </group>
  );
}
