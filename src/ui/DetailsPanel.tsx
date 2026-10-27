/** Right panel: slides in with the details of whatever is selected (step, crane, mold, truck, crew, piece). */
import type { ReactNode } from 'react';
import type { Selection } from '@/types/factory';
import { useTwinStore } from '@/store/useTwinStore';
import { CloseButton, SectionHead } from './primitives';
import { StationDetails } from './details/StationDetails';
import { BatchingDetails, CraneDetails, CrewDetails, MoldDetails, TruckDetails } from './details/ResourceDetails';
import { PieceDetails } from './details/PieceDetails';
import { SiteCraneDetails, SitePieceDetails } from './site/SiteDetails';
import { PersonDetails } from '@/people/PersonDetails';

export function DetailsPanel() {
  const selection = useTwinStore((s) => s.selection);
  if (!selection) return null;
  return (
    <section className="ui-panel ui-details" aria-label="Details" data-occlude="right" key={`${selection.kind}:${selection.id}`}>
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
    case 'sitePiece':
      return <SitePieceDetails id={sel.id} />;
    case 'siteCrane':
      return <SiteCraneDetails id={sel.id} />;
    case 'person':
      return <PersonDetails id={sel.id} />;
  }
}

/** Shared header for every details view: a kind label, the name, one line of context. */
export function DetailsHeader({ icon, eyebrow, title, sub }: { icon: ReactNode; eyebrow: string; title: string; sub?: ReactNode }) {
  const select = useTwinStore((s) => s.select);
  return (
    <header className="ui-panel-head">
      <span className="ui-panel-ico">{icon}</span>
      <div className="ui-panel-titles">
        <span className="ui-eyebrow">{eyebrow}</span>
        <h2>{title}</h2>
        {sub && <span className="ui-panel-sub">{sub}</span>}
      </div>
      <CloseButton onClick={() => select(null)} />
    </header>
  );
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="ui-section">
      <SectionHead>{title}</SectionHead>
      {children}
    </div>
  );
}

export function Missing({ what }: { what: string }) {
  const select = useTwinStore((s) => s.select);
  return (
    <header className="ui-panel-head">
      <div className="ui-panel-titles">
        <h2>{what} is no longer in the plant</h2>
        <span className="ui-panel-sub">It may have been delivered, or the scenario changed.</span>
      </div>
      <CloseButton onClick={() => select(null)} />
    </header>
  );
}
