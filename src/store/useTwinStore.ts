/**
 * App state (zustand). Shared by the scene (B) and the UI (C).
 * Changes must be ADDITIVE: add fields/actions, never rename or remove.
 *
 * The sim advances every animation frame, but the store's `snapshot` (what the HUD renders) is only
 * published a few times a second: panels cannot be read faster and re-rendering them every frame
 * costs a lot on slow laptops. The 3D scene animates from `liveSnapshot()`, the newest frame.
 *
 * Read with selectors to avoid re-renders: `useTwinStore((s) => s.snapshot.kpis)`.
 * In useFrame / animation loops read without subscribing: `liveSnapshot()`.
 */
import { useEffect } from 'react';
import { create } from 'zustand';
import type { FactoryDef, Scenario, ScenarioResult, Selection, Sim, SimSnapshot } from '@/types/factory';
import { plantFromZero } from '@/data/sites';
import { createSim } from '@/sim';
import { runScenarioAvgAsync } from '@/sim/runAsync';
import { PLAN_SIM_OPTS, baseSetup, planFactory, planScenario, type PlanSetup, type Policy } from '@/plan/planner';
import { World, worldFactory } from '@/company/world';

/** Sim-minutes per real second. */
export const SPEEDS = [1, 10, 60, 300, 720] as const;
export type Speed = (typeof SPEEDS)[number];

export const DEFAULT_SEED = 42;

/** Speed of the "build from zero" demo: both buildings go up in about two minutes. */
export const DEMO_SPEED: Speed = 720;

/** The speeds offered: the demo speed only while the demo runs (it would crowd the top bar otherwise). */
const EVERYDAY_SPEEDS: readonly Speed[] = SPEEDS.filter((s) => s !== DEMO_SPEED);
export const speedsFor = (demo: boolean): readonly Speed[] => (demo ? SPEEDS : EVERYDAY_SPEEDS);

/** What-if runs are averaged over this many seeds (DEFAULT_SEED, +1, ...) so noise does not read as a result. */
export const COMPARE_SEEDS = 3;

/** How often the HUD copy of the snapshot is refreshed while playing, ms. */
const UI_PUBLISH_MS = 150;

/** Newest per-frame snapshot (not reactive). */
const live = { snapshot: null as SimSnapshot | null, publishedAt: 0 };

/** The newest sim frame, for animation loops. Falls back to the store copy (e.g. after a scripted step). */
export function liveSnapshot(): SimSnapshot {
  const stored = useTwinStore.getState().snapshot;
  const l = live.snapshot;
  return l && l.t >= stored.t && useTwinStore.getState().sim === liveSim ? l : stored;
}
let liveSim: Sim | null = null;
/** Sim minutes owed to a plan run, below one whole minute. */
let stepCarry = 0;

/** What the 3D view and the left rail show: the plant, or one of its building sites (SiteDef id). */
export type Place = 'factory' | (string & {});

/** The place a selection lives in. */
export function placeOf(sel: Selection): Place {
  if (sel.kind === 'person') {
    const place = sel.id.split(':')[1]!;
    return place === 'plant' ? 'factory' : place;
  }
  return sel.kind === 'sitePiece' || sel.kind === 'siteCrane' ? sel.id.split(':')[0]! : 'factory';
}

