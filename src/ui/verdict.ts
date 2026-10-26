/** Turns two headless runs into comparison rows and a plain-language verdict. Pure. */
import type { FactoryDef, Scenario, ScenarioResult } from '@/types/factory';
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
}

const pct = (x: number) => `${Math.round(x * 100)}%`;
const signed = (x: number, digits = 0) => `${x > 0 ? '+' : x < 0 ? '−' : '±'}${Math.abs(x).toFixed(digits)}`;

/** Bottleneck label used in sentences: curing limited by molds reads better as "Molds". */
export function bottleneckLabel(f: FactoryDef, id: string | null): string {
  if (!id) return 'none';
  if (id === 'curing') return 'Molds (curing)';
  if (id === 'demolding') return 'Demolding crane';
  if (id === 'dispatch') return 'Truck dispatch';
  return shortStationName(f, id);
}

/** List what differs between two scenarios, in plain words. */
export function describeChanges(f: FactoryDef, base: Scenario, next: Scenario): string[] {
  const out: string[] = [];
  for (const [k, n] of Object.entries(next.molds)) {
    const b = base.molds[k as keyof Scenario['molds']] ?? 0;
    if (n !== b) out.push(`${signed(n - b)} ${kindWord(k, Math.abs(n - b))}`);
  }
  if (next.hallCranes !== base.hallCranes) out.push(`${next.hallCranes} hall crane${next.hallCranes === 1 ? '' : 's'}`);
  if (next.yardCranes !== base.yardCranes) out.push(`${next.yardCranes} yard crane${next.yardCranes === 1 ? '' : 's'}`);
  for (const st of f.stations) {
    const b = base.crews[st.id] ?? st.crews;
    const n = next.crews[st.id] ?? st.crews;
    if (n !== b) out.push(`${signed(n - b)} ${shortStationName(f, st.id).toLowerCase()} crew${Math.abs(n - b) === 1 ? '' : 's'}`);
  }
  if (next.shiftsPerDay !== base.shiftsPerDay) out.push(`${next.shiftsPerDay} shift${next.shiftsPerDay === 1 ? '' : 's'} a day`);
  if (next.steamCuring !== base.steamCuring) out.push(next.steamCuring ? 'steam curing on' : 'steam curing off');
  if (next.trucks !== base.trucks) out.push(`${next.trucks} trucks`);
  if (next.demandPerDay !== base.demandPerDay) out.push(`demand ${next.demandPerDay}/day`);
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

export function compareResults(f: FactoryDef, before: ScenarioResult, after: ScenarioResult): Comparison {
  const outB = before.throughputPerDay;
  const outA = after.throughputPerDay;
  const outputChangePct = outB > 0 ? ((outA - outB) / outB) * 100 : outA > 0 ? 100 : 0;
  const bnB = bottleneckLabel(f, before.bottleneckStationId);
  const bnA = bottleneckLabel(f, after.bottleneckStationId);

  const rows: CompareRow[] = [
    {
      label: 'Pieces / day',
      before: outB.toFixed(1),
      after: outA.toFixed(1),
      better: outA - outB,
      delta: `${signed(outputChangePct)}%`,
    },
    {
      label: 'On-time delivery',
      before: `${Math.round(before.onTimePct)}%`,
      after: `${Math.round(after.onTimePct)}%`,
      better: after.onTimePct - before.onTimePct,
      delta: `${signed(after.onTimePct - before.onTimePct)} pts`,
    },
    {
      label: 'Lead time',
      before: `${before.avgLeadTimeHours.toFixed(0)} h`,
      after: `${after.avgLeadTimeHours.toFixed(0)} h`,
      better: before.avgLeadTimeHours - after.avgLeadTimeHours,
      delta: `${signed(after.avgLeadTimeHours - before.avgLeadTimeHours)} h`,
    },
    {
      label: 'Work in progress',
      before: before.avgWip.toFixed(0),
      after: after.avgWip.toFixed(0),
      better: before.avgWip - after.avgWip,
      delta: signed(after.avgWip - before.avgWip),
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
    verdict: verdictSentence(outputChangePct, outB, outA, bnB, bnA, after.onTimePct - before.onTimePct),
    changes: describeChanges(f, before.scenario, after.scenario),
  };
}

function verdictSentence(changePct: number, outB: number, outA: number, bnB: string, bnA: string, onTimeDelta: number): string {
  const moved = bnB !== bnA;
  const bnPart = moved ? `the bottleneck moves from ${bnB} to ${bnA}` : `${bnB} is still the bottleneck`;
  let head: string;
  if (Math.abs(changePct) < 2) {
    head = `No real change in output (${outB.toFixed(1)} → ${outA.toFixed(1)} pieces/day)`;
  } else {
    const word = changePct > 0 ? 'more' : 'less';
    head = `${signed(changePct)}% output (${Math.abs(outA - outB).toFixed(1)} ${word} pieces/day)`;
  }
  let tail = '';
  if (Math.abs(onTimeDelta) >= 3) tail = `; on-time delivery ${onTimeDelta > 0 ? 'up' : 'down'} ${Math.abs(Math.round(onTimeDelta))} pts`;
  return `${head}; ${bnPart}${tail}.`;
}
