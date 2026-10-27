/**
 * Plays the company's world in the app: the same spec as the server (GET /api/company/world), run
 * up to now, so the map and the 3D view show exactly what the server's world holds. Past now the
 * live view goes on with the plan in use (the forecast).
 *
 * When the server's world changes (a project comes in, a plan is applied, a new day), the new
 * decisions are added to the world in the app if they come after where it is; otherwise it is
 * played again from Day 1, in slices, so the page never freezes.
 */
import { World, type Decision, type WorldSpec } from './world';
import { useCompany } from './useCompany';
import type { CompanyState } from './types';
import { onRebuildWorld, useTwinStore } from '@/store/useTwinStore';
import { MIN_PER_DAY } from '@/lib/time';

let current: { spec: WorldSpec; world: World } | null = null;
let gen = 0;

const key = (d: Decision) => JSON.stringify(d);
const nextFrame = () => new Promise<void>((r) => setTimeout(r, 0));

/** Run `w` to `t` in slices of half a day, yielding to the page in between. False if superseded. */
async function catchUp(w: World, t: number, my: number): Promise<boolean> {
  while (w.t < t) {
    w.runTo(Math.min(t, w.t + MIN_PER_DAY / 2));
    await nextFrame();
    if (my !== gen) return false;
  }
  return true;
}

/** Bring the app's world in line with the server's. `rebuild`: play it again from Day 1 at now. */
export async function syncWorld(rebuild = false): Promise<void> {
  const my = ++gen;
  let r: { spec: WorldSpec; now: number };
  try {
    const res = await fetch('api/company/world');
    if (!res.ok) return;
    r = (await res.json()) as { spec: WorldSpec; now: number };
  } catch {
    return;
  }
  if (my !== gen) return;
  const twin = useTwinStore.getState();
  const showing = twin.world && current && twin.world === current.world;
  const old = current?.spec;
  const sameBase = !!old && old.seed === r.spec.seed && JSON.stringify(old.setup) === JSON.stringify(r.spec.setup);
  const prefix = sameBase && old!.decisions.length <= r.spec.decisions.length && old!.decisions.every((d, k) => key(d) === key(r.spec.decisions[k]!));
  const added = prefix ? r.spec.decisions.slice(old!.decisions.length) : [];
  const w = current?.world;
  if (!rebuild && showing && w && prefix && added.every((d) => d.t >= w.t)) {
    // The new decisions come after where the app's world is: add them and run on to now.
    for (const d of added) w.add(d);
    current = { spec: r.spec, world: w };
    if (w.t < r.now) {
      useTwinStore.getState().setSyncing(true);
      const ok = await catchUp(w, r.now, my);
      if (ok) useTwinStore.getState().setSyncing(false);
      if (ok) useTwinStore.getState().setWorld(w);
    } else if (added.length) useTwinStore.getState().setWorld(w);
    return;
  }
  if (!rebuild && showing && w && prefix && !added.length && w.t >= r.now) return;
  // Play it again from Day 1.
  const fresh = new World(r.spec);
  useTwinStore.getState().setSyncing(true);
  if (!(await catchUp(fresh, r.now, my))) return;
  current = { spec: r.spec, world: fresh };
  useTwinStore.getState().setSyncing(false);
  if (useTwinStore.getState().live === 'today') useTwinStore.getState().setWorld(fresh);
}

/**
 * Show the world at sim minute `t`: later than where the app's world is, it runs on (past now that
 * is the plan in use); earlier, it is played again from Day 1. The live view pauses there.
 */
export async function showAt(t: number): Promise<void> {
  if (!current) return;
  const my = ++gen;
  const twin = useTwinStore.getState();
  twin.pause();
  const target = Math.max(0, Math.round(t));
  let w = twin.world === current.world ? current.world : null;
  if (!w || target < w.t) {
    w = new World(current.spec);
  }
  useTwinStore.getState().setSyncing(true);
  if (!(await catchUp(w, target, my))) return;
  current = { spec: current.spec, world: w };
  useTwinStore.getState().setSyncing(false);
  useTwinStore.getState().setWorld(w);
  useTwinStore.getState().pause();
}

const stateKey = (s: CompanyState | null) =>
  s ? [s.started?.eventId, s.now, s.plan?.id, s.projects.map((p) => p.id).join(','), s.broken.join(',')].join('|') : '';

/** Keep the app's world in line with the company's state. Returns an unsubscribe function. */
export function followCompany(): () => void {
  let last = stateKey(useCompany.getState().state);
  if (last) void syncWorld();
  onRebuildWorld(() => void syncWorld(true));
  return useCompany.subscribe((c) => {
    const k = stateKey(c.state);
    if (k === last) return;
    const restarted = !!last && last.split('|')[0] !== k.split('|')[0];
    last = k;
    void syncWorld(restarted);
  });
}
