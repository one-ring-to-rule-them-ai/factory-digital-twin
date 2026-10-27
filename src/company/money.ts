/**
 * Money per project: the labour the plan costs for it (the plant's share by concrete, the site's
 * crew by the days it works), and what it has cost so far. Sample hourly rates (People & cost tab;
 * the user's edits apply). Materials are not in yet.
 */
import type { FactoryDef, SiteState } from '@/types/factory';
import type { PlanOutcome } from '@/plan/planner';
import { DAY_JOB_HOURS, costPerDay, labourBill, plantRoles, siteRoles, sum, withEdits, type Edits, type Hours } from '@/people/labour';
import { MIN_PER_DAY } from '@/lib/time';

export interface ProjectMoney {
  /** The whole project with the plan in use. */
  planned: number;
  /** Up to the time on screen. */
  soFar: number;
}

export function projectMoney(plan: PlanOutcome, f: FactoryDef, edits: Edits, siteId: string, site: SiteState | undefined, t: number): ProjectMoney | null {
  const def = f.sites?.find((d) => d.id === siteId);
  if (!def) return null;
  const plant = withEdits('plant', plantRoles(f), edits);
  const sites = Object.fromEntries((f.sites ?? []).map((d) => [d.id, withEdits(d.id, siteRoles(d), edits)]));
  const h: Hours = { shifts: plan.setup.shiftsPerDay, shiftHours: f.shifts.shiftHours };
  const bill = labourBill(plan, f, plant, sites, h);
  const row = bill.sites.find((r) => r.id === siteId);
  if (!row) return null;
  // So far: the plant's share for the concrete cast, the site crew for each day since its first piece.
  const pieces = def.pieces;
  const castM3 = site ? sum(pieces.filter((p, i) => p.source === 'factory' && site.castAt[i] != null && site.castAt[i]! <= t), (p) => p.concreteM3) : 0;
  const firstOnSite = site ? Math.min(...[...site.deliveredAt, ...site.installedAt].filter((x): x is number => x != null && x <= t)) : Infinity;
  const siteDaysSoFar = Number.isFinite(firstOnSite) ? Math.floor(t / MIN_PER_DAY) - Math.floor(firstOnSite / MIN_PER_DAY) + 1 : 0;
  const siteDay = sum(sites[siteId] ?? [], (r) => costPerDay(r, { shifts: 1, shiftHours: DAY_JOB_HOURS }));
  const soFar = (row.concreteM3 ? (row.plantShare * castM3) / row.concreteM3 : 0) + Math.min(row.days, siteDaysSoFar) * siteDay;
  return { planned: row.total, soFar };
}
