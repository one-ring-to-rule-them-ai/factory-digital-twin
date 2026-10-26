/** Small statistics helpers used by the engine. */

/** Exponentially weighted moving average with time constant `tau` (same unit as `dt`). */
export const ewma = (prev: number, x: number, dt: number, tau: number): number =>
  prev + (x - prev) * Math.min(1, dt / tau);

/** Mean of the last `size` pushed values. */
export class RollingMean {
  private readonly xs: number[] = [];
  private next = 0;
  private sum = 0;

  constructor(private readonly size: number) {}

  push(x: number): void {
    if (this.xs.length < this.size) {
      this.xs.push(x);
      this.sum += x;
      return;
    }
    this.sum += x - this.xs[this.next]!;
    this.xs[this.next] = x;
    this.next = (this.next + 1) % this.size;
  }

  get mean(): number {
    return this.xs.length ? this.sum / this.xs.length : 0;
  }

  get count(): number {
    return this.xs.length;
  }
}

export const mean = (xs: readonly number[]): number => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

export const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));

export const round1 = (x: number): number => Math.round(x * 10) / 10;
