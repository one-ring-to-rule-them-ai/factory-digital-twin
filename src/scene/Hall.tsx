/**
 * The production hall as a cut-away (no roof): back walls (north, west) cut at mid height, front
 * walls (south, east) as low parapets, full-height columns, eave beams and crane runway beams.
 */
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useTwinStore } from '@/store/useTwinStore';
import type { FactoryDef } from '@/types/factory';
import { palette } from '@/lib/theme';
import { Box, StaticInstances, type InstanceSpec } from './primitives';
import { mat } from './materials';

const BACK_WALL_H = 6.5;
const FRONT_WALL_H = 1.3;
const WALL_T = 0.35;
const COL = 0.7;
const BAY = 8;

/** Ribbed cladding texture (vertical seams), tiled once per metre. */
function useCladding(lengths: number[]) {
  return useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 32;
    c.height = 4;
    const g = c.getContext('2d')!;
    g.fillStyle = palette.hallWall;
    g.fillRect(0, 0, 32, 4);
    g.fillStyle = '#d5dce7';
    g.fillRect(0, 0, 3, 4);
    g.fillStyle = '#f2f5f9';
    g.fillRect(3, 0, 2, 4);
    const base = new THREE.CanvasTexture(c);
    base.colorSpace = THREE.SRGBColorSpace;
    base.wrapS = THREE.RepeatWrapping;
    return lengths.map((len) => {
      const t = base.clone();
      t.repeat.set(len, 1);
      t.needsUpdate = true;
      return new THREE.MeshStandardMaterial({ map: t, roughness: 0.8, color: '#ffffff' });
    });
  }, [lengths.join(',')]);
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
    doors
      .filter((d) => d.facing === facing)
      .map((d) => ({ at: facing === 'n' || facing === 's' ? d.at.x : d.at.z, width: d.width }));

  const columns: InstanceSpec[] = [];
  for (let x = x0; x <= x1 + 0.01; x += BAY) {
    columns.push({ p: [x, 0, z0], s: [COL, hall.height, COL] }, { p: [x, 0, z1], s: [COL, hall.height, COL] });
  }
  for (const z of [z0 + hall.d / 4, hall.z, z1 - hall.d / 4]) {
    columns.push({ p: [x0, 0, z], s: [COL, hall.height, COL] }, { p: [x1, 0, z], s: [COL, hall.height, COL] });
  }

  return {
    x0,
    x1,
    z0,
    z1,
    columns,
    north: segments(x0, x1, open('n')),
    south: segments(x0, x1, open('s')),
    east: segments(z0, z1, open('e')),
    west: segments(z0, z1, open('w')),
    doors,
  };
}

function RunwayBeams({ f }: { f: FactoryDef }) {
  const hallCranes = f.cranes.filter((c) => c.kind === 'overhead');
  if (!hallCranes.length) return null;
  const { hall } = f.layout;
  const h = Math.max(...hallCranes.map((c) => c.runway.height));
  const zMin = Math.min(...hallCranes.map((c) => c.runway.zMin)) - 1;
  const zMax = Math.max(...hallCranes.map((c) => c.runway.zMax)) + 1;
  return (
    <group>
      {[zMin, zMax].map((z) => (
        <group key={z}>
          <Box p={[hall.x, h - 0.9, z]} s={[hall.w, 0.7, 0.5]} m={mat.steel} />
          <Box p={[hall.x, h - 0.2, z]} s={[hall.w, 0.2, 0.25]} m={mat.dark} shadow={false} />
        </group>
      ))}
    </group>
  );
}

function Sign({ x, y, z, text }: { x: number; y: number; z: number; text: string }) {
  const texture = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 1024;
    c.height = 96;
    const g = c.getContext('2d')!;
    g.font = '800 64px Inter, system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = palette.hallTrim;
    g.letterSpacing = '8px';
    g.fillText(text.toUpperCase(), 512, 50);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  }, [text]);
  useEffect(() => () => texture.dispose(), [texture]);
  return (
    <mesh position={[x, y, z]}>
      <planeGeometry args={[24, 2.25]} />
      <meshBasicMaterial map={texture} transparent toneMapped={false} />
    </mesh>
  );
}

