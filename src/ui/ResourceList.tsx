/** Bottom-right: tabbed list of stations, cranes, molds and trucks. Click a row to select it. */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import clsx from 'clsx';
import { ChevronDown, ChevronRight, ChevronUp } from 'lucide-react';
import type { FactoryDef, Selection, SimSnapshot } from '@/types/factory';
import { useTwinStore } from '@/store/useTwinStore';
import { formatDuration } from '@/lib/time';
import { statusColor } from '@/lib/theme';
import {
  cranePill,
  moldCode,
  moldKindName,
  moldPill,
  projectName,
  stageLabel,
  stageShortLabel,
  stationPill,
  truckPill,
  type PillSpec,
} from './lookup';
import { Bar, Pill } from './primitives';
import { bottleneckTitle } from '@/sim/bottleneck';

type Tab = 'stations' | 'cranes' | 'molds' | 'trucks';

interface Row {
  sel: Selection;
  name: string;
  /** Small red tag after the name, e.g. "Bottleneck". */
  flag?: string;
  info: ReactNode;
  pill: PillSpec;
  bar: number;
  barColor?: string;
  barLabel: string;
}

const TAB_LABEL: Record<Tab, string> = { stations: 'Steps', cranes: 'Cranes', molds: 'Molds', trucks: 'Trucks' };

