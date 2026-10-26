/**
 * Bottleneck detection. Every limiting resource (a station's crews, a mold kind, a crane, the
 * batching plant, the truck fleet) is scored from how busy it is and how long pieces wait
 * because of it. The highest score is the bottleneck: "fix the slowest step first".
 */
import type { Bottleneck, BottleneckCause, FactoryDef, MoldKind } from '@/types/factory';
import { formatDuration } from '@/lib/time';
import { moldKindLabel } from '@/data/samplePlant';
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
  /** 0..1 replaces the wait term when the pressure on the resource is measured another way (e.g. orders turned away). */
  pressure?: number;
  /** Builds the plain-language reason. */
  describe: (pct: number, wait: string) => string;
}

const UTIL_WEIGHT = 0.6;
const WAIT_WEIGHT = 0.4;
/** Keep the current bottleneck unless another is clearly worse (avoids flicker). */
const HYSTERESIS = 0.03;
const MIN_SCORE = 0.45;
/** A resource less busy than this is not holding the plant back, whatever its score. */
const MIN_UTIL = 0.6;

export const scoreOf = (c: Candidate): number =>
  clamp(UTIL_WEIGHT * clamp(c.util, 0, 1) + WAIT_WEIGHT * clamp(c.pressure ?? c.waitMin / c.waitScale, 0, 1), 0, 1);

/** "3.1 h" for long waits, "25 min" for short ones. */
export function waitText(min: number): string {
  if (min >= 90) return `${(min / 60).toFixed(1)} h`;
  return formatDuration(min);
}

const keyOf = (b: { stationId: string; cause?: string; resourceId?: string }) =>
  `${b.stationId}|${b.cause ?? ''}|${b.resourceId ?? ''}`;

/** Short crew names per step: "Cage crew", "Stacking crew". */
export const CREW_WORD: Record<string, string> = {
  receiving: 'Receiving',
  cutting: 'Cutting',
  cage: 'Cage',
  intoMold: 'Into-mold',
  pouring: 'Pouring',
  stacking: 'Stacking',
};

/** "Tilting tables" for tiltingTable. */
export const moldKindPlural = (k: MoldKind | string): string => `${moldKindLabel[k as MoldKind] ?? k}s`;

/** "wall panels" — what a mold kind makes. */
export function piecesOfKind(f: FactoryDef, k: MoldKind | string): string {
  const types = Object.values(f.pieceTypes).filter((t) => t.moldKind === k);
  return types.map((t) => `${t.label.toLowerCase()}s`).join(', ') || 'pieces';
}

/**
 * One short name for a bottleneck, used everywhere (KPI tile, verdict, events): the resource that
 * limits output, e.g. "Tilting tables", "Crane OC-1", "Stacking crew", "Trucks".
 */
export function bottleneckTitle(
  f: FactoryDef,
  b: { stationId: string; cause?: BottleneckCause; resourceId?: string } | null | undefined,
): string {
  if (!b) return 'None';
  const st = f.stations.find((s) => s.id === b.stationId);
  switch (b.cause) {
    case 'molds':
      return b.resourceId ? moldKindPlural(b.resourceId) : 'Molds';
    case 'crane': {
      const c = f.cranes.find((x) => x.id === b.resourceId);
      return c ? `Crane ${c.name.split(' ')[0]}` : 'Cranes';
    }
    case 'concrete':
      return 'Batching plant';
    case 'trucks':
      return 'Trucks';
    default:
      if (b.resourceId === 'rack') return 'Curing rack';
      if (!st) return b.stationId;
      return st.crews > 0 ? `${CREW_WORD[st.kind] ?? st.name} crew` : st.name;
  }
}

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
  if (!best || bestScore < MIN_SCORE || (best.shownUtil ?? best.util) < MIN_UTIL) return null;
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
