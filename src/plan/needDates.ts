/**
 * When each crane would need each piece if it never waited: walk the erection order, one lift after
 * another, inside the site's working hours. Pieces cast in place need no crane time.
 */
import type { SiteDef } from '@/types/factory';
import { MIN_PER_DAY } from '@/lib/time';

/** The next minute at or after `t` that is inside the site's shift. */
export function onShiftFrom(site: SiteDef, t: number): number {
  const day = Math.floor(t / MIN_PER_DAY) * MIN_PER_DAY;
  const start = day + site.shift.startHour * 60;
  const end = day + site.shift.endHour * 60;
  if (t < start) return start;
  if (t >= end) return start + MIN_PER_DAY;
  return t;
}

/**
 * Sim minute the crane would start each piece (index into site.pieces) at full speed from `from`.
 * Pieces marked `done` (already installed) take no crane time.
 */
export function idealNeedTimes(site: SiteDef, from: number, done?: readonly boolean[]): number[] {
  const need: number[] = new Array(site.pieces.length).fill(from);
  let t = onShiftFrom(site, from);
  for (const i of site.order) {
    if (done?.[i]) continue;
    const p = site.pieces[i]!;
    t = onShiftFrom(site, t);
    need[i] = t;
    if (p.source === 'site') continue;
    let left = site.crane.liftMinutes[p.kind] ?? site.crane.liftMinutes.default;
    // A lift that runs past the end of the shift finishes the next morning.
    while (left > 0) {
      t = onShiftFrom(site, t);
      const end = Math.floor(t / MIN_PER_DAY) * MIN_PER_DAY + site.shift.endHour * 60;
      const step = Math.min(left, end - t);
      t += step;
      left -= step;
    }
  }
  return need;
}

/** The latest minute at or before `t` that is inside the site's shift (shift end counts as inside). */
function onShiftBefore(site: SiteDef, t: number): number {
  const day = Math.floor(t / MIN_PER_DAY) * MIN_PER_DAY;
  const start = day + site.shift.startHour * 60;
  const end = day + site.shift.endHour * 60;
  if (t > end) return end;
  if (t <= start) return end - MIN_PER_DAY;
  return t;
}

/**
 * The latest the crane can start each piece and still put the last one in by `finish`, working
 * without gaps in the erection order, each lift taking `slack` times its usual minutes.
 * The plan uses it to have pieces made just before the crane lifts them.
 */
export function latestNeedTimes(site: SiteDef, finish: number, slack = 1, done?: readonly boolean[]): number[] {
  const need: number[] = new Array(site.pieces.length).fill(finish);
  let t = onShiftBefore(site, finish);
  for (let k = site.order.length - 1; k >= 0; k--) {
    const i = site.order[k]!;
    if (done?.[i]) continue;
    const p = site.pieces[i]!;
    let left = p.source === 'site' ? 0 : (site.crane.liftMinutes[p.kind] ?? site.crane.liftMinutes.default) * slack;
    while (left > 0) {
      t = onShiftBefore(site, t);
      const start = Math.floor((t - 1) / MIN_PER_DAY) * MIN_PER_DAY + site.shift.startHour * 60;
      const step = Math.min(left, t - start);
      t -= step;
      left -= step;
    }
    need[i] = t;
  }
  return need;
}
