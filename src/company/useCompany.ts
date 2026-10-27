/**
 * The company's state in the app: read from the server (/api/company), changed only by adding
 * events there. Nothing the company knows is kept in the browser.
 */
import { create } from 'zustand';
import type { CompanyState, NewEvent, Who } from './types';

const API = 'api/company';

export interface CompanyStore {
  state: CompanyState | null;
  status: 'loading' | 'ready' | 'offline';
  /** Who is using the app (sent with every change). */
  who: Who;
  load(): Promise<void>;
  /** Add events on the server; the state comes back with them. */
  add(events: Omit<NewEvent, 'who'>[]): Promise<CompanyState | null>;
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const r = await fetch(`${API}${path}`, { ...init, headers: { 'content-type': 'application/json', ...init?.headers } });
  if (!r.ok) throw new Error(`${path}: ${r.status}`);
  return (await r.json()) as T;
}

export const useCompany = create<CompanyStore>()((set, get) => ({
  state: null,
  status: 'loading',
  who: 'owner',
  load: async () => {
    try {
      const state = await call<CompanyState>('/state');
      set({ state, status: 'ready' });
    } catch {
      set({ status: 'offline' });
    }
  },
  add: async (events) => {
    try {
      const r = await call<{ state: CompanyState }>('/events', { method: 'POST', body: JSON.stringify({ who: get().who, events }) });
      set({ state: r.state, status: 'ready' });
      return r.state;
    } catch {
      set({ status: 'offline' });
      return null;
    }
  },
}));
