/**
 * Bottleneck detection. Every limiting resource (a station's crews, a mold kind, a crane, the
 * batching plant, the truck fleet) is scored from how busy it is and how long pieces wait
 * because of it. The highest score is the bottleneck: "fix the slowest step first".
 */
import type { Bottleneck, BottleneckCause } from '@/types/factory';
import { formatDuration } from '@/lib/time';
import { clamp } from './stats';

export interface Candidate {
  stationId: string;
  cause: BottleneckCause;
  resourceId?: string;
  /** 0..1 busy share of the resource (on shift), used for scoring. */
  util: number;
  /** Busy share shown to people, when it differs from the scoring one. */
  shownUtil?: number;
  /** Average on-shift minutes a piece waits because of this resource. */
  waitMin: number;
  /** Wait that counts as "a lot" for this resource (normalises the wait term). */
  waitScale: number;
  /** Builds the plain-language reason. */
  describe: (pct: number, wait: string) => string;
}

const UTIL_WEIGHT = 0.6;
const WAIT_WEIGHT = 0.4;
/** Keep the current bottleneck unless another is clearly worse (avoids flicker). */
const HYSTERESIS = 0.03;
const MIN_SCORE = 0.15;

export const scoreOf = (c: Candidate): number =>
  clamp(UTIL_WEIGHT * clamp(c.util, 0, 1) + WAIT_WEIGHT * Math.min(1, c.waitMin / c.waitScale), 0, 1);

/** "3.1 h" for long waits, "25 min" for short ones. */
export function waitText(min: number): string {
  if (min >= 90) return `${(min / 60).toFixed(1)} h`;
  return formatDuration(min);
}

const keyOf = (b: { stationId: string; cause?: string; resourceId?: string }) =>
  `${b.stationId}|${b.cause ?? ''}|${b.resourceId ?? ''}`;

export function pickBottleneck(cands: Candidate[], current: Bottleneck | null): Bottleneck | null {
  let best: Candidate | undefined;
  let bestScore = -1;
  let currentScore = -1;
  let currentCand: Candidate | undefined;
  for (const c of cands) {
    const s = scoreOf(c);
    if (s > bestScore) {
      best = c;
      bestScore = s;
    }
    if (current && keyOf(c) === keyOf(current)) {
      currentScore = s;
      currentCand = c;
    }
  }
  // Nothing is busy (e.g. no orders): no bottleneck to report.
  if (!best || bestScore < MIN_SCORE) return null;
  if (currentCand && bestScore - currentScore < HYSTERESIS) {
    best = currentCand;
    bestScore = currentScore;
  }
  const shown = clamp(best.shownUtil ?? best.util, 0, 1);
  const pct = Math.round(shown * 100);
  return {
    stationId: best.stationId,
    reason: best.describe(pct, waitText(best.waitMin)),
    score: Math.round(bestScore * 1000) / 1000,
    cause: best.cause,
    resourceId: best.resourceId,
    utilization: Math.round(shown * 1000) / 1000,
    waitMin: Math.round(best.waitMin * 10) / 10,
  };
}
