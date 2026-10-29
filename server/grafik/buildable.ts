/**
 * Projects from Buildable (the read-only exports in src/data/projects): each piece the plant makes
 * as a line of the plant's type and mark, with its concrete from the design's shape. Steel and
 * walls cast in place are left out. Lines go in the order the site needs them (bay by bay), so the
 * calendar casts what the first bay needs first.
 */
import nikoraJson from '@/data/projects/nikora.json';
import ponichalaJson from '@/data/projects/ponichala.json';
import ponichalaAJson from '@/data/projects/ponichala-a.json';
import type { ProjectData } from '@/data/projectData';
import { buildSiteFrom, erectionByBay } from '@/data/sites';
import { typeById, typeOfBuildable, type TypeId } from '@/data/realPlant';
import type { GrafikLine } from '@/grafik/model';

/** The client's two real projects (Maxima and Movie Studio were the sample plant's). */
export const BUILDABLE: Record<string, ProjectData> = {
  ponichala: ponichalaJson as unknown as ProjectData,
  nikora: nikoraJson as unknown as ProjectData,
  /** An earlier version of Ponichala in Buildable ("ponichala a"): what a drawing change looks like. */
  'ponichala-a': ponichalaAJson as unknown as ProjectData,
};

/** Short names the plant uses. */
const SHORT: Record<string, string> = { nikora: 'ნიკორა', ponichala: 'ფონიჭალა', 'ponichala-a': 'ფონიჭალა (ძველი ვერსია)' };

export interface BuildableProject {
  id: string;
  name: string;
  /** The name in Buildable. */
  fullName: string;
  pieces: number;
  /** Pieces the plant makes. */
  plantPieces: number;
  m3: number;
  lines: GrafikLine[];
  byType: { type: TypeId; n: number }[];
}

export function buildableProject(id: string): BuildableProject | null {
  const d = BUILDABLE[id];
  if (!d) return null;
  const vol = new Map(d.shapes.map((s) => [s.id, s.volumeM3]));
  // The order the site puts the building up in (bay by bay): a mark's place is its first piece's.
  const order = erectionByBay(buildSiteFrom(id, d, { projectId: id }).pieces);
  const place = new Int32Array(d.pieces.length);
  order.forEach((i, k) => (place[i] = k));
  const lines = new Map<string, GrafikLine & { stage: number }>();
  for (const [pi, p] of d.pieces.entries()) {
    if (p.material !== 'concrete' || p.castInPlace) continue;
    const type = typeOfBuildable(p.kind, p.mark);
    if (!type || !typeById[type].inPlant) continue;
    const m3 = vol.get(p.shape);
    const key = `${type}|${p.mark}`;
    const l = lines.get(key) ?? { type, mark: p.mark, total: 0, left: 0, stage: place[pi]!, ...(m3 ? { m3: Math.round(m3 * 1000) / 1000 } : {}) };
    l.total++;
    l.left++;
    l.stage = Math.min(l.stage, place[pi]!);
    lines.set(key, l);
  }
  const list = [...lines.values()].sort((a, b) => a.stage - b.stage);
  const byType = new Map<TypeId, number>();
  for (const l of list) byType.set(l.type, (byType.get(l.type) ?? 0) + l.total);
  return {
    id,
    name: SHORT[id] ?? d.name,
    fullName: d.name,
    pieces: d.pieces.length,
    plantPieces: list.reduce((a, l) => a + l.total, 0),
    m3: Math.round(list.reduce((a, l) => a + l.total * (l.m3 ?? 0), 0)),
    lines: list.map(({ stage: _s, ...l }) => l),
    byType: [...byType].map(([type, n]) => ({ type, n })),
  };
}

export const buildableProjects = () => Object.keys(BUILDABLE).map((id) => buildableProject(id)!);
