/**
 * Isometric orthographic camera with map-style controls:
 * left-drag pans on the ground, right-drag rotates (limited), wheel zooms toward the cursor.
 * The target is kept inside the site bounds. Double-clicking an object eases the view onto it
 * (see `cameraFocus`).
 */
import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { MapControls, OrthographicCamera } from '@react-three/drei';
import * as THREE from 'three';
import type { MapControls as MapControlsImpl } from 'three-stdlib';
import { useTwinStore } from '@/store/useTwinStore';
import { clamp } from './util';
import { cameraFocus } from './registry';

const AZIMUTH = THREE.MathUtils.degToRad(32); // looking from the south-south-east
const ELEVATION = THREE.MathUtils.degToRad(36);
const DIST = 260;

export default function CameraRig() {
  const factory = useTwinStore((s) => s.factory);
  const size = useThree((s) => s.size);
  const camera = useThree((s) => s.camera) as THREE.OrthographicCamera;
  const controls = useRef<MapControlsImpl>(null);
  const { bounds } = factory.layout;

  // Frame the busy part of the site (hall, yard, batching plant, loading bay): project its box onto
  // the screen axes to get the centre and the zoom that fits it between the HUD cards.
  const fit = useMemo(() => {
    const { hall, yard, truckBay } = factory.layout;
    const bp = factory.batchingPlant.footprint;
    const rects = [hall, yard, bp, { x: truckBay.x, z: truckBay.z, w: 16, d: 8 }];
    const x0 = Math.min(...rects.map((r) => r.x - r.w / 2));
    const x1 = Math.max(...rects.map((r) => r.x + r.w / 2));
    const z0 = Math.min(...rects.map((r) => r.z - r.d / 2));
    const z1 = Math.max(...rects.map((r) => r.z + r.d / 2));
    const sa = Math.sin(AZIMUTH);
    const ca = Math.cos(AZIMUTH);
    const se = Math.sin(ELEVATION);
    const ce = Math.cos(ELEVATION);
    const rs: number[] = [];
    const us: number[] = [];
    for (const x of [x0, x1])
      for (const z of [z0, z1])
        for (const y of [0, 10]) {
          rs.push(x * ca - z * sa);
          us.push(-se * (x * sa + z * ca) + ce * y);
        }
    const cr = (Math.min(...rs) + Math.max(...rs)) / 2;
    const cu = (Math.min(...us) + Math.max(...us)) / 2;
    // Ground point whose projection is (cr, cu).
    const k = -cu / se;
    const target = new THREE.Vector3(cr * ca + k * sa, 0, -cr * sa + k * ca);
    return { target, w: Math.max(...rs) - Math.min(...rs), h: Math.max(...us) - Math.min(...us) };
  }, [factory]);
  const home = fit.target;
  const offset = useMemo(
    () =>
      new THREE.Vector3(
        Math.cos(ELEVATION) * Math.sin(AZIMUTH),
        Math.sin(ELEVATION),
        Math.cos(ELEVATION) * Math.cos(AZIMUTH),
      ).multiplyScalar(DIST),
    [],
  );

  const fitted = useRef(false);
  useEffect(() => {
    if (fitted.current || !size.width || !camera.isOrthographicCamera) return;
    fitted.current = true;
    // Leave room for the HUD: KPI row on top, journey / lists at the bottom.
    camera.zoom = clamp(Math.min((size.width * 0.94) / fit.w, (size.height * 0.66) / fit.h), 2, 40);
    camera.updateProjectionMatrix();
  }, [size, fit, camera]);

  const halfW = bounds.w / 2 + 10;
  const halfD = bounds.d / 2 + 10;

  const clampTarget = () => {
    const c = controls.current;
    if (!c) return;
    const t = c.target;
    const cx = clamp(t.x, bounds.x - halfW, bounds.x + halfW);
    const cz = clamp(t.z, bounds.z - halfD, bounds.z + halfD);
    const dx = cx - t.x;
    const dz = cz - t.z;
    if (dx || dz || t.y !== 0) {
      t.set(cx, 0, cz);
      camera.position.x += dx;
      camera.position.z += dz;
    }
  };

  useFrame((_, dt) => {
    const c = controls.current;
    if (!c || !cameraFocus.pending) return;
    const k = 1 - Math.exp(-5 * dt);
    const dx = (cameraFocus.x - c.target.x) * k;
    const dz = (cameraFocus.z - c.target.z) * k;
    c.target.x += dx;
    c.target.z += dz;
    camera.position.x += dx;
    camera.position.z += dz;
    if (Math.hypot(cameraFocus.x - c.target.x, cameraFocus.z - c.target.z) < 0.05) cameraFocus.pending = false;
    c.update();
  });

  return (
    <>
      <OrthographicCamera
        makeDefault
        position={[home.x + offset.x, home.y + offset.y, home.z + offset.z]}
        zoom={7}
        near={-400}
        far={2000}
      />
      <MapControls
        ref={controls}
        makeDefault
        target={home}
        enableDamping
        dampingFactor={0.12}
        minZoom={2.5}
        maxZoom={45}
        minPolarAngle={THREE.MathUtils.degToRad(22)}
        maxPolarAngle={THREE.MathUtils.degToRad(70)}
        zoomToCursor
        onChange={clampTarget}
      />
    </>
  );
}
