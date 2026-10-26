/**
 * Phone top bar: product mark, the place switcher as one compact menu (with the sim clock under the
 * place name), the sample-data flag, play / pause and a speed button that cycles. The key numbers
 * follow as a strip of chips (under the bar; inside it on wide landscape screens).
 */
import { useEffect, useRef, useState } from 'react';
import clsx from 'clsx';
import { Building2, CalendarRange, Check, MessageCircle, ChevronDown, Factory, Map as MapIcon, Pause, Play } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { speedsFor, useTwinStore } from '@/store/useTwinStore';
import { dayOf, formatClock } from '@/lib/time';
import { Mark } from '../primitives';
import { KeyChips } from './KeyChips';
import { useAgent } from '@/agent/useAgent';

export function MobileTopBar({
  inlineChips,
  barRef,
  chipsRef,
}: {
  inlineChips: boolean;
  barRef: (el: HTMLElement | null) => void;
  chipsRef: (el: HTMLElement | null) => void;
}) {
  // The plan screen has its own numbers: the chips would sit on top of it.
  const planOpen = useTwinStore((s) => s.planOpen);
  return (
    <>
      <header className="m-top" data-occlude="top" ref={barRef}>
        <span className="m-mark">
          <Mark size={30} />
        </span>
        <PlaceMenu />
        {inlineChips ? <KeyChips inline /> : <span className="ui-spacer" />}
        <span
          className="ui-sample m-sample"
          title="The plant and its numbers are made up for this prototype. The two building sites erect real buildings (read-only from Buildable); their crane, crew and pace are made up."
        >
          Sample
        </span>
        <Playback />
      </header>
      {!inlineChips && !planOpen && <KeyChips boxRef={chipsRef} />}
    </>
  );
}

function PlaceMenu() {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const planOpen = useTwinStore((s) => s.planOpen);
  const mapOpen = useTwinStore((s) => s.mapOpen && !s.planOpen);
  const place = useTwinStore((s) => (s.planOpen ? 'plan' : s.mapOpen ? 'map' : s.place));
  const sites = useTwinStore((s) => s.factory.sites ?? []);
  const plantName = useTwinStore((s) => s.factory.name);
  const setPlace = useTwinStore((s) => s.setPlace);
  const info = useTwinStore(
    useShallow((s) =>
      sites.map((x) => {
        const st = s.snapshot.sites?.[x.id];
        return `${Math.round((st?.complete ?? 0) * 100)}|${st?.waiting && st.waiting.factory > 0 ? 1 : 0}`;
      }),
    ),
  );
  const t = useTwinStore((s) => s.snapshot.t);
  const playing = useTwinStore((s) => s.playing);
  const shiftActive = useTwinStore((s) => s.snapshot.shiftActive);
  const name = place === 'plan' ? 'Plan' : place === 'map' ? 'Map' : place === 'factory' ? 'Factory' : (sites.find((x) => x.id === place)?.name ?? place);
  const anyWait = info.some((x) => x.endsWith('|1'));

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => !root.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener('pointerdown', onDown);
    return () => window.removeEventListener('pointerdown', onDown);
  }, [open]);

  const go = (p: string) => {
    if (p === 'map') useTwinStore.getState().setMapOpen(true);
    else if (p === 'plan') useTwinStore.getState().setPlanOpen(true);
    else setPlace(p);
    setOpen(false);
  };

  return (
    <div className="m-place" ref={root}>
      <button type="button" className="m-place-btn" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="menu" aria-label={`Place: ${name}`}>
        <span className="m-place-name">
          {name}
          {place === 'factory' && anyWait && <em className="ui-place-dot" aria-label="a site waits for the factory" />}
          <ChevronDown size={14} />
        </span>
        <span className={clsx('m-place-clock', !playing && 'is-paused')}>
          <i />
          <span className="m-place-day">Day {dayOf(t)} · </span>
          {formatClock(t)}
          {!playing ? ' · paused' : shiftActive ? '' : ' · off shift'}
        </span>
      </button>
      {open && (
        <div className="ui-menu m-place-menu" role="menu">
          <button type="button" role="menuitemradio" aria-checked={mapOpen} className={clsx(mapOpen && 'is-on')} onClick={() => go('map')}>
            <MapIcon size={16} />
            <span>
              <b>Map</b>
              <small>The plant and its sites</small>
            </span>
            {mapOpen && <Check size={16} />}
          </button>
          <button type="button" role="menuitemradio" aria-checked={planOpen} className={clsx(planOpen && 'is-on')} onClick={() => go('plan')}>
            <CalendarRange size={16} />
            <span>
              <b>Plan</b>
              <small>What to cast each day, so both buildings finish soonest</small>
            </span>
            {planOpen && <Check size={16} />}
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              useAgent.getState().setOpen(true);
            }}
          >
            <MessageCircle size={16} />
            <span>
              <b>Ask Pourline</b>
              <small>Why the plan, what if, change it</small>
            </span>
          </button>
          <button type="button" role="menuitemradio" aria-checked={place === 'factory'} className={clsx(place === 'factory' && 'is-on')} onClick={() => go('factory')}>
            <Factory size={16} />
            <span>
              <b>Factory</b>
              <small>{plantName}</small>
            </span>
            {place === 'factory' && <Check size={16} />}
          </button>
          {sites.map((x, i) => {
            const [pct = '0', wait = '0'] = info[i]!.split('|');
            return (
              <button key={x.id} type="button" role="menuitemradio" aria-checked={place === x.id} className={clsx(place === x.id && 'is-on')} onClick={() => go(x.id)}>
                <Building2 size={16} />
                <span>
                  <b>{x.name}</b>
                  <small className={clsx(wait === '1' && 'is-bad')}>
                    Building site · {pct}% installed{wait === '1' ? ' · waiting for the factory' : ''}
                  </small>
                </span>
                {place === x.id && <Check size={16} />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function Playback() {
  const playing = useTwinStore((s) => s.playing);
  const speed = useTwinStore((s) => s.speed);
  const speeds = useTwinStore((s) => speedsFor(s.demo));
  const { togglePlay, setSpeed } = useTwinStore.getState();
  const next = speeds[(speeds.indexOf(speed) + 1) % speeds.length]!;
  return (
    <div className="m-playback">
      <button type="button" className="m-icon-btn" onClick={togglePlay} aria-label={playing ? 'Pause' : 'Play'}>
        {playing ? <Pause size={18} /> : <Play size={18} />}
      </button>
      <button
        type="button"
        className="m-speed"
        onClick={() => setSpeed(next)}
        aria-label={`Speed ${speed}× (sim minutes per second); tap for ${next}×`}
        title="Sim minutes per real second; tap to change"
      >
        {speed}×
      </button>
    </div>
  );
}
