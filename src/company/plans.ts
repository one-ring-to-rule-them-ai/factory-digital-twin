/**
 * Plans as the company keeps them: what the calculator worked out from a moment of the world (the
 * make, deliver and assemble schedule of every piece), and the plans it puts in use for the sites.
 */
import type { PlanOutcome, PlanSetup, Policy } from '@/plan/planner';
import type { NewEvent, Who } from './types';
import type { SitePlan } from './world';

/** The old way from the same moment, to compare against (no per-piece schedule). */
export interface OldWay {
  doneAt: number | null;
  days: number;
  sites: { id: string; name: string; finishAt: number | null; waitedHours: number }[];
  stockDays: number;
}

export interface StoredPlan {
  id: string;
  /** World minute it was made from ("now" when it was made). */
  madeAt: number;
  who: Who;
  why?: string;
  /** Short name: "Plan of Day 12", "If we take Movie Studio". */
  label: string;
  setup: PlanSetup;
  policy: Policy | null;
  /** What goes into use for each open site when the plan is applied. */
  plans: Record<string, SitePlan | null>;
  /** Events that become real with the plan (a what-if: the project it takes, the mold that broke). */
  with: NewEvent[];
  /** The whole schedule, from Day 1 to the end (history up to `madeAt`, the plan after it). */
  outcome: PlanOutcome;
  old: OldWay;
  /** How many plans the calculator tried. */
  tried: number;
}

export const oldWayOf = (o: PlanOutcome): OldWay => ({
  doneAt: o.doneAt,
  days: o.days,
  sites: o.sites.map((s) => ({ id: s.id, name: s.name, finishAt: s.finishAt, waitedHours: s.waitedHours })),
  stockDays: o.stockDays,
});
