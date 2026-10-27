/**
 * Slim top bar: product mark and plant, the key numbers inline, the sample-data flag, playback and
 * clock, and the What-if button.
 */
import { useState } from 'react';
import clsx from 'clsx';
import { CalendarRange, Check, MessageCircle, ChevronDown, Factory, FlaskConical, Map as MapIcon, Pause, Play, RotateCcw } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { SiteNumbers } from './site/SiteNumbers';
import { speedsFor, useTwinStore } from '@/store/useTwinStore';
import { dayOf, formatClock } from '@/lib/time';
import { baselineScenario } from '@/data/samplePlant';
import { bottleneckTitle } from '@/sim/bottleneck';
import { finishedWithin } from './lookup';
import { Mark, Segmented } from './primitives';
import { useAgent } from '@/agent/useAgent';
import { CompanyControls } from '@/company/CompanyControls';

export const PRODUCT_NAME = 'Pourline';

export function TopBar({ whatIfOpen, onWhatIf }: { whatIfOpen: boolean; onWhatIf(): void }) {
  return (
    <header className="ui-topbar" data-occlude="top">
      <PlantMenu />
      <PlaceNumbers />
      <span className="ui-spacer" />
      <span className="ui-sample" title="The plant and its numbers are made up for this prototype. The two building sites erect real buildings (read-only from Buildable); their crane, crew and pace are made up.">
        Sample<span className="ui-sample-word">&nbsp;data</span>
      </span>
      <Playback />
      <Clock />
      <CompanyControls />
      <PlanButton />
      <AskButton />
      <button
        type="button"
        className={clsx('ui-btn ui-btn-primary', whatIfOpen && 'is-active')}
        onClick={onWhatIf}
        aria-pressed={whatIfOpen}
      >
        <FlaskConical size={15} />
        <span className="ui-btn-label">What if?</span>
      </button>
    </header>
  );
}

/** Opens the production plan (and closes it again). */
function PlanButton() {
  const open = useTwinStore((s) => s.planOpen);
  const setPlanOpen = useTwinStore((s) => s.setPlanOpen);
  return (
    <button
      type="button"
      className={clsx('ui-btn ui-plan-btn', open && 'is-active')}
      onClick={() => setPlanOpen(!open)}
      aria-pressed={open}
      title="What the plant should cast each day so both buildings finish soonest"
    >
      <CalendarRange size={15} />
      <span className="ui-btn-label">Factory plan</span>
    </button>
  );
}

/** Opens the agent chat. */
function AskButton() {
  const open = useAgent((s) => s.open);
  return (
    <button
      type="button"
      className={clsx('ui-btn ui-ask-btn', open && 'is-active')}
      onClick={() => useAgent.getState().setOpen(!open)}
      aria-pressed={open}
      title="Claude: tell it what happens, ask what if; it asks before it changes anything"
      aria-label="Claude"
    >
      <MessageCircle size={15} />
      <span>Claude</span>
    </button>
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
  const setMapOpen = useTwinStore((s) => s.setMapOpen);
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
    <div className="ui-places" role="tablist" aria-label="Place">
      <button type="button" role="tab" aria-selected={mapOpen} className={clsx(mapOpen && 'is-on')} onClick={() => setMapOpen(true)} title="Map of the plant and its sites" aria-label="Map">
        <MapIcon size={13} />
      </button>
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

/** Product mark, plant name and the place switcher. */
function PlantMenu() {
  const [open, setOpen] = useState(false);
  const factory = useTwinStore((s) => s.factory);
  const moldCount = useTwinStore((s) => Object.keys(s.snapshot.molds).length);
  const shifts = useTwinStore((s) => s.scenario.shiftsPerDay);
  const live = useTwinStore((s) => s.live);
  const scenarioName = useTwinStore((s) => (s.world || s.scenario.id === baselineScenario.id ? null : s.scenario.name));
  return (
    <div className="ui-plant" onBlur={() => setTimeout(() => setOpen(false), 120)}>
      <Mark />
      <div className="ui-plant-col">
        <button type="button" className="ui-plant-btn" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
          <b>{PRODUCT_NAME}</b>
          <span>
            {live !== 'today' ? (
              <em title="Both buildings from empty sites, only for these two projects">Playing: {live === 'plan' ? 'the plan' : 'the old way'}</em>
            ) : scenarioName ? (
              <em title="The live view runs a what-if scenario">What-if: {scenarioName}</em>
            ) : (
              <span title={`${factory.name} · ${moldCount} molds · ${shifts}×8 h`}>{factory.name}</span>
            )}
            <ChevronDown size={12} />
          </span>
        </button>
        <PlaceSwitch />
      </div>
      {open && (
        <div className="ui-menu ui-plant-menu" role="menu">
          <div className="ui-menu-item is-on">
            {factory.name}
            <Check size={14} />
          </div>
          <div className="ui-menu-item is-disabled">More plants can be added later</div>
        </div>
      )}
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
  const { togglePlay, setSpeed, reset } = useTwinStore.getState();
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
      <button type="button" className="ui-icon-btn" onClick={() => reset()} title="Restart the simulation" aria-label="Restart">
        <RotateCcw size={14} />
      </button>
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
