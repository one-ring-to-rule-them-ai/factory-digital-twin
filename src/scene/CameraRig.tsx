/**
 * Isometric orthographic camera with map-style controls:
 * left-drag pans on the ground, right-drag rotates (limited), wheel zooms toward the cursor.
 *
 * The home view frames the production hall inside the part of the screen the HUD panels leave free
 * (see viewport.ts). Until the user moves the camera, the view refits when the window or the panels
 * change; after that it only pans so the middle of the view stays visible. Home / the reset button
 * go back to the home view. Selecting something off-screen (or under a panel) pans to it.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { MapControls, OrthographicCamera } from '@react-three/drei';
import * as THREE from 'three';
import type { MapControls as MapControlsImpl } from 'three-stdlib';
import { useTwinStore } from '@/store/useTwinStore';
import type { FactoryDef } from '@/types/factory';
import { clamp } from './util';
import { cameraFocus, cameraRequest, cameraState } from './registry';
import { anchorOf } from './anchors';
import { freeRect, sameRect, type FreeRect } from './viewport';

const AZIMUTH = THREE.MathUtils.degToRad(32); // looking from the south-south-east
const ELEVATION = THREE.MathUtils.degToRad(36);
const DIST = 260;
const MIN_ZOOM = 2.5;
const MAX_ZOOM = 45;

const sa = Math.sin(AZIMUTH);
const ca = Math.cos(AZIMUTH);
const se = Math.sin(ELEVATION);
const ce = Math.cos(ELEVATION);
/** Home view direction from the target to the camera. */
const HOME_OFFSET = new THREE.Vector3(ce * sa, se, ce * ca).multiplyScalar(DIST);

/** Screen coordinates (right, up) of a world point in the home orientation, in metres. */
const proj = (x: number, y: number, z: number) => ({ r: x * ca - z * sa, u: -se * (x * sa + z * ca) + ce * y });
/** Ground point whose home projection is (r, u). */
const groundAt = (r: number, u: number) => {
  const k = -u / se;
  return new THREE.Vector3(r * ca + k * sa, 0, -r * sa + k * ca);
};

/** The busy part of the hall: every station inside it, with a small margin. */
function homeBox(f: FactoryDef) {
  const { hall } = f.layout;
  const inHall = f.stations.filter(
    (s) => Math.abs(s.footprint.x - hall.x) < hall.w / 2 && Math.abs(s.footprint.z - hall.z) < hall.d / 2,
  );
  const fps = inHall.length ? inHall.map((s) => s.footprint) : [hall];
  const m = 2;
  return {
    x0: Math.min(...fps.map((r) => r.x - r.w / 2)) - m,
    x1: Math.max(...fps.map((r) => r.x + r.w / 2)) + m,
    z0: Math.min(...fps.map((r) => r.z - r.d / 2)) - m,
    z1: Math.max(...fps.map((r) => r.z + r.d / 2)) + m,
  };
}

interface View {
  target: THREE.Vector3;
  zoom: number;
}

/** What a place frames at home: the ground box, the site bounds (pan limits) and the height to keep in view. */
export interface HomeView {
  box: ReturnType<typeof homeBox>;
  bounds: FactoryDef['layout']['bounds'];
  height: number;
}

/** Target and zoom that put `box` in the middle of the free rect, in the home orientation. */
function frame(box: ReturnType<typeof homeBox>, free: FreeRect, w: number, h: number, height = 6): View {
  const rs: number[] = [];
  const us: number[] = [];
  for (const x of [box.x0, box.x1])
    for (const z of [box.z0, box.z1])
      for (const y of [0, height]) {
        const p = proj(x, y, z);
        rs.push(p.r);
        us.push(p.u);
      }
  const bw = Math.max(...rs) - Math.min(...rs);
  const bh = Math.max(...us) - Math.min(...us);
  const zoom = clamp(Math.min((free.right - free.left) / bw, (free.bottom - free.top) / bh), MIN_ZOOM, MAX_ZOOM);
  const cr = (Math.min(...rs) + Math.max(...rs)) / 2;
  const cu = (Math.min(...us) + Math.max(...us)) / 2;
  const fx = (free.left + free.right) / 2;
  const fy = (free.top + free.bottom) / 2;
  return { target: groundAt(cr - (fx - w / 2) / zoom, cu + (fy - h / 2) / zoom), zoom };
}

