import Scene from '@/scene/Scene';
import Hud from '@/ui/Hud';
import { useSimTicker } from '@/store/useTwinStore';

export default function App() {
  useSimTicker();
  return (
    <div className="app">
      <div className="scene-layer">
        <Scene />
      </div>
      <Hud />
    </div>
  );
}
