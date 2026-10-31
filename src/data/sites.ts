/** A building site from a Buildable export: its pieces, zones and the order they go up in. */
import type {
  PieceType,
  SiteDef,
  SitePieceDef,
  SitePieceKind,
  SitePieceSource,
} from '@/types/factory';
import type { ProjectData } from './projectData';

/** Erection rank: lower kinds go up first (used to break ties in the erection order). */
export const KIND_RANK: Record<SitePieceKind, number> = {
  footing: 0,
  groundBeam: 1,
  column: 1,
  steelColumn: 1,
  slab: 1,
  wall: 2,
  beam: 2,
  gutter: 2,
  roofBeam: 3,
  steelBeam: 3,
  purlin: 4,
  girt: 4,
  plate: 4,
};

/**
 * Which factory piece type (and so mold) a precast kind is cast as. Footings go in the special
 * (stair & box) molds, columns in column molds, beams in beam molds, purlins on the long-line beds.
 */
export const FACTORY_TYPE: Partial<Record<SitePieceKind, PieceType>> = {
  footing: 'stair',
  column: 'column',
  groundBeam: 'beam',
  beam: 'beam',
  roofBeam: 'beam',
  gutter: 'beam',
  purlin: 'hollowCoreSlab',
};

export const LIFT_MINUTES: SiteDef['crane']['liftMinutes'] = {
  default: 30,
  footing: 40,
  column: 45,
  groundBeam: 30,
  beam: 35,
  roofBeam: 55,
  gutter: 40,
  purlin: 16,
  girt: 9,
  steelColumn: 25,
  steelBeam: 20,
  plate: 6,
};

/**
 * Erection order: a topological order of "rests on" (a piece only after everything it rests on),
 * the whole building step by step, as sites build precast frames: all footings first, then the
 * columns, then the beams, then the roof. Within a step, bay by bay.
 */
export function erectionOrder(pieces: readonly Pick<SitePieceDef, 'restsOn' | 'zone' | 'kind'>[]): number[] {
  const n = pieces.length;
  const waitingOn = pieces.map((p) => new Set(p.restsOn).size);
  const carries: number[][] = pieces.map(() => []);
  pieces.forEach((p, i) => new Set(p.restsOn).forEach((s) => carries[s]!.push(i)));
  const key = (i: number) => {
    const p = pieces[i]!;
    return KIND_RANK[p.kind] * 1000 + p.zone;
  };
  const free: number[] = [];
  for (let i = 0; i < n; i++) if (waitingOn[i] === 0) free.push(i);
  const out: number[] = [];
  while (free.length) {
    let best = 0;
    for (let k = 1; k < free.length; k++) {
      const a = key(free[k]!);
      const b = key(free[best]!);
      if (a < b || (a === b && free[k]! < free[best]!)) best = k;
    }
    const i = free.splice(best, 1)[0]!;
    out.push(i);
    for (const c of carries[i]!) if (--waitingOn[c]! === 0) free.push(c);
  }
  if (out.length !== n) throw new Error('Pieces rest on each other in a loop; no erection order exists');
  return out;
}

/**
 * A valid erection order (a piece only after everything it rests on) that, among the pieces free
 * to go up, always takes the one with the lowest key (ties: the lower index).
 */
