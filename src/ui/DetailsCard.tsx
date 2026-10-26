/** Top-right card: details of the selection, or the live event feed when nothing is selected. */
import { useState, type ReactNode } from 'react';
import clsx from 'clsx';
import { ChevronDown, ChevronUp, MousePointerClick } from 'lucide-react';
import type { Selection } from '@/types/factory';
import { useTwinStore } from '@/store/useTwinStore';
import { dayOf, formatClock } from '@/lib/time';
import { statusColor } from '@/lib/theme';
import { CloseButton, IconTile } from './primitives';
import { StationDetails } from './details/StationDetails';
import { BatchingDetails, CraneDetails, CrewDetails, MoldDetails, TruckDetails } from './details/ResourceDetails';
import { PieceDetails } from './details/PieceDetails';

export function DetailsCard() {
  const selection = useTwinStore((s) => s.selection);
  if (!selection) return <EventsCard />;
  return (
    <section className="ui-details card" aria-label="Details">
      <DetailsBody sel={selection} />
    </section>
  );
}

function DetailsBody({ sel }: { sel: Selection }) {
  switch (sel.kind) {
    case 'station':
      return <StationDetails id={sel.id} />;
    case 'crane':
      return <CraneDetails id={sel.id} />;
    case 'mold':
      return <MoldDetails id={sel.id} />;
    case 'truck':
      return <TruckDetails id={sel.id} />;
    case 'crew':
      return <CrewDetails id={sel.id} />;
    case 'batchingPlant':
      return <BatchingDetails />;
    case 'piece':
      return <PieceDetails id={sel.id} />;
  }
}

/** Shared header for every details view. */
export function DetailsHeader({
  icon,
  iconColor,
  eyebrow,
  title,
  sub,
}: {
  icon: ReactNode;
  iconColor?: string;
  eyebrow: string;
  title: string;
  sub?: ReactNode;
}) {
  const select = useTwinStore((s) => s.select);
  return (
    <header className="ui-details-head">
      <IconTile size="lg" color={iconColor}>
        {icon}
      </IconTile>
      <div className="ui-details-titles">
        <span className="ui-eyebrow">{eyebrow}</span>
        <h2>{title}</h2>
        {sub && <span className="ui-details-sub">{sub}</span>}
      </div>
      <CloseButton onClick={() => select(null)} />
    </header>
  );
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="ui-section">
      <span className="ui-section-title">{title}</span>
      {children}
    </div>
  );
}

export function Missing({ what }: { what: string }) {
  const select = useTwinStore((s) => s.select);
  return (
    <>
      <header className="ui-details-head">
        <div className="ui-details-titles">
          <h2>{what} is no longer in the plant</h2>
          <span className="ui-details-sub">It may have been delivered or the scenario changed.</span>
        </div>
        <CloseButton onClick={() => select(null)} />
      </header>
    </>
  );
}

const levelColor = { info: statusColor.busy, warn: statusColor.warn, alert: statusColor.bad } as const;

function EventsCard() {
  const events = useTwinStore((s) => s.snapshot.events);
  const today = useTwinStore((s) => s.snapshot.day);
  const select = useTwinStore((s) => s.select);
  const [open, setOpen] = useState(true);
  const shown = events.slice(0, 5);
  return (
    <section className={clsx('ui-details ui-events card', !open && 'is-collapsed')} aria-label="Plant events">
      <header className="ui-card-head">
        <button type="button" className="ui-card-title ui-card-toggle" onClick={() => setOpen((o) => !o)}>
          Plant events
        </button>
        <span className="ui-journey-meta">
          {open && <span className="ui-muted">latest first</span>}
          <button
            type="button"
            className="ui-card-toggle ui-icon-btn"
            onClick={() => setOpen((o) => !o)}
            aria-label={open ? 'Hide events' : 'Show events'}
          >
            {open ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
        </span>
      </header>
      {open && (
        <>
          <ul className="ui-event-list">
            {shown.map((e) => (
              <li key={e.id}>
                <button type="button" disabled={!e.ref} onClick={() => e.ref && select(e.ref)}>
                  <i style={{ background: levelColor[e.level] }} />
                  <span className="ui-event-time">
                    {dayOf(e.t) === today ? formatClock(e.t) : `D${dayOf(e.t)} ${formatClock(e.t)}`}
                  </span>
                  <span className="ui-event-text">{e.text}</span>
                </button>
              </li>
            ))}
            {shown.length === 0 && <li className="ui-muted">No events yet.</li>}
          </ul>
          <footer className="ui-hint">
            <MousePointerClick size={14} />
            Click a step, crane, mold or truck to see its card.
          </footer>
        </>
      )}
    </section>
  );
}
