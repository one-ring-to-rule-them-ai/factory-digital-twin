import clsx from 'clsx';
import { Pause, Play, SkipBack } from 'lucide-react';
import { useGrafikTime } from './time';
import { useGrafikUi } from './useGrafikUi';
import { formatDate } from './words';
import type { Flows } from './useFlows';

/** The replay under the map and the 3D: ▶, back to today, speed. The day itself is picked on the calendar above. */
export function TimeBar({ flows }: { flows: Flows }) {
  const t = useGrafikTime();
  const dates = flows.plant.dates.length > flows.last ? flows.plant.dates : [...flows.sites.values()].map((x) => x.flow.dates).sort((a, b) => b.length - a.length)[0] ?? flows.plant.dates;
  const shown = dates[Math.min(t.k, dates.length - 1)]!;
  return (
    <div className="gk-world-bar">
      <button type="button" className="ui-btn ui-btn-primary gk-play" onClick={t.toggle} aria-label={t.playing ? 'პაუზა' : 'დაკვრა'}>
        {t.playing ? <Pause size={16} /> : <Play size={16} />}
      </button>
      <button type="button" className="ui-icon-btn" onClick={() => (t.seek(0), useGrafikUi.getState().setDate(null))} title="დღეს" aria-label="დღეს">
        <SkipBack size={15} />
      </button>
      <div className="gk-seg" role="radiogroup" aria-label="სიჩქარე">
        {[1, 3, 10].map((v) => (
          <button key={v} type="button" role="radio" aria-checked={t.speed === v} className={clsx(t.speed === v && 'is-on')} onClick={() => t.set({ speed: v })} title={`${v} დღე წამში`}>
            {v}×
          </button>
        ))}
      </div>
      <b className="gw-replay-day">{formatDate(shown, { weekday: true, long: true, year: true })}</b>
    </div>
  );
}
