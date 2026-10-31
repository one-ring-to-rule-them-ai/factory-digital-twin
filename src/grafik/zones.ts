/**
 * The site's plan by place and step: the building's zones as its order of going up cuts it
 * (sequence.ts, named by grid axes, e.g. "1–10"), and for each zone, and each step in it, when its
 * first and last piece go up and how many are up by a given day. Straight from the flow's erection
 * days (flow.ts). Only the plant's pieces count: piles and walls cast on site, and bought steel,
 * go up on their own schedule.
 */
import type { SiteDef } from '@/types/factory';
import type { SiteFlow } from './flow';
import { sequenceOrder, stepOf, zonesOf, type Sequence, type Step } from './sequence';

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

export interface SiteStep extends SiteZone {
  zone: number;
  step: Step;
}

type Def = Pick<SiteDef, 'zones' | 'pieces'>;

function span(name: string, part: readonly number[], sf: SiteFlow): SiteZone {
  const days = part.map((i) => sf.installed[i]!).filter((d) => d >= 0).sort((a, b) => a - b);
  return {
    name,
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
}

/** The zones, first to go up first. */
export function siteZones(def: Def, sf: SiteFlow, seq: Sequence): SiteZone[] {
  const { of, names } = zonesOf(def, seq);
  return names.map((name, z) => span(name, def.pieces.map((_, i) => i).filter((i) => sf.plant[i] && of[i] === z), sf));
}

/** Each step in each zone (the plant's pieces), in the order they go up. */
export function siteSteps(def: Def, sf: SiteFlow, seq: Sequence): SiteStep[] {
  const { of, names } = zonesOf(def, seq);
  const groups = new Map<string, { zone: number; step: Step; part: number[] }>();
  for (const i of sequenceOrder(def, seq)) {
    if (!sf.plant[i]) continue;
    const step = stepOf(def.pieces[i]!.kind);
    const key = `${of[i]}|${step}`;
    const g = groups.get(key) ?? { zone: of[i]!, step, part: [] };
    g.part.push(i);
    groups.set(key, g);
  }
  return [...groups.values()].map((g) => ({ ...span(names[g.zone]!, g.part, sf), zone: g.zone, step: g.step }));
}
