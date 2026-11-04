import { lazy, Suspense } from 'react';
import AgentPanel from '@/agent/AgentPanel';
import GrafikView from '@/grafik/GrafikView';
import Gate from '@/auth/Gate';

const FactoryApp = lazy(() => import('@/factory/FactoryApp'));
const FlowApp = lazy(() => import('@/flow/FlowApp'));

/** ?factory: the plant head's own screen. Otherwise the whole sketch, with Claude. */
const search = new URLSearchParams(window.location.search);
const factory = search.has('factory');
const flowScreen = search.has('flow');

export default function App() {
  return (
    <Gate>
      <Screens />
    </Gate>
  );
}

function Screens() {
  if (factory)
    return (
      <div className="app">
        <Suspense fallback={null}>
          <FactoryApp />
        </Suspense>
      </div>
    );
  if (flowScreen)
    return (
      <div className="app">
        <Suspense fallback={null}>
          <FlowApp />
        </Suspense>
        <div className="hud ui-hud">
          <AgentPanel />
        </div>
      </div>
    );
  return (
    <div className="app">
      <GrafikView />
      <div className="hud ui-hud">
        <AgentPanel />
      </div>
    </div>
  );
}
