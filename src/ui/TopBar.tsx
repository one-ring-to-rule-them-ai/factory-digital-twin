/**
 * Slim top bar: product mark and plant, the key numbers inline, the sample-data flag, playback and
 * clock, and the What-if button.
 */
import { useState } from 'react';
import clsx from 'clsx';
import { Check, ChevronDown, FlaskConical, Pause, Play, RotateCcw } from 'lucide-react';
import { SPEEDS, useTwinStore } from '@/store/useTwinStore';
import { dayOf, formatClock } from '@/lib/time';
import { baselineScenario } from '@/data/samplePlant';
import { bottleneckTitle } from '@/sim/bottleneck';
import { finishedWithin } from './lookup';
import { Mark, Segmented } from './primitives';

export const PRODUCT_NAME = 'Pourline';

export function TopBar({ whatIfOpen, onWhatIf }: { whatIfOpen: boolean; onWhatIf(): void }) {
  return (
    <header className="ui-topbar" data-occlude="top">
      <PlantMenu />
      <KeyNumbers />
      <span className="ui-spacer" />
      <span className="ui-sample" title="Every number here is made up for this prototype">
        Sample<span className="ui-sample-word">&nbsp;data</span>
      </span>
      <Playback />
      <Clock />
      <button
        type="button"
        className={clsx('ui-btn ui-btn-primary', whatIfOpen && 'is-active')}
        onClick={onWhatIf}
        aria-pressed={whatIfOpen}
      >
        <FlaskConical size={15} />
        What if?
      </button>
    </header>
  );
}

/** Product mark, plant name and (for later) a plant switcher. */
function PlantMenu() {
  const [open, setOpen] = useState(false);
  const factory = useTwinStore((s) => s.factory);
  const moldCount = useTwinStore((s) => Object.keys(s.snapshot.molds).length);
  const shifts = useTwinStore((s) => s.scenario.shiftsPerDay);
  const scenarioName = useTwinStore((s) => (s.scenario.id === baselineScenario.id ? null : s.scenario.name));
  return (
    <div className="ui-plant" onBlur={() => setTimeout(() => setOpen(false), 120)}>
      <Mark />
      <button type="button" className="ui-plant-btn" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <b>{PRODUCT_NAME}</b>
        <span>
          {scenarioName ? (
            <em title="The live view runs a what-if scenario">What-if: {scenarioName}</em>
          ) : (
            <>
              {factory.name} · {moldCount} molds · {shifts}×8 h
            </>
          )}
          <ChevronDown size={12} />
        </span>
      </button>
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
function reasonTail(reason: string): string {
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
        <Segmented label="Speed" options={SPEEDS} value={speed} onChange={setSpeed} render={(s) => `${s}×`} />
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
