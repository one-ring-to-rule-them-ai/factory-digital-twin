/**
 * The company model: everything that happens is an event, and the state of the company (projects,
 * pieces, molds, plans, today's date) is built from the events. One source of truth on the server;
 * every screen reads it. Shared by the server (server/company) and the app.
 *
 * Times: `t` is a sim minute of the company's world (t = 0 is Day 1 00:00, Day 1 is the date the
 * company was started).
 */

/** Who did it: a person's role, Claude, or the simulator playing the real world. */
export type Who = 'owner' | 'planner' | 'claude' | 'simulator' | 'system';

/** What each kind of event carries. */
export interface EventData {
  /** A fresh start: an empty factory on `startDate` (Day 1). Everything before it is history. */
  'company.started': { startDate: string; seed: number };
  /** Factory changes in effect (change ids, see src/plan/planner.ts `changeById`). */
  'factory.changed': { changes: string[] };
}

export type EventType = keyof EventData;

export interface CompanyEvent<T extends EventType = EventType> {
  id: number;
  /** Wall clock, ISO. */
  at: string;
  /** World time (sim minute) it happened at. */
  t: number;
  type: T;
  data: EventData[T];
  who: Who;
  why?: string;
}

/** An event to add (the store gives it its id and wall time; `t` defaults to the world's now). */
export interface NewEvent<T extends EventType = EventType> {
  type: T;
  data: EventData[T];
  who: Who;
  why?: string;
  t?: number;
}

export interface CompanyState {
  /** When the company (its world) started, or null before the first start. */
  started: { startDate: string; seed: number; eventId: number } | null;
  /** The world's now (sim minute). */
  now: number;
  /** Factory changes in effect. */
  changes: string[];
  /** Id of the newest event. */
  lastEventId: number;
  /** Events since the last start. */
  eventCount: number;
}
