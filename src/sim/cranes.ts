/**
 * Cranes: the bridge moves along x and the trolley along z at the same time, both at the
 * crane's speed. A lift is: travel empty -> hook on (hook lowers and rises) -> carry -> set down.
 */
import type { CraneDef, CraneTask, FactoryDef, Scenario, Vec2 } from '@/types/factory';
import { approach } from './geometry';
import type { CraneReq, CraneRt } from './model';
import { C } from './model';
import { RollingMean } from './stats';

const HOOK_LOW = 1.2;

export const travelHeight = (c: CraneRt): number => c.runway.height - 1.5;

/**
 * Build cranes for a scenario. Only the first `hallCranes` overhead cranes (and `yardCranes`
 * gantries) run; a crane that is switched off hands its stations and runway to the nearest
 * running crane on the same rails, so the plant can still work with one hall crane.
 */
export function makeCranes(f: FactoryDef, sc: Scenario): CraneRt[] {
  const out: CraneRt[] = f.cranes.map((def) => ({
    def,
    enabled: false,
    runway: { ...def.runway },
    serves: new Set(def.serves),
    x: def.home.x,
    z: def.home.z,
    hookY: def.runway.height - 1.5,
    status: 'idle',
    queue: [],
    util: 0,
    waits: new RollingMean(C.waitWindow),
    liftsToday: 0,
  }));
  for (const kind of ['overhead', 'gantry'] as const) {
    const group = out.filter((c) => c.def.kind === kind);
    if (group.length === 0) continue;
    const want = kind === 'overhead' ? sc.hallCranes : sc.yardCranes;
    const n = Math.min(group.length, Math.max(1, Math.round(want)));
    const on = group.slice(0, n);
    for (const c of on) c.enabled = true;
    for (const off of group.slice(n)) {
      const heir = nearest(on, off.def);
      for (const s of off.serves) heir.serves.add(s);
      heir.runway.xMin = Math.min(heir.runway.xMin, off.runway.xMin);
      heir.runway.xMax = Math.max(heir.runway.xMax, off.runway.xMax);
      heir.runway.zMin = Math.min(heir.runway.zMin, off.runway.zMin);
      heir.runway.zMax = Math.max(heir.runway.zMax, off.runway.zMax);
    }
  }
  return out;
}

function nearest(cands: CraneRt[], def: CraneDef): CraneRt {
  let best = cands[0]!;
  for (const c of cands) {
    if (Math.abs(c.def.home.x - def.home.x) < Math.abs(best.def.home.x - def.home.x)) best = c;
  }
  return best;
}

/** Queue a lift on the least busy running crane that serves the station. */
export function assignCrane(cranes: CraneRt[], req: CraneReq): CraneRt | undefined {
  let best: CraneRt | undefined;
  let bestLoad = Infinity;
  for (const c of cranes) {
    if (!c.enabled || !c.serves.has(req.stationId)) continue;
    const load = c.queue.length + (c.cur ? 1 : 0);
    if (load < bestLoad) {
      best = c;
      bestLoad = load;
    }
  }
  best?.queue.push(req);
  return best;
}

function takeNext(c: CraneRt, allow?: (r: CraneReq) => boolean): CraneReq | undefined {
  let bi = -1;
  for (let i = 0; i < c.queue.length; i++) {
    const r = c.queue[i]!;
    if (allow && !allow(r)) continue;
    const b = bi >= 0 ? c.queue[bi]! : undefined;
    if (!b || r.priority > b.priority || (r.priority === b.priority && r.createdAt < b.createdAt)) bi = i;
  }
  return bi >= 0 ? c.queue.splice(bi, 1)[0] : undefined;
}

/** Move the hook toward `target` (clamped to the runway); true when there. */
function moveTo(c: CraneRt, target: Vec2, dt: number): boolean {
  const tx = Math.min(c.runway.xMax, Math.max(c.runway.xMin, target.x));
  const tz = Math.min(c.runway.zMax, Math.max(c.runway.zMin, target.z));
  const step = c.def.speedMPerMin * dt;
  c.x = approach(c.x, tx, step);
  c.z = approach(c.z, tz, step);
  return c.x === tx && c.z === tz;
}

/** Hook height during a hook phase: down to the load and back up (V shape over 0..1). */
const hookV = (top: number, f: number): number => top - (top - HOOK_LOW) * (1 - Math.abs(2 * f - 1));

/**
 * Advance one crane by `dt` minutes. Call only while it can work (enabled, not down). Off shift
 * pass `allow` to only start lifts that cannot wait (concrete for a pour in progress).
 */
export function stepCrane(
  c: CraneRt,
  dt: number,
  t: number,
  stationWaits: (stationId: string, w: number) => void,
  allow?: (r: CraneReq) => boolean,
): void {
  const top = travelHeight(c);
  if (!c.cur) {
    const next = takeNext(c, allow);
    if (!next) {
      c.status = 'idle';
      c.hookY = top;
      return;
    }
    next.startedAt = t;
    next.from = { x: c.x, z: c.z };
    next.phase = 'toPick';
    next.phaseT = 0;
    c.waits.push(t - next.createdAt);
    stationWaits(next.stationId, t - next.createdAt);
    c.cur = next;
    c.liftsToday += 1;
  }
  const r = c.cur;
  switch (r.phase) {
    case 'toPick':
      c.status = 'moving';
      c.hookY = top;
      if (moveTo(c, r.pick(), dt)) {
        r.phase = 'pick';
        r.phaseT = 0;
      }
      return;
    case 'pick': {
      c.status = 'lifting';
      r.phaseT += dt;
      const f = Math.min(1, r.phaseT / r.pickMin);
      c.hookY = hookV(top, f);
      if (!r.attached && f >= 0.5) {
        r.attached = true;
        r.onAttach?.(c);
      }
      if (f >= 1) {
        r.phase = 'carry';
        r.phaseT = 0;
      }
      return;
    }
    case 'carry':
      c.status = 'moving';
      c.hookY = top;
      if (moveTo(c, r.drop(), dt)) {
        r.phase = 'drop';
        r.phaseT = 0;
      }
      return;
    case 'drop': {
      c.status = 'lifting';
      r.phaseT += dt;
      const f = Math.min(1, r.phaseT / r.dropMin);
      c.hookY = hookV(top, f);
      if (!r.released && f >= 0.5) {
        r.released = true;
        r.onRelease?.(c);
      }
      if (f >= 1) {
        c.cur = undefined;
        c.hookY = top;
        c.status = 'idle';
      }
      return;
    }
  }
}

/** Public view of the current lift. */
export function craneTask(c: CraneRt): CraneTask | undefined {
  const r = c.cur;
  if (!r) return undefined;
  const base = { toPick: 0, pick: 0.25, carry: 0.5, drop: 0.75 }[r.phase];
  const within =
    r.phase === 'pick' ? r.phaseT / r.pickMin : r.phase === 'drop' ? r.phaseT / r.dropMin : r.phase === 'carry' ? 0.5 : 0.5;
  const to = r.attached ? r.drop() : r.pick();
  return {
    kind: r.taskKind,
    pieceId: r.pieceId,
    from: { ...r.from },
    to: { x: to.x, z: to.z },
    progress: Math.min(1, base + 0.25 * Math.min(1, within)),
    cargo: r.cargo,
    phase: r.phase,
    stationId: r.stationId,
  };
}
