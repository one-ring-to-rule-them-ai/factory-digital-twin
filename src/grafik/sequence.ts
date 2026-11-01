/**
 * The order a site goes up in, as the site sets it: the steps (footings, then columns, …), the
 * building cut into a few zones along its long side (from one end or the other), and which comes
 * first: zone by zone (each zone whole before the next) or step by step (each step across the
 * whole building). "Rests on" always holds: a column never goes up before its footing.
 *
 * The plant casts in the same order (buildable.ts, `castOrder`), so what the site needs first is
 * cast first; which project the plant casts first is the calendar's own order (model.ts, priority).
 */
import { erectionBy } from '@/data/sites';
import type { SiteDef, SitePieceKind } from '@/types/factory';

export type Step = 'footing' | 'column' | 'beam' | 'gutter' | 'roofBeam' | 'slab' | 'purlin' | 'wall' | 'other';

/** The usual order: the frame from the ground up. */
export const STEPS: readonly Step[] = ['footing', 'column', 'beam', 'gutter', 'roofBeam', 'slab', 'purlin', 'wall', 'other'];

export const STEP_WORDS: Record<Step, string> = {
  footing: 'Footing',
  column: 'Column',
  beam: 'Beam',
  gutter: 'Gutter',
  roofBeam: 'Truss',
  slab: 'Slab',
  purlin: 'Purlin',
  wall: 'Wall',
  other: 'Steel',
};

/** The steps' old Georgian words, still accepted from people. */
const STEP_ALIASES = new Map<string, Step>([
  ['საძირკველი', 'footing'],
  ['სვეტი', 'column'],
  ['კოჭი', 'beam'],
  ['წყალმიმღები', 'gutter'],
  ['ფერმა', 'roofBeam'],
  ['ფილა', 'slab'],
  ['გრძივი', 'purlin'],
  ['კედელი', 'wall'],
  ['ფოლადი', 'other'],
]);

/** A step from its id, its word or its old Georgian word. */
export function stepFromWord(word: string): Step | null {
  const w = word.trim().toLowerCase();
  return STEPS.find((k) => k.toLowerCase() === w || STEP_WORDS[k].toLowerCase() === w) ?? STEP_ALIASES.get(w) ?? null;
}

export const stepOf = (k: SitePieceKind): Step => (k === 'groundBeam' ? 'beam' : (STEPS as readonly string[]).includes(k) ? (k as Step) : 'other');

export interface Sequence {
  /** Zone by zone (each whole before the next) or step by step (each across the building). */
  by: 'zone' | 'step';
  /** How many zones along the building's long side (at most its bays). */
  zones: number;
  /** From the last grid axis back to the first. */
  reverse: boolean;
  /** The steps, first to last. */
  steps: Step[];
}

export const DEFAULT_SEQUENCE: Sequence = { by: 'zone', zones: 4, reverse: false, steps: [...STEPS] };

export const sequenceOf = (s: { sequences?: Record<string, Sequence> }, project: string): Sequence => s.sequences?.[project] ?? DEFAULT_SEQUENCE;

type Def = Pick<SiteDef, 'zones' | 'pieces'>;

/** The zones: each piece's (first to go up = 0) and their names by grid axes ("1–7"), in that order. */
export function zonesOf(def: Def, seq: Pick<Sequence, 'zones' | 'reverse'>): { of: Int32Array; names: string[] } {
  const bays = Math.max(1, def.zones.length);
  const n = Math.max(1, Math.min(bays, Math.round(seq.zones) || 1));
  const groupOf = (bay: number) => {
    const g = Math.min(n - 1, Math.floor((bay * n) / bays));
    return seq.reverse ? n - 1 - g : g;
  };
  const of = new Int32Array(def.pieces.length);
  def.pieces.forEach((p, i) => (of[i] = groupOf(p.zone)));
  const ends = (z: number) => (def.zones[z]?.name ?? '').split('–');
  const names = Array.from({ length: n }, (_, g) => {
    const real = seq.reverse ? n - 1 - g : g;
    const a = Math.ceil((real * bays) / n);
    const b = Math.ceil(((real + 1) * bays) / n) - 1;
    const from = ends(a)[0] ?? '';
    const to = ends(b)[1] ?? ends(b)[0] ?? '';
    return seq.reverse ? `${to}–${from}` : `${from}–${to}`;
  });
  return { of, names };
}

/** The steps the building has, in the sequence's order. */
export function stepsIn(def: Def, seq: Pick<Sequence, 'steps'>): Step[] {
  const has = new Set(def.pieces.map((p) => stepOf(p.kind)));
  return [...seq.steps.filter((x) => has.has(x)), ...STEPS.filter((x) => has.has(x) && !seq.steps.includes(x))];
}

/** The order the site puts the pieces up in (indices into def.pieces). */
export function sequenceOrder(def: Def, seq: Sequence): number[] {
  const { of } = zonesOf(def, seq);
  const rank = new Map(stepsIn(def, seq).map((x, k) => [x, k]));
  const step = def.pieces.map((p) => rank.get(stepOf(p.kind)) ?? 99);
  return erectionBy(def.pieces, (i) => (seq.by === 'zone' ? of[i]! * 1000 + step[i]! : step[i]! * 1000 + of[i]!));
}

/** A sequence from outside (the app, a door): cleaned, or null. */
export function cleanSequence(x: unknown): Sequence | null {
  const q = x as Partial<Sequence> | null;
  if (!q || (q.by !== 'zone' && q.by !== 'step')) return null;
  const zones = Math.round(Number(q.zones));
  if (!(zones >= 1 && zones <= 50)) return null;
  const steps = Array.isArray(q.steps) ? [...new Set(q.steps.filter((s): s is Step => (STEPS as readonly unknown[]).includes(s)))] : [];
  return { by: q.by, zones, reverse: !!q.reverse, steps: [...steps, ...STEPS.filter((s) => !steps.includes(s))] };
}
