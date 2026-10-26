/** Turns two headless runs into comparison rows and a plain-language verdict. Pure. */
import type { FactoryDef, Scenario, ScenarioResult } from '@/types/factory';
import { CREW_WORD } from '@/sim/bottleneck';
import { shortStationName } from './lookup';

export interface CompareRow {
  label: string;
  before: string;
  after: string;
  /** Signed relative change, for colouring. Positive = better. */
  better: number;
  delta: string;
}

export interface Comparison {
  rows: CompareRow[];
  bottleneckBefore: string;
  bottleneckAfter: string;
  outputChangePct: number;
  verdict: string;
  /** "Steam curing on, +4 tilting tables" — what the scenario changed. */
  changes: string[];
  /** Overall direction of the verdict, for colouring. */
  tone: 'up' | 'down' | 'flat';
}

const pct = (x: number) => `${Math.round(x * 100)}%`;
const signed = (x: number, digits = 0) => `${x > 0 ? '+' : x < 0 ? '−' : '±'}${Math.abs(x).toFixed(digits)}`;
const plural = (n: number, word: string, many = `${word}s`) => `${n} ${n === 1 ? word : many}`;

/**
 * Smaller changes than this are within the run-to-run noise of a few averaged 5-day runs, so the
 * verdict calls them "no real change".
 */
export const NOISE_PCT = 3;

/** Bottleneck label used in sentences, from a station id alone (older results without a name). */
export function bottleneckLabel(f: FactoryDef, id: string | null): string {
  if (!id) return 'none';
  if (id === 'curing') return 'Molds';
  return `${crewWord(f, id)} crew`;
}

/** "Cage" for the cage assembly step: the word used for its crews. */
function crewWord(f: FactoryDef, stationId: string): string {
  const st = f.stations.find((s) => s.id === stationId);
  return (st && CREW_WORD[st.kind]) ?? shortStationName(f, stationId);
}

/** The name of a result's bottleneck: its resource ("Tilting tables", "Crane OC-1", "Stacking crew"). */
export function resultBottleneck(f: FactoryDef, r: ScenarioResult): string {
  if (!r.bottleneckStationId) return 'none';
  return r.bottleneckName ?? bottleneckLabel(f, r.bottleneckStationId);
}

/** The value the sim actually uses for a crew knob (at least 1, at most the station's places). */
export function effectiveCrews(f: FactoryDef, sc: Scenario, stationId: string): number {
  const st = f.stations.find((s) => s.id === stationId);
  if (!st || st.crews === 0) return 0;
  return Math.min(st.capacity, Math.max(1, Math.round(sc.crews[stationId] ?? st.crews)));
}

/** List what differs between two scenarios, in plain words, using the values the sim really runs. */
export function describeChanges(f: FactoryDef, base: Scenario, next: Scenario): string[] {
  const out: string[] = [];
  for (const [k, n] of Object.entries(next.molds)) {
    const b = base.molds[k as keyof Scenario['molds']] ?? 0;
    if (n === b) continue;
    out.push(n === 0 ? `no ${kindWord(k, 2)}` : `${signed(n - b)} ${kindWord(k, Math.abs(n - b))}`);
  }
  const hallMax = f.cranes.filter((c) => c.kind === 'overhead').length;
  const yardMax = f.cranes.filter((c) => c.kind === 'gantry').length;
  const hallN = Math.min(hallMax, Math.max(1, next.hallCranes));
  const yardN = Math.min(yardMax, Math.max(1, next.yardCranes));
  if (hallN !== Math.min(hallMax, Math.max(1, base.hallCranes))) out.push(plural(hallN, 'hall crane'));
  if (yardN !== Math.min(yardMax, Math.max(1, base.yardCranes))) out.push(plural(yardN, 'yard crane'));
  for (const st of f.stations) {
    if (st.crews === 0) continue;
    const b = effectiveCrews(f, base, st.id);
    const n = effectiveCrews(f, next, st.id);
    if (n !== b) out.push(`${signed(n - b)} ${crewWord(f, st.id).toLowerCase()} crew${Math.abs(n - b) === 1 ? '' : 's'}`);
  }
  if (next.shiftsPerDay !== base.shiftsPerDay) out.push(plural(next.shiftsPerDay, 'shift') + ' a day');
  if (next.steamCuring !== base.steamCuring) out.push(next.steamCuring ? 'steam curing on' : 'steam curing off');
  if (next.trucks !== base.trucks) out.push(plural(next.trucks, 'truck'));
  if (next.demandPerDay !== base.demandPerDay) out.push(`${next.demandPerDay} pieces ordered a day`);
  if (next.breakdowns !== base.breakdowns) out.push(next.breakdowns ? 'breakdowns on' : 'no breakdowns');
  return out;
}

