import { lazy, Suspense } from 'react';
import AgentPanel from '@/agent/AgentPanel';
import GrafikView from '@/grafik/GrafikView';

const FactoryApp = lazy(() => import('@/factory/FactoryApp'));

/** ?factory: the plant head's own screen. Otherwise the whole sketch, with Claude. */
const factory = new URLSearchParams(window.location.search).has('factory');

export default function App() {
  if (factory)
    return (
      <div className="app">
        <Suspense fallback={null}>
          <FactoryApp />
        </Suspense>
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
