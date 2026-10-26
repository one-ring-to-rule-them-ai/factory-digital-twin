/** Where a selection is drawn right now: static things from the factory, moving things from the registry. */
import type { FactoryDef, Selection } from '@/types/factory';
import { peekDisplayed, type Displayed } from './registry';

/** Resolve a selection to a drawable anchor. Static things come from the factory definition. */
export function anchorOf(sel: Selection, f: FactoryDef): Displayed | undefined {
  if (sel.kind === 'station' || sel.kind === 'crew') {
    const sid = sel.kind === 'crew' ? f.crews.find((c) => c.id === sel.id)?.stationId ?? sel.id.replace(/^crew-|-\d+$/g, '') : sel.id;
    const st = f.stations.find((s) => s.id === sid);
    if (!st) return undefined;
    const fp = st.footprint;
    return { x: fp.x, y: 0.05, z: fp.z, w: fp.w - 0.4, d: fp.d - 0.4, rotY: 0, top: st.kind === 'storage' ? 3 : 2.2, visible: true };
  }
  return peekDisplayed(sel.kind, sel.id);
}

