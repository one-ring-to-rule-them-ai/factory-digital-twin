/** Search over everything the details card can show. Pure; called on each keystroke. */
import type { FactoryDef, Selection, SimSnapshot } from '@/types/factory';
import { craneName, crewName, moldName, projectName, stationName, truckName } from './lookup';
import { sitePieceLabel } from '@/data/sites';
import { currentRoster } from '@/people/useRoster';

export interface SearchHit {
  sel: Selection;
  title: string;
  sub: string;
}

const kindLabel: Record<Selection['kind'], string> = {
  station: 'Step',
  crane: 'Crane',
  mold: 'Mold',
  crew: 'Crew',
  truck: 'Truck',
  batchingPlant: 'Plant',
  piece: 'Piece',
  sitePiece: 'Site piece',
  siteCrane: 'Site crane',
  person: 'Person',
};

export const searchKindLabel = (k: Selection['kind']) => kindLabel[k];

function allItems(f: FactoryDef, snap: SimSnapshot): (SearchHit & { text: string })[] {
  const roster = currentRoster();
  const items: (SearchHit & { text: string })[] = [];
  const add = (sel: Selection, title: string, sub: string, extra = '') =>
    items.push({ sel, title, sub, text: `${title} ${sub} ${extra} ${sel.id}`.toLowerCase() });

  for (const s of f.stations) add({ kind: 'station', id: s.id }, stationName(f, s.id), `Step ${s.step}`, s.kind);
  for (const c of f.cranes) add({ kind: 'crane', id: c.id }, craneName(f, c.id), `${c.capacityT} t ${c.kind}`);
  for (const id of Object.keys(snap.molds)) add({ kind: 'mold', id }, moldName(id), 'Mold');
  for (const t of f.trucks) {
    if (snap.trucks[t.id]) add({ kind: 'truck', id: t.id }, truckName(f, t.id), t.plate);
  }
  for (const c of f.crews) add({ kind: 'crew', id: c.id }, crewName(f, c.id), `${c.workers} workers`);
  add({ kind: 'batchingPlant', id: f.batchingPlant.id }, f.batchingPlant.name, 'Concrete supply', 'batching concrete');
  for (const p of snap.pieces) {
    add(
      { kind: 'piece', id: p.id },
      p.mark,
      `${f.pieceTypes[p.type].label} · ${p.orderId}`,
      `${projectName(f, p.projectId)} ${p.orderId}`,
    );
  }
  for (const site of f.sites ?? []) {
    add({ kind: 'siteCrane', id: site.id }, `${site.name} · ${site.crane.name}`, 'Building site crane', 'site crane');
    site.pieces.forEach((p, i) =>
      add({ kind: 'sitePiece', id: `${site.id}:${i}` }, p.mark, `${sitePieceLabel[p.kind]} · ${site.name}`, `${p.id} ${site.name}`),
    );
  }
  for (const p of roster) {
    const where = p.place === 'plant' ? (p.shift === 'day' ? 'plant, day job' : `plant, shift ${p.shift}`) : (f.sites?.find((s) => s.id === p.place)?.name ?? p.place);
    add({ kind: 'person', id: p.id }, p.name, `${p.role} · ${where}`, p.group);
  }
  return items;
}

export function search(f: FactoryDef, snap: SimSnapshot, query: string, limit = 8, place = 'factory'): SearchHit[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const scored: { hit: SearchHit; score: number }[] = [];
  for (const it of allItems(f, snap)) {
    const title = it.title.toLowerCase();
    let score = -1;
    if (title === q || it.sel.id === q) score = 0;
    else if (title.startsWith(q)) score = 1;
    else if (title.includes(q)) score = 2;
    else if (it.text.includes(q)) score = 3;
    // What is in the place on screen comes first (a site piece and its factory twin share a mark).
    const here =
      it.sel.kind === 'person'
        ? it.sel.id.split(':')[1] === (place === 'factory' ? 'plant' : place)
        : place === 'factory'
          ? !it.sel.kind.startsWith('site')
          : it.sel.id.startsWith(`${place}:`) || it.sel.id === place;
    if (score >= 0) scored.push({ hit: { sel: it.sel, title: it.title, sub: it.sub }, score: score + (here ? 0 : 0.5) });
  }
  scored.sort((a, b) => a.score - b.score || a.hit.title.localeCompare(b.hit.title));
  return scored.slice(0, limit).map((s) => s.hit);
}
