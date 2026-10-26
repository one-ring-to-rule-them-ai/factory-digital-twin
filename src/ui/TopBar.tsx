/** Top bar: logo, search, site selector, sample-data badge, what-if, playback, clock, user. */
import { useEffect, useRef, useState } from 'react';
import clsx from 'clsx';
import { Check, ChevronDown, FlaskConical, Pause, Play, RotateCcw, Search } from 'lucide-react';
import { SPEEDS, useTwinStore } from '@/store/useTwinStore';
import { formatDayClock } from '@/lib/time';
import { baselineScenario } from '@/data/samplePlant';
import { kindIcon } from './icons';
import { search, searchKindLabel, type SearchHit } from './search';
import { Segmented } from './primitives';

export function TopBar({ whatIfOpen, onWhatIf }: { whatIfOpen: boolean; onWhatIf(): void }) {
  return (
    <header className="ui-topbar card" data-occlude="top">
      <div className="ui-brand">
        <span className="ui-logo" aria-hidden>
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none">
            <path d="M12 2 21 7v10l-9 5-9-5V7z" fill="currentColor" opacity=".35" />
            <path d="M12 2 21 7l-9 5-9-5z" fill="currentColor" />
            <path d="M12 12v10" stroke="#fff" strokeWidth="1.2" opacity=".6" />
          </svg>
        </span>
        <span className="ui-brand-name">Twin</span>
      </div>
      <SearchBox />
      <SiteSelector />
      <span className="ui-sample-badge" title="All numbers are made up for this prototype">
        Sample<span className="ui-sample-word"> data</span>
      </span>
      <span className="ui-spacer" />
      <button type="button" className={clsx('ui-btn ui-btn-primary', whatIfOpen && 'is-active')} onClick={onWhatIf}>
        <FlaskConical size={15} />
        <span className="ui-btn-text">What if?</span>
      </button>
      <Playback />
      <Clock />
      <div className="ui-user" title="Sample user">
        <span className="ui-avatar">PM</span>
        <span className="ui-user-text">
          <b>Demo user</b>
          <small>Plant manager</small>
        </span>
      </div>
    </header>
  );
}

function SearchBox() {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [hits, setHits] = useState<SearchHit[]>([]);
  const input = useRef<HTMLInputElement>(null);
  const select = useTwinStore((s) => s.select);

  // "/" focuses the search, like the reference.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (e.key === '/' && tag !== 'INPUT' && tag !== 'TEXTAREA') {
        e.preventDefault();
        input.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const run = (text: string) => {
    setQ(text);
    const { factory, snapshot } = useTwinStore.getState();
    setHits(search(factory, snapshot, text));
    setActive(0);
    setOpen(true);
  };

  const choose = (hit: SearchHit | undefined) => {
    if (!hit) return;
    select(hit.sel);
    setOpen(false);
    setQ('');
    input.current?.blur();
  };

  return (
    <div className="ui-search">
      <Search size={15} className="ui-search-icon" />
      <input
        ref={input}
        value={q}
        placeholder="Search pieces, trucks…"
        onChange={(e) => run(e.target.value)}
        onFocus={() => q && setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 120)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') setActive((a) => Math.min(a + 1, hits.length - 1));
          else if (e.key === 'ArrowUp') setActive((a) => Math.max(a - 1, 0));
          else if (e.key === 'Enter') choose(hits[active]);
          else if (e.key === 'Escape') {
            setOpen(false);
            input.current?.blur();
          } else return;
          e.preventDefault();
        }}
      />
      <kbd>/</kbd>
      {open && q && (
        <div className="ui-search-menu card">
          {hits.length === 0 && <div className="ui-search-empty">Nothing matches “{q}”</div>}
          {hits.map((h, i) => (
            <button
              key={`${h.sel.kind}:${h.sel.id}`}
              type="button"
              className={clsx('ui-search-hit', i === active && 'is-active')}
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => setActive(i)}
              onClick={() => choose(h)}
            >
              <span className="ui-search-hit-icon">{kindIcon(h.sel.kind, 14)}</span>
              <span className="ui-search-hit-text">
                <b>{h.title}</b>
                <small>{h.sub}</small>
              </span>
              <span className="ui-search-hit-kind">{searchKindLabel(h.sel.kind)}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function SiteSelector() {
  const [open, setOpen] = useState(false);
  const factory = useTwinStore((s) => s.factory);
  const moldCount = useTwinStore((s) => Object.keys(s.snapshot.molds).length);
  const shifts = useTwinStore((s) => s.scenario.shiftsPerDay);
  const scenarioName = useTwinStore((s) => (s.scenario.id === baselineScenario.id ? null : s.scenario.name));
  return (
    <div className="ui-site" onBlur={() => setTimeout(() => setOpen(false), 120)}>
      <button type="button" className="ui-site-btn" onClick={() => setOpen((o) => !o)}>
        <span className="ui-site-tag">SP-01</span>
        <span className="ui-site-text">
          <b>{factory.name}</b>
          {scenarioName ? (
            <small className="ui-accent" title="The live view runs a what-if scenario">
              What-if: {scenarioName}
            </small>
          ) : (
            <small>
              {moldCount} molds · {shifts} shift{shifts === 1 ? '' : 's'}
            </small>
          )}
        </span>
        <ChevronDown size={14} />
      </button>
      {open && (
        <div className="ui-site-menu card">
          <div className="ui-site-item is-on">
            <span className="ui-site-tag">SP-01</span>
            {factory.name}
            <Check size={14} />
          </div>
          <div className="ui-site-item is-disabled">More plants can be added later</div>
        </div>
      )}
    </div>
  );
}

function Playback() {
  const playing = useTwinStore((s) => s.playing);
  const speed = useTwinStore((s) => s.speed);
  const { togglePlay, setSpeed, reset } = useTwinStore.getState();
  return (
    <div className="ui-playback">
      <button type="button" className="ui-icon-btn ui-icon-btn-lg" onClick={togglePlay} title={playing ? 'Pause' : 'Play'}>
        {playing ? <Pause size={15} /> : <Play size={15} />}
      </button>
      <span title="Sim minutes per real second">
        <Segmented options={SPEEDS} value={speed} onChange={setSpeed} render={(s) => `${s}×`} small />
      </span>
      <button type="button" className="ui-icon-btn ui-icon-btn-lg" onClick={() => reset()} title="Restart the simulation">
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
      <i className="ui-live-dot" />
      <span className="ui-clock-live">{playing ? 'Live' : 'Paused'}</span>
      <b>{formatDayClock(t)}</b>
      {!shiftActive && <small>off shift</small>}
    </div>
  );
}
