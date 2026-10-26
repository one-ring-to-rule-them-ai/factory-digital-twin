/** Small deterministic PRNG (mulberry32). Same seed -> same sequence. */
export interface Rng {
  /** Uniform in [0, 1). */
  next(): number;
  /** Uniform in [min, max). */
  range(min: number, max: number): number;
  /** Integer in [min, max]. */
  int(min: number, max: number): number;
  pick<T>(items: readonly T[]): T;
  /** Pick a key with probability proportional to its weight. */
  weighted<K extends string>(weights: Record<K, number>): K;
  /** Positive value around `mean` with coefficient of variation `cv` (lognormal-ish). */
  around(mean: number, cv: number): number;
}

export function createRng(seed: number): Rng {
  let a = seed >>> 0 || 0x9e3779b9;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const rng: Rng = {
    next,
    range: (min, max) => min + (max - min) * next(),
    int: (min, max) => Math.floor(min + (max - min + 1) * next()),
    pick: (items) => items[Math.floor(next() * items.length)]!,
    weighted: (weights) => {
      const keys = Object.keys(weights) as (keyof typeof weights)[];
      const total = keys.reduce((s, k) => s + Math.max(0, weights[k]), 0);
      let r = next() * total;
      for (const k of keys) {
        r -= Math.max(0, weights[k]);
        if (r <= 0) return k;
      }
      return keys[keys.length - 1]!;
    },
    around: (mean, cv) => {
      if (cv <= 0) return mean;
      // Box-Muller normal, then lognormal with matching mean/cv.
      const u = Math.max(1e-9, next());
      const v = next();
      const n = Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
      const sigma = Math.sqrt(Math.log(1 + cv * cv));
      return mean * Math.exp(sigma * n - (sigma * sigma) / 2);
    },
  };
  return rng;
}
