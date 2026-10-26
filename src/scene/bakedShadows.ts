/**
 * Soft sun shadows of the static models, baked once into a texture instead of a real-time shadow map.
 *
 * Every static model (inside a `<group userData={{ bake: true }}>`, opaque materials only) is
 * projected along the sun direction onto the floor and drawn top-down into a small render target:
 * dark where a part touches the floor, lighter for parts high up. Blurred, that becomes the floor's
 * AO map. Per frame it costs one texture lookup on the floor, nothing else.
 */
import * as THREE from 'three';
import type { Footprint } from '@/types/factory';

/** Height (m) over which a shadow goes from contact-dark to its lightest. */
const REACH_M = 2.5;
/** Floor shift of a shadow per metre of height: shadows fall east (screen right), where the camera sees them. */
const SUN = { x: 0.6, z: 0.15 };
/** Shadow value of high parts (0 = darkest, 1 = no shadow) before AO intensity is applied. */
const HIGH_SHADE = 0.3;
/** Target resolution, pixels per metre. */
const PPM = 4;
/** Layer used only while baking. */
const BAKE_LAYER = 7;

const heightMaterial = new THREE.ShaderMaterial({
  uniforms: { uArea: { value: new THREE.Vector4() } },
  vertexShader: /* glsl */ `
    uniform vec4 uArea; // minX, minZ, width, depth
    varying float vH;
    void main() {
      vec4 p = vec4(position, 1.0);
      #ifdef USE_INSTANCING
        p = instanceMatrix * p;
      #endif
      vec4 w = modelMatrix * p;
      vH = clamp(w.y / ${REACH_M.toFixed(1)}, 0.0, 1.0) * ${HIGH_SHADE.toFixed(2)};
      // Along the sun onto the floor, then onto the floor plane's UVs (v = 1 at the north edge).
      // Depth is the height, kept inside the clip range, so the lowest (darkest) part wins.
      vec2 f = w.xz + vec2(${SUN.x.toFixed(2)}, ${SUN.z.toFixed(2)}) * max(w.y, 0.0);
      float u = (f.x - uArea.x) / uArea.z;
      float v = 1.0 - (f.y - uArea.y) / uArea.w;
      float depth = clamp(w.y / 60.0, 0.0, 1.0) * 1.8 - 0.9;
      gl_Position = vec4(u * 2.0 - 1.0, v * 2.0 - 1.0, depth, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    varying float vH;
    void main() { gl_FragColor = vec4(vec3(vH), 1.0); }
  `,
  side: THREE.DoubleSide,
});

const blurMaterial = new THREE.ShaderMaterial({
  uniforms: { tMap: { value: null }, uStep: { value: new THREE.Vector2() } },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tMap;
    uniform vec2 uStep;
    varying vec2 vUv;
    void main() {
      float w[5] = float[](0.227, 0.194, 0.122, 0.054, 0.016);
      float s = texture2D(tMap, vUv).r * w[0];
      for (int i = 1; i < 5; i++) {
        s += texture2D(tMap, vUv + uStep * float(i)).r * w[i];
        s += texture2D(tMap, vUv - uStep * float(i)).r * w[i];
      }
      gl_FragColor = vec4(vec3(s), 1.0);
    }
  `,
  depthTest: false,
  depthWrite: false,
});

/**
 * Bake the contact shadows of everything under `bake` groups in `scene` for the floor `area`.
 * Returns a texture to use as the floor material's `aoMap` (red channel, 1 = unshaded).
 */
export function bakeContactShadows(gl: THREE.WebGLRenderer, scene: THREE.Scene, area: Footprint): THREE.Texture {
  const w = Math.round(area.w * PPM);
  const h = Math.round(area.d * PPM);
  const opts = { type: THREE.UnsignedByteType, depthBuffer: true };
  const a = new THREE.WebGLRenderTarget(w, h, opts);
  const b = new THREE.WebGLRenderTarget(w, h, { ...opts, depthBuffer: false });

  // Only static models: put them on the bake layer for this render.
  const marked: THREE.Object3D[] = [];
  scene.traverse((o) => {
    if (!o.userData.bake) return;
    o.traverse((c) => {
      // See-through things (fences, glass, signs) cast no shadow.
      const m = (c as THREE.Mesh).material as THREE.Material | undefined;
      if (m && !Array.isArray(m) && m.transparent) return;
      c.layers.enable(BAKE_LAYER);
      marked.push(c);
    });
  });

  // The shader ignores the camera; it only has to see everything so nothing is culled.
  const cam = new THREE.OrthographicCamera(-area.w / 2, area.w / 2, area.d / 2, -area.d / 2, -100, 400);
  cam.position.set(area.x, 200, area.z);
  cam.up.set(0, 0, -1);
  cam.lookAt(area.x, 0, area.z);
  cam.layers.set(BAKE_LAYER);
  heightMaterial.uniforms.uArea!.value.set(area.x - area.w / 2, area.z - area.d / 2, area.w, area.d);

  const prevTarget = gl.getRenderTarget();
  const prevClear = gl.getClearColor(new THREE.Color());
  const prevAlpha = gl.getClearAlpha();
  const prevOverride = scene.overrideMaterial;
  const prevBg = scene.background;

  scene.overrideMaterial = heightMaterial;
  scene.background = null;
  gl.setClearColor(0xffffff, 1);
  gl.setRenderTarget(a);
  gl.clear();
  gl.render(scene, cam);

  // Two separable blur passes, a then b then a, twice for a softer spread.
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), blurMaterial);
  quad.frustumCulled = false;
  const blurScene = new THREE.Scene();
  blurScene.add(quad);
  const blurCam = new THREE.Camera();
  scene.overrideMaterial = prevOverride;
  for (let i = 0; i < 2; i++) {
    blurMaterial.uniforms.tMap!.value = a.texture;
    blurMaterial.uniforms.uStep!.value.set(0.9 / w, 0);
    gl.setRenderTarget(b);
    gl.render(blurScene, blurCam);
    blurMaterial.uniforms.tMap!.value = b.texture;
    blurMaterial.uniforms.uStep!.value.set(0, 0.9 / h);
    gl.setRenderTarget(a);
    gl.render(blurScene, blurCam);
  }

  // Copy into a plain texture once, so the render targets can go.
  const pixels = new Uint8Array(w * h * 4);
  gl.readRenderTargetPixels(a, 0, 0, w, h, pixels);
  const texture = new THREE.DataTexture(pixels, w, h);
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;

  gl.setRenderTarget(prevTarget);
  gl.setClearColor(prevClear, prevAlpha);
  scene.background = prevBg;
  marked.forEach((o) => o.layers.disable(BAKE_LAYER));
  quad.geometry.dispose();
  a.dispose();
  b.dispose();
  return texture;
}
