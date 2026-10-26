/**
 * The top bar's key numbers for a building site: pieces installed today, how much of the building
 * is up, the forecast finish at the recent pace, and what the site waits for from the plant (the
 * one red number when the crane stands idle for the factory; click it to see the plant).
 */
import clsx from 'clsx';
import { useShallow } from 'zustand/react/shallow';
import { useTwinStore } from '@/store/useTwinStore';
import { forecastWords } from './siteLookup';

export function SiteNumbers({ siteId }: { siteId: string }) {
  const v = useTwinStore(
    useShallow((s) => {
      const site = s.snapshot.sites?.[siteId];
      const def = s.factory.sites?.find((x) => x.id === siteId);
      if (!site || !def) return null;
      const installed = site.counts.installed;
      const f = forecastWords(site, s.snapshot.t);
      return {
        today: site.installedToday,
        yesterday: site.installedYesterday,
        pct: Math.round(site.complete * 100),
        installed,
        total: def.pieces.length,
        weightPct: Math.round(site.completeWeight * 100),
        fDay: f.day,
        fLeft: f.left,
        waitingOnFactory: site.waitingOnFactory,
        waitingFactory: !!site.waiting && site.waiting.factory > 0,
        waitingText: site.waiting?.text ?? '',
        waitingSupplier: !!site.waiting && site.waiting.factory === 0,
        waitedMin: Math.round(site.waitedTodayMin),
      };
    }),
  );
  const setPlace = useTwinStore((s) => s.setPlace);
  if (!v) return null;
  const tone = v.waitingFactory ? 'is-bad' : v.waitingOnFactory > 0 ? 'is-warn' : '';
  return (
    <div className="ui-numbers is-site">
      <div title="Pieces lifted into place (or cast) on this site today, and yesterday.">
        <span className="ui-num-k">Installed today</span>
        <span className="ui-num-v">
          <b>{v.today}</b>
          <small>{v.yesterday} yesterday</small>
        </span>
      </div>
      <div title={`${v.installed} of ${v.total} pieces installed; ${v.weightPct}% of the building's weight.`}>
        <span className="ui-num-k">Complete</span>
        <span className="ui-num-v">
          <b>{v.pct}%</b>
          <small>
            {v.installed}/{v.total}
          </small>
        </span>
      </div>
      <div className="ui-num-wip" title="When the last piece goes in, at the pace of the last few days.">
        <span className="ui-num-k">Forecast finish</span>
        <span className="ui-num-v">
          <b>{v.fDay}</b>
          <small>{v.fLeft}</small>
        </span>
      </div>
      <button
        type="button"
        className={clsx('ui-num-bn ui-num-wait', !v.waitingFactory && 'is-calm')}
        onClick={() => setPlace('factory')}
        title={`${v.waitingText ? `${v.waitingText}.\n\n` : ''}Pieces the next stretch of erection needs that are still at the plant.${
          v.waitedMin ? ` The crane stood idle ${v.waitedMin} min today.` : ''
        }\n\nClick to see the plant.`}
      >
        <span className="ui-num-k">Waiting on factory</span>
        <span className={clsx('ui-num-v', tone)}>
          <b>{v.waitingOnFactory}</b>
          <small>{v.waitingFactory ? v.waitingText.replace(/^Waiting for /, '').replace(/ from the factory$/, '') : v.waitingSupplier ? 'crane waits for steel' : 'crane has work'}</small>
        </span>
      </button>
    </div>
  );
}
