/**
 * The site's plan by place: the building cut along its long side into a few work zones (named by
 * their grid axes, e.g. "1–10"), and for each zone when its first and last piece
 * go up and how many are up by a given day. Straight from the flow's erection days (flow.ts).
 */
import type { ProjectData } from '@/data/projectData';
import type { SiteFlow } from './flow';

export interface SiteZone {
  name: string;
  /** The plant's pieces to put up in the zone. */
  total: number;
  /** Day index (into the flow's dates) of its first and last lift; -1: none in the plan. */
  first: number;
  last: number;
  /** Pieces up by the end of day k. */
  upBy(k: number): number;
}

/** The grid axis nearest to a position along the building. */
function axisAt(lines: readonly { name: string; pos: number }[], v: number) {
  let best = lines[0];
  for (const l of lines) if (best && Math.abs(l.pos - v) < Math.abs(best.pos - v)) best = l;
  return best?.name ?? '';
}

/**
 * The building cut along its long side into `groups` runs with about the same number of plant
 * pieces each, named by the grid axes nearest their ends. Only the plant's pieces count: piles and
 * walls cast on site, and bought steel, go up on their own schedule.
 */
export function siteZones(data: ProjectData, sf: SiteFlow, groups = 4): SiteZone[] {
  const along = data.bounds[3] - data.bounds[0] >= data.bounds[4] - data.bounds[1] ? 'x' : 'y';
  const axis = along === 'x' ? 0 : 1;
  const lines = [...data.grid[along]].sort((a, b) => a.pos - b.pos);
  const idx = data.pieces.map((_, i) => i).filter((i) => sf.plant[i]);
  idx.sort((a, b) => data.pieces[a]!.centre[axis]! - data.pieces[b]!.centre[axis]!);
  const n = Math.max(1, Math.min(groups, idx.length));
  return Array.from({ length: n }, (_, g) => {
    const part = idx.slice(Math.floor((g * idx.length) / n), Math.floor(((g + 1) * idx.length) / n));
    const lo = data.pieces[part[0]!]!.centre[axis]!;
    const hi = data.pieces[part.at(-1)!]!.centre[axis]!;
    const days = part.map((i) => sf.installed[i]!).filter((d) => d >= 0).sort((a, b) => a - b);
    return {
      name: hi < lines[0]!.pos - 3 ? `${lines[0]!.name}-მდე` : lo > lines.at(-1)!.pos + 3 ? `${lines.at(-1)!.name}-ის იქით` : `${axisAt(lines, lo)}–${axisAt(lines, hi)}`,
      total: part.length,
      first: days[0] ?? -1,
      last: days.length === part.length ? (days.at(-1) ?? -1) : -1,
      upBy: (k: number) => {
        let l = 0;
        let h = days.length;
        while (l < h) {
          const mid = (l + h) >> 1;
          if (days[mid]! <= k) l = mid + 1;
          else h = mid;
        }
        return l;
      },
    };
  });
}
