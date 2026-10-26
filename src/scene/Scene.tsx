/**
 * 3D view of the precast plant, styled like a strategy game: isometric orthographic camera, light
 * low-poly models, soft shadows. Reads the latest sim snapshot from the store; clicks set the selection.
 */
import { useEffect, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { ContactShadows, PerformanceMonitor } from '@react-three/drei';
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

function Lights() {
  const bounds = useTwinStore((s) => s.factory.layout.bounds);
  const r = Math.max(bounds.w, bounds.d) * 0.62;
  return (
    <>
      {/* Softer fill and a stronger key light, so shadows and faces read. */}
      <hemisphereLight args={['#ffffff', '#cfd8e6', 1.05]} />
      <directionalLight
        position={[bounds.x - 50, 120, bounds.z + 70]}
        intensity={2.3}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.04}
        shadow-radius={3}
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
    return () => {
      window.clearTimeout(settle);
      unsub();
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

/** Pixel density: at most 1.5x (2x costs integrated GPUs half their frame rate), 1x if frames drop. */
const MAX_DPR = 1.5;

export default function Scene() {
  const select = useTwinStore((s) => s.select);
  const bounds = useTwinStore((s) => s.factory.layout.bounds);
  const [dpr, setDpr] = useState(() => Math.min(MAX_DPR, window.devicePixelRatio || 1));
  // Only judged while playing: paused, the scene renders on demand and frame rates mean nothing.
  const playing = useTwinStore((s) => s.playing);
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
      {playing && (
        <PerformanceMonitor
          onDecline={() => setDpr(1)}
          onIncline={() => setDpr(Math.min(MAX_DPR, window.devicePixelRatio || 1))}
          flipflops={3}
          onFallback={() => setDpr(1)}
        />
      )}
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
