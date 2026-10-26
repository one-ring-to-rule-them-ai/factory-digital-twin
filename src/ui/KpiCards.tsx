/** Top-left KPI tiles: finished today, on-time delivery, WIP, current bottleneck. */
import type { ReactNode } from 'react';
import clsx from 'clsx';
import { ArrowUp, Clock3, Layers, PackageCheck, TriangleAlert } from 'lucide-react';
import { useTwinStore } from '@/store/useTwinStore';
import { statusColor } from '@/lib/theme';
import { finishedWithin, stationName } from './lookup';
import { IconTile } from './primitives';

export function KpiCards() {
  const kpis = useTwinStore((s) => s.snapshot.kpis);
  const lastHour = useTwinStore((s) => finishedWithin(s.snapshot, 60));

  const onTimeColor = kpis.onTimePct >= 90 ? statusColor.ok : kpis.onTimePct >= 75 ? statusColor.warn : statusColor.bad;
  return (
    <div className="ui-kpis">
      <Kpi
        icon={<PackageCheck size={18} />}
        label="Finished today"
        value={kpis.finishedToday}
        delta={lastHour > 0 ? `+${lastHour}` : undefined}
        sub={`of ${kpis.targetPerDay} planned per day`}
        deltaTitle="Finished in the last hour"
      />
      <Kpi
        icon={<Clock3 size={18} />}
        color={onTimeColor}
        label="On-time delivery"
        value={`${kpis.onTimePct.toFixed(1)}%`}
        sub={`${kpis.deliveredToday} delivered today · ${kpis.latePieces} late`}
      />
      <Kpi
        icon={<Layers size={18} />}
        label="Work in progress"
        value={kpis.wip}
        sub={`${kpis.inYard} in yard · ${kpis.avgLeadTimeHours.toFixed(0)} h lead time`}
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
}: {
  icon: ReactNode;
  label: string;
  value: ReactNode;
  sub: string;
  delta?: string;
  deltaTitle?: string;
  color?: string;
}) {
  return (
    <div className="ui-kpi card">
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
      title="Fix the slowest step first: speeding up any other step adds no output"
    >
      <IconTile color={color}>
        <TriangleAlert size={18} />
      </IconTile>
      <div className="ui-kpi-body">
        <span className="ui-kpi-label">Current bottleneck</span>
        <span className="ui-kpi-value ui-kpi-value-text">{bn ? stationName(factory, bn.stationId) : 'None right now'}</span>
        <span className="ui-kpi-sub">{bn ? bn.reason : 'Flow is balanced'}</span>
      </div>
    </button>
  );
}
