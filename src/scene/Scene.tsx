/**
 * 3D view of the precast plant, styled like a strategy game: isometric orthographic camera, light
 * low-poly models, soft shadows. Reads the latest sim snapshot from the store; clicks set the selection.
 */
import { Canvas } from '@react-three/fiber';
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

function Lights() {
  const bounds = useTwinStore((s) => s.factory.layout.bounds);
  const r = Math.max(bounds.w, bounds.d) * 0.62;
  return (
    <>
      <hemisphereLight args={['#ffffff', '#dfe5ee', 1.55]} />
      <directionalLight
        position={[bounds.x - 50, 120, bounds.z + 70]}
        intensity={1.5}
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

export default function Scene() {
  const select = useTwinStore((s) => s.select);
  const bounds = useTwinStore((s) => s.factory.layout.bounds);
  return (
    <Canvas
      flat
      // PCF + radius: soft enough, and PCFSoft renders no shadows under software GL.
      shadows={{ type: THREE.PCFShadowMap }}
      dpr={[1, 2]}
      gl={{ antialias: true }}
      onPointerMissed={() => select(null)}
      // zIndex 0 makes a stacking context so station labels stay under the HUD cards.
      style={{ background: palette.ground, zIndex: 0 }}
    >
      <CameraRig />
      <Lights />
      <Ground />
      <ContactShadows
        position={[bounds.x, 0.02, bounds.z]}
        scale={[bounds.w + 40, bounds.d + 40]}
        resolution={512}
        opacity={0.22}
        blur={2.2}
        far={8}
        frames={Infinity}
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
    </Canvas>
  );
}