export interface TwinState {
  factory: FactoryDef;
  place: Place;
  /** The building site whose full piece table is open (over the 3D view), or null. */
  pieceTable: string | null;
  /**
   * What the live sim runs: the company's world ('today': the same world as the server, from its
   * events; past now it follows the plan in use), or both buildings from empty sites by the
   * planner's plan or the old way (only the two sites, sample plant).
   */
  live: 'today' | 'plan' | 'old';
  /** The company's world the live sim belongs to (live 'today'). */
  world: World | null;
  /** The company's world is being played up to now (the scene waits). */
  syncing: boolean;
  /** Show this company world (built and played to now by src/company/worldSync.ts). */
  setWorld(world: World): void;
  setSyncing(on: boolean): void;
  /** Demo: both buildings start from an empty site and the sim runs fast, to watch them go up. */
  demo: boolean;
  /** The plan screen is on screen (over the 3D view and the map). */
  planOpen: boolean;
  /** The map of the plant and its sites is on screen (over the 3D view). The app opens on it. */
  mapOpen: boolean;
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
  /** Selecting something in another place switches to it. */
  select(sel: Selection | null): void;
  /** Switch the view between the plant and a building site (clears the selection). */
  setPlace(place: Place): void;
  /** Start the "build from zero" demo (true), or go back to today's state (false). Restarts the sim. */
  setDemo(on: boolean): void;
  /** Run the plan or the old way live from empty sites (fast), or go back to today's state. */
  setLive(way: 'today' | 'plan' | 'old', run?: { setup: PlanSetup; policy: Policy | null }): void;
  /** Open the full piece table of a building site, or close it (null). */
  setPieceTable(siteId: string | null): void;
  /** Show the plan screen (true) or close it (false: back to what was under it). */
  setPlanOpen(open: boolean): void;
  /** Show the map (true) or go back to the 3D view of the current place (false). */
  setMapOpen(open: boolean): void;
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

/** Until the company's world comes from the server: an empty factory on Day 1. */
const initialWorld = new World({ seed: DEFAULT_SEED, setup: baseSetup(), decisions: [] });
const initialSim = initialWorld.sim;

/** Called to rebuild the company's world at now (set by worldSync). */
let rebuildWorld: (() => void) | null = null;
export const onRebuildWorld = (fn: () => void) => (rebuildWorld = fn);

export const useTwinStore = create<TwinState>()((set, get) => ({
  factory: worldFactory,
  world: initialWorld,
  syncing: false,
  setWorld: (world) => {
    const snapshot = world.sim.snapshot();
    live.snapshot = snapshot;
    liveSim = world.sim;
    stepCarry = 0;
    set({ world, sim: world.sim, snapshot, factory: worldFactory, scenario: world.sim.scenario, live: 'today', demo: false });
  },
  setSyncing: (syncing) => set({ syncing }),
  place: 'factory',
  demo: false,
  live: 'today',
  pieceTable: null,
  planOpen: false,
  mapOpen: typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('view') !== '3d',
  scenario: initialSim.scenario,
  seed: DEFAULT_SEED,
  sim: initialSim,
  snapshot: initialSim.snapshot(),

  playing: true,
  speed: 10,

  selection: null,
  hover: null,

  scenarioDraft: structuredClone(initialSim.scenario),
  comparison: [],
  comparing: false,

  play: () => set({ playing: true }),
  // Pausing publishes the newest frame so the panels match the scene exactly.
  pause: () => set((s) => ({ playing: false, snapshot: liveSim === s.sim && live.snapshot ? live.snapshot : s.snapshot })),
  togglePlay: () =>
    set((s) => ({ playing: !s.playing, snapshot: liveSim === s.sim && live.snapshot ? live.snapshot : s.snapshot })),
  setSpeed: (speed) => set({ speed }),
  select: (selection) => {
    if (!selection) return set({ selection });
    const place = placeOf(selection);
    set(place === get().place ? { selection, mapOpen: false, planOpen: false } : { selection, place, mapOpen: false, planOpen: false, pieceTable: null, hover: null });
  },
  setPlace: (place) => {
    if (place === get().place) return set({ mapOpen: false, planOpen: false });
    set({ place, mapOpen: false, planOpen: false, pieceTable: null, selection: null, hover: null });
  },
  setPieceTable: (pieceTable) => set({ pieceTable }),
  setDemo: (demo) => {
    if (!demo) return get().setLive('today');
    set({ demo, live: 'plan', world: null, factory: plantFromZero, comparison: [] });
    get().reset(planScenario(baseSetup()));
    set({ playing: true, speed: DEMO_SPEED });
  },
  setLive: (live, run) => {
    if (live === 'today' || !run) {
      set({ live: 'today', demo: false, factory: worldFactory, comparison: [], pieceTable: null, playing: true, speed: 10 });
      rebuildWorld?.();
      return;
    }
    const factory = planFactory(live === 'plan' ? run.policy : null);
    set({ live, demo: true, world: null, factory, comparison: [], pieceTable: null });
    get().reset(planScenario(run.setup));
    set({ playing: true, speed: DEMO_SPEED });
  },
  setMapOpen: (mapOpen) =>
    set(mapOpen ? { mapOpen, planOpen: false, pieceTable: null, selection: null, hover: null } : { mapOpen }),
  setPlanOpen: (planOpen) => set(planOpen ? { planOpen, pieceTable: null, selection: null, hover: null } : { planOpen }),
  setHover: (hover) => {
    const cur = get().hover;
    if (cur?.kind === hover?.kind && cur?.id === hover?.id) return;
    set({ hover });
  },

  tick: (realSeconds) => {
    const { playing, speed, sim, world, syncing } = get();
    if (!playing || realSeconds <= 0 || syncing) return;
    // Clamp long frames (tab in background) so we never jump hours at once.
    const minutes = Math.min(realSeconds, 0.25) * speed;
    if (world && world.sim === sim) {
      // The company's world steps in whole minutes, as on the server, and applies its decisions.
      stepCarry += minutes;
      const whole = Math.floor(stepCarry);
      stepCarry -= whole;
      if (whole > 0) world.runTo(world.t + whole);
    } else if (get().live === 'today') sim.step(minutes);
    else {
      // A plan run steps in whole minutes, as the planner did, so it ends on the days the plan says.
      stepCarry += minutes;
      const whole = Math.floor(stepCarry);
      stepCarry -= whole;
      if (whole > 0) sim.step(whole);
    }
    const snap = sim.snapshot();
    live.snapshot = snap;
    liveSim = sim;
    const now = performance.now();
    if (now - live.publishedAt >= UI_PUBLISH_MS) {
      live.publishedAt = now;
      set({ snapshot: snap });
    }
  },

  reset: (scenario, seed) => {
    if (get().world && !scenario && !seed) {
      rebuildWorld?.();
      return;
    }
    const sc = scenario ?? get().scenario;
    const sd = seed ?? get().seed;
    // Plan runs start on Day 1 with empty sites, like the planner's own runs.
    const sim = createSim(get().factory, sc, sd, get().live === 'today' ? undefined : PLAN_SIM_OPTS);
    const snapshot = sim.snapshot();
    live.snapshot = snapshot;
    liveSim = sim;
    set({ scenario: sc, seed: sd, sim, snapshot, selection: null, hover: null });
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
    // Runs in Web Workers (in parallel), so the scene and the panels keep moving meanwhile.
    const seeds = Array.from({ length: COMPARE_SEEDS }, (_, i) => get().seed + i);
    const factory = get().factory;
    const results = await Promise.all(list.map((sc) => runScenarioAvgAsync(factory, sc, days, seeds)));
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
