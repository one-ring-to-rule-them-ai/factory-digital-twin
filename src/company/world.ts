/**
 * The company's world: the sample plant and the two real building sites, run by the simulator from
 * Day 1 (an empty factory, both sites closed). Decisions change it while it runs: a project comes in
 * (its site opens), a plan comes into use, a mold breaks or is back.
 *
 * The world is a pure function of its spec (seed, factory setup, decisions with their times): the
 * same spec always plays out the same way, on the server and in the app. That is how the
 * calculator plans "from now": it plays the world up to now (everything already made stays as it
 * was), then tries each candidate plan from there.
 */
import type { FactoryDef, SiteDef } from '@/types/factory';
import { PrecastSim } from '@/sim/engine';
import { SITE_PROJECTS, plantFromZero } from '@/data/sites';
import { planScenario, type PlanSetup } from '@/plan/planner';
import { DAY_TURN } from './model';

export type SitePlan = NonNullable<SiteDef['plan']>;

export type Decision =
  | { t: number; kind: 'open'; site: string }
  /** Plans for some sites (null: the old way for that site, no plan). */
  | { t: number; kind: 'plan'; plans: Record<string, SitePlan | null> }
  | { t: number; kind: 'mold'; mold: string; broken: boolean };

export interface WorldSpec {
  seed: number;
  setup: PlanSetup;
  /** In time order (ties keep their order). */
  decisions: Decision[];
}

/** The plant and both sites, closed until their projects come in. */
export const worldFactory: FactoryDef = {
  ...plantFromZero,
  // Only the two real projects: no other customers.
  projects: SITE_PROJECTS,
  sites: (plantFromZero.sites ?? []).map((s) => ({ ...s, closed: true, plan: undefined })),
};

/** Ids of the sites (= the projects) the world knows. */
export const WORLD_SITES = (worldFactory.sites ?? []).map((s) => s.id);

/** The same world without any plan: every site the old way (to compare against). */
export const oldWaySpec = (spec: WorldSpec): WorldSpec => ({
  ...spec,
  decisions: spec.decisions.filter((d) => d.kind !== 'plan'),
});

/** The spec cut at `t`: only the decisions made by then. */
export const specUpTo = (spec: WorldSpec, t: number): WorldSpec => ({
  ...spec,
  decisions: spec.decisions.filter((d) => d.t <= t),
});

export class World {
  readonly sim: PrecastSim;
  private readonly decisions: Decision[];
  private next = 0;

  constructor(readonly spec: WorldSpec) {
    this.decisions = [...spec.decisions].map((d, k) => ({ d, k })).sort((a, b) => a.d.t - b.d.t || a.k - b.k).map((x) => x.d);
    this.sim = new PrecastSim(worldFactory, planScenario(spec.setup), spec.seed, { warmupMinutes: DAY_TURN });
    this.applyDue();
  }

  get t() {
    return this.sim.t;
  }

  /** Add a decision at or after now (it applies when the world gets there). */
  add(d: Decision) {
    if (d.t < this.sim.t) throw new Error(`Decision at ${d.t} is before now (${this.sim.t})`);
    let at = this.decisions.length;
    while (at > this.next && this.decisions[at - 1]!.t > d.t) at--;
    this.decisions.splice(at, 0, d);
    this.applyDue();
  }

  /** Run to sim minute `t`, in whole minutes, applying each decision at its time. */
  runTo(t: number) {
    while (this.sim.t < t) {
      const nextAt = this.decisions[this.next]?.t ?? Infinity;
      const to = Math.min(t, Math.max(nextAt, this.sim.t));
      const minutes = Math.round(to - this.sim.t);
      if (minutes > 0) this.sim.step(minutes);
      this.applyDue();
      if (minutes <= 0 && nextAt > t) break;
    }
  }

  private applyDue() {
    while (this.next < this.decisions.length && this.decisions[this.next]!.t <= this.sim.t) {
      const d = this.decisions[this.next++]!;
      if (d.kind === 'open') this.sim.openSite(d.site);
      else if (d.kind === 'plan') for (const [site, plan] of Object.entries(d.plans)) this.sim.setSitePlan(site, plan);
      else this.sim.setMoldBroken(d.mold, d.broken);
    }
  }

  /** Sites whose projects have come in. */
  openSites() {
    return this.sim.sites.filter((s) => s.opened);
  }

  /** Every open site has every piece installed (and at least one is open). */
  done() {
    const open = this.openSites();
    return open.length > 0 && open.every((s) => s.finishedAt !== null);
  }
}
