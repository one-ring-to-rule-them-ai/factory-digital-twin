import Scene from '@/scene/Scene';
import Hud from '@/ui/Hud';
import MapView from '@/map/MapView';
import PlanView from '@/plan/PlanView';
import { useSimTicker } from '@/store/useTwinStore';
import { useEffect } from 'react';
import { useCompany } from '@/company/useCompany';
import { usePlan } from '@/plan/usePlan';

/** Loads the company's state from the server, and keeps the planner on the changes it has in effect. */
function useCompanySync() {
  useEffect(() => {
    void useCompany.getState().load();
    return useCompany.subscribe((c) => c.state && usePlan.getState().syncApplied(c.state.changes));
  }, []);
}

export default function App() {
  useSimTicker();
  useCompanySync();
  return (
    <div className="app">
      <div className="scene-layer">
        <Scene />
      </div>
      <MapView />
      <PlanView />
      <Hud />
    </div>
  );
}
