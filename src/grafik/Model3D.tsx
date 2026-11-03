/**
 * A project's real 3D model, element by element: colours say the status on the day on screen,
 * click an element to select it. What the plant does not make (steel, walls cast in place) stands
 * in grey for context. Draws only when something changes, so a phone stays cool.
 */
import React, { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { EffectComposer, N8AO } from '@react-three/postprocessing';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import * as THREE from 'three';
import { loftGeometry } from '@/scene/loft';
import type { ProjectData } from '@/data/projectData';
import type { Element, ElementIndex } from './elements';
import SiteScene, { SKY, SkyDome } from './SiteScene';
import { quality } from './quality';

/** Colours by status, as the factory and the site read them. */
export const STATUS_COLOR = { planned: '#7b8088', mold: '#e0a526', cast: '#3f9a5e', shipped: '#3f7fd0', onSite: '#e0a526', installed: '#3f9a5e', fixed: '#1c5c38', defect: '#d3362b', selected: '#7a3cff', selectedBad: '#c2185b' };

export interface Paint {
  color: string;
  /** See-through: not there yet. */
  ghost: boolean;
  /** Filtered out. */
  hidden: boolean;
}

/** The design's z-up metres into the scene's y-up. */
const P = new THREE.Matrix4().set(1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1);
// Solid concrete, as in Buildable: what is not there yet is pale, not see-through.
const Q = quality();
/** The shading in the corners (a pass over every pixel) only on strong graphics. */
const AO = Q === 'high';
const LOW = Q === 'low';
const solidMat = LOW ? new THREE.MeshLambertMaterial({ color: '#ffffff', flatShading: true }) : new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.75, metalness: 0, flatShading: true });
const contextMat = new THREE.MeshStandardMaterial({ color: '#c3c7cc', roughness: 0.9, metalness: 0, flatShading: true, transparent: true, opacity: 0.45, depthWrite: false });
const tmp = new THREE.Color();
const WHITE = new THREE.Color('#ffffff');
/** Not there yet: the status colour, pale. */
const PALE = 0.18;

interface Built {
  geos: THREE.BufferGeometry[];
  /** Per shape: the elements drawn with it. */
  elements: Element[][];
  /** Per shape: pieces that are not ours (context). */
  context: number[][];
  mats: THREE.Matrix4[];
  centre: THREE.Vector3;
  size: number;
}

function build(data: ProjectData, idx: ElementIndex): Built {
  const [x0, y0, z0, x1, y1, z1] = data.bounds;
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const shapeOf = new Map(data.shapes.map((sh, i) => [sh.id, i]));
  const geos = data.shapes.map(loftGeometry);
  const elements: Element[][] = data.shapes.map(() => []);
  const context: number[][] = data.shapes.map(() => []);
  const byPiece = new Map(idx.list.map((e) => [e.piece, e]));
  const mats = data.pieces.map((pc, i) => {
    const sh = shapeOf.get(pc.shape)!;
    const e = byPiece.get(i);
    if (e) elements[sh]!.push(e);
    else context[sh]!.push(i);
    const R = pc.R;
    const m = new THREE.Matrix4().set(R[0]!, R[1]!, R[2]!, pc.origin[0], R[3]!, R[4]!, R[5]!, pc.origin[1], R[6]!, R[7]!, R[8]!, pc.origin[2], 0, 0, 0, 1);
    return new THREE.Matrix4().multiplyMatrices(P, m);
  });
  return { geos, elements, context, mats, centre: new THREE.Vector3(cx, (z1 - z0) * 0.2 + z0, -cy), size: Math.max(x1 - x0, y1 - y0) };
}

/** Colours must exist before the first draw, or the material is compiled without them. */
function withColors(m: THREE.InstancedMesh | null, n: number) {
  if (m && !m.instanceColor) m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
  return m;
}

