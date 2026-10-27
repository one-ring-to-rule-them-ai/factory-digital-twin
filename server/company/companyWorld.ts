/**
 * The company's world on the server. In test mode the simulator plays the real world: it runs the
 * world day by day and writes what happened (pieces cast, made, delivered, installed) as events.
 * The calculator plans from where the world is now, and a plan that is applied comes into use from
 * now on: everything already made stays as it was.
 *
 * The world is rebuilt from the decisions in the events (projects in, plans applied, molds broken):
 * the same decisions always play out the same way.
 */
import { randomUUID } from 'node:crypto';
import type { CompanyEvent, LatLng, NewEvent, Who } from '@/company/types';
import { FACT_EVENTS, dateOfDay, dayOfDate, dayStart, worldDay } from '@/company/model';
import { World, WORLD_SITES, oldWaySpec, worldFactory, type Decision, type WorldSpec } from '@/company/world';
import { oldWayOf, type StoredPlan } from '@/company/plans';
import { planFromNow, type PlanFrom } from '@/plan/fromNow';
import { baseSetup } from '@/plan/planner';
import { DEFAULT_LOCATIONS } from '@/data/geo';
import type { CompanyStore } from './store';
import type { Simulate } from './runner';

const DECISIONS = ['project.added', 'plan.applied', 'mold.broken', 'mold.fixed'] as const;

export const siteDef = (id: string) => worldFactory.sites?.find((s) => s.id === id);
/** The real projects that can come in (the two exported from Buildable). */
export const PROJECTS = WORLD_SITES.map((id) => ({ id, name: siteDef(id)!.name }));
/** Every mold of the plant (id and name). */
export const moldsOf = (w: World) => w.sim.molds.map((m) => ({ id: m.def.id, name: m.def.name, kind: m.def.kind }));

export class CompanyError extends Error {}

/** The decision an event makes in the world (null: the event changes nothing there). */
function decisionOf(e: Pick<CompanyEvent, 'type' | 'data' | 't'>, plan: (id: string) => StoredPlan | null): Decision | null {
  if (e.type === 'project.added') return { t: e.t, kind: 'open', site: (e.data as { project: string }).project };
  if (e.type === 'mold.broken' || e.type === 'mold.fixed') return { t: e.t, kind: 'mold', mold: (e.data as { mold: string }).mold, broken: e.type === 'mold.broken' };
  if (e.type === 'plan.applied') {
    const p = plan((e.data as { planId: string }).planId);
    return p ? { t: e.t, kind: 'plan', plans: p.plans } : null;
  }
  return null;
}

/** What happened in the world between `a` (inclusive) and `b`, as fact events in time order. */
export function factsBetween(w: World, a: number, b: number): NewEvent[] {
  const out: NewEvent[] = [];
  const inside = (t: number | null | undefined): t is number => t != null && t >= a && t < b;
  for (const s of w.openSites()) {
    const site = s.id;
    s.def.pieces.forEach((p, i) => {
      const mark = p.mark;
      if (inside(s.castAt[i])) out.push({ type: 'piece.cast', t: s.castAt[i]!, data: { site, i, mark, mold: s.mold[i] ?? null }, who: 'simulator' });
      if (inside(s.stackedAt[i])) out.push({ type: 'piece.made', t: s.stackedAt[i]!, data: { site, i, mark }, who: 'simulator' });
      if (inside(s.deliveredAt[i])) out.push({ type: 'piece.delivered', t: s.deliveredAt[i]!, data: { site, i, mark, truck: s.truck[i] ?? null }, who: 'simulator' });
      if (inside(s.installedAt[i])) out.push({ type: 'piece.installed', t: s.installedAt[i]!, data: { site, i, mark }, who: 'simulator' });
    });
    if (inside(s.finishedAt)) out.push({ type: 'project.finished', t: s.finishedAt, data: { project: site }, who: 'simulator' });
  }
  return out.sort((x, y) => x.t! - y.t!);
}

export class CompanyWorld {
  private live: World | null = null;
  private chain: Promise<unknown> = Promise.resolve();

  constructor(
    readonly store: CompanyStore,
    readonly simulate: Simulate,
  ) {}

  /** One change at a time: planning and the clock never interleave. */
  exclusive<T>(fn: () => Promise<T> | T): Promise<T> {
    const run = this.chain.then(fn, fn);
    this.chain = run.catch(() => undefined);
    return run;
  }

  private get state() {
    return this.store.state();
  }

  /** The world as the events describe it (`extra`: decisions of a what-if, on top). */
  spec(extra: Decision[] = []): WorldSpec {
    const decisions = this.store
      .events({ types: [...DECISIONS] })
      .map((e) => decisionOf(e, (id) => this.store.plan(id)))
      .filter((d): d is Decision => d !== null);
    return { seed: this.state.started?.seed ?? 42, setup: baseSetup(), decisions: [...decisions, ...extra] };
  }

  /** The live world, at now. */
  world(): World {
    if (!this.live || this.live.t !== this.state.now) {
      const w = new World(this.spec());
      w.runTo(this.state.now);
      this.live = w;
    }
    return this.live;
  }

  /** Forget the live world (after a new start, or when events were rewritten). */
  reset() {
    this.live = null;
  }

  /**
   * After a restart: if this version of the simulator plays the decisions differently from the
   * facts on record (test mode only), write the facts again from the world. Returns true if it did.
   */
  check(): boolean {
    const w = this.world();
    const differs = this.state.projects.some((p) => {
      const s = w.sim.siteById.get(p.id);
      return !s || s.countInstalled() !== p.installed || s.castAt.filter((x) => x != null).length !== p.cast;
    });
    if (!differs) return false;
    this.store.replace(FACT_EVENTS, factsBetween(w, 0, this.state.now));
    return true;
  }

