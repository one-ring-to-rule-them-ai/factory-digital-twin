/** Edits to the people and rates (People & cost tab), kept in this browser. */
import { create } from 'zustand';
import type { Edits } from './labour';

const KEY = 'pourline.people.v1';

function load(): Edits {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Edits) : {};
  } catch {
    return {};
  }
}

function save(e: Edits) {
  try {
    if (Object.keys(e).length) localStorage.setItem(KEY, JSON.stringify(e));
    else localStorage.removeItem(KEY);
  } catch {
    // Storage blocked: edits last until the page reloads.
  }
}

interface PeopleState {
  edits: Edits;
  set(key: string, patch: { people?: number; rate?: number }): void;
  reset(): void;
}

export const usePeople = create<PeopleState>()((set, get) => ({
  edits: load(),
  set: (key, patch) => {
    const edits = { ...get().edits, [key]: { ...get().edits[key], ...patch } };
    save(edits);
    set({ edits });
  },
  reset: () => {
    save({});
    set({ edits: {} });
  },
}));
