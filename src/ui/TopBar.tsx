/**
 * Slim top bar: product mark and plant, the key numbers inline, the sample-data flag, playback and
 * clock, and the What-if button.
 */
import clsx from 'clsx';
import { CalendarDays, CalendarRange, Factory, LayoutList, Pause, Play } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { SiteNumbers } from './site/SiteNumbers';
import { speedsFor, useTwinStore } from '@/store/useTwinStore';
import { dayOf, formatClock } from '@/lib/time';
import { bottleneckTitle } from '@/sim/bottleneck';
import { finishedWithin } from './lookup';
import { Mark, Segmented } from './primitives';
import { NewProjectButton, SimTag, TimeNav } from '@/company/CompanyControls';
import { useCompany } from '@/company/useCompany';
import { useGrafikUi } from '@/grafik/useGrafikUi';

export const PRODUCT_NAME = 'Pourline';

export function TopBar() {
  const view = useTwinStore((s) => (s.planOpen ? 'plan' : s.mapOpen ? 'projects' : '3d'));
  const live = useTwinStore((s) => s.live);
  return (
    <header className="ui-topbar" data-occlude="top">
      <Brand />
      <MainTabs />
      {view === '3d' && <PlaceNumbers />}
      <span className="ui-spacer" />
      {live === 'today' ? <TimeNav /> : <Clock />}
      <SimTag />
      <Playback />
      <NewProjectButton />
    </header>
  );
}

/** The product mark and name. */
function Brand() {
  return (
    <div className="ui-brand">
      <Mark />
      <b>{PRODUCT_NAME}</b>
    </div>
  );
}

/** Projects (the owner's screen: projects and the map) and Factory plan; the 3D places when in 3D. */
function MainTabs() {
  const view = useTwinStore((s) => (s.planOpen ? 'plan' : s.mapOpen ? 'projects' : '3d'));
  const drafts = useCompany((s) => s.state?.drafts.length ?? 0);
  const { setMapOpen, setPlanOpen } = useTwinStore.getState();
  return (
    <nav className="ui-tabs" aria-label="Screens">
      <button type="button" className={clsx(view === 'projects' && 'is-on')} aria-current={view === 'projects' ? 'page' : undefined} onClick={() => setMapOpen(true)}>
        <LayoutList size={14} />
        Projects
        {drafts > 0 && <em title={`${drafts} ${drafts === 1 ? 'draft waits' : 'drafts wait'} for you`}>{drafts}</em>}
      </button>
      <button type="button" className={clsx(view === 'plan' && 'is-on')} aria-current={view === 'plan' ? 'page' : undefined} onClick={() => setPlanOpen(true)}>
        <CalendarRange size={14} />
        Factory plan
      </button>
      <button type="button" className="ui-tab-ka" onClick={() => useGrafikUi.getState().setOpen(true)} title="The real plant's calendar (in Georgian)">
        <CalendarDays size={14} />
        გეგმა-გრაფიკი
      </button>
      <PlaceSwitch />
    </nav>
  );
}

/** The key numbers of the place on screen: the plant's, or a building site's. */
function PlaceNumbers() {
  const place = useTwinStore((s) => s.place);
  const covered = useTwinStore((s) => s.mapOpen || s.planOpen);
  return place === 'factory' || covered ? <KeyNumbers /> : <SiteNumbers siteId={place} />;
}

/**
 * Where you are: the plant or one of the building sites it supplies. Each site shows how much of
 * it is up (thin bar) and a red dot while its crane waits for the plant.
 */
function PlaceSwitch() {
  const mapOpen = useTwinStore((s) => s.mapOpen && !s.planOpen);
  const place = useTwinStore((s) => (s.planOpen ? 'plan' : mapOpen ? 'map' : s.place));
  const allSites = useTwinStore((s) => s.factory.sites ?? []);
  // Only the sites whose project has come in.
  const openKey = useTwinStore((s) => allSites.filter((x) => s.snapshot.sites?.[x.id]?.opened !== false).map((x) => x.id).join(','));
  const sites = allSites.filter((x) => openKey.split(',').includes(x.id));
  const setPlace = useTwinStore((s) => s.setPlace);
  const info = useTwinStore(
    useShallow((s) =>
      sites.map((x) => {
        const st = s.snapshot.sites?.[x.id];
        return `${Math.round((st?.complete ?? 0) * 100)}|${st?.waiting && st.waiting.factory > 0 ? 1 : 0}`;
      }),
    ),
  );
  return (
    <div className="ui-places" role="tablist" aria-label="3D">
      <button type="button" role="tab" aria-selected={place === 'factory'} className={clsx(place === 'factory' && 'is-on')} onClick={() => setPlace('factory')}>
        <Factory size={12} />
        Factory
      </button>
      {sites.map((x, i) => {
        const [pct = '0', wait = '0'] = info[i]!.split('|');
        return (
          <button
            key={x.id}
            type="button"
            role="tab"
            aria-selected={place === x.id}
            className={clsx(place === x.id && 'is-on')}
            onClick={() => setPlace(x.id)}
            title={`${x.name} building site · ${pct}% installed${wait === '1' ? ' · waiting for the factory' : ''}`}
          >
            {x.name}
            {wait === '1' && <em className="ui-place-dot" aria-label="waiting for the factory" />}
            <i className="ui-place-bar" style={{ width: `${pct}%` }} />
          </button>
        );
      })}
    </div>
  );
}

