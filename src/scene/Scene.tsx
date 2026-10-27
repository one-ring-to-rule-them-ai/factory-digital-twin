/**
 * 3D view of the precast plant, styled like a strategy game: isometric orthographic camera,
 * flat-shaded low-poly models with cheap Lambert lighting, no real-time shadows (contact shadows are
 * baked into the floor once; moving things carry blob shadows). Reads the latest sim snapshot from
 * the store; clicks set the selection.
 */
import { useEffect, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useTwinStore } from '@/store/useTwinStore';
import { palette } from '@/lib/theme';
import CameraRig from './CameraRig';
import Ground from './Ground';
import Hall from './Hall';
import Yard from './Yard';
import Trees from './Trees';
import BatchingPlant from './BatchingPlant';
import StationProps from './StationProps';
import StationOverlays from './StationOverlays';
import Molds from './Molds';
import Pieces from './Pieces';
import PieceLabels from './PieceLabels';
import ProgressRings from './ProgressRings';
import Cranes from './Cranes';
import Trucks from './Trucks';
import Workers from './Workers';
import SelectionMarkers from './SelectionMarkers';
import DevHooks from './DevHooks';
import SiteScene from './site/SiteScene';
import { eachDisplayed, sceneHooks } from './registry';
import type { Selection } from '@/types/factory';
import { QUALITY_LEVELS, dprFor, effectiveLevel, useQuality } from './quality';

function Lights() {
  const bounds = useTwinStore((s) => s.factory.layout.bounds);
  // Warm sky, concrete-coloured bounce, and a sun from the south-west so the faces of each box read
  // as three clear tones (top, lit side, shade side).
  return (
    <>
      <hemisphereLight args={['#fffaf2', '#b9b1a5', 1.9]} />
      <directionalLight position={[bounds.x - 60, 110, bounds.z + 80]} intensity={2.1} color="#fff6ea" />
    </>
  );
}

/** How long the scene keeps animating after a pause before it renders on demand only, ms. */
const SETTLE_MS = 2000;

/**
 * Render loop control: every frame while the sim plays, only on demand while paused (camera moves,
 * hover, selection) so a demo left paused does not keep the GPU busy.
 */
function FrameLoop() {
  const setFrameloop = useThree((s) => s.setFrameloop);
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    sceneHooks.invalidate = invalidate;
    // After pausing, keep rendering a moment so moving things finish gliding to where the sim put them.
    let settle = 0;
    // While the map covers the scene it does not render at all.
    const apply = (playing: boolean, mapOpen: boolean) => {
      window.clearTimeout(settle);
      if (mapOpen) setFrameloop('never');
      else if (playing) setFrameloop('always');
      else settle = window.setTimeout(() => setFrameloop('demand'), SETTLE_MS);
    };
    const covered = (s: { mapOpen: boolean; planOpen: boolean }) => s.mapOpen || s.planOpen;
    apply(useTwinStore.getState().playing, covered(useTwinStore.getState()));
    const unsub = useTwinStore.subscribe((s, prev) => {
      if (s.playing !== prev.playing || covered(s) !== covered(prev)) apply(s.playing, covered(s));
      invalidate();
    });
    // A graphics change (pixel ratio) must show even while paused.
    const unsubQuality = useQuality.subscribe(() => invalidate());
    return () => {
      window.clearTimeout(settle);
      unsub();
      unsubQuality();
      sceneHooks.invalidate = () => {};
    };
  }, [setFrameloop, invalidate]);
  return null;
}

/** Pointer travel (px) above which a press counts as a camera drag, not a click (a finger wobbles more). */
const CLICK_PX = 5;
const TAP_PX = 12;
/** A tap that hits nothing selects the nearest crane, truck, mold or piece within this radius (px). */
const TAP_REACH_PX = 28;
const press = { x: 0, y: 0, touch: false };

/**
 * Generous hit areas for fingers: registers `sceneHooks.pickNear`, which finds the selectable thing
 * drawn nearest a screen point (plant only; the site's pieces are big enough to hit).
 */
function TapAssist() {
  const camera = useThree((s) => s.camera);
  const gl = useThree((s) => s.gl);
  useEffect(() => {
    const v = new THREE.Vector3();
    sceneHooks.pickNear = (cx, cy, radius) => {
      if (useTwinStore.getState().place !== 'factory') return null;
      const r = gl.domElement.getBoundingClientRect();
      let best: Selection | null = null;
      let bestD = radius;
      eachDisplayed((kind, id, d) => {
        if (!d.visible) return;
        v.set(d.pinX ?? d.x, (d.y + d.top) / 2, d.pinZ ?? d.z).project(camera);
        const sx = r.left + ((v.x + 1) / 2) * r.width;
        const sy = r.top + ((1 - v.y) / 2) * r.height;
        const dist = Math.hypot(sx - cx, sy - cy);
        if (dist < bestD) {
          bestD = dist;
          best = { kind, id } as Selection;
        }
      });
      return best;
    };
    return () => {
      sceneHooks.pickNear = () => null;
    };
  }, [camera, gl]);
  return null;
}

