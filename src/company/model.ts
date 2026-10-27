/**
 * Builds the company's state from its events (a pure fold, the same on the server and in tests).
 */
import type { CompanyEvent, CompanyState, EventType } from './types';
import { MIN_PER_DAY } from '@/lib/time';

/** The world's days turn at 05:00, before the plant plans its day (06:00). Day 1 starts here. */
export const DAY_TURN = 5 * 60;
/** Sim minute when day `day` (1-based) starts in the company's world. */
export const dayStart = (day: number) => (day - 1) * MIN_PER_DAY + DAY_TURN;
/** The world day (1-based) a sim minute falls in. */
export const worldDay = (t: number) => Math.floor((t - DAY_TURN) / MIN_PER_DAY) + 1;

export const emptyState = (): CompanyState => ({
  started: null,
  now: dayStart(1),
  changes: [],
  projects: [],
  plan: null,
  broken: [],
  drafts: [],
  lastEventId: 0,
  eventCount: 0,
});

type Reducer = { [T in EventType]: (s: CompanyState, e: CompanyEvent<T>) => CompanyState };

const reducers: Reducer = {
  'company.started': (_s, e) => ({
    ...emptyState(),
    started: { startDate: e.data.startDate, seed: e.data.seed, eventId: e.id },
  }),
  'factory.changed': (s, e) => ({ ...s, changes: [...e.data.changes] }),
  'project.added': (s, e) =>
    s.projects.some((p) => p.id === e.data.project)
      ? s
      : {
          ...s,
          projects: [
            ...s.projects,
            {
              id: e.data.project,
              name: e.data.name,
              addedAt: e.t,
              customerDate: e.data.customerDate,
              location: e.data.location,
              cast: 0,
              made: 0,
              delivered: 0,
              installed: 0,
              finishedAt: null,
            },
          ],
        },
  // A plan in use makes every draft (made from the world before it) out of date; so does a new day.
  'plan.applied': (s, e) => ({ ...s, plan: { id: e.data.planId, label: e.data.label, appliedAt: e.t }, drafts: [] }),
  'draft.made': (s, e) => ({ ...s, drafts: [...s.drafts.filter((d) => d.planId !== e.data.planId), e.data] }),
  'draft.discarded': (s, e) => ({ ...s, drafts: s.drafts.filter((d) => d.planId !== e.data.planId) }),
  'mold.broken': (s, e) => (s.broken.includes(e.data.mold) ? s : { ...s, broken: [...s.broken, e.data.mold] }),
  'mold.fixed': (s, e) => ({ ...s, broken: s.broken.filter((m) => m !== e.data.mold) }),
  'clock.advanced': (s, e) => ({ ...s, now: Math.max(s.now, e.data.to), drafts: [] }),
  'piece.cast': (s, e) => bump(s, e.data.site, 'cast'),
  'piece.made': (s, e) => bump(s, e.data.site, 'made'),
  'piece.delivered': (s, e) => bump(s, e.data.site, 'delivered'),
  'piece.installed': (s, e) => bump(s, e.data.site, 'installed'),
  'project.finished': (s, e) => ({
    ...s,
    projects: s.projects.map((p) => (p.id === e.data.project ? { ...p, finishedAt: e.t } : p)),
  }),
};

function bump(s: CompanyState, site: string, k: 'cast' | 'made' | 'delivered' | 'installed'): CompanyState {
  return { ...s, projects: s.projects.map((p) => (p.id === site ? { ...p, [k]: p[k] + 1 } : p)) };
}

/** Event types the simulator (or, later, real reports) writes: what happened, not decisions. */
export const FACT_EVENTS: readonly EventType[] = ['piece.cast', 'piece.made', 'piece.delivered', 'piece.installed', 'project.finished'];

/** ISO date of a world day (Day 1 = the start date). */
export function dateOfDay(startDate: string, day: number): string {
  const d = new Date(`${startDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + day - 1);
  return d.toISOString().slice(0, 10);
}

/** "Tue 1 Dec" for an ISO date. */
export function formatDate(iso: string, opts: { year?: boolean } = {}): string {
  const d = new Date(`${iso}T00:00:00Z`);
  const wd = d.toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' });
  const dm = d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC', ...(opts.year ? { year: 'numeric' } : {}) });
  return `${wd} ${dm}`;
}

/** World day of an ISO date. */
export function dayOfDate(startDate: string, date: string): number {
  return Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${startDate}T00:00:00Z`)) / 86_400_000) + 1;
}

/** The state after one more event. */
export function apply(s: CompanyState, e: CompanyEvent): CompanyState {
  const r = reducers[e.type] as (s: CompanyState, e: CompanyEvent) => CompanyState;
  const next = r ? r(s, e) : s;
  return { ...next, lastEventId: e.id, eventCount: e.type === 'company.started' ? 1 : next.eventCount + 1 };
}

/** The state after all these events (oldest first). */
export const buildState = (events: readonly CompanyEvent[]) => events.reduce(apply, emptyState());

/** Event types the app may add itself (the rest come from the server: plans, the simulator). */
export const CLIENT_EVENTS: readonly EventType[] = ['factory.changed'];
