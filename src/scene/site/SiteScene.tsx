/**
 * A building site in the 3D view: the excavation and ground, the fence and site office, the
 * building (installed pieces solid, the rest as see-through ghosts), the laydown, the tower crane
 * with the piece on its hook, delivery trucks and the crew. Same look as the plant: flat Lambert,
 * baked contact shadows, no real-time shadows.
 */
import { useMemo } from 'react';
import { useTwinStore } from '@/store/useTwinStore';
import CameraRig, { type HomeView } from '../CameraRig';
import SiteGround from './SiteGround';
import SiteProps from './SiteProps';
import Building from './Building';
import TowerCrane from './TowerCrane';
import SiteTrucks from './SiteTrucks';
import SiteWorkers from './SiteWorkers';
import SiteLabels from './SiteLabels';
import { siteModel } from './siteModel';

export function useSiteModel(siteId: string) {
  const def = useTwinStore((s) => s.factory.sites?.find((x) => x.id === siteId));
  return useMemo(() => (def ? siteModel(def) : null), [def]);
}

export default function SiteScene({ siteId }: { siteId: string }) {
  const model = useSiteModel(siteId);
  const view = useMemo<HomeView | undefined>(() => {
    if (!model) return undefined;
    const L = model.layout;
    const b = L.building;
    const ld = L.laydown;
    const x0 = Math.min(b.x - b.w / 2, ld.x - ld.w / 2) - 2;
    const x1 = Math.max(b.x + b.w / 2, ld.x + ld.w / 2) + 2;
    const z0 = Math.min(b.z - b.d / 2, ld.z - ld.d / 2) - 2;
    const z1 = Math.max(b.z + b.d / 2, ld.z + ld.d / 2) + 2;
    return { box: { x0, x1, z0, z1 }, bounds: L.bounds, height: L.height };
  }, [model]);
  if (!model || !view) return null;
  return (
    <>
      <CameraRig key={siteId} view={view} />
      <SiteGround model={model} />
      <group userData={{ bake: true }}>
        <SiteProps model={model} />
      </group>
      <Building model={model} />
      <TowerCrane model={model} />
      <SiteTrucks model={model} />
      <SiteWorkers model={model} />
      <SiteLabels model={model} />
    </>
  );
}
