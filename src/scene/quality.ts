/**
 * Graphics quality. Most of the GPU time goes into pixels: how many there are (pixel ratio) and
 * what each one costs (shadow lookups, lighting). Three levels:
 *
 *   high    sharp (pixel ratio up to 1.5, capped by a pixel budget), soft shadows
 *   medium  pixel ratio 1, soft shadows
 *   low     pixel ratio 1 (less on very large canvases), no sun shadows
 *
 * The user picks Auto, High or Low (kept in localStorage). Auto starts high and steps down while
 * frames are slow (see `useAutoQuality` in Scene.tsx).
 */
import * as THREE from 'three';
import { create } from 'zustand';

export type GraphicsMode = 'auto' | 'high' | 'low';
export type QualityLevel = 'high' | 'medium' | 'low';
export const QUALITY_LEVELS: QualityLevel[] = ['high', 'medium', 'low'];

const STORAGE_KEY = 'twin.graphics';

function readMode(): GraphicsMode {
  try {
    const q = new URLSearchParams(window.location.search).get('graphics');
    const v = q ?? window.localStorage.getItem(STORAGE_KEY);
    return v === 'high' || v === 'low' ? v : 'auto';
  } catch {
    return 'auto';
  }
}

interface QualityState {
  mode: GraphicsMode;
  /** Level Auto has settled on (ignored unless mode is auto). */
  autoLevel: QualityLevel;
  setMode(mode: GraphicsMode): void;
  setAutoLevel(level: QualityLevel): void;
}

export const useQuality = create<QualityState>()((set) => ({
  mode: readMode(),
  autoLevel: 'high',
  setMode: (mode) => {
    try {
      window.localStorage.setItem(STORAGE_KEY, mode);
    } catch {
      /* private mode: not remembered */
    }
    set({ mode, autoLevel: 'high' });
  },
  setAutoLevel: (autoLevel) => set({ autoLevel }),
}));

export const effectiveLevel = (s: Pick<QualityState, 'mode' | 'autoLevel'>): QualityLevel =>
  s.mode === 'auto' ? s.autoLevel : s.mode;

/** Most canvas pixels (device pixels) we render at high quality: about 2560 x 1440. */
const HIGH_PIXEL_BUDGET = 3.7e6;
/** Above this many device pixels the low level renders below pixel ratio 1. */
const LOW_PIXEL_BUDGET = 2.1e6;

export function nativeDpr() {
  return typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1;
}

/** Pixel ratio for a canvas of `w` x `h` CSS pixels at this level. */
export function dprFor(level: QualityLevel, w: number, h: number): number {
  const native = nativeDpr();
  const area = Math.max(1, w * h);
  if (level === 'high') return Math.max(1, Math.min(native, 1.5, Math.sqrt(HIGH_PIXEL_BUDGET / area)));
  if (level === 'medium') return Math.min(native, 1);
  return Math.max(0.75, Math.min(native, 1, Math.sqrt(LOW_PIXEL_BUDGET / area)));
}

export const shadowsFor = (level: QualityLevel) => level !== 'low';

/**
 * three's PCF shadows read the shadow map 17 times per pixel, which was the single largest GPU
 * cost of the scene. This replaces it with a 4-tap bilinear filter (like hardware PCF): edges stay
 * soft over about one shadow texel at roughly a quarter of the cost.
 */
let patched = false;
export function patchShadowFilter() {
  if (patched) return;
  patched = true;
  const src = THREE.ShaderChunk.shadowmap_pars_fragment;
  const start = src.indexOf('#if defined( SHADOWMAP_TYPE_PCF )');
  const end = src.indexOf('#elif defined( SHADOWMAP_TYPE_PCF_SOFT )');
  if (start < 0 || end < start) return; // three changed: keep its own filter
  const bilinear = `#if defined( SHADOWMAP_TYPE_PCF )
			vec2 texelSize = vec2( 1.0 ) / shadowMapSize;
			vec2 st = shadowCoord.xy * shadowMapSize - 0.5;
			vec2 f = fract( st );
			vec2 uv = ( floor( st ) + 0.5 ) * texelSize;
			float s00 = texture2DCompare( shadowMap, uv, shadowCoord.z );
			float s10 = texture2DCompare( shadowMap, uv + vec2( texelSize.x, 0.0 ), shadowCoord.z );
			float s01 = texture2DCompare( shadowMap, uv + vec2( 0.0, texelSize.y ), shadowCoord.z );
			float s11 = texture2DCompare( shadowMap, uv + texelSize, shadowCoord.z );
			shadow = mix( mix( s00, s10, f.x ), mix( s01, s11, f.x ), f.y );
		`;
  THREE.ShaderChunk.shadowmap_pars_fragment = src.slice(0, start) + bilinear + src.slice(end);
}
