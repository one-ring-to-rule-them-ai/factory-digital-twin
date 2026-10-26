/**
 * 3D view of the precast plant, styled like a strategy game: isometric orthographic camera, light
 * low-poly models, soft shadows. Reads the latest sim snapshot from the store; clicks set the selection.
 */
import { useEffect, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { ContactShadows } from '@react-three/drei';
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
import ProgressRings from './ProgressRings';
import Cranes from './Cranes';
import Trucks from './Trucks';
import Workers from './Workers';
import SelectionMarkers from './SelectionMarkers';
import DevHooks from './DevHooks';
import { sceneHooks } from './registry';
import { QUALITY_LEVELS, dprFor, effectiveLevel, patchShadowFilter, shadowsFor, useQuality } from './quality';

patchShadowFilter();

function Lights() {
  const bounds = useTwinStore((s) => s.factory.layout.bounds);
  const r = Math.max(bounds.w, bounds.d) * 0.62;
  // Toggling castShadow changes the lights hash, so three recompiles the materials with or without shadows.
  const shadows = useQuality((s) => shadowsFor(effectiveLevel(s)));
  return (
    <>
      {/* Softer fill and a stronger key light, so shadows and faces read. */}
      <hemisphereLight args={['#ffffff', '#cfd8e6', 1.05]} />
      <directionalLight
        position={[bounds.x - 50, 120, bounds.z + 70]}
        intensity={2.3}
        castShadow={shadows}
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.04}
        shadow-camera-left={-r}
        shadow-camera-right={r}
        shadow-camera-top={r}
        shadow-camera-bottom={-r}
        shadow-camera-near={1}
        shadow-camera-far={400}
      />
    </>
  );
}

/** Shadows of moving things refresh this often (seconds); the shadow map is not redrawn every frame. */
const SHADOW_EVERY = 0.1;
/** How long the scene keeps animating after a pause before it renders on demand only, ms. */
const SETTLE_MS = 2000;

/**
 * Render loop control: every frame while the sim plays, only on demand while paused (camera moves,
 * hover, selection) so a demo left paused does not keep the GPU busy. Shadows refresh ~10 times a second.
 */
function FrameLoop() {
  const setFrameloop = useThree((s) => s.setFrameloop);
  const invalidate = useThree((s) => s.invalidate);
  const gl = useThree((s) => s.gl);
  useEffect(() => {
    sceneHooks.invalidate = invalidate;
    gl.shadowMap.autoUpdate = false;
    gl.shadowMap.needsUpdate = true;
    // After pausing, keep rendering a moment so moving things finish gliding to where the sim put them.
    let settle = 0;
    const apply = (playing: boolean) => {
      window.clearTimeout(settle);
      if (playing) setFrameloop('always');
      else settle = window.setTimeout(() => setFrameloop('demand'), SETTLE_MS);
    };
    apply(useTwinStore.getState().playing);
    const unsub = useTwinStore.subscribe((s, prev) => {
      if (s.playing !== prev.playing) apply(s.playing);
      gl.shadowMap.needsUpdate = true;
      invalidate();
    });
    // A graphics change (pixel ratio, shadows on/off) must show even while paused.
    const unsubQuality = useQuality.subscribe(() => {
      gl.shadowMap.needsUpdate = true;
      invalidate();
    });
    return () => {
      window.clearTimeout(settle);
      unsub();
      unsubQuality();
      sceneHooks.invalidate = () => {};
    };
  }, [setFrameloop, invalidate, gl]);
  const acc = useRef(0);
  useFrame((_, dt) => {
    acc.current += dt;
    if (acc.current >= SHADOW_EVERY) {
      acc.current = 0;
      gl.shadowMap.needsUpdate = true;
    }
  });
  return null;
}

/** Pointer travel (px) above which a press counts as a camera drag, not a click. */
const CLICK_PX = 5;
const press = { x: 0, y: 0 };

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

export default function Scene() {
  const select = useTwinStore((s) => s.select);
  const bounds = useTwinStore((s) => s.factory.layout.bounds);
  const level = useQuality(effectiveLevel);
  const { w, h } = useWindowSize();
  const dpr = dprFor(level, w, h);
  return (
    <Canvas
      flat
      // PCF + radius: soft enough, and PCFSoft renders no shadows under software GL.
      shadows={{ type: THREE.PCFShadowMap }}
      dpr={dpr}
      gl={{ antialias: true }}
      onPointerDown={(e) => {
        press.x = e.clientX;
        press.y = e.clientY;
      }}
      onPointerMissed={(e) => {
        // Only a plain left click on empty ground clears the selection; rotating (right drag) or
        // panning (left drag) keeps it.
        if (e.button !== 0 || e.type === 'contextmenu') return;
        if (Math.hypot(e.clientX - press.x, e.clientY - press.y) > CLICK_PX) return;
        select(null);
      }}
      // zIndex 0 makes a stacking context so station labels stay under the HUD cards.
      style={{ background: palette.ground, zIndex: 0 }}
    >
      <AutoQuality />
      <CameraRig />
      <Lights />
      <Ground />
      <ContactShadows
        position={[bounds.x, 0.02, bounds.z]}
        scale={[bounds.w + 40, bounds.d + 40]}
        resolution={512}
        opacity={0.38}
        blur={2}
        far={8}
        // The ground is static: render the contact shadows once, not six extra passes every frame.
        frames={1}
      />
      <Hall />
      <Yard />
      <Trees />
      <BatchingPlant />
      <StationProps />
      <StationOverlays />
      <Molds />
      <Pieces />
      <Cranes />
      <Trucks />
      <Workers />
      <ProgressRings />
      <SelectionMarkers />
      <DevHooks />
      <FrameLoop />
    </Canvas>
  );
}
