import Scene from '@/scene/Scene';
import Hud from '@/ui/Hud';
import MapView from '@/map/MapView';
import PlanView from '@/plan/PlanView';
import { useSimTicker } from '@/store/useTwinStore';

export default function App() {
  useSimTicker();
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