export default function Hall() {
  const f = useTwinStore((s) => s.factory);
  const g = useMemo(() => hallGeometry(f), [f]);
  const { hall } = f.layout;
  const northMats = useCladding(g.north.map((s) => s.b - s.a));
  const westMats = useCladding(g.west.map((s) => s.b - s.a));

  return (
    <group>
      {/* Plinth */}
      <Box p={[hall.x, 0, hall.z]} s={[hall.w + 1.2, 0.12, hall.d + 1.2]} m={mat.wallDark} shadow={false} />

      {/* North (back) wall, cut at mid height, with a blue cap */}
      {g.north.map((s, i) => (
        <group key={`n${i}`}>
          <Box p={[(s.a + s.b) / 2, 0, g.z0]} s={[s.b - s.a, BACK_WALL_H, WALL_T]} m={northMats[i]!} />
          <Box p={[(s.a + s.b) / 2, BACK_WALL_H, g.z0]} s={[s.b - s.a, 0.35, WALL_T + 0.25]} m={mat.trim} />
          <Box p={[(s.a + s.b) / 2, 0, g.z0 + 0.25]} s={[s.b - s.a, 0.9, 0.15]} m={mat.wallDark} shadow={false} />
        </group>
      ))}
      {/* West (back) wall */}
      {g.west.map((s, i) => (
        <group key={`w${i}`}>
          <Box p={[g.x0, 0, (s.a + s.b) / 2]} s={[WALL_T, BACK_WALL_H, s.b - s.a]} m={westMats[i]!} r={0} />
          <Box p={[g.x0, BACK_WALL_H, (s.a + s.b) / 2]} s={[WALL_T + 0.25, 0.35, s.b - s.a]} m={mat.trim} />
        </group>
      ))}
      {/* South and east parapets */}
      {g.south.map((s, i) => (
        <group key={`s${i}`}>
          <Box p={[(s.a + s.b) / 2, 0, g.z1]} s={[s.b - s.a, FRONT_WALL_H, WALL_T]} m={mat.wall} />
          <Box p={[(s.a + s.b) / 2, FRONT_WALL_H, g.z1]} s={[s.b - s.a, 0.22, WALL_T + 0.2]} m={mat.trim} />
        </group>
      ))}
      {g.east.map((s, i) => (
        <group key={`e${i}`}>
          <Box p={[g.x1, 0, (s.a + s.b) / 2]} s={[WALL_T, FRONT_WALL_H, s.b - s.a]} m={mat.wall} />
          <Box p={[g.x1, FRONT_WALL_H, (s.a + s.b) / 2]} s={[WALL_T + 0.2, 0.22, s.b - s.a]} m={mat.trim} />
        </group>
      ))}

      {/* Blue door frames */}
      {g.doors.map((d, i) => {
        const alongX = d.facing === 'n' || d.facing === 's';
        const h = d.facing === 'n' ? BACK_WALL_H - 1.5 : 6;
        const posts = [-d.width / 2, d.width / 2].map((o) =>
          alongX ? ([d.at.x + o, 0, d.at.z] as const) : ([d.at.x, 0, d.at.z + o] as const),
        );
        return (
          <group key={`d${i}`}>
            {posts.map((p, j) => (
              <Box key={j} p={[p[0], p[1], p[2]]} s={[0.55, h, 0.55]} m={mat.accent} />
            ))}
            <Box
              p={[d.at.x, h, d.at.z]}
              s={alongX ? [d.width + 0.55, 0.55, 0.55] : [0.55, 0.55, d.width + 0.55]}
              m={mat.accent}
            />
            {d.facing === 'n' && (
              <Box p={[d.at.x, h + 0.55, d.at.z]} s={[d.width, BACK_WALL_H - h - 0.55, WALL_T]} m={mat.wall} />
            )}
          </group>
        );
      })}

      <StaticInstances items={g.columns} material={mat.white} />
      {/* Eave beams */}
      <Box p={[hall.x, hall.height - 0.4, g.z0]} s={[hall.w, 0.5, 0.5]} m={mat.trim} />
      <Box p={[hall.x, hall.height - 0.4, g.z1]} s={[hall.w, 0.5, 0.5]} m={mat.trim} />

      <RunwayBeams f={f} />
      <Sign x={hall.x + 16} y={BACK_WALL_H - 1.6} z={g.z0 + WALL_T / 2 + 0.05} text={f.name} />
    </group>
  );
}
