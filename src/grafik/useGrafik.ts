/**
 * The plant calendar in the app: its state comes from the server (/api/company/grafik) and every
 * change goes there as events; nothing is kept only in the browser. While the calendar is open
 * the state is re-read every few seconds, so a change Claude makes shows up at once.
 */
import { create } from 'zustand';
import type { TypeId } from '@/data/realPlant';
import type { GrafikMode, GrafikState, JournalInfo, NewGrafikEvent, ProjectInput } from './model';

const API = 'api/company/grafik';
const POLL_MS = 3000;

/** Who the app's changes are written as (the plant head's screen sets 'vakho'). */
let who = 'owner';
export const setWho = (w: string) => {
  who = w;
};

export interface BuildableSummary {
  id: string;
  name: string;
  fullName: string;
  pieces: number;
  plantPieces: number;
  m3: number;
  byType: { type: TypeId; n: number }[];
  inPlan: boolean;
}

export interface JournalPreview {
  kind: 'journal';
  file: string;
  lastDate: string | null;
  rows: number;
  problems: string[];
  pace: JournalInfo['pace'];
  most: JournalInfo['most'];
  made: number;
  finished: string[];
  projects: { id: string; name: string; left: number; total: number; lastCast: string | null }[];
}

export interface QueuePreview {
  kind: 'queue';
  file: string;
  problems: string[];
  projects: { name: string; total: number; match: string | null; matchName: string | null; types: TypeId[]; newTypes: TypeId[] }[];
}

export type Preview = JournalPreview | QueuePreview;

interface GrafikStore {
  state: GrafikState | null;
  status: 'loading' | 'ready' | 'offline';
  /** What the server is doing ("Saving…"), or null. */
  busy: string | null;
  error: string | null;
  /** The last change, for the "saved" note. */
  saved: number;
  load(): Promise<void>;
  add(events: NewGrafikEvent[], label?: string): Promise<GrafikState | null>;
  start(mode: GrafikMode): Promise<boolean>;
  read(kind: 'journal' | 'queue', file: File): Promise<{ preview: Preview; data: string } | null>;
  save(kind: 'journal' | 'queue', file: string, data: string, pick?: { name: string; into: string | null }[]): Promise<boolean>;
  buildable(): Promise<BuildableSummary[]>;
  buildableProject(id: string, due: string | null): Promise<ProjectInput | null>;
  clearError(): void;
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

function base64(file: File): Promise<string> {
  return new Promise((done, fail) => {
    const r = new FileReader();
    r.onload = () => done(String(r.result).split(',')[1] ?? '');
    r.onerror = () => fail(new Error('Could not read the file'));
    r.readAsDataURL(file);
  });
}

export const useGrafik = create<GrafikStore>()((set, get) => {
  async function change<T>(label: string, fn: () => Promise<T>): Promise<T | null> {
    set({ busy: label, error: null });
    try {
      const r = await fn();
      set({ busy: null });
      return r;
    } catch (err) {
      set({ busy: null, error: (err as Error).message || 'Something went wrong' });
      return null;
    }
  }
  const put = (state: GrafikState) => set({ state, status: 'ready', saved: Date.now() });

  return {
    state: null,
    status: 'loading',
    busy: null,
    error: null,
    saved: 0,
    clearError: () => set({ error: null }),
    load: async () => {
      try {
        const have = get().state?.lastEventId;
        const r = await call<{ state?: GrafikState; same?: boolean }>(have ? `?have=${have}` : '');
        if (r.state) set({ state: r.state });
        if (get().status !== 'ready') set({ status: 'ready' });
      } catch {
        set({ status: 'offline' });
      }
    },
    add: async (events, label = 'Saving') => {
      const r = await change(label, () => post<{ state: GrafikState }>('/events', { who, events }));
      if (r) put(r.state);
      return r?.state ?? null;
    },
    start: async (mode) => {
      const r = await change('Starting over', () => post<{ state: GrafikState }>('/start', { mode, who }));
      if (r) put(r.state);
      return !!r;
    },
    read: async (kind, file) => {
      if (!/\.xlsx$/i.test(file.name)) {
        set({ error: 'An Excel file (.xlsx) is needed' });
        return null;
      }
      const r = await change('Reading the file', async () => {
        const data = await base64(file);
        const { preview } = await post<{ preview: Preview }>('/import', { kind, file: file.name, data, save: false });
        return { preview, data };
      });
      return r;
    },
    save: async (kind, file, data, pick) => {
      const r = await change('Saving', () => post<{ state: GrafikState }>('/import', { kind, file, data, save: true, ...(pick ? { pick } : {}), who }));
      if (r) put(r.state);
      return !!r;
    },
    buildable: () => call<BuildableSummary[]>('/buildable'),
    buildableProject: async (id, due) => {
      try {
        return await call<ProjectInput>(`/buildable/${id}${due ? `?due=${due}` : ''}`);
      } catch (err) {
        set({ error: (err as Error).message });
        return null;
      }
    },
  };
});

/** Re-read the state while the calendar is open. Returns a stop function. */
export function pollGrafik(): () => void {
  void useGrafik.getState().load();
  const timer = setInterval(() => !document.hidden && void useGrafik.getState().load(), POLL_MS);
  return () => clearInterval(timer);
}
