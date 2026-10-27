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
};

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
