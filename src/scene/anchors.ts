/** Where a selection is drawn right now: static things from the factory, moving things from the registry. */
import type { FactoryDef, Selection } from '@/types/factory';
import { peekDisplayed, type Displayed } from './registry';
import { currentRoster, personById } from '@/people/useRoster';

/** Resolve a selection to a drawable anchor. Static things come from the factory definition. */
export function anchorOf(sel: Selection, f: FactoryDef): Displayed | undefined {
  if (sel.kind === 'station' || sel.kind === 'crew') {
    const sid = sel.kind === 'crew' ? f.crews.find((c) => c.id === sel.id)?.stationId ?? sel.id.replace(/^crew-|-\d+$/g, '') : sel.id;
    const st = f.stations.find((s) => s.id === sid);
    if (!st) return undefined;
    const fp = st.footprint;
    return { x: fp.x, y: 0.05, z: fp.z, w: fp.w - 0.4, d: fp.d - 0.4, rotY: 0, top: 2.2, visible: true };
  }
  if (sel.kind === 'person') {
    // A person drawn in 3D; else where they work (their step, crane or truck).
    const d = peekDisplayed('person', sel.id);
    if (d?.visible) return d;
    const p = personById(currentRoster(), sel.id);
    if (p?.crewId) return anchorOf({ kind: 'crew', id: p.crewId }, f);
    if (p?.craneId && p.place === 'plant') return peekDisplayed('crane', p.craneId);
    if (p?.truckId) return peekDisplayed('truck', p.truckId);
    return undefined;
  }
  return peekDisplayed(sel.kind, sel.id);
}