/** Reason without the leading resource name (the title already says it). */
export function reasonTail(reason: string): string {
  const i = reason.indexOf('busy');
  const tail = i > 0 ? reason.slice(i) : reason;
  return tail.charAt(0).toUpperCase() + tail.slice(1);
}

function KeyNumbers() {
  const kpis = useTwinStore((s) => s.snapshot.kpis);
  const lastHour = useTwinStore((s) => finishedWithin(s.snapshot, 60));
  const bn = useTwinStore((s) => s.snapshot.bottleneck);
  const factory = useTwinStore((s) => s.factory);
  const select = useTwinStore((s) => s.select);
  const setHover = useTwinStore((s) => s.setHover);
  const due = kpis.onTimeDue ?? 0;
  const days = kpis.onTimeWindowDays ?? 5;
  const booked = kpis.bookedToday ?? kpis.targetPerDay;
  const onTimeTone = !due ? '' : kpis.onTimePct >= 90 ? 'is-ok' : kpis.onTimePct >= 75 ? 'is-warn' : 'is-bad';
  const bnSel = bn ? ({ kind: 'station', id: bn.stationId } as const) : null;

  return (
    <div className="ui-numbers">
      <div
        title={`Pieces demolded and stacked in the yard today. Today's plan booked ${booked} of the ${kpis.targetPerDay} pieces ordered${
          kpis.turnedAwayToday ? `; ${kpis.turnedAwayToday} turned away (plant booked full)` : ''
        }.`}
      >
        <span className="ui-num-k">Made today</span>
        <span className="ui-num-v">
          <b>{kpis.finishedToday}</b>
          <small>/ {booked}</small>
          {lastHour > 0 && (
            <small className="ui-up" title="Stacked in the last hour">
              +{lastHour}/h
            </small>
          )}
        </span>
      </div>
      <div title={`Of the ${due} pieces due in the last ${days} days, the share delivered by their due date.`}>
        <span className="ui-num-k">On time</span>
        <span className={clsx('ui-num-v', onTimeTone)}>
          <b>{due ? `${kpis.onTimePct.toFixed(0)}%` : '—'}</b>
          <small>{kpis.latePieces} overdue</small>
        </span>
      </div>
      <div
        className="ui-num-wip"
        title="Pieces released to the floor and not yet delivered. Lead time runs from the order to delivery on site."
      >
        <span className="ui-num-k">In progress</span>
        <span className="ui-num-v">
          <b>{kpis.wip}</b>
          <small>{kpis.avgLeadTimeHours.toFixed(0)} h lead</small>
        </span>
      </div>
      <button
        type="button"
        className="ui-num-bn"
        disabled={!bnSel}
        onClick={() => bnSel && select(bnSel)}
        onMouseEnter={() => bnSel && setHover(bnSel)}
        onMouseLeave={() => setHover(null)}
        title={`${bn ? `${bn.reason}.\n\n` : ''}Fix the slowest step first: speeding up any other step adds no output.`}
      >
        <span className="ui-num-k">Bottleneck</span>
        <span className="ui-num-v">
          <b>{bn ? bottleneckTitle(factory, bn) : 'None'}</b>
          {bn && <small>{reasonTail(bn.reason).split(' — ')[0]}</small>}
        </span>
      </button>
    </div>
  );
}

function Playback() {
  const playing = useTwinStore((s) => s.playing);
  const speed = useTwinStore((s) => s.speed);
  const speeds = useTwinStore((s) => speedsFor(s.demo));
  const { togglePlay, setSpeed } = useTwinStore.getState();
  return (
    <div className="ui-playback">
      <button
        type="button"
        className="ui-icon-btn"
        onClick={togglePlay}
        title={playing ? 'Pause (space)' : 'Play (space)'}
        aria-label={playing ? 'Pause' : 'Play'}
      >
        {playing ? <Pause size={15} /> : <Play size={15} />}
      </button>
      <span title="Sim minutes per real second">
        <Segmented label="Speed" options={speeds} value={speed} onChange={setSpeed} render={(s) => `${s}×`} />
      </span>
    </div>
  );
}

function Clock() {
  const t = useTwinStore((s) => s.snapshot.t);
  const shiftActive = useTwinStore((s) => s.snapshot.shiftActive);
  const playing = useTwinStore((s) => s.playing);
  return (
    <div className={clsx('ui-clock', !playing && 'is-paused')} title={shiftActive ? 'Shift running' : 'Outside working hours'}>
      <span className="ui-clock-day">Day {dayOf(t)}</span>
      <b>{formatClock(t)}</b>
      <span className="ui-clock-state">
        <i />
        {playing ? (shiftActive ? 'Live' : 'Off shift') : 'Paused'}
      </span>
    </div>
  );
}
