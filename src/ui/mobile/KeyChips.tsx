/**
 * The key numbers on a phone, as a row of chips that scrolls sideways when it does not fit.
 * Plant: made today, on time, the bottleneck (opens its step), in progress. Site: installed today,
 * complete, forecast finish, waiting on the factory (goes to the plant).
 */
import clsx from 'clsx';
import { ChevronRight } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { useTwinStore } from '@/store/useTwinStore';
import { bottleneckTitle } from '@/sim/bottleneck';
import { finishedWithin } from '../lookup';
import { forecastWords } from '../site/siteLookup';

export function KeyChips({ inline = false, boxRef }: { inline?: boolean; boxRef?: (el: HTMLDivElement | null) => void }) {
  const place = useTwinStore((s) => s.place);
  return (
    <div
      ref={boxRef}
      className={clsx('m-chips', inline && 'is-inline')} data-occlude={inline ? undefined : 'top'} aria-label="Key numbers">
      {place === 'factory' ? <PlantChips /> : <SiteChips siteId={place} />}
    </div>
  );
}

function PlantChips() {
  const kpis = useTwinStore((s) => s.snapshot.kpis);
  const lastHour = useTwinStore((s) => finishedWithin(s.snapshot, 60));
  const bn = useTwinStore((s) => s.snapshot.bottleneck);
  const factory = useTwinStore((s) => s.factory);
  const select = useTwinStore((s) => s.select);
  const due = kpis.onTimeDue ?? 0;
  const booked = kpis.bookedToday ?? kpis.targetPerDay;
  const onTimeTone = !due ? '' : kpis.onTimePct >= 90 ? '' : kpis.onTimePct >= 75 ? 'is-warn' : 'is-bad';
  return (
    <>
      <div className="m-chip">
        <span className="m-chip-k">Made today</span>
        <b>{kpis.finishedToday}</b>
        <small>/{booked}</small>
        {lastHour > 0 && <small className="m-chip-up">+{lastHour}/h</small>}
      </div>
      <div className={clsx('m-chip', onTimeTone)}>
        <span className="m-chip-k">On time</span>
        <b>{due ? `${kpis.onTimePct.toFixed(0)}%` : '—'}</b>
        {kpis.latePieces > 0 && <small>{kpis.latePieces} late</small>}
      </div>
      <button type="button" className="m-chip is-bn" disabled={!bn} onClick={() => bn && select({ kind: 'station', id: bn.stationId })}>
        <span className="m-chip-k">Bottleneck</span>
        <b>{bn ? bottleneckTitle(factory, bn) : 'None'}</b>
        {bn && <ChevronRight size={14} />}
      </button>
      <div className="m-chip">
        <span className="m-chip-k">In progress</span>
        <b>{kpis.wip}</b>
        <small>{kpis.avgLeadTimeHours.toFixed(0)} h lead</small>
      </div>
    </>
  );
}

function SiteChips({ siteId }: { siteId: string }) {
  const v = useTwinStore(
    useShallow((s) => {
      const site = s.snapshot.sites?.[siteId];
      const def = s.factory.sites?.find((x) => x.id === siteId);
      if (!site || !def) return null;
      const f = forecastWords(site, s.snapshot.t);
      return {
        today: site.installedToday,
        pct: Math.round(site.complete * 100),
        installed: site.counts.installed,
        total: def.pieces.length,
        fDay: f.day,
        fLeft: f.left,
        waitingOnFactory: site.waitingOnFactory,
        waitingFactory: !!site.waiting && site.waiting.factory > 0,
      };
    }),
  );
  const setPlace = useTwinStore((s) => s.setPlace);
  if (!v) return null;
  return (
    <>
      <div className="m-chip">
        <span className="m-chip-k">Installed today</span>
        <b>{v.today}</b>
      </div>
      <div className="m-chip">
        <span className="m-chip-k">Complete</span>
        <b>{v.pct}%</b>
        <small>
          {v.installed}/{v.total}
        </small>
      </div>
      <div className="m-chip">
        <span className="m-chip-k">Finish</span>
        <b>{v.fDay}</b>
        {v.fLeft && <small>{v.fLeft}</small>}
      </div>
      <button type="button" className={clsx('m-chip is-bn', !v.waitingFactory && 'is-calm', v.waitingOnFactory > 0 && !v.waitingFactory && 'is-warn')} onClick={() => setPlace('factory')}>
        <span className="m-chip-k">Waiting on factory</span>
        <b>{v.waitingOnFactory}</b>
        <ChevronRight size={14} />
      </button>
    </>
  );
}