function Building({ built, paint, onPick }: { built: Built; paint: (e: Element) => Paint; onPick: (id: string, add: boolean) => void }) {
  const invalidate = useThree((t) => t.invalidate);
  const gl = useThree((t) => t.gl);
  const solids = useRef<(THREE.InstancedMesh | null)[]>([]);
  const contexts = useRef<(THREE.InstancedMesh | null)[]>([]);
  const lists = useRef<{ solid: Element[]; ghost: Element[] }[]>([]);
  const standing = useRef('');
  useEffect(() => {
    built.elements.forEach((of, j) => {
      const sm = solids.current[j];
      const solid: Element[] = [];
      if (!sm) return;
      for (const e of of) {
        const p = paint(e);
        if (p.hidden) continue;
        sm.setMatrixAt(solid.length, built.mats[e.piece]!);
        tmp.set(p.color);
        if (p.ghost) tmp.lerp(WHITE, PALE);
        sm.setColorAt(solid.length, tmp);
        solid.push(e);
      }
      lists.current[j] = { solid, ghost: [] };
      sm.count = solid.length;
      sm.instanceMatrix.needsUpdate = true;
      if (sm.instanceColor) sm.instanceColor.needsUpdate = true;
    });
    // Shadows are drawn again only when what stands changes (a filter), never for a colour or the view.
    const stands = lists.current.map((r) => r?.solid.length ?? 0).join(',') + '|' + lists.current.map((r) => r?.solid[0]?.id ?? '').join(',');
    if (stands !== standing.current) {
      standing.current = stands;
      gl.shadowMap.needsUpdate = true;
    }
    invalidate();
  }, [built, paint, invalidate]);
  useEffect(() => {
    built.context.forEach((of, j) => {
      const m = contexts.current[j];
      if (!m) return;
      of.forEach((piece, k) => m.setMatrixAt(k, built.mats[piece]!));
      m.count = of.length;
      m.instanceMatrix.needsUpdate = true;
    });
    gl.shadowMap.needsUpdate = true;
    invalidate();
  }, [built, invalidate]);
  const click = (j: number, ghost: boolean) => (ev: ThreeEvent<MouseEvent>) => {
    if (ev.delta > 6 || ev.instanceId === undefined) return;
    // The nearest thing under the pointer wins, solid before see-through right behind it.
    const first = ev.intersections.find((h) => h.object.userData.pick) ?? ev.intersections[0];
    if (first && first.object !== ev.object) return;
    ev.stopPropagation();
    const row = lists.current[j];
    const e = (ghost ? row?.ghost : row?.solid)?.[ev.instanceId];
    if (e) onPick(e.id, ev.nativeEvent.shiftKey || ev.nativeEvent.ctrlKey || ev.nativeEvent.metaKey);
  };
  return (
    <group>
      {built.geos.map((g, j) => (
        <group key={j}>
          {built.elements[j]!.length > 0 && (
            <>
              <instancedMesh ref={(m) => void (solids.current[j] = withColors(m, built.elements[j]!.length))} args={[g, solidMat, built.elements[j]!.length]} frustumCulled={false} castShadow receiveShadow onClick={click(j, false)} userData={{ pick: true }} />
            </>
          )}
          {built.context[j]!.length > 0 && <instancedMesh ref={(m) => void (contexts.current[j] = m)} args={[g, contextMat, built.context[j]!.length]} frustumCulled={false} castShadow receiveShadow raycast={() => null} renderOrder={1} />}
        </group>
      ))}
    </group>
  );
}

/** Where the sun is, from the building's centre (late morning, from the south-west). */
const SUN = new THREE.Vector3(-0.45, 0.75, 0.48).normalize();

