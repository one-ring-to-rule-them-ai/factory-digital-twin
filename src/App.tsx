import Scene from '@/scene/Scene';
import Hud from '@/ui/Hud';
import MapView from '@/map/MapView';
import PlanView from '@/plan/PlanView';
import CompanyScreens from '@/company/NewProject';
import ClaudeBox from '@/agent/ClaudeBox';
import GrafikView from '@/grafik/GrafikView';
import { useIsMobile } from '@/lib/device';
import { useSimTicker } from '@/store/useTwinStore';
import { useEffect } from 'react';
import { pollCompany, useCompany } from '@/company/useCompany';
import { followCompany } from '@/company/worldSync';
import { usePlan } from '@/plan/usePlan';

/**
 * Loads the company's state from the server and keeps it fresh, plays the company's world to now,
 * and keeps the planner on the changes the company has in effect.
 */
function useCompanySync() {
  useEffect(() => {
    void useCompany.getState().load();
    const stops = [
      pollCompany(),
      followCompany(),
      useCompany.subscribe((c) => c.state && usePlan.getState().syncApplied(c.state.changes)),
    ];
    return () => stops.forEach((f) => f());
  }, []);
}

export default function App() {
  useSimTicker();
  useCompanySync();
  const mobile = useIsMobile();
  return (
    <div className="app">
      <div className="scene-layer">
        <Scene />
      </div>
      <MapView />
      <PlanView />
      <Hud />
      <GrafikView />
      <CompanyScreens />
      {!mobile && <ClaudeBox />}
    </div>
  );
}
