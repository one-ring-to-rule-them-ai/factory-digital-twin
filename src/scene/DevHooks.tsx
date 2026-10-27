/**
 * Dev-only handles for scripted screenshots / debugging: `window.__twin` (the store) and
 * `window.__twinCamera` ({ zoom, focus(x, z) }). In production builds only with `?debug` in the URL.
 */
import { useEffect } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useTwinStore } from '@/store/useTwinStore';
import { cameraFocus, cameraState } from './registry';
import { peekDisplayed } from './registry';

declare global {
  interface Window {
    __twin?: typeof useTwinStore;
    __twinCamera?: { setZoom(z: number): void; focus(x: number, z: number): void };
    __twinThree?: unknown;
    __twinPeek?: typeof peekDisplayed;
  }
}

export default function DevHooks() {
  const camera = useThree((s) => s.camera);
  const three = useThree();
  useEffect(() => {
    if (!import.meta.env.DEV && !new URLSearchParams(window.location.search).has('debug')) return;
    window.__twin = useTwinStore;
    window.__twinThree = three;
    window.__twinPeek = peekDisplayed;
    window.__twinCamera = {
      setZoom: (z) => {
        cameraState.userMoved = true;
        if ((camera as THREE.OrthographicCamera).isOrthographicCamera) {
          (camera as THREE.OrthographicCamera).zoom = z;
          camera.updateProjectionMatrix();
        }
      },
      focus: (x, z) => Object.assign(cameraFocus, { x, z, pending: true }),
    };
  }, [camera, three]);
  return null;
}
