/**
 * The real castings of the building sites, for the plant's 3D view: the same lofted shapes the site
 * view uses, laid the way the plant handles them (length along x, base on y = 0, centred in x and
 * z; footings stand as cast). One geometry per distinct casting of a site, built once.
 */
import * as THREE from 'three';
import type { FactoryDef, Piece } from '@/types/factory';
import { laydownPose, siteModel } from './site/siteModel';

export interface RealShape {
  /** "siteId:shapeIndex". */
  key: string;
  geometry: THREE.BufferGeometry;
  /** Plant pieces of this casting (the most that can be drawn at once). */
  count: number;
}

const cache = new WeakMap<FactoryDef, { shapes: RealShape[]; keyOf: Map<string, string> }>();

/** Every casting the plant makes for its sites, and which casting each site piece is. */
export function realShapes(factory: FactoryDef) {
  let hit = cache.get(factory);
  if (hit) return hit;
  const shapes: RealShape[] = [];
  const keyOf = new Map<string, string>();
  const origin = { x: 0, y: 0, z: 0, yaw: 0 };
  for (const def of factory.sites ?? []) {
    const model = siteModel(def);
    model.byShape.forEach((pieces, s) => {
      const plant = pieces.filter((i) => def.pieces[i]!.source === 'factory');
      if (!plant.length) return;
      const key = `${def.id}:${s}`;
      const geometry = model.geometries[s]!.clone().applyMatrix4(laydownPose(model, plant[0]!, origin));
      geometry.computeVertexNormals();
      geometry.computeBoundingBox();
      geometry.computeBoundingSphere();
      shapes.push({ key, geometry, count: plant.length });
      for (const i of plant) keyOf.set(`${def.id}:${i}`, key);
    });
  }
  hit = { shapes, keyOf };
  cache.set(factory, hit);
  return hit;
}

/** The casting a plant piece is, if it is a real site piece. */
export const realKeyOf = (factory: FactoryDef, p: Piece) => (p.site ? realShapes(factory).keyOf.get(`${p.site.siteId}:${p.site.index}`) : undefined);

/** Real size of a plant piece (site pieces), else its type's. */
export function pieceDims(factory: FactoryDef, p: Piece): { length: number; width: number; height: number } {
  const s = p.site ? factory.sites?.find((d) => d.id === p.site!.siteId)?.pieces[p.site.index]?.dims : undefined;
  return s ?? factory.pieceTypes[p.type].dims;
}
