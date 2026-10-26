/**
 * HUD frame around the 3D view, laid out like an engineering tool (desktop; phones: mobile/MobileHud). The root ignores the pointer, so
 * the scene stays clickable between the panels.
 *
 *   [ mark · plant | made · on time · in progress · bottleneck |  sample · playback · clock · What if? ]
 *   [ process   ]                                                       [ details / what-if  ]
 *   [ rail:     ]                    3D view                            [ (slides in on      ]
 *   [ 1 … 7,    ]                                                 [+-⌂i][  selection)       ]
 *   [ equipment ][ log ·························· followed / next-due piece ]
 */
import { useCallback, useEffect, useState } from 'react';
import clsx from 'clsx';
import { useTwinStore } from '@/store/useTwinStore';
import { TopBar } from './TopBar';
import { ProcessRail } from './ProcessRail';
import { DetailsPanel } from './DetailsPanel';
import { WhatIfPanel } from './WhatIfPanel';
import { StatusBar } from './StatusBar';
import { SceneControls } from './SceneControls';
import './styles/base.css';
import './styles/frame.css';
import './styles/rail.css';
import './styles/panel.css';
import './styles/whatif.css';
import './styles/site.css';
import './styles/ptable.css';
import { SiteRail } from './site/SiteRail';
import { PieceTable } from './site/PieceTable';
import AgentPanel from '@/agent/AgentPanel';
import MobileHud from './mobile/MobileHud';
import { useIsMobile, useMediaQuery } from '@/lib/device';

/** Phones and small tablets get their own layout (see mobile/MobileHud.tsx); the desktop frame otherwise. */
export default function Hud() {
  const mobile = useIsMobile();
  useEffect(() => {
    document.documentElement.classList.toggle('is-mobile', mobile);
  }, [mobile]);
  return mobile ? <MobileHud /> : <DesktopHud />;
}

function DesktopHud() {
  const compact = useMediaQuery('(max-width: 1180px), (max-height: 760px)');
  const [whatIf, setWhatIf] = useState(false);
  const panelOpen = useTwinStore((s) => s.selection !== null) || whatIf;
  const place = useTwinStore((s) => s.place);
  // The map or the plan screen covers the 3D view: only the top bar shows.
  const mapOpen = useTwinStore((s) => s.mapOpen || s.planOpen);
  const demo = useTwinStore((s) => s.demo);
  const pieceTable = useTwinStore((s) => s.pieceTable);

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
    <div className={clsx('hud ui-hud', compact && 'is-compact', panelOpen && 'has-panel', mapOpen && 'is-map', demo && 'is-demo', whatIf && 'is-whatif')}>
      <TopBar whatIfOpen={whatIf} onWhatIf={() => setWhatIf((o) => !o)} />
      {!mapOpen && (place === 'factory' ? <ProcessRail /> : <SiteRail key={place} siteId={place} />)}
      {!mapOpen && <StatusBar />}
      {!mapOpen && pieceTable && <PieceTable key={`table-${pieceTable}`} siteId={pieceTable} />}
      {!mapOpen && <SceneControls />}
      {whatIf ? <WhatIfPanel onClose={closeWhatIf} /> : !mapOpen && <DetailsPanel />}
      <AgentPanel />
    </div>
  );
}
