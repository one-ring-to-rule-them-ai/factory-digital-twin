/**
 * The three plans in a plan's schedule, read from its outcome (every piece's times):
 * - Make: each mold, each day, which piece (castAt, mold, stackedAt).
 * - Deliver: each truck, each trip, which pieces to which site (shippedAt, truck, deliveredAt).
 * - Assemble: each site's crane, each day, which pieces it installs, in order (installedAt).
 * The calculator times all three in the simulation; the world (and the real plant) follows them.
 */
import type { FactoryDef } from '@/types/factory';
import type { PlanOutcome } from '@/plan/planner';
import { sitePieceLabel } from '@/data/sites';
import { worldDay } from './model';

export interface Cast {
  site: string;
  i: number;
  mark: string;
  kind: string;
  mold: string;
  from: number;
  to: number;
}

export interface Trip {
  truck: string;
  site: string;
  /** Leaves the plant (last piece loaded), arrives on site, back at the plant (about). */
  leave: number;
  arrive: number;
  back: number;
  pieces: { i: number; mark: string }[];
  tonnes: number;
}

export interface Lift {
  site: string;
  i: number;
  mark: string;
  kind: string;
  at: number;
  /** From the plant, the steel supplier, or cast on site. */
  source: 'factory' | 'supplier' | 'site';
}

const defOf = (f: FactoryDef, id: string) => f.sites?.find((s) => s.id === id);

/** Make: every piece cast, in its mold, from casting to demolding. */
export function castsOf(o: PlanOutcome, f: FactoryDef): Cast[] {
  const out: Cast[] = [];
  for (const s of o.sites) {
    const def = defOf(f, s.id);
    s.mold.forEach((m, i) => {
      const a = s.castAt[i];
      if (!m || a == null) return;
      const p = def?.pieces[i];
      out.push({ site: s.id, i, mark: p?.mark ?? `#${i}`, kind: p ? sitePieceLabel[p.kind] : '', mold: m, from: a, to: s.stackedAt[i] ?? a + 12 * 60 });
    });
  }
  return out.sort((a, b) => a.from - b.from);
}

/** Deliver: the trips, each truck's loads in time order. */
export function tripsOf(o: PlanOutcome, f: FactoryDef): Trip[] {
  const byKey = new Map<string, Trip>();
  for (const s of o.sites) {
    const def = defOf(f, s.id);
    const travel = f.projects.find((p) => p.id === def?.projectId)?.travelMinutes ?? 30;
    s.deliveredAt.forEach((arrive, i) => {
      const truck = s.truck?.[i];
      if (arrive == null || !truck || def?.pieces[i]?.source !== 'factory') return;
      const key = `${truck}|${s.id}|${arrive}`;
      const shipped = s.shippedAt?.[i] ?? arrive - travel;
      const t = byKey.get(key) ?? { truck, site: s.id, leave: shipped, arrive, back: arrive + travel, pieces: [], tonnes: 0 };
      t.leave = Math.max(t.leave, shipped);
      t.pieces.push({ i, mark: def.pieces[i]!.mark });
      t.tonnes += def.pieces[i]!.weightT;
      byKey.set(key, t);
    });
  }
  return [...byKey.values()].sort((a, b) => a.leave - b.leave);
}

/** Assemble: every piece installed, in the order each crane (or the in-situ crew) puts it in. */
export function liftsOf(o: PlanOutcome, f: FactoryDef): Lift[] {
  const out: Lift[] = [];
  for (const s of o.sites) {
    const def = defOf(f, s.id);
    s.installedAt.forEach((at, i) => {
      const p = def?.pieces[i];
      if (at == null || !p) return;
      out.push({ site: s.id, i, mark: p.mark, kind: sitePieceLabel[p.kind], at, source: p.source });
    });
  }
  return out.sort((a, b) => a.at - b.at);
}

/** Things per world day (index 0 = Day 1) up to `last`. */
export function perDay<T>(items: T[], at: (x: T) => number, last: number): T[][] {
  const out: T[][] = Array.from({ length: Math.max(0, last) }, () => []);
  for (const x of items) {
    const d = worldDay(at(x)) - 1;
    if (d >= 0 && d < out.length) out[d]!.push(x);
  }
  return out;
}