export function ResourceList({ collapsed, onToggle }: { collapsed: boolean; onToggle(): void }) {
  const [tab, setTab] = useState<Tab>('stations');
  const snap = useTwinStore((s) => s.snapshot);
  const factory = useTwinStore((s) => s.factory);
  const selection = useTwinStore((s) => s.selection);
  const select = useTwinStore((s) => s.select);
  const setHover = useTwinStore((s) => s.setHover);
  const pieceMark = (id?: string) => (id ? snap.pieces.find((p) => p.id === id)?.mark ?? id : undefined);

  const counts: Record<Tab, string> = {
    stations: `${Object.values(snap.stations).filter((s) => s.status === 'working').length}/${factory.stations.length}`,
    cranes: `${Object.values(snap.cranes).filter((c) => c.status === 'moving' || c.status === 'lifting').length}/${Object.keys(snap.cranes).length}`,
    molds: `${Object.values(snap.molds).filter((m) => m.status !== 'free').length}/${Object.keys(snap.molds).length}`,
    trucks: `${Object.values(snap.trucks).filter((t) => t.status !== 'parked').length}/${Object.keys(snap.trucks).length}`,
  };

  const rows = buildRows(tab, snap, factory, pieceMark);
  const body = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(false);
  // Fade the bottom edge while there are rows below the fold.
  useEffect(() => {
    const el = body.current;
    if (!el) return;
    const check = () => setMore(el.scrollTop + el.clientHeight < el.scrollHeight - 4);
    check();
    el.addEventListener('scroll', check, { passive: true });
    return () => el.removeEventListener('scroll', check);
  }, [tab, collapsed, rows.length]);

  return (
    <section className={clsx('ui-list card', collapsed && 'is-collapsed')} aria-label="Resources">
      <header className="ui-card-head">
        <div className="ui-tabs" role="tablist">
          {(Object.keys(TAB_LABEL) as Tab[]).map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={t === tab}
              className={clsx(t === tab && 'is-on')}
              onClick={() => {
                setTab(t);
                if (collapsed) onToggle();
              }}
            >
              {TAB_LABEL[t]} <span>{counts[t]}</span>
            </button>
          ))}
        </div>
        <button type="button" className="ui-card-toggle" onClick={onToggle} aria-label={collapsed ? 'Show list' : 'Hide list'}>
          {collapsed ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
        </button>
      </header>
      {!collapsed && (
        <div className={clsx('ui-list-body', more && 'has-more')} ref={body}>
          {rows.map((r) => {
            const on = selection?.kind === r.sel.kind && selection.id === r.sel.id;
            return (
              <button
                key={r.sel.id}
                type="button"
                className={clsx('ui-row', on && 'is-selected')}
                onClick={() => select(on ? null : r.sel)}
                onMouseEnter={() => setHover(r.sel)}
                onMouseLeave={() => setHover(null)}
              >
                <span className="ui-row-name">
                  <b>
                    {r.name}
                    {r.flag && <i className="ui-bn-flag">{r.flag}</i>}
                  </b>
                  <small>{r.info}</small>
                </span>
                <Pill spec={r.pill} className="ui-row-pill" />
                <span className="ui-row-bar">
                  <Bar value={r.bar} color={r.barColor} />
                  <small>{r.barLabel}</small>
                </span>
                <ChevronRight size={14} className="ui-row-chev" />
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}

const pct = (x: number) => `${Math.round(x * 100)}%`;
const utilColor = (u: number) => (u > 0.85 ? statusColor.bad : u > 0.65 ? statusColor.warn : statusColor.ok);

function buildRows(
  tab: Tab,
  snap: SimSnapshot,
  factory: FactoryDef,
  pieceMark: (id?: string) => string | undefined,
): Row[] {
  switch (tab) {
    case 'stations':
      return factory.stations.map((def) => {
        const st = snap.stations[def.id];
        const q = st?.queue.length ?? 0;
        const bn = snap.bottleneck;
        const isBn = bn?.stationId === def.id;
        // When the limit is a resource at this step (molds, a crane), name it rather than the step.
        const bnName = isBn && bn.cause !== 'station' ? bottleneckTitle(factory, bn) : 'Bottleneck';
        return {
          sel: { kind: 'station', id: def.id },
          name: `${def.step}. ${stageLabel[def.kind]}`,
          flag: isBn ? bnName : undefined,
          info: (
            <>
              <span style={{ color: q > 0 && st?.queueAlert !== 'ok' ? statusColor[st?.queueAlert === 'critical' ? 'bad' : 'warn'] : undefined }}>
                {q} waiting
              </span>
              {' · '}
              {st?.active.length ?? 0} in work
            </>
          ),
          pill: stationPill(st, def.kind),
          bar: st?.utilization ?? 0,
          barColor: utilColor(st?.utilization ?? 0),
          barLabel: pct(st?.utilization ?? 0),
        };
      });
    case 'cranes':
      return factory.cranes
        .filter((def) => snap.cranes[def.id])
        .map((def) => {
          const c = snap.cranes[def.id]!;
          const mark = pieceMark(c.carryingPieceId ?? c.task?.pieceId);
          return {
            sel: { kind: 'crane', id: def.id },
            name: `${def.name.split(' ')[0]!} · ${def.kind === 'overhead' ? 'Hall' : 'Yard'}`,
            info: c.task
              ? `${c.task.kind === 'demold' ? 'Lifting out' : c.task.kind === 'load' ? 'Loading' : c.task.cargo === 'cage' ? 'Cage into mold' : c.task.cargo === 'bucket' ? 'Concrete' : 'Moving'} ${mark ?? ''}`
              : `${c.liftsToday} lifts today`,
            pill: cranePill(c),
            bar: c.utilization,
            barColor: utilColor(c.utilization),
            barLabel: pct(c.utilization),
          };
        });
    case 'molds':
      return Object.values(snap.molds).map((m) => {
        const piece = m.pieceId ? snap.pieces.find((p) => p.id === m.pieceId) : undefined;
        const curing = piece?.stage === 'curing';
        const bn = snap.bottleneck;
        return {
          sel: { kind: 'mold', id: m.id },
          // Kind goes on the second line so the "Bottleneck" tag fits next to the code.
          name: moldCode(m.id),
          flag: bn?.cause === 'molds' && bn.resourceId === m.kind ? 'Bottleneck' : undefined,
          info: `${moldKindName(m.kind)} · ${piece ? `${piece.mark} ${stageShortLabel[piece.stage]}` : 'empty'}`,
          pill: moldPill(m),
          bar: curing ? piece.progress : m.utilization,
          barColor: curing ? '#8b5cf6' : undefined,
          barLabel: curing ? pct(piece.progress) : pct(m.utilization),
        };
      });
    case 'trucks':
      return factory.trucks
        .filter((def) => snap.trucks[def.id])
        .map((def) => {
          const t = snap.trucks[def.id]!;
          const moving = t.status === 'enRoute' || t.status === 'returning' || t.status === 'atSite';
          return {
            sel: { kind: 'truck', id: def.id },
            name: `${def.name} · ${def.plate}`,
            info:
              t.status === 'parked'
                ? 'At the plant'
                : t.status === 'loading'
                  ? `${t.pieceIds.length} piece${t.pieceIds.length === 1 ? '' : 's'} · ${t.loadT.toFixed(0)} t`
                  : `${projectName(factory, t.projectId)}${t.eta !== undefined && t.eta > snap.t ? ` · ${formatDuration(t.eta - snap.t)}` : ''}`,
            pill: truckPill(t),
            bar: moving ? t.progress : t.loadT / def.capacityT,
            barLabel: moving ? pct(t.progress) : `${t.loadT.toFixed(0)}/${def.capacityT} t`,
          };
        });
  }
}
