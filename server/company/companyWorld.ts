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
import type { CompanyEvent, DraftKind, DraftRef, LatLng, NewEvent, Who } from '@/company/types';
import { FACT_EVENTS, dateOfDay, dayOfDate, dayStart, formatDate, worldDay } from '@/company/model';
import { PLAN_KIND_LABEL } from '@/plan/planLook';
import type { MoldKind } from '@/types/factory';
import { World, WORLD_SITES, oldWaySpec, worldFactory, type Decision, type WorldSpec } from '@/company/world';
import { bare, type StoredPlan } from '@/company/plans';
import { planFromNow, type PlanFrom } from '@/plan/fromNow';
import { baseSetup } from '@/plan/planner';
import { DEFAULT_LOCATIONS } from '@/data/geo';
import type { CompanyStore } from './store';
import type { Simulate } from './runner';

const DECISIONS = ['project.added', 'plan.applied', 'mold.broken', 'mold.fixed'] as const;

export const siteDef = (id: string) => worldFactory.sites?.find((s) => s.id === id);
/** The real projects that can come in (the two exported from Buildable). */
export const PROJECTS = WORLD_SITES.map((id) => ({ id, name: siteDef(id)!.name }));
/** Sample customer dates (days after the day a project comes in): Buildable has no dates. */
const SAMPLE_DUE_DAYS: Record<string, number> = { maxima: 35, 'movie-studio': 42 };

