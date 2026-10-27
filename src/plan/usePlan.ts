/**
 * The planner's state for the UI: the factory setup being planned, the old way and the best plan
 * for it, how many plans were tried, and what each suggested factory change would save.
 *
 * `make()` runs the old way and every candidate plan in Web Workers (in parallel), keeps the best,
 * then tries each suggested change on top of it. Later calls supersede earlier ones.
 */
import { create } from 'zustand';
import {
  CHANGES,
  PLAN_RUNS,
  baseSetup,
  setupAfter,
  changeById,
  daysSaved,
  planAll,
  type PlanOutcome,
  type PlanSetup,
  type Policy,
} from './planner';
import { simulateAsync } from './planAsync';
import { useCompany } from '@/company/useCompany';

export interface Suggestion {
  id: string;
  label: string;
  /** Days sooner than the current plan (negative = later), null while being worked out. */
  days: number | null;
}

export interface PlanState {
  /** Changes applied to the sample factory, by Change id (in the order applied). */
  applied: string[];
  setup: PlanSetup;
  status: 'idle' | 'working' | 'ready';
  progress: { done: number; total: number };
  old: PlanOutcome | null;
  best: PlanOutcome | null;
  /** Every plan tried and how long it took. */
  tried: { policy: Policy; days: number }[];
  suggestions: Suggestion[];
  suggesting: boolean;
  /** Which tab of the plan screen shows. */
  tab: 'plan' | 'people';
  setTab(tab: 'plan' | 'people'): void;
  /** Work out the old way and the best plan for the current setup. */
  make(): Promise<void>;
  /** Apply a suggested change to the factory and plan again. */
  apply(id: string): void;
  /** Take an applied change back off and plan again. */
  remove(id: string): void;
  /** Replace all applied changes (the agent's "apply"), and plan again. */
  setApplied(ids: string[]): void;
  /** Take the changes the company has in effect (from the server), without saving them back. */
  syncApplied(ids: string[]): void;
}

/** Changes in effect are the company's: saved on the server as an event. */
const save = (changes: string[]) => void useCompany.getState().add([{ type: 'factory.changed', data: { changes } }]);

let gen = 0;

export const usePlan = create<PlanState>()((set, get) => ({
  applied: [],
  setup: baseSetup(),
  status: 'idle',
  progress: { done: 0, total: 0 },
  old: null,
  best: null,
  tried: [],
  suggestions: [],
  suggesting: false,
  tab: 'plan',
  setTab: (tab) => set({ tab }),

  make: async () => {
    const my = ++gen;
    const setup = get().setup;
    const total = PLAN_RUNS;
    set({ status: 'working', progress: { done: 0, total }, best: null, old: null, tried: [], suggestions: [], suggesting: false });
    const tick = () => my === gen && set((s) => ({ progress: { done: s.progress.done + 1, total } }));
    const { old, best, tried } = await planAll(setup, (s, p) => simulateAsync(s, p).then((r) => (tick(), r)));
    if (my !== gen) return;
    set({
      status: 'ready',
      old,
      best,
      tried: tried.map((r) => ({ policy: r.policy!, days: r.days })),
    });

    // What each change would save on top of this plan (changes already applied are left out).
    const todo = CHANGES.filter((c) => !get().applied.includes(c.id));
    set({ suggesting: true, suggestions: todo.map((c) => ({ id: c.id, label: c.label, days: null })) });
    await Promise.all(
      todo.map((c) =>
        simulateAsync(c.apply(setup), best.policy).then((r) => {
          if (my !== gen) return;
          set((s) => ({ suggestions: s.suggestions.map((x) => (x.id === c.id ? { ...x, days: daysSaved(best, r) } : x)) }));
        }),
      ),
    );
    if (my === gen) set({ suggesting: false });
  },

  apply: (id) => {
    if (get().applied.includes(id) || !changeById(id)) return;
    const applied = [...get().applied, id];
    set({ applied, setup: setupAfter(applied) });
    save(applied);
    void get().make();
  },
  setApplied: (ids) => {
    const applied = ids.filter((id, i) => changeById(id) && ids.indexOf(id) === i);
    set({ applied, setup: setupAfter(applied) });
    save(applied);
    void get().make();
  },
  syncApplied: (ids) => {
    const applied = ids.filter((id, i) => changeById(id) && ids.indexOf(id) === i);
    if (applied.join('|') === get().applied.join('|')) return;
    set({ applied, setup: setupAfter(applied) });
    if (get().status !== 'idle') void get().make();
  },
  remove: (id) => {
    const applied = get().applied.filter((x) => x !== id);
    set({ applied, setup: setupAfter(applied) });
    save(applied);
    void get().make();
  },
}));
