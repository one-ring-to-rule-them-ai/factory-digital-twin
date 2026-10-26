/**
 * HUD overlay over the 3D scene (agent C). Cards sit at the edges so the middle of the
 * factory stays visible; the root ignores the pointer so the scene stays clickable.
 *
 *   [ top bar ...................................................... ]
 *   [ KPI tiles ]                                     [ details card ]
 *                       (factory stays visible)
 *   [ piece journey ]                                 [ resource list ]
 */
import { useCallback, useEffect, useState } from 'react';
import clsx from 'clsx';
import { useTwinStore } from '@/store/useTwinStore';
import { TopBar } from './TopBar';
import { KpiCards } from './KpiCards';
import { DetailsCard } from './DetailsCard';
import { JourneyTracker } from './JourneyTracker';
import { ResourceList } from './ResourceList';
import { WhatIfDrawer } from './WhatIfDrawer';
import { SceneControls } from './SceneControls';
import './hud.css';

function useMediaQuery(query: string): boolean {
  const [match, setMatch] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setMatch(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [query]);
  return match;
}

export default function Hud() {
  const compact = useMediaQuery('(max-width: 1180px), (max-height: 760px)');
  const [whatIf, setWhatIf] = useState(false);
  const [journeyOpen, setJourneyOpen] = useState(!compact);
  const [listOpen, setListOpen] = useState(!compact);

  // Small screens start with the bottom panels folded; they can still be opened.
  useEffect(() => {
    setJourneyOpen(!compact);
    setListOpen(!compact);
  }, [compact]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      const s = useTwinStore.getState();
      if (e.key === 'Escape' && !whatIf) s.select(null);
      if (e.key === ' ' && tag !== 'BUTTON') {
        e.preventDefault();
        s.togglePlay();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [whatIf]);

  const closeWhatIf = useCallback(() => setWhatIf(false), []);

  return (
    <div className={clsx('hud ui-hud', compact && 'is-compact', whatIf && 'is-whatif')}>
      <TopBar whatIfOpen={whatIf} onWhatIf={() => setWhatIf((o) => !o)} />
      <div className="ui-left-top">
        <KpiCards />
      </div>
      <SceneControls />
      <div className="ui-right" data-occlude="right">
        <DetailsCard />
        <ResourceList collapsed={!listOpen} onToggle={() => setListOpen((o) => !o)} />
      </div>
      <div className="ui-left-bottom">
        <JourneyTracker collapsed={!journeyOpen} onToggle={() => setJourneyOpen((o) => !o)} />
      </div>
      {whatIf && <WhatIfDrawer onClose={closeWhatIf} />}
    </div>
  );
}