/** The projects that can come in, with sample values for what Buildable does not have. */
export function availableProjects(state: { now: number; started: { startDate: string } | null; projects: { id: string }[] }) {
  const start = state.started?.startDate ?? new Date().toISOString().slice(0, 10);
  const today = worldDay(state.now);
  // Maxima first: the order the demo takes them in.
  return [...WORLD_SITES].sort((a, b) => (a === 'maxima' ? -1 : b === 'maxima' ? 1 : 0)).map((id) => {
    const def = siteDef(id)!;
    return {
      id,
      name: def.name,
      pieces: def.pieces.length,
      plantPieces: def.pieces.filter((p) => p.source === 'factory').length,
      weightT: Math.round(def.pieces.reduce((a, p) => a + p.weightT, 0)),
      customerDate: dateOfDay(start, today + (SAMPLE_DUE_DAYS[id] ?? 40)),
      location: DEFAULT_LOCATIONS[def.projectId] ?? DEFAULT_LOCATIONS.plant!,
      inCompany: state.projects.some((p) => p.id === id),
    };
  });
}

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
  makePlan(opts: { who: Who; why?: string; label?: string; with?: NewEvent[]; first?: string } = { who: 'planner' }) {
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
        // "Put this one first": as if its customer needed it today, so the plans that finish it soonest win.
        { ...this.dueDates(extraEvents), ...(opts.first ? { [opts.first]: now } : {}) },
      );
      const { plans, ...outcome } = res.best;
      const day = worldDay(now);
      const date = this.state.started ? dateOfDay(this.state.started.startDate, day) : `Day ${day}`;
      const plan: StoredPlan = {
        id: `plan-${randomUUID().slice(0, 8)}`,
        madeAt: now,
        who: opts.who,
        ...(opts.why ? { why: opts.why } : {}),
        label: opts.label ?? `Plan of ${this.state.started ? formatDate(date) : date}`,
        setup: spec.setup,
        policy: outcome.policy,
        plans,
        with: extraEvents,
        outcome,
        old: bare(res.old),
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

  /**
   * A draft: the best plan from now for a what-if (a project comes in, a mold breaks) or just
   * planned again; it waits for approval ("Use this plan" / Accept) or Not now.
   */
  async makeDraft(
    kind: DraftKind,
    opts: { who: Who; why?: string; project?: { id: string; customerDate?: string | null; location?: LatLng }; mold?: string; fixed?: boolean; first?: string },
  ) {
    const withEvents: NewEvent[] = [];
    if (kind === 'project') {
      if (!opts.project) throw new CompanyError('Which project?');
      withEvents.push(this.projectEvent(opts.project.id, opts.project, opts.who));
    } else if (kind === 'mold') {
      if (!opts.mold) throw new CompanyError('Which mold?');
      const broken = this.state.broken.includes(opts.mold);
      if (!opts.fixed && broken) throw new CompanyError('That mold is already out of service');
      if (opts.fixed && !broken) throw new CompanyError('That mold is in service');
      withEvents.push({ type: opts.fixed ? 'mold.fixed' : 'mold.broken', data: { mold: opts.mold }, who: opts.who });
    }
    const name = kind === 'project' ? siteDef(opts.project!.id)!.name : '';
    const moldName = kind === 'mold' ? this.world().sim.molds.find((m) => m.def.id === opts.mold)?.def.name ?? opts.mold : '';
    if (opts.first && !this.state.projects.some((p) => p.id === opts.first)) throw new CompanyError(`${opts.first} is not one of the projects`);
    const firstName = opts.first ? siteDef(opts.first)?.name : null;
    const label =
      kind === 'project' ? `If we take ${name}` : kind === 'mold' ? `${moldName} ${opts.fixed ? 'back in service' : 'out of service'}` : firstName ? `${firstName} first` : 'Planned again';
    const plan = await this.makePlan({ who: opts.who, why: opts.why, label, with: withEvents, first: opts.first });
    const ref = this.draftRef(plan, kind, opts.project?.id, opts.mold, opts.why ? { who: opts.who, text: opts.why } : undefined);
    this.store.add([{ type: 'draft.made', data: ref, who: opts.who, ...(opts.why ? { why: opts.why } : {}) }]);
    return { plan, draft: ref };
  }

  /** What a draft changes for each project, against the plan in use. */
  private draftRef(plan: StoredPlan, kind: DraftKind, project: string | undefined, mold: string | undefined, reason: DraftRef['reason']): DraftRef {
    const current = this.state.plan ? this.store.plan(this.state.plan.id) : null;
    const finishDay = (t: number | null | undefined) => (t == null ? null : worldDay(t));
    const projects = plan.outcome.sites.map((s) => {
      const p = this.state.projects.find((x) => x.id === s.id);
      const before = current?.outcome.sites.find((x) => x.id === s.id);
      const newOne = plan.with.find((e) => e.type === 'project.added' && (e.data as { project: string }).project === s.id);
      return {
        id: s.id,
        name: s.name,
        before: before ? finishDay(before.finishAt) : null,
        after: finishDay(s.finishAt),
        customerDate: p?.customerDate ?? (newOne ? (newOne.data as { customerDate: string | null }).customerDate : null),
      };
    });
    return {
      planId: plan.id,
      label: plan.label,
      kind,
      ...(project ? { project } : {}),
      ...(mold ? { mold } : {}),
      madeAt: plan.madeAt,
      projects,
      why: this.explain(plan, projects, project),
      ...(reason ? { reason } : {}),
    };
  }

  /** The calculator's why, in plain words. */
  private explain(plan: StoredPlan, projects: DraftRef['projects'], project?: string): string {
    const start = this.state.started?.startDate ?? '2026-01-01';
    const date = (day: number) => formatDate(dateOfDay(start, day));
    const out: string[] = [];
    const fresh = projects.find((p) => p.id === project);
    if (fresh?.after != null) out.push(`${fresh.name} would be ready on ${date(fresh.after)}.`);
    const same = projects.filter((p) => p.id !== project && p.before != null && p.before === p.after);
    if (same.length) out.push(`${same.map((p) => p.name).join(' and ')} ${same.length === 1 ? 'keeps its' : 'keep their'} date.`);
    for (const p of projects) {
      if (p.id === project || p.before == null || p.after == null || p.before === p.after) continue;
      const n = Math.abs(p.after - p.before);
      out.push(`${p.name} moves ${n} ${n === 1 ? 'day' : 'days'} ${p.after > p.before ? 'later' : 'sooner'}, to ${date(p.after)}.`);
    }
    for (const p of projects) {
      if (!p.customerDate || p.after == null) continue;
      const late = p.after - dayOfDate(start, p.customerDate);
      if (late > 0) out.push(`${p.name} would be ${late} ${late === 1 ? 'day' : 'days'} late for the customer's date.`);
    }
    const use = Object.entries(plan.outcome.moldUse) as [MoldKind, number][];
    const busiest = use.sort((a, b) => b[1] - a[1])[0];
    if (busiest && PLAN_KIND_LABEL[busiest[0]]) out.push(`The ${PLAN_KIND_LABEL[busiest[0]]!.toLowerCase()} are the busiest molds (${Math.round(busiest[1] * 100)}% in use).`);
    return out.join(' ');
  }

  /** Discard a draft (Not now). */
  discardDraft(id: string, who: Who, why?: string) {
    return this.exclusive(() => {
      if (!this.state.drafts.some((d) => d.planId === id)) throw new CompanyError('No such draft');
      this.store.add([{ type: 'draft.discarded', data: { planId: id }, who, ...(why ? { why } : {}) }]);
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