function kindWord(kind: string, n: number): string {
  const words: Record<string, string> = {
    tiltingTable: 'tilting table',
    slabBed: 'slab bed',
    beamMold: 'beam mold',
    columnMold: 'column mold',
    stairMold: 'stair mold',
  };
  const w = words[kind] ?? kind;
  return n === 1 ? w : `${w}s`;
}

const hasDue = (r: ScenarioResult) => (r.piecesDue ?? 1) > 0;
const delivered = (r: ScenarioResult) => r.deliveredPerDay ?? r.piecesDelivered / Math.max(1, r.days);

export function compareResults(f: FactoryDef, before: ScenarioResult, after: ScenarioResult): Comparison {
  const outB = before.throughputPerDay;
  const outA = after.throughputPerDay;
  const outputChangePct = outB > 0 ? ((outA - outB) / outB) * 100 : outA > 0 ? 100 : 0;
  const bnB = resultBottleneck(f, before);
  const bnA = resultBottleneck(f, after);
  const delB = delivered(before);
  const delA = delivered(after);
  const lostB = (before.piecesTurnedAway ?? 0) / Math.max(1, before.days);
  const lostA = (after.piecesTurnedAway ?? 0) / Math.max(1, after.days);
  const onTime = (r: ScenarioResult) => (hasDue(r) ? `${Math.round(r.onTimePct)}%` : '—');
  const bothDue = hasDue(before) && hasDue(after);

  const rows: CompareRow[] = [
    {
      label: 'Pieces made / day',
      before: outB.toFixed(1),
      after: outA.toFixed(1),
      better: outA - outB,
      delta: `${signed(outputChangePct)}%`,
    },
    {
      label: 'Delivered / day',
      before: delB.toFixed(1),
      after: delA.toFixed(1),
      better: delA - delB,
      delta: signed(delA - delB, 1),
    },
    {
      label: 'Orders turned away / day',
      before: lostB.toFixed(1),
      after: lostA.toFixed(1),
      better: lostB - lostA,
      delta: signed(lostA - lostB, 1),
    },
    {
      label: 'On-time delivery',
      before: onTime(before),
      after: onTime(after),
      better: bothDue ? after.onTimePct - before.onTimePct : 0,
      delta: bothDue ? `${signed(after.onTimePct - before.onTimePct)} pts` : '—',
    },
    {
      label: 'Lead time (order → site)',
      before: before.piecesDelivered ? `${before.avgLeadTimeHours.toFixed(0)} h` : '—',
      after: after.piecesDelivered ? `${after.avgLeadTimeHours.toFixed(0)} h` : '—',
      better: before.piecesDelivered && after.piecesDelivered ? before.avgLeadTimeHours - after.avgLeadTimeHours : 0,
      delta: before.piecesDelivered && after.piecesDelivered ? `${signed(after.avgLeadTimeHours - before.avgLeadTimeHours)} h` : '—',
    },
    {
      label: 'Work in progress',
      before: before.avgWip.toFixed(0),
      after: after.avgWip.toFixed(0),
      better: before.avgWip - after.avgWip,
      delta: signed(after.avgWip - before.avgWip),
    },
    {
      label: 'Truck load',
      before: pct(before.truckLoadShare ?? 0),
      after: pct(after.truckLoadShare ?? 0),
      better: 0,
      delta: `${signed(((after.truckLoadShare ?? 0) - (before.truckLoadShare ?? 0)) * 100)} pts`,
    },
    {
      label: 'Mold use',
      before: pct(before.moldUtilization),
      after: pct(after.moldUtilization),
      better: 0,
      delta: `${signed((after.moldUtilization - before.moldUtilization) * 100)} pts`,
    },
    {
      label: 'Crane use',
      before: pct(before.craneUtilization),
      after: pct(after.craneUtilization),
      better: 0,
      delta: `${signed((after.craneUtilization - before.craneUtilization) * 100)} pts`,
    },
  ];

  return {
    rows,
    bottleneckBefore: bnB,
    bottleneckAfter: bnA,
    outputChangePct,
    verdict: verdictSentence({
      changePct: outputChangePct,
      outB,
      outA,
      delB,
      delA,
      bnB,
      bnA,
      reasonA: after.bottleneckReason,
      onTimeDelta: bothDue && outA > 0 ? after.onTimePct - before.onTimePct : 0,
    }),
    changes: describeChanges(f, before.scenario, after.scenario),
    tone: toneOf(outputChangePct, delB > 0 ? ((delA - delB) / delB) * 100 : 0, outA),
  };
}

