/**
 * What each tab of the phone's bottom sheet shows. They re-use the desktop panels (process rail,
 * site rail, details, What if?) inside the sheet; the log and "More" are laid out for touch.
 */
import { RotateCcw, MousePointerClick } from 'lucide-react';
import type { SimEvent } from '@/types/factory';
import { useTwinStore } from '@/store/useTwinStore';
import { ProcessRail } from '../ProcessRail';
import { SiteRail } from '../site/SiteRail';
import { DetailsPanel } from '../DetailsPanel';
import { WhatIfPanel } from '../WhatIfPanel';
import { FollowedPiece, SiteFollow, levelColor } from '../StatusBar';
import { LegendContent } from '../SceneControls';
import { stamp } from '../journey';
import type { SheetTab } from './BottomSheet';

const NO_EVENTS: SimEvent[] = [];

export function SheetPane({ tab, onTab }: { tab: SheetTab; onTab(t: SheetTab): void }) {
  const place = useTwinStore((s) => s.place);
  switch (tab) {
    case 'process':
      return <div className="m-pane m-pane-rail">{place === 'factory' ? <ProcessRail /> : <SiteRail key={place} siteId={place} />}</div>;
    case 'details':
      return <DetailsPane />;
    case 'whatif':
      return (
        <div className="m-pane m-pane-fill">
          <WhatIfPanel onClose={() => onTab('process')} />
        </div>
      );
    case 'log':
      return <LogPane />;
    case 'more':
      return <MorePane />;
  }
}

function DetailsPane() {
  const has = useTwinStore((s) => s.selection !== null);
  if (has)
    return (
      <div className="m-pane m-pane-fill">
        <DetailsPanel />
      </div>
    );
  return (
    <div className="m-pane">
      <div className="m-empty">
        <MousePointerClick size={22} />
        <b>Nothing selected</b>
        <span>Tap a step, crane, mold, truck or piece in the 3D view, or pick one from the list.</span>
      </div>
    </div>
  );
}

function LogPane() {
  const place = useTwinStore((s) => s.place);
  const events = useTwinStore((s) => (place === 'factory' ? s.snapshot.events : (s.snapshot.sites?.[place]?.events ?? NO_EVENTS)));
  const today = useTwinStore((s) => s.snapshot.day);
  const select = useTwinStore((s) => s.select);
  return (
    <div className="m-pane m-log">
      <div className="m-follow">{place === 'factory' ? <FollowedPiece /> : <SiteFollow siteId={place} />}</div>
      <div className="ui-sec-head">
        <span>{place === 'factory' ? 'Plant log' : 'Site log'}</span>
        <span className="ui-sec-aside">latest first</span>
      </div>
      <ul>
        {events.slice(0, 30).map((e) => (
          <li key={e.id}>
            <button type="button" disabled={!e.ref} onClick={() => e.ref && select(e.ref)}>
              <time>{stamp(e.t, today)}</time>
              <i style={{ background: levelColor[e.level] }} />
              <span>{e.text}</span>
            </button>
          </li>
        ))}
        {events.length === 0 && <li className="ui-muted">Nothing has happened yet.</li>}
      </ul>
    </div>
  );
}

function MorePane() {
  const reset = useTwinStore((s) => s.reset);
  return (
    <div className="m-pane m-more">
      <div className="m-more-card">
        <span className="ui-sample">Sample data</span>
        <p>
          The plant and its numbers are made up for this prototype. The two building sites erect real buildings (read-only from
          Buildable); their crane, crew and pace are made up.
        </p>
        <button type="button" className="ui-btn" onClick={() => reset()}>
          <RotateCcw size={16} />
          Restart the simulation
        </button>
      </div>
      <div className="m-more-card ui-legend-card">
        <LegendContent />
      </div>
      <p className="m-hint">One finger pans, pinch to zoom, drag with two fingers to turn. Tap anything to see its details.</p>
    </div>
  );
}
