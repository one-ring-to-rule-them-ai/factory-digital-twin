import clsx from 'clsx';
import { Pause, Play, SkipBack } from 'lucide-react';
import { useGrafikTime } from './time';
import { formatDate } from './words';
import type { Flows } from './useFlows';

/** The one clock's bar: ▶, back to today, speed, the date slider. Under the map and the 3D. */
export function TimeBar({ flows }: { flows: Flows }) {
  const t = useGrafikTime();
  const dates = flows.plant.dates.length > flows.last ? flows.plant.dates : [...flows.sites.values()].map((x) => x.flow.dates).sort((a, b) => b.length - a.length)[0] ?? flows.plant.dates;
  return (
    <div className="gk-world-bar">
      <button type="button" className="ui-btn ui-btn-primary gk-play" onClick={t.toggle} aria-label={t.playing ? 'Pause' : 'Play'}>
        {t.playing ? <Pause size={16} /> : <Play size={16} />}
      </button>
      <button type="button" className="ui-icon-btn" onClick={() => t.seek(0)} title="Today" aria-label="Today">
        <SkipBack size={15} />
      </button>
      <div className="gk-seg" role="radiogroup" aria-label="Speed">
        {[1, 3, 10].map((v) => (
          <button key={v} type="button" role="radio" aria-checked={t.speed === v} className={clsx(t.speed === v && 'is-on')} onClick={() => t.set({ speed: v })} title={`${v} day${v === 1 ? '' : 's'} a second`}>
            {v}×
          </button>
        ))}
      </div>
      <label className="gk-world-slider">
        <input type="range" min={0} max={t.last} value={Math.min(t.k, t.last)} onChange={(e) => t.seek(Number(e.target.value))} aria-label="Date" />
        <span>
          <small>{formatDate(dates[0]!, { year: true })}</small>
          <b>{formatDate(dates[Math.min(t.k, dates.length - 1)]!, { weekday: true, year: true })}</b>
          <small>{formatDate(dates[Math.min(t.last, dates.length - 1)]!, { year: true })}</small>
        </span>
      </label>
    </div>
  );
}
