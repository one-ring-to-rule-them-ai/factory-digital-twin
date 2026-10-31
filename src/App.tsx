import AgentPanel from '@/agent/AgentPanel';
import GrafikView from '@/grafik/GrafikView';

export default function App() {
  return (
    <div className="app">
      <GrafikView />
      <div className="hud ui-hud">
        <AgentPanel />
      </div>
    </div>
  );
}
