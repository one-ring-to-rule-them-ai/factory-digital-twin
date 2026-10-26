/**
 * App state (zustand). Shared by the scene (B) and the UI (C).
 * Changes must be ADDITIVE: add fields/actions, never rename or remove.
 *
 * Read with selectors to avoid re-renders: `useTwinStore((s) => s.snapshot.kpis)`.
 * In useFrame / animation loops read without subscribing: `useTwinStore.getState().snapshot`.
 */
import { useEffect } from 'react';
import { create } from 'zustand';
import type { FactoryDef, Scenario, ScenarioResult, Selection, Sim, SimSnapshot } from '@/types/factory';
import { baselineScenario, samplePlant } from '@/data/samplePlant';
import { createSim, runScenario } from '@/sim';

/** Sim-minutes per real second. */
export const SPEEDS = [1, 10, 60, 300] as const;
export type Speed = (typeof SPEEDS)[number];

export const DEFAULT_SEED = 42;

export interface TwinState {
  factory: FactoryDef;
  /** Scenario the live sim is running. */
  scenario: Scenario;
  seed: number;
  sim: Sim;
  snapshot: SimSnapshot;

  playing: boolean;
  speed: Speed;

  selection: Selection | null;
  hover: Selection | null;

  /** What-if being edited in the UI (not yet applied). */
  scenarioDraft: Scenario;
  /** Results of headless runs, in the order they were run. */
  comparison: ScenarioResult[];
  comparing: boolean;

  // actions
  play(): void;
  pause(): void;
  togglePlay(): void;
  setSpeed(speed: Speed): void;
  select(sel: Selection | null): void;
  setHover(sel: Selection | null): void;
  /** Advance the live sim by `realSeconds` of wall time at the current speed. */
  tick(realSeconds: number): void;
  /** Restart the live sim (optionally with another scenario / seed). */
  reset(scenario?: Scenario, seed?: number): void;
  updateDraft(patch: Partial<Scenario>): void;
  resetDraft(): void;
  /** Restart the live sim with the draft scenario. */
  applyDraft(): void;
  /** Run scenarios headless and append results. Defaults: [current scenario, draft], 7 days. */
  runComparison(scenarios?: Scenario[], days?: number): Promise<void>;
  clearComparison(): void;
}

const initialSim = createSim(samplePlant, baselineScenario, DEFAULT_SEED);

export const useTwinStore = create<TwinState>()((set, get) => ({
  factory: samplePlant,
  scenario: baselineScenario,
  seed: DEFAULT_SEED,
  sim: initialSim,
  snapshot: initialSim.snapshot(),

  playing: true,
  speed: 10,

  selection: null,
  hover: null,

  scenarioDraft: structuredClone(baselineScenario),
  comparison: [],
  comparing: false,

  play: () => set({ playing: true }),
  pause: () => set({ playing: false }),
  togglePlay: () => set((s) => ({ playing: !s.playing })),
  setSpeed: (speed) => set({ speed }),
  select: (selection) => set({ selection }),
  setHover: (hover) => {
    const cur = get().hover;
    if (cur?.kind === hover?.kind && cur?.id === hover?.id) return;
    set({ hover });
  },

  tick: (realSeconds) => {
    const { playing, speed, sim } = get();
    if (!playing || realSeconds <= 0) return;
    // Clamp long frames (tab in background) so we never jump hours at once.
    sim.step(Math.min(realSeconds, 0.25) * speed);
    set({ snapshot: sim.snapshot() });
  },

  reset: (scenario, seed) => {
    const sc = scenario ?? get().scenario;
    const sd = seed ?? get().seed;
    const sim = createSim(get().factory, sc, sd);
    set({ scenario: sc, seed: sd, sim, snapshot: sim.snapshot(), selection: null, hover: null });
  },

  updateDraft: (patch) => set((s) => ({ scenarioDraft: { ...s.scenarioDraft, ...patch } })),
  resetDraft: () => set((s) => ({ scenarioDraft: structuredClone(s.scenario) })),
  applyDraft: () => {
    const d = get().scenarioDraft;
    get().reset({ ...d, id: d.id === get().scenario.id ? `${d.id}-applied` : d.id });
  },

  runComparison: async (scenarios, days = 7) => {
    const list = scenarios ?? [get().scenario, get().scenarioDraft];
    set({ comparing: true });
    const results: ScenarioResult[] = [];
    for (const sc of list) {
      // Yield to the browser between runs so the UI can show progress.
      await new Promise((r) => setTimeout(r, 0));
      results.push(runScenario(get().factory, sc, days, get().seed));
    }
    set((s) => ({ comparison: [...s.comparison, ...results], comparing: false }));
  },
  clearComparison: () => set({ comparison: [] }),
}));

/** Drives the live sim with requestAnimationFrame. Mount once (App does). */
export function useSimTicker() {
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    const loop = (now: number) => {
      const dt = (now - last) / 1000;
      last = now;
      useTwinStore.getState().tick(dt);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);
}

// Convenience selectors
export const useSnapshot = () => useTwinStore((s) => s.snapshot);
export const useFactory = () => useTwinStore((s) => s.factory);
export const useSelection = () => useTwinStore((s) => s.selection);