  /** Run the world on by `days` (whole days, from the start of the next), writing what happened. */
  advance(days: number, who: Who = 'simulator', why?: string) {
    return this.exclusive(() => {
      const n = Math.max(1, Math.min(60, Math.round(days)));
      const w = this.world();
      for (let k = 0; k < n; k++) {
        const from = w.t;
        const to = dayStart(worldDay(from) + 1);
        w.runTo(to);
        this.store.add([...factsBetween(w, from, to), { type: 'clock.advanced', t: to, data: { from, to }, who, ...(why ? { why } : {}) }]);
      }
      return this.state;
    });
  }

  /** The decision events of a what-if (project in, mold broken), checked, at now. */
  private whatIfEvents(events: NewEvent[]): NewEvent[] {
    const s = this.state;
    return events.map((e) => {
      if (e.type === 'project.added') {
        const d = e.data as { project: string };
        if (!siteDef(d.project)) throw new CompanyError(`Unknown project: ${d.project}`);
        if (s.projects.some((p) => p.id === d.project)) throw new CompanyError(`${siteDef(d.project)!.name} is already in`);
      } else if (e.type === 'mold.broken' || e.type === 'mold.fixed') {
        const d = e.data as { mold: string };
        if (!this.world().sim.molds.some((m) => m.def.id === d.mold)) throw new CompanyError(`Unknown mold: ${d.mold}`);
      } else throw new CompanyError(`Not a what-if: ${e.type}`);
      return { ...e, t: s.now };
    });
  }

  /**
   * Work out the best plan from now (with the what-if's events on top, if any) and keep it. It is
   * not in use until it is applied.
   */
  makePlan(opts: { who: Who; why?: string; label?: string; with?: NewEvent[] } = { who: 'planner' }) {
    return this.exclusive(async () => {
      const now = this.state.now;
      const extraEvents = this.whatIfEvents(opts.with ?? []);
      const extra = extraEvents.map((e) => decisionOf({ ...e, t: now }, () => null)).filter((d): d is Decision => d !== null);
      const spec = this.spec(extra);
      if (!spec.decisions.some((d) => d.kind === 'open')) throw new CompanyError('No project yet: add one first');
      const from: PlanFrom = { spec, t: now };
      const oldFrom: PlanFrom = { spec: oldWaySpec(spec), t: now };
      const res = await planFromNow(
        from,
        (p) => this.simulate(from, p),
        () => this.simulate(oldFrom, null),
        this.dueDates(extraEvents),
      );
      const { plans, ...outcome } = res.best;
      const day = worldDay(now);
      const date = this.state.started ? dateOfDay(this.state.started.startDate, day) : `Day ${day}`;
      const plan: StoredPlan = {
        id: `plan-${randomUUID().slice(0, 8)}`,
        madeAt: now,
        who: opts.who,
        ...(opts.why ? { why: opts.why } : {}),
        label: opts.label ?? `Plan of ${date}`,
        setup: spec.setup,
        policy: outcome.policy,
        plans,
        with: extraEvents,
        outcome,
        old: oldWayOf(res.old),
        tried: res.tried.length,
      };
      this.store.savePlan(plan);
      return plan;
    });
  }

  /** When each project is due (end of the customer's date, as a world minute), with a what-if's new project. */
  private dueDates(extra: NewEvent[]): Record<string, number | null> {
    const start = this.state.started?.startDate;
    const out: Record<string, number | null> = {};
    const dates = [
      ...this.state.projects.map((p) => [p.id, p.customerDate] as const),
      ...extra.filter((e) => e.type === 'project.added').map((e) => [(e.data as { project: string }).project, (e.data as { customerDate: string | null }).customerDate] as const),
    ];
    for (const [id, date] of dates) out[id] = start && date ? dayStart(dayOfDate(start, date) + 1) : null;
    return out;
  }

  /** Put a plan in use from now (with the events it was made with). It must be made from now. */
  applyPlan(id: string, who: Who, why?: string) {
    return this.exclusive(() => {
      const plan = this.store.plan(id);
      if (!plan) throw new CompanyError(`No plan ${id}`);
      if (plan.madeAt !== this.state.now) throw new CompanyError('This plan was made on another day: make it again from today');
      if (this.state.plan?.id === id) return this.state;
      const w = this.world();
      const events: NewEvent[] = [...plan.with.map((e) => ({ ...e, who, ...(why ? { why } : {}) })), { type: 'plan.applied', t: this.state.now, data: { planId: id, label: plan.label }, who, ...(why ? { why } : {}) }];
      for (const e of events) {
        const d = decisionOf({ ...e, t: this.state.now } as CompanyEvent, (pid) => (pid === id ? plan : this.store.plan(pid)));
        if (d) w.add(d);
      }
      this.store.add(events);
      return this.state;
    });
  }

  /** A project's "came in" event, with its customer's date and location (sample values if not given). */
  projectEvent(project: string, opts: { customerDate?: string | null; location?: LatLng } = {}, who: Who = 'owner'): NewEvent {
    const def = siteDef(project);
    if (!def) throw new CompanyError(`Unknown project: ${project}`);
    const loc = opts.location ?? DEFAULT_LOCATIONS[def.projectId] ?? DEFAULT_LOCATIONS.plant!;
    return { type: 'project.added', data: { project, name: def.name, customerDate: opts.customerDate ?? null, location: loc }, who };
  }
}
