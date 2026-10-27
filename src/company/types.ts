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
  /** A project comes in (from Buildable): its site opens. */
  'project.added': { project: string; name: string; customerDate: string | null; location: LatLng };
  /** A plan comes into use (stored in the plans table under `planId`). */
  'plan.applied': { planId: string; label: string };
  /** A mold breaks (out of service), or is back in service. */
  'mold.broken': { mold: string };
  'mold.fixed': { mold: string };
  /** The world ran from `from` to `to` (the simulator, or real reports up to then). */
  'clock.advanced': { from: number; to: number };
  /** What happened to a piece (`i`: index into the site's pieces). */
  'piece.cast': { site: string; i: number; mark: string; mold: string | null };
  'piece.made': { site: string; i: number; mark: string };
  'piece.delivered': { site: string; i: number; mark: string; truck: string | null };
  'piece.installed': { site: string; i: number; mark: string };
  /** Every piece of the project is installed. */
  'project.finished': { project: string };
  /** A draft plan: a what-if, waiting for approval (stored in the plans table). */
  'draft.made': DraftRef;
  /** Not now: the draft is dropped. */
  'draft.discarded': { planId: string };
}

/** What a draft is about. */
export type DraftKind = 'project' | 'mold' | 'replan';

/** A draft plan as the state lists it: what it would change for each project. */
export interface DraftRef {
  planId: string;
  label: string;
  kind: DraftKind;
  /** The project it takes (kind 'project') or the mold that broke (kind 'mold'). */
  project?: string;
  mold?: string;
  madeAt: number;
  /** Per project: finish day with the plan in use now ("before", null for a new project) and with the draft. */
  projects: { id: string; name: string; before: number | null; after: number | null; customerDate: string | null }[];
  /** The calculator's why, in plain words. */
  why: string;
  /** Who asked for it and their reason ("Claude: the customer called"), if they gave one. */
  reason?: { who: Who; text: string };
}

export type LatLng = readonly [lat: number, lng: number];

/** A project in the company. */
export interface ProjectState {
  id: string;
  name: string;
  /** When it came in (sim minute). */
  addedAt: number;
  /** The customer's date (ISO), if they gave one. */
  customerDate: string | null;
  location: LatLng;
  /** Pieces cast, made (ready in the yard), delivered and installed so far. */
  cast: number;
  made: number;
  delivered: number;
  installed: number;
  finishedAt: number | null;
}

/** A plan in use (its full content is in the plans table). */
export interface PlanRef {
  id: string;
  label: string;
  appliedAt: number;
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
  /** Projects in the order they came in. */
  projects: ProjectState[];
  /** The plan in use, or null (no project yet). */
  plan: PlanRef | null;
  /** Molds out of service. */
  broken: string[];
  /** Draft plans waiting for approval (they are made from now: a new day drops them). */
  drafts: DraftRef[];
  /** Id of the newest event. */
  lastEventId: number;
  /** Events since the last start. */
  eventCount: number;
}
