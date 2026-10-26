/**
 * Graphics quality. The scene has no real-time shadows and only cheap Lambert lighting, so the GPU
 * time is mostly how many pixels there are. Three levels, by pixel ratio:
 *
 *   high    sharp (pixel ratio up to 1.5, capped by a pixel budget)
 *   medium  pixel ratio 1
 *   low     pixel ratio 1, less on very large canvases
 *
 * The user picks Auto, High or Low (kept in localStorage). Auto starts high and steps down while
 * frames are slow (see `useAutoQuality` in Scene.tsx).
 */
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

export const effectiveLevel = (s: Pick<QualityState, 'mode' | 'autoLevel'>): QualityLevel => (s.mode === 'auto' ? s.autoLevel : s.mode);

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