export function erectionBy(pieces: readonly Pick<SitePieceDef, 'restsOn'>[], key: (i: number) => number): number[] {
  const n = pieces.length;
  const waitingOn = pieces.map((p) => new Set(p.restsOn).size);
  const carries: number[][] = pieces.map(() => []);
  pieces.forEach((p, i) => new Set(p.restsOn).forEach((s) => carries[s]!.push(i)));
  const keys = Array.from({ length: n }, (_, i) => key(i));
  // A small binary heap keyed by (key, index).
  const heap: number[] = [];
  const less = (a: number, b: number) => keys[a]! < keys[b]! || (keys[a] === keys[b] && a < b);
  const push = (i: number) => {
    heap.push(i);
    for (let c = heap.length - 1; c > 0; ) {
      const p = (c - 1) >> 1;
      if (!less(heap[c]!, heap[p]!)) break;
      [heap[c], heap[p]] = [heap[p]!, heap[c]!];
      c = p;
    }
  };
  const pop = () => {
    const top = heap[0]!;
    const last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      for (let c = 0; ; ) {
        const l = 2 * c + 1;
        const r = l + 1;
        let m = c;
        if (l < heap.length && less(heap[l]!, heap[m]!)) m = l;
        if (r < heap.length && less(heap[r]!, heap[m]!)) m = r;
        if (m === c) break;
        [heap[c], heap[m]] = [heap[m]!, heap[c]!];
        c = m;
      }
    }
    return top;
  };
  for (let i = 0; i < n; i++) if (waitingOn[i] === 0) push(i);
  const out: number[] = [];
  while (heap.length) {
    const i = pop();
    out.push(i);
    for (const c of carries[i]!) if (--waitingOn[c]! === 0) push(c);
  }
  if (out.length !== n) throw new Error('Pieces rest on each other in a loop; no erection order exists');
  return out;
}

/** Bays along the building's long side, from its grid. */
function zonesOf(d: ProjectData) {
  const along = d.bounds[3] - d.bounds[0] >= d.bounds[4] - d.bounds[1] ? 'x' : 'y';
  const lines = [...d.grid[along]].sort((a, b) => a.pos - b.pos);
  const axis = along === 'x' ? 0 : 1;
  const zones = lines.slice(1).map((l, i) => ({ name: `${lines[i]!.name}–${l.name}`, from: lines[i]!.pos, to: l.pos }));
  const zoneOf = (c: readonly number[]) => {
    const v = c[axis]!;
    let z = zones.findIndex((b) => v < b.to - 0.05);
    if (z < 0) z = zones.length - 1;
    return Math.max(0, z);
  };
  return { zones: zones.map((z) => ({ name: z.name })), zoneOf, axis };
}

function sourceOf(p: ProjectData['pieces'][number]): SitePieceSource {
  if (p.castInPlace) return 'site';
  if (p.material === 'steel' || !FACTORY_TYPE[p.kind]) return 'supplier';
  return 'factory';
}

/** A site from a design export that may not be in projectData (a project loaded on demand: Nikora). */
export function buildSiteFrom(slug: string, d: ProjectData, opts: { name?: string; projectId: string; before?: SiteDef['before'] }): SiteDef {
  const index = new Map(d.pieces.map((p, i) => [p.id, i]));
  const shapes = new Map(d.shapes.map((s) => [s.id, s]));
  const { zones, zoneOf } = zonesOf(d);
  const pieces: SitePieceDef[] = d.pieces.map((p) => {
    const source = sourceOf(p);
    const vol = shapes.get(p.shape)?.volumeM3 ?? p.weightT / 2.5;
    const s = shapes.get(p.shape)?.size ?? [1, 1, 1];
    // Footings stand as cast; everything else lies along its length (as on the site's laydown).
    const dims = p.kind === 'footing' ? { length: s[1], width: s[2], height: s[0] } : { length: s[0], width: s[1], height: s[2] };
    return {
      id: p.id,
      mark: p.mark,
      kind: p.kind,
      source,
      type: source === 'factory' ? FACTORY_TYPE[p.kind] : undefined,
      weightT: p.weightT,
      concreteM3: p.material === 'concrete' ? Math.round(vol * 100) / 100 : 0,
      restsOn: p.restsOn.map((id) => index.get(id)).filter((i): i is number => i !== undefined),
      zone: zoneOf(p.centre),
      dims,
    };
  });
  return {
    id: slug,
    name: opts.name ?? d.name,
    projectId: opts.projectId,
    source: { system: d.source.system, id: d.source.id, revision: d.source.revision },
    pieces,
    order: erectionOrder(pieces),
    zones,
    crane: { name: 'Tower crane', liftMinutes: LIFT_MINUTES },
    shift: { startHour: 7, endHour: 17 },
    crewWorkers: 5,
    pipeline: { factory: 36, supplier: 120 },
    laydownCap: 40,
    before: opts.before,
  };
}