function toneOf(changePct: number, delPct: number, outA: number): Comparison['tone'] {
  if (outA <= 0.05 || (delPct <= -5 && delPct < changePct - NOISE_PCT)) return 'down';
  if (changePct >= NOISE_PCT) return 'up';
  if (changePct <= -NOISE_PCT) return 'down';
  return 'flat';
}

function verdictSentence(v: {
  changePct: number;
  outB: number;
  outA: number;
  delB: number;
  delA: number;
  bnB: string;
  bnA: string;
  reasonA?: string;
  onTimeDelta: number;
}): string {
  if (v.outA <= 0.05) return `Nothing gets made${v.reasonA ? `: ${v.reasonA}` : ''}.`;
  const moved = v.bnB !== v.bnA;
  const bnPart = moved ? `the bottleneck moves from ${v.bnB} to ${v.bnA}` : `${v.bnB} ${v.bnB === 'none' ? 'is the bottleneck' : 'is still the bottleneck'}`;
  const bn = v.bnB === 'none' && v.bnA === 'none' ? 'no step holds the plant back' : bnPart;
  const delPct = v.delB > 0 ? ((v.delA - v.delB) / v.delB) * 100 : 0;
  let head: string;
  if (delPct <= -5 && delPct < v.changePct - NOISE_PCT) {
    // Making more (or the same) but delivering less: say that first.
    head = `${signed(delPct)}% deliveries (${v.delB.toFixed(1)} → ${v.delA.toFixed(1)} pieces/day) while output is ${
      Math.abs(v.changePct) < NOISE_PCT ? 'about the same' : `${signed(v.changePct)}%`
    }`;
  } else if (Math.abs(v.changePct) < NOISE_PCT) {
    head = `No real change in output (${v.outB.toFixed(1)} → ${v.outA.toFixed(1)} pieces/day)`;
  } else {
    const word = v.changePct > 0 ? 'more' : 'fewer';
    head = `${signed(v.changePct)}% output (${Math.abs(v.outA - v.outB).toFixed(1)} ${word} pieces/day)`;
  }
  let tail = '';
  if (Math.abs(v.onTimeDelta) >= 3) tail = `; on-time delivery ${v.onTimeDelta > 0 ? 'up' : 'down'} ${Math.abs(Math.round(v.onTimeDelta))} pts`;
  return `${head}; ${bn}${tail}.`;
}
