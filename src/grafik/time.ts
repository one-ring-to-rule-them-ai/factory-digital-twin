/**
 * One clock for the map, the factory and the sites: the day shown (k, an index into the flow's
 * dates) and how far into it (p, 0..1), playing or not, and how fast (days a second).
 */
import { useEffect } from 'react';
import { create } from 'zustand';

interface GrafikTime {
  k: number;
  p: number;
  playing: boolean;
  speed: number;
  /** The last day there is (the flow's dates). */
  last: number;
  set(t: Partial<Pick<GrafikTime, 'k' | 'p' | 'playing' | 'speed' | 'last'>>): void;
  /** Go to a day (stops playing). */
  seek(k: number): void;
  toggle(): void;
}

export const useGrafikTime = create<GrafikTime>()((set, get) => ({
  k: 0,
  p: 0.5,
  playing: false,
  speed: 1,
  last: 0,
  set: (t) => set(t),
  seek: (k) => set({ k: Math.max(0, Math.min(get().last, Math.round(k))), p: 0.5, playing: false }),
  toggle: () => {
    const s = get();
    if (s.playing) set({ playing: false });
    else if (s.k >= s.last) set({ k: 0, p: 0, playing: true });
    else set({ playing: true });
  },
}));

if (import.meta.env.DEV) (globalThis as unknown as { __grafikTime?: typeof useGrafikTime }).__grafikTime = useGrafikTime;

/** Runs the clock while playing: one day a second at 1×. Mount once. */
export function useGrafikClock() {
  const playing = useGrafikTime((t) => t.playing);
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let t0 = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.3, (now - t0) / 1000);
      t0 = now;
      const s = useGrafikTime.getState();
      let { k, p } = s;
      p += dt * s.speed;
      while (p >= 1) {
        p -= 1;
        k++;
      }
      if (k >= s.last) {
        s.set({ k: s.last, p: 1, playing: false });
        return;
      }
      s.set({ k, p });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing]);
}
