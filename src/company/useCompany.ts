/**
 * The company's state in the app: read from the server (/api/company), changed only through it.
 * Nothing the company knows is kept in the browser. The state is re-read every few seconds, so
 * changes made elsewhere (Claude, another screen) show up here too.
 */
import { create } from 'zustand';
import type { CompanyState, DraftRef, LatLng, NewEvent, Who } from './types';

const API = 'api/company';
const POLL_MS = 3000;

export interface AvailableProject {
  id: string;
  name: string;
  pieces: number;
  plantPieces: number;
  weightT: number;
  /** Sample customer date (Buildable has none). */
  customerDate: string;
  location: LatLng;
  inCompany: boolean;
}

export interface CompanyStore {
  state: CompanyState | null;
  status: 'loading' | 'ready' | 'offline';
  /** Who is using the app (sent with every change). */
  who: Who;
  /** What the server is working on ("Planning…"), or null. */
  busy: string | null;
  /** The last thing that went wrong, in plain words. */
  error: string | null;
  load(): Promise<void>;
  /** Add events on the server; the state comes back with them. */
  add(events: Omit<NewEvent, 'who'>[]): Promise<CompanyState | null>;
  available(): Promise<AvailableProject[]>;
  /** The simulator runs the world on by `days` (test mode). */
  simulate(days: number): Promise<void>;
  /** "What if we take it": a draft with the project in. */
  draftProject(project: string, customerDate: string | null, location?: LatLng): Promise<DraftRef | null>;
  /** Plan again from now (a draft). */
  draftReplan(): Promise<DraftRef | null>;
  /** Use this plan / Accept. */
  apply(planId: string): Promise<boolean>;
  /** Not now. */
  discard(planId: string): Promise<void>;
  /** Start again: an empty factory today. */
  startOver(): Promise<void>;
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const r = await fetch(`${API}${path}`, { ...init, headers: { 'content-type': 'application/json', ...init?.headers } });
  if (!r.ok) {
    let msg = `${r.status}`;
    try {
      msg = ((await r.json()) as { error?: string }).error ?? msg;
    } catch {
      // not JSON
    }
    throw new Error(msg);
  }
  return (await r.json()) as T;
}

const post = <T,>(path: string, body: unknown) => call<T>(path, { method: 'POST', body: JSON.stringify(body) });

export const useCompany = create<CompanyStore>()((set, get) => {
  /** Run a change on the server: busy while it works, the new state (or the error) after. */
  async function change<T extends { state?: CompanyState }>(label: string, fn: () => Promise<T>): Promise<T | null> {
    set({ busy: label, error: null });
    try {
      const r = await fn();
      set({ busy: null, ...(r.state ? { state: r.state, status: 'ready' as const } : {}) });
      return r;
    } catch (err) {
      set({ busy: null, error: (err as Error).message || 'Something went wrong' });
      return null;
    }
  }

  return {
    state: null,
    status: 'loading',
    who: 'owner',
    busy: null,
    error: null,
    load: async () => {
      try {
        const state = await call<CompanyState>('/state');
        const cur = get().state;
        if (!cur || cur.lastEventId !== state.lastEventId || cur.started?.eventId !== state.started?.eventId) set({ state });
        if (get().status !== 'ready') set({ status: 'ready' });
      } catch {
        set({ status: 'offline' });
      }
    },
    add: async (events) => {
      const r = await change('Saving', () => post<{ state: CompanyState }>('/events', { who: get().who, events }));
      return r?.state ?? null;
    },
    available: () => call<AvailableProject[]>('/projects/available'),
    simulate: async (days) => {
      await change(days === 1 ? 'Running the day' : `Running ${days} days`, () => post<{ state: CompanyState }>('/simulate', { days, who: get().who }));
    },
    draftProject: async (project, customerDate, location) => {
      const r = await change('Planning', () =>
        post<{ state: CompanyState; draft: DraftRef }>('/drafts', { kind: 'project', project, customerDate, location, who: get().who }),
      );
      return r?.draft ?? null;
    },
    draftReplan: async () => {
      const r = await change('Planning', () => post<{ state: CompanyState; draft: DraftRef }>('/drafts', { kind: 'replan', who: get().who }));
      return r?.draft ?? null;
    },
    apply: async (planId) => !!(await change('Putting the plan in use', () => post<{ state: CompanyState }>(`/plans/${planId}/apply`, { who: get().who }))),
    discard: async (planId) => {
      await change('Dropping the draft', () => post<{ state: CompanyState }>(`/drafts/${planId}/discard`, { who: get().who }));
    },
    startOver: async () => {
      await change('Starting again', () => post<{ state: CompanyState }>('/start', { who: get().who }));
    },
  };
});

/** Keep the state fresh while the page is open. */
export function pollCompany(): () => void {
  const id = window.setInterval(() => {
    if (document.visibilityState === 'visible' && !useCompany.getState().busy) void useCompany.getState().load();
  }, POLL_MS);
  return () => window.clearInterval(id);
}
