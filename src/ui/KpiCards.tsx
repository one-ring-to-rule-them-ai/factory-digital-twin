/** Top-left KPI tiles: finished today, on-time delivery, WIP, current bottleneck. */
import type { ReactNode } from 'react';
import clsx from 'clsx';
import { ArrowUp, Clock3, Layers, PackageCheck, TriangleAlert } from 'lucide-react';
import { useTwinStore } from '@/store/useTwinStore';
import { statusColor } from '@/lib/theme';
import { bottleneckTitle } from '@/sim/bottleneck';
import { finishedWithin } from './lookup';
import { IconTile } from './primitives';

export function KpiCards() {
  const kpis = useTwinStore((s) => s.snapshot.kpis);
  const lastHour = useTwinStore((s) => finishedWithin(s.snapshot, 60));

  const due = kpis.onTimeDue ?? 0;
  const days = kpis.onTimeWindowDays ?? 5;
  const onTimeColor = !due
    ? statusColor.off
    : kpis.onTimePct >= 90
      ? statusColor.ok
      : kpis.onTimePct >= 75
        ? statusColor.warn
        : statusColor.bad;
  const booked = kpis.bookedToday ?? kpis.targetPerDay;
  return (
    <div className="ui-kpis" data-occlude="top">
      <Kpi
        icon={<PackageCheck size={18} />}
        label="Finished today"
        value={kpis.finishedToday}
        delta={lastHour > 0 ? `+${lastHour}` : undefined}
        sub={`so far · ${booked} in today's plan`}
        title={`Pieces demolded and stacked in the yard today so far. Today's plan booked ${booked} of the ${kpis.targetPerDay} pieces ordered${
          kpis.turnedAwayToday ? `; ${kpis.turnedAwayToday} turned away (plant booked full)` : ''
        }.`}
        deltaTitle="Stacked in the last hour"
      />
      <Kpi
        icon={<Clock3 size={18} />}
        color={onTimeColor}
        label="On-time delivery"
        value={due ? `${kpis.onTimePct.toFixed(0)}%` : '—'}
        sub={`last ${days} days · ${kpis.latePieces} overdue now`}
        title={`Of the ${due} pieces due in the last ${days} days, the share delivered by their due date. Overdue now: pieces past their due date and not yet delivered.`}
      />
      <Kpi
        icon={<Layers size={18} />}
        label="Work in progress"
        value={kpis.wip}
        sub={`${kpis.inYard} in yard · ${kpis.avgLeadTimeHours.toFixed(0)} h order → site`}
        title="Pieces released to the floor and not yet delivered. Lead time runs from the order to delivery on site."
      />
      <BottleneckKpi />
    </div>
  );
}

function Kpi({
  icon,
  label,
  value,
  sub,
  delta,
  deltaTitle,
  color,
  title,
}: {
  icon: ReactNode;
  label: string;
  value: ReactNode;
  sub: string;
  delta?: string;
  deltaTitle?: string;
  color?: string;
  title?: string;
}) {
  return (
    <div className="ui-kpi card" title={title}>
      <IconTile color={color}>{icon}</IconTile>
      <div className="ui-kpi-body">
        <span className="ui-kpi-label">{label}</span>
        <span className="ui-kpi-value">
          {value}
          {delta && (
            <span className="ui-kpi-delta" title={deltaTitle}>
              <ArrowUp size={11} strokeWidth={3} />
              {delta}
            </span>
          )}
        </span>
        <span className="ui-kpi-sub">{sub}</span>
      </div>
    </div>
  );
}

/** The reason without its leading resource name (the tile's title already says it). */
function reasonTail(reason: string): string {
  const i = reason.indexOf('busy');
  const tail = i > 0 ? reason.slice(i) : reason;
  return tail.charAt(0).toUpperCase() + tail.slice(1);
}

function BottleneckKpi() {
  const bn = useTwinStore((s) => s.snapshot.bottleneck);
  const factory = useTwinStore((s) => s.factory);
  const selected = useTwinStore((s) => s.selection?.kind === 'station' && s.selection.id === bn?.stationId);
  const select = useTwinStore((s) => s.select);
  const setHover = useTwinStore((s) => s.setHover);
  const sel = bn ? ({ kind: 'station', id: bn.stationId } as const) : null;
  const color = !bn ? statusColor.ok : bn.score > 0.5 ? statusColor.bad : statusColor.warn;

  return (
    <button
      type="button"
      className={clsx('ui-kpi ui-kpi-bottleneck card', selected && 'is-selected')}
      disabled={!sel}
      onClick={() => sel && select(sel)}
      onMouseEnter={() => sel && setHover(sel)}
      onMouseLeave={() => setHover(null)}
      title={`${bn ? `${bn.reason}.\n\n` : ''}Fix the slowest step first: speeding up any other step adds no output.`}
    >
      <IconTile color={color}>
        <TriangleAlert size={18} />
      </IconTile>
      <div className="ui-kpi-body">
        <span className="ui-kpi-label">Current bottleneck</span>
        <span className="ui-kpi-value ui-kpi-value-text">{bn ? bottleneckTitle(factory, bn) : 'None right now'}</span>
        <span className="ui-kpi-sub">{bn ? reasonTail(bn.reason) : 'No step is holding the plant back'}</span>
      </div>
    </button>
  );
}
