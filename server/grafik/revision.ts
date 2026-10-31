/**
 * A drawing change: two versions of a project from Buildable compared mark by mark, for the pieces
 * the plant makes. A mark is added, removed, or changed (how many, or its size); a mark gone and
 * another come with the same type, size and number is a rename. With what the plant has cast of
 * each mark so far, the changed and removed marks already cast are the ones to look at.
 */
import type { ProjectData } from '@/data/projectData';
import { typeById, typeOfBuildable, type TypeId } from '@/data/realPlant';

export interface MarkCount {
  type: TypeId;
  mark: string;
  n: number;
  /** Length × width × height of the casting, metres (2 decimals). */
  size: string;
}

export interface DrawingDiff {
  added: MarkCount[];
  removed: MarkCount[];
  changed: { type: TypeId; mark: string; from: MarkCount; to: MarkCount }[];
  renamed: { type: TypeId; from: string; to: string; n: number; size: string }[];
  piecesBefore: number;
  piecesAfter: number;
}

function marks(d: ProjectData): Map<string, MarkCount> {
  // The length, then the section's two sides small first: a section turned is the same casting.
  const sizes = new Map(d.shapes.map((s) => [s.id, [s.size[0]!, ...s.size.slice(1).sort((x, y) => x - y)].map((x) => x.toFixed(2)).join('×')]));
  const out = new Map<string, MarkCount>();
  for (const p of d.pieces) {
    if (p.material !== 'concrete' || p.castInPlace) continue;
    const type = typeOfBuildable(p.kind, p.mark);
    if (!type || !typeById[type].inPlant) continue;
    const k = `${type}|${p.mark}`;
    const m = out.get(k) ?? { type, mark: p.mark, n: 0, size: sizes.get(p.shape) ?? '' };
    m.n++;
    out.set(k, m);
  }
  return out;
}

export function drawingDiff(before: ProjectData, after: ProjectData): DrawingDiff {
  const a = marks(before);
  const b = marks(after);
  let added = [...b].filter(([k]) => !a.has(k)).map(([, m]) => m);
  let removed = [...a].filter(([k]) => !b.has(k)).map(([, m]) => m);
  const renamed: DrawingDiff['renamed'] = [];
  for (const r of [...removed]) {
    const to = added.find((x) => x.type === r.type && x.size === r.size && x.n === r.n);
    if (!to) continue;
    renamed.push({ type: r.type, from: r.mark, to: to.mark, n: r.n, size: r.size });
    added = added.filter((x) => x !== to);
    removed = removed.filter((x) => x !== r);
  }
  const changed = [...a]
    .filter(([k, m]) => b.has(k) && (b.get(k)!.n !== m.n || b.get(k)!.size !== m.size))
    .map(([, m]) => ({ type: m.type, mark: m.mark, from: m, to: b.get(`${m.type}|${m.mark}`)! }));
  const sum = (x: Map<string, MarkCount>) => [...x.values()].reduce((s, m) => s + m.n, 0);
  return { added, removed, changed, renamed, piecesBefore: sum(a), piecesAfter: sum(b) };
}
