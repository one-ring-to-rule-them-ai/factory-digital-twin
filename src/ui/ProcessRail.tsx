/**
 * Left rail: the plant as one vertical process line. Orders come in at the top, the seven steps run
 * down, the yard and the trucks close it. The connector into each step carries that step's queue
 * (most losses sit between steps), coloured when it backs up; the bottleneck step is marked red.
 * Under the line: cranes, molds and trucks. Click anything to open its details.
 */
import { useState } from 'react';
import clsx from 'clsx';
import { Building2, Inbox, Truck, Warehouse } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import type { StationDef } from '@/types/factory';
import { useTwinStore } from '@/store/useTwinStore';
import { alertColor } from '@/lib/theme';
import { bottleneckTitle } from '@/sim/bottleneck';
import { stageLabel, stationPill } from './lookup';
import { Bar } from './primitives';
import { SearchBox } from './SearchBox';
import { ResourceList, type ResourceTab } from './ResourceList';

export function ProcessRail() {
  const stations = useTwinStore((s) => s.factory.stations);
  const working = useTwinStore((s) => Object.values(s.snapshot.stations).filter((st) => st.status === 'working').length);
  const [tab, setTab] = useState<ResourceTab>('cranes');
  return (
    <aside className="ui-rail" data-occlude="left" aria-label="Process">
      <SearchBox />
      <div className="ui-rail-head">
        <span>Process</span>
        <span className="ui-rail-aside">
          {working}/{stations.length} working
        </span>
      </div>
      <ol className="ui-line">
        <OrdersNode />
        {stations.map((s) => (
          <StepNode key={s.id} def={s} />
        ))}
        <YardNode />
        <TrucksNode onOpen={() => setTab('trucks')} />
        <SitesNodes />
      </ol>
      <ResourceList tab={tab} onTab={setTab} />
    </aside>
  );
}

/** The connector into a step: a line coloured by the queue, with the count. */
export function Gap({ queue, alert }: { queue: number; alert: 'ok' | 'warn' | 'critical' }) {
  return (
    <li className={clsx('ui-gap', `is-${alert}`, queue === 0 && 'is-empty')} aria-hidden={queue === 0}>
      <span className="ui-gap-q" style={alert !== 'ok' ? { color: alertColor[alert] } : undefined}>
        {queue > 0 ? `${queue} waiting` : ''}
      </span>
    </li>
  );
}

function OrdersNode() {
  const booked = useTwinStore((s) => s.snapshot.kpis.bookedToday ?? s.snapshot.kpis.targetPerDay);
  const away = useTwinStore((s) => s.snapshot.kpis.turnedAwayToday ?? 0);
  const delivery = useTwinStore((s) => s.snapshot.rebarDelivery);
  return (
    <li className="ui-term" title="Orders booked into today's plan, and rebar deliveries at step 1">
      <span className="ui-term-ico">
        <Inbox size={13} />
      </span>
      <span className="ui-term-text">
        Orders in <b>{booked}</b> today
        {away > 0 && <small> · {away} turned away</small>}
        {delivery && <small> · rebar truck {delivery.phase === 'unloading' ? 'unloading' : 'at the gate'}</small>}
      </span>
    </li>
  );
}