/** Window size in CSS pixels (the canvas fills the window). */
function useWindowSize() {
  const [size, setSize] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }));
  useEffect(() => {
    const on = () => setSize({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return size;
}

/** Auto quality: judged over windows of this many seconds of continuous rendering. */
const AUTO_WINDOW_S = 2;
/** Below this frame rate Auto steps down a level. */
const AUTO_SLOW_FPS = 48;
/** At or above this rate for AUTO_UP_S seconds Auto tries one level up (at most AUTO_MAX_UPS times). */
const AUTO_FAST_FPS = 57;
const AUTO_UP_S = 12;
const AUTO_MAX_UPS = 2;

/**
 * Auto graphics: while the scene renders every frame (sim playing), step the quality down when the
 * frame rate stays low, and back up (a couple of times at most, so it does not flap) when it is smooth.
 */
function AutoQuality() {
  const st = useRef({ frames: 0, time: 0, fastTime: 0, skip: 1, ups: 0 });
  useFrame((state, dt) => {
    const q = useQuality.getState();
    const s = st.current;
    if (q.mode !== 'auto' || state.frameloop !== 'always' || document.hidden || dt > 0.25) {
      s.frames = 0;
      s.time = 0;
      return;
    }
    s.frames++;
    s.time += dt;
    if (s.time < AUTO_WINDOW_S) return;
    const fps = s.frames / s.time;
    s.frames = 0;
    s.time = 0;
    // The first window after a change includes shader compiles and resizes; ignore it.
    if (s.skip > 0) {
      s.skip--;
      return;
    }
    const i = QUALITY_LEVELS.indexOf(q.autoLevel);
    if (fps < AUTO_SLOW_FPS && i < QUALITY_LEVELS.length - 1) {
      q.setAutoLevel(QUALITY_LEVELS[i + 1]!);
      s.skip = 1;
      s.fastTime = 0;
      return;
    }
    s.fastTime = fps >= AUTO_FAST_FPS ? s.fastTime + AUTO_WINDOW_S : 0;
    if (s.fastTime >= AUTO_UP_S && i > 0 && s.ups < AUTO_MAX_UPS) {
      s.ups++;
      q.setAutoLevel(QUALITY_LEVELS[i - 1]!);
      s.skip = 1;
      s.fastTime = 0;
    }
  });
  return null;
}

/** The plant: hall, yard, stations, molds, pieces, cranes, trucks and crews. */
function FactoryScene() {
  return (
    <>
      <CameraRig key="factory" />
      <Ground />
      {/* Static models: their contact shadows are baked into the floor (see bakedShadows.ts). */}
      <group userData={{ bake: true }}>
        <Hall />
        <Yard />
        <Trees />
        <BatchingPlant />
        <StationProps />
      </group>
      <StationOverlays />
      <Molds />
      <Pieces />
      <PieceLabels />
      <Cranes />
      <Trucks />
      <Workers />
      <ProgressRings />
      <SelectionMarkers />
    </>
  );
}

export default function Scene() {
  const select = useTwinStore((s) => s.select);
  const place = useTwinStore((s) => s.place);
  const level = useQuality(effectiveLevel);
  const { w, h } = useWindowSize();
  const dpr = dprFor(level, w, h);
  return (
    <Canvas
      flat
      dpr={dpr}
      gl={{ antialias: true }}
      onPointerDown={(e) => {
        press.x = e.clientX;
        press.y = e.clientY;
        press.touch = e.pointerType === 'touch' || e.pointerType === 'pen';
      }}
      onPointerMissed={(e) => {
        // Only a plain left click on empty ground clears the selection; rotating (right drag) or
        // panning (left drag) keeps it.
        if (e.button !== 0 || e.type === 'contextmenu') return;
        if (Math.hypot(e.clientX - press.x, e.clientY - press.y) > (press.touch ? TAP_PX : CLICK_PX)) return;
        // A finger that just misses a crane or truck still selects it.
        const near = press.touch ? sceneHooks.pickNear(e.clientX, e.clientY, TAP_REACH_PX) : null;
        select(near);
      }}
      // zIndex 0 makes a stacking context so station labels stay under the HUD cards.
      style={{ background: palette.ground, zIndex: 0 }}
    >
      <AutoQuality />
      <TapAssist />
      <Lights />
      {place === 'factory' ? <FactoryScene /> : <SiteScene key={place} siteId={place} />}
      <DevHooks />
      <FrameLoop />
    </Canvas>
  );
}
