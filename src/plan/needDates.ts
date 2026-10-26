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

/** Sim minute the crane would start each piece (index into site.pieces) at full speed from `from`. */
export function idealNeedTimes(site: SiteDef, from: number): number[] {
  const need: number[] = new Array(site.pieces.length).fill(from);
  let t = onShiftFrom(site, from);
  for (const i of site.order) {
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