/** The sun: one light whose shadow covers the whole site, sharp enough to read each member. */
function Sun({ built }: { built: Built }) {
  const light = useRef<THREE.DirectionalLight>(null);
  const { scene, gl } = useThree();
  useLayoutEffect(() => {
    const l = light.current;
    if (!l) return;
    const r = built.size * 0.72;
    l.position.copy(built.centre).addScaledVector(SUN, built.size * 1.5);
    l.target.position.copy(built.centre);
    scene.add(l.target);
    const c = l.shadow.camera;
    c.left = -r;
    c.right = r;
    c.top = r;
    c.bottom = -r;
    c.near = 1;
    c.far = built.size * 3.5;
    c.updateProjectionMatrix();
    l.shadow.mapSize.set(LOW ? 1024 : 2048, LOW ? 1024 : 2048);
    l.shadow.bias = -0.0004;
    l.shadow.normalBias = 0.04;
    l.shadow.radius = 3;
    gl.shadowMap.autoUpdate = false;
    gl.shadowMap.needsUpdate = true;
    return () => void scene.remove(l.target);
  }, [built, scene, gl]);
  return <directionalLight ref={light} castShadow intensity={2.4} color="#fff1dc" />;
}

interface Fly {
  seq: number;
  to: 'selection' | 'home';
}

function Camera({ built, fly, focus, resetKey }: { built: Built; fly: Fly; focus: () => THREE.Vector3[]; resetKey: string }) {
  const { camera, invalidate } = useThree();
  const controls = useRef<OrbitControlsImpl>(null);
  const motion = useRef<{ t0: number; fromT: THREE.Vector3; fromP: THREE.Vector3; toT: THREE.Vector3; toP: THREE.Vector3 } | null>(null);
  const homePose = useMemo(() => {
    // A narrow screen stands further back, so the whole building is in frame.
    const s = built.size * Math.max(1, 1.5 / Math.max(0.3, (camera as THREE.PerspectiveCamera).aspect));
    return { target: built.centre.clone(), pos: built.centre.clone().add(new THREE.Vector3(-s * 0.52, s * 0.3, s * 0.72)) };
  }, [built, (camera as THREE.PerspectiveCamera).aspect > 1]);
  useEffect(() => {
    camera.position.copy(homePose.pos);
    (camera as THREE.PerspectiveCamera).near = Math.max(0.3, built.size / 500);
    (camera as THREE.PerspectiveCamera).far = built.size * 10;
    (camera as THREE.PerspectiveCamera).updateProjectionMatrix();
    controls.current?.target.copy(homePose.target);
    controls.current?.update();
    motion.current = null;
    invalidate();
    // Only when the project changes: a new building, a new start.
  }, [resetKey, homePose]);
  const startFly = (toT: THREE.Vector3, toP: THREE.Vector3) => {
    if (!controls.current) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      controls.current.target.copy(toT);
      camera.position.copy(toP);
      controls.current.update();
      invalidate();
      return;
    }
    motion.current = { t0: performance.now(), fromT: controls.current.target.clone(), fromP: camera.position.clone(), toT, toP };
    invalidate();
  };
  const seen = useRef(fly.seq);
  useEffect(() => {
    if (fly.seq === seen.current) return;
    seen.current = fly.seq;
    if (fly.to === 'home') return startFly(homePose.target.clone(), homePose.pos.clone());
    const pts = focus();
    if (!pts.length || !controls.current) return;
    const c = pts.reduce((a, p) => a.add(p), new THREE.Vector3()).divideScalar(pts.length);
    const r = pts.reduce((m, p) => Math.max(m, p.distanceTo(c)), 0);
    const dir = camera.position.clone().sub(controls.current.target).normalize();
    startFly(c, c.clone().add(dir.multiplyScalar(Math.max(28, r * 2.6))));
  }, [fly.seq]);
  useFrame(() => {
    const m = motion.current;
    if (!m || !controls.current) return;
    const k = Math.min(1, (performance.now() - m.t0) / 500);
    const e = k * k * (3 - 2 * k);
    controls.current.target.lerpVectors(m.fromT, m.toT, e);
    camera.position.lerpVectors(m.fromP, m.toP, e);
    controls.current.update();
    if (k < 1) invalidate();
    else motion.current = null;
  });
  return <OrbitControls ref={controls} makeDefault enableDamping={false} maxPolarAngle={Math.PI * 0.495} minDistance={3} maxDistance={built.size * 4} onStart={() => (motion.current = null)} />;
}

