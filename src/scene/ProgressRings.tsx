/**
 * Small floating progress rings (game-style) above pieces that are casting, curing or ready.
 * One instanced, camera-facing quad with a shader; constant size on screen.
 * Producers push into `ringQueue` each frame (before this component's useFrame runs).
 */
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

export interface RingItem {
  x: number;
  y: number;
  z: number;
  /** 0..1 */
  progress: number;
  color: THREE.Color;
  /** Lie flat on the piece (world-sized) instead of facing the camera at a fixed screen size. */
  flat?: boolean;
}

/** Filled by producers each frame, drained by <ProgressRings/>. */
export const ringQueue: RingItem[] = [];

const MAX = 256;
const SIZE_PX = 26;
/** Diameter of a flat ring, metres. */
const FLAT_M = 1.5;
const FLAT = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));

const vertex = /* glsl */ `
  attribute float aProgress;
  attribute vec3 aColor;
  varying vec2 vUv;
  varying float vProgress;
  varying vec3 vColor;
  void main() {
    vUv = uv;
    vProgress = aProgress;
    vColor = aColor;
    gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  }
`;

const fragment = /* glsl */ `
  varying vec2 vUv;
  varying float vProgress;
  varying vec3 vColor;
  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    float aa = fwidth(r) * 1.2;
    float disc = 1.0 - smoothstep(1.0 - aa, 1.0, r);
    if (disc <= 0.0) discard;
    float ring = smoothstep(0.5 - aa, 0.5, r) * (1.0 - smoothstep(0.86, 0.86 + aa, r));
    // Angle from 12 o'clock, clockwise, 0..1.
    float a = fract(atan(p.x, p.y) / 6.28318530718 + 1.0);
    float on = step(a, vProgress);
    vec3 track = vec3(0.886, 0.91, 0.94);
    vec3 col = mix(vec3(1.0), mix(track, vColor, on), ring);
    float dot_ = 1.0 - smoothstep(0.2, 0.2 + aa, r);
    col = mix(col, vColor, dot_ * 0.85);
    gl_FragColor = vec4(col, disc * 0.97);
    #include <colorspace_fragment>
  }
`;

const tmp = new THREE.Object3D();

export default function ProgressRings() {
  const ref = useRef<THREE.InstancedMesh>(null);
  const { geometry, material, progress, color } = useMemo(() => {
    const geometry = new THREE.PlaneGeometry(1, 1);
    const progress = new THREE.InstancedBufferAttribute(new Float32Array(MAX), 1);
    const color = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
    progress.setUsage(THREE.DynamicDrawUsage);
    color.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('aProgress', progress);
    geometry.setAttribute('aColor', color);
    const material = new THREE.ShaderMaterial({
      vertexShader: vertex,
      fragmentShader: fragment,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });
    return { geometry, material, progress, color };
  }, []);

  useFrame(({ camera }) => {
    const mesh = ref.current;
    if (!mesh) return;
    const zoom = (camera as THREE.OrthographicCamera).zoom || 1;
    const s = SIZE_PX / zoom;
    const n = Math.min(MAX, ringQueue.length);
    for (let i = 0; i < n; i++) {
      const it = ringQueue[i]!;
      tmp.position.set(it.x, it.y, it.z);
      tmp.quaternion.copy(it.flat ? FLAT : camera.quaternion);
      const k = it.flat ? FLAT_M : s;
      tmp.scale.set(k, k, k);
      tmp.updateMatrix();
      mesh.setMatrixAt(i, tmp.matrix);
      progress.setX(i, it.progress);
      color.setXYZ(i, it.color.r, it.color.g, it.color.b);
    }
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
    progress.needsUpdate = true;
    color.needsUpdate = true;
    ringQueue.length = 0;
  });

  return (
    <instancedMesh
      ref={ref}
      args={[geometry, material, MAX]}
      frustumCulled={false}
      renderOrder={10}
      raycast={() => null}
    />
  );
}