const right = new THREE.Vector3();
const up = new THREE.Vector3();
const tmp = new THREE.Vector3();

/** Ground vector that moves the camera by `a` along its right axis and `b` along its up axis. */
function groundShift(camera: THREE.Camera, a: number, b: number): THREE.Vector3 {
  right.set(1, 0, 0).applyQuaternion(camera.quaternion);
  up.set(0, 1, 0).applyQuaternion(camera.quaternion);
  const det = right.x * up.z - right.z * up.x;
  if (Math.abs(det) < 1e-6) return new THREE.Vector3();
  return new THREE.Vector3((a * up.z - b * right.z) / det, 0, (right.x * b - up.x * a) / det);
}

export default function CameraRig({ view }: { view?: HomeView }) {
  // A new place starts at its home view.
  useState(() => {
    cameraState.userMoved = false;
    return 0;
  });
  const factory = useTwinStore((s) => s.factory);
  const size = useThree((s) => s.size);
  const gl = useThree((s) => s.gl);
  const invalidate = useThree((s) => s.invalidate);
  const camera = useThree((s) => s.camera) as THREE.OrthographicCamera;
  const controls = useRef<MapControlsImpl>(null);
  const bounds = view?.bounds ?? factory.layout.bounds;
  const height = view?.height ?? 6;
  const box = useMemo(() => view?.box ?? homeBox(factory), [factory, view]);
  const initial = useMemo(() => frame(box, { left: 0, top: 0, right: 1, bottom: 1 }, 1, 1, height).target, [box, height]);

  /** Where the camera eases to; null when the user is in control. */
  const goal = useRef<{ target: THREE.Vector3; pos: THREE.Vector3; zoom: number } | null>(null);
  const lastFree = useRef<FreeRect | null>(null);
  const sinceCheck = useRef(0);
  const focusSel = useRef(false);

  const free = () => freeRect(gl.domElement, size.width, size.height);

  const goHome = (instant: boolean) => {
    const c = controls.current;
    const fr = free();
    lastFree.current = fr;
    const v = frame(box, fr, size.width, size.height, height);
    const pos = v.target.clone().add(HOME_OFFSET);
    if (instant || !c) {
      camera.position.copy(pos);
      camera.zoom = v.zoom;
      camera.updateProjectionMatrix();
      c?.target.copy(v.target);
      c?.update();
      goal.current = null;
    } else goal.current = { target: v.target, pos, zoom: v.zoom };
    invalidate();
  };

  /** Ease the view so world point p sits in the middle of the free rect. */
  const focusOn = (p: THREE.Vector3, fr = free()) => {
    const c = controls.current;
    if (!c) return;
    tmp.copy(p).project(camera);
    const sx = ((tmp.x + 1) / 2) * size.width;
    const sy = ((1 - tmp.y) / 2) * size.height;
    const fx = (fr.left + fr.right) / 2;
    const fy = (fr.top + fr.bottom) / 2;
    const g = groundShift(camera, -(fx - sx) / camera.zoom, (fy - sy) / camera.zoom);
    cameraState.userMoved = true;
    goal.current = { target: c.target.clone().add(g), pos: camera.position.clone().add(g), zoom: goal.current?.zoom ?? camera.zoom };
    invalidate();
  };

  // First fit, and refits while the user has not moved the camera (window resized).
  useEffect(() => {
    if (!size.width || !camera.isOrthographicCamera) return;
    if (!cameraState.userMoved) goHome(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size.width, size.height, camera, box]);

  // Home key resets the view.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.key === 'Home') {
        cameraRequest.home = true;
        invalidate();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [invalidate]);

  // Selecting something that is off-screen or under a panel pans to it.
  useEffect(
    () =>
      useTwinStore.subscribe((s, prev) => {
        if (s.selection && (s.selection.kind !== prev.selection?.kind || s.selection.id !== prev.selection?.id)) {
          focusSel.current = true;
          invalidate();
        }
      }),
    [invalidate],
  );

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
    if (!c) return;

    if (cameraRequest.home) {
      cameraRequest.home = false;
      cameraState.userMoved = false;
      goHome(false);
    }
    if (cameraRequest.zoom !== 1) {
      const z = clamp((goal.current?.zoom ?? camera.zoom) * cameraRequest.zoom, MIN_ZOOM, MAX_ZOOM);
      cameraRequest.zoom = 1;
      goal.current = { target: (goal.current?.target ?? c.target).clone(), pos: (goal.current?.pos ?? camera.position).clone(), zoom: z };
    }

    // Panels opened, closed or resized: refit, or keep the middle of the view in the free area.
    sinceCheck.current += dt;
    if (sinceCheck.current > 0.3) {
      sinceCheck.current = 0;
      const fr = free();
      if (!sameRect(lastFree.current, fr)) {
        const old = lastFree.current;
        lastFree.current = fr;
        if (!cameraState.userMoved) goHome(false);
        else if (old) {
          // World point under the old free centre goes to the new free centre.
          const ox = (old.left + old.right) / 2;
          const oy = (old.top + old.bottom) / 2;
          const g = groundShift(camera, -((fr.left + fr.right) / 2 - ox) / camera.zoom, ((fr.top + fr.bottom) / 2 - oy) / camera.zoom);
          goal.current = { target: c.target.clone().add(g), pos: camera.position.clone().add(g), zoom: camera.zoom };
        }
      }
    }

    if (focusSel.current) {
      focusSel.current = false;
      const st = useTwinStore.getState();
      const a = st.selection ? anchorOf(st.selection, st.factory) : undefined;
      if (a && a.visible) {
        const p = new THREE.Vector3(a.pinX ?? a.x, a.y, a.pinZ ?? a.z);
        tmp.copy(p).project(camera);
        const sx = ((tmp.x + 1) / 2) * size.width;
        const sy = ((1 - tmp.y) / 2) * size.height;
        const fr = free();
        const m = 40;
        if (sx < fr.left + m || sx > fr.right - m || sy < fr.top + m || sy > fr.bottom - m) focusOn(p, fr);
      }
    }

    if (cameraFocus.pending) {
      cameraFocus.pending = false;
      focusOn(new THREE.Vector3(cameraFocus.x, 0, cameraFocus.z));
    }

    const g = goal.current;
    if (g) {
      const k = 1 - Math.exp(-6 * dt);
      c.target.lerp(g.target, k);
      camera.position.lerp(g.pos, k);
      camera.zoom += (g.zoom - camera.zoom) * k;
      camera.updateProjectionMatrix();
      c.update();
      const done =
        c.target.distanceTo(g.target) < 0.02 && camera.position.distanceTo(g.pos) < 0.02 && Math.abs(g.zoom - camera.zoom) < 0.01;
      if (done) goal.current = null;
      invalidate();
    }
  });

  return (
    <>
      <OrthographicCamera
        makeDefault
        position={[initial.x + HOME_OFFSET.x, HOME_OFFSET.y, initial.z + HOME_OFFSET.z]}
        zoom={8}
        near={-400}
        far={2000}
      />
      <MapControls
        ref={controls}
        makeDefault
        target={initial}
        enableDamping
        dampingFactor={0.12}
        minZoom={MIN_ZOOM}
        maxZoom={MAX_ZOOM}
        minPolarAngle={THREE.MathUtils.degToRad(22)}
        maxPolarAngle={THREE.MathUtils.degToRad(70)}
        zoomToCursor
        onStart={() => {
          // The user takes over: stop easing and stop refitting on resize.
          cameraState.userMoved = true;
          goal.current = null;
        }}
        onChange={clampTarget}
      />
    </>
  );
}