function StepNode({ def }: { def: StationDef }) {
  const st = useTwinStore((s) => s.snapshot.stations[def.id]);
  const bn = useTwinStore((s) => (s.snapshot.bottleneck?.stationId === def.id ? s.snapshot.bottleneck : null));
  const factory = useTwinStore((s) => s.factory);
  const selected = useTwinStore((s) => s.selection?.kind === 'station' && s.selection.id === def.id);
  const hovered = useTwinStore((s) => s.hover?.kind === 'station' && s.hover.id === def.id);
  const { select, setHover } = useTwinStore.getState();
  if (!st) return null;
  const pill = stationPill(st, def.kind);
  const sel = { kind: 'station', id: def.id } as const;
  const down = st.status === 'down' || st.status === 'blocked';
  const off = st.status === 'offShift' || st.status === 'idle';
  const util = st.utilization;
  return (
    <>
      <Gap queue={st.queue.length} alert={st.queueAlert} />
      <li
        className={clsx('ui-step', selected && 'is-selected', hovered && 'is-hovered', !!bn && 'is-bn', down && 'is-down', off && 'is-off')}
      >
        <button
          type="button"
          className="ui-step-btn"
          aria-pressed={selected}
          onClick={() => select(selected ? null : sel)}
          onMouseEnter={() => setHover(sel)}
          onMouseLeave={() => setHover(null)}
        >
          <span className="ui-step-no">{def.step}</span>
          <span className="ui-step-main">
            <span className="ui-step-name">{stageLabel[def.kind]}</span>
            <span className="ui-step-meta">
              <i style={{ background: pill.color }} />
              <span style={{ color: pill.label === 'Working' ? undefined : pill.color }}>{pill.label}</span>
              <span className="ui-muted">
                · {st.active.length}/{st.slots} in work
              </span>
            </span>
          </span>
          <span className="ui-step-load" title="Busy share of shift time">
            <b>{Math.round(util * 100)}%</b>
            <Bar value={util} />
          </span>
        </button>
        {bn && (
          <span className="ui-step-bn" title={bn.reason}>
            Bottleneck{bn.cause !== 'station' ? ` · ${bottleneckTitle(factory, bn)}` : ''}
          </span>
        )}
      </li>
    </>
  );
}

function YardNode() {
  const inYard = useTwinStore((s) => s.snapshot.kpis.inYard);
  const stackingId = useTwinStore((s) => s.factory.stations.find((d) => d.kind === 'stacking')?.id);
  const select = useTwinStore((s) => s.select);
  return (
    <>
      <li className="ui-gap is-ok is-empty" aria-hidden />
      <li className="ui-term is-end">
        <button
          type="button"
          onClick={() => stackingId && select({ kind: 'station', id: stackingId })}
          title="Finished pieces stacked in the yard, waiting for trucks"
        >
          <span className="ui-term-ico">
            <Warehouse size={13} />
          </span>
          <span className="ui-term-text">
            Yard <b>{inYard}</b> stacked, waiting for trucks
          </span>
        </button>
      </li>
    </>
  );
}

function TrucksNode({ onOpen }: { onOpen(): void }) {
  const out = useTwinStore((s) => Object.values(s.snapshot.trucks).filter((t) => t.status !== 'parked').length);
  const total = useTwinStore((s) => Object.keys(s.snapshot.trucks).length);
  const delivered = useTwinStore((s) => s.snapshot.kpis.deliveredToday);
  return (
    <>
      <li className="ui-gap is-ok is-empty" aria-hidden />
      <li className="ui-term is-end">
        <button type="button" onClick={onOpen} title="Show the trucks">
          <span className="ui-term-ico">
            <Truck size={13} />
          </span>
          <span className="ui-term-text">
            Trucks <b>{out}</b>/{total} out · {delivered} delivered today
          </span>
        </button>
      </li>
    </>
  );
}

/**
 * The building sites the trucks deliver to, at the end of the line: how far each is, and whether
 * its crane is waiting for this plant. Click to go to the site.
 */
function SitesNodes() {
  const sites = useTwinStore((s) => s.factory.sites ?? []);
  const info = useTwinStore(
    useShallow((s) =>
      sites.map((x) => {
        const st = s.snapshot.sites?.[x.id];
        return `${Math.round((st?.complete ?? 0) * 100)}|${st?.waiting && st.waiting.factory > 0 ? st.waiting.text : ''}|${st?.waitingOnFactory ?? 0}`;
      }),
    ),
  );
  const setPlace = useTwinStore((s) => s.setPlace);
  return (
    <>
      {sites.map((x, i) => {
        const [pct, wait = '', next = '0'] = info[i]!.split('|');
        return (
          <li key={x.id} className={clsx('ui-term is-end is-site', wait && 'is-wait')}>
            <button type="button" onClick={() => setPlace(x.id)} title={`${x.name} building site. ${wait || `${next} of its next pieces are still here.`} Click to go there.`}>
              <span className="ui-term-ico">
                <Building2 size={13} />
              </span>
              <span className="ui-term-text">
                {x.name} <b>{pct}%</b> <small>· {wait ? wait.replace(/^Waiting/, 'waiting').replace(/ from the factory$/, '') : +next > 0 ? `${next} needed soon from here` : 'has what it needs'}</small>
              </span>
            </button>
          </li>
        );
      })}
    </>
  );
}