/** Keeps the camera at hand: a click that just misses a thin element still picks the nearest one. */
function Eye({ to }: { to: React.MutableRefObject<{ camera: THREE.Camera; size: { width: number; height: number } } | null> }) {
  const { camera, size } = useThree();
  to.current = { camera, size };
  return null;
}

export default function Model3D({ data, idx, paint, onPick, onMiss, fly, selected }: { data: ProjectData; idx: ElementIndex; paint: (e: Element) => Paint; onPick: (id: string, add: boolean) => void; onMiss: () => void; fly: Fly; selected: ReadonlySet<string> }) {
  const built = useMemo(() => build(data, idx), [data, idx]);
  // Strong graphics get the shading in the corners too; it stays on, so nothing pops when the view stops.
  const rich = AO;
  const live = useRef(selected);
  live.current = selected;
  const eye = useRef<{ camera: THREE.Camera; size: { width: number; height: number } } | null>(null);
  const v = useMemo(() => new THREE.Vector3(), []);
  const nearest = (e: MouseEvent): string | null => {
    const c = eye.current;
    const el = e.target as HTMLElement | null;
    if (!c || !el?.getBoundingClientRect) return null;
    const r = el.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    const reach = window.matchMedia('(pointer: coarse)').matches ? 28 : 12;
    let best: string | null = null;
    let d = reach * reach;
    for (const pc of idx.list) {
      if (paint(pc).hidden) continue;
      const m = data.pieces[pc.piece]!.centre;
      v.set(m[0], m[2], -m[1]).project(c.camera);
      if (v.z > 1) continue;
      const dx = ((v.x + 1) / 2) * c.size.width - x;
      const dy = ((1 - v.y) / 2) * c.size.height - y;
      const q = dx * dx + dy * dy;
      if (q < d) {
        d = q;
        best = pc.id;
      }
    }
    return best;
  };
  const focus = () => [...live.current].flatMap((id) => {
    const e = idx.byId.get(id);
    if (!e) return [];
    const c = data.pieces[e.piece]!.centre;
    return [new THREE.Vector3(c[0], c[2], -c[1])];
  });
  return (
    <Canvas shadows={Q === 'high' ? 'percentage' : 'basic'} frameloop="demand" dpr={Q === 'high' ? [1, 1.5] : 1} gl={{ antialias: !rich, powerPreference: 'high-performance' }} camera={{ fov: 38, near: 1, far: 4000, position: [100, 100, 100] }} onPointerMissed={(e) => {
        if (e.type !== 'click') return;
        const near = nearest(e as MouseEvent);
        if (near) onPick(near, (e as MouseEvent).shiftKey || (e as MouseEvent).ctrlKey || (e as MouseEvent).metaKey);
        else onMiss();
      }}>
      <Eye to={eye} />
      <color attach="background" args={[SKY]} />
      <fog attach="fog" args={[SKY, built.size * 1.8, built.size * 5]} />
      <SkyDome at={built.centre} r={built.size * 7} />
      <hemisphereLight args={['#dceaf7', '#7d8a5e', 0.85]} />
      <Sun built={built} />
      <directionalLight position={[180, 90, -140]} intensity={0.35} color="#cfe0ff" />
      <SiteScene x0={data.bounds[0]} x1={data.bounds[3]} z0={-data.bounds[4]} z1={-data.bounds[1]} height={data.bounds[5]} />
      <Building built={built} paint={paint} onPick={onPick} />
      <Camera built={built} fly={fly} focus={focus} resetKey={data.slug} />
      {rich && (
        <EffectComposer multisampling={2} enableNormalPass={false}>
          <N8AO aoRadius={2.5} distanceFalloff={0.6} intensity={2.2} quality="performance" halfRes />
        </EffectComposer>
      )}
    </Canvas>
  );
}
