/** Equipment and people under the process line: cranes, molds, trucks and people in tabs. Click a row to open it. */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import clsx from 'clsx';
import type { FactoryDef, Selection, SimSnapshot } from '@/types/factory';
import { useTwinStore } from '@/store/useTwinStore';
import { formatDuration } from '@/lib/time';
import { CURING_COLOR } from '@/lib/theme';
import { cranePill, moldCode, moldKindName, moldPill, projectName, stageShortLabel, truckPill, type PillSpec } from './lookup';
import { Bar, Tag } from './primitives';
import { statusColor } from '@/lib/theme';
import { useRoster } from '@/people/useRoster';
import { hoursToday, onShift, personNow, type Now, type Person } from '@/people/roster';
import { DAY_JOB_HOURS } from '@/people/labour';

export type ResourceTab = 'cranes' | 'molds' | 'trucks' | 'people';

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

const TAB_LABEL: Record<ResourceTab, string> = { cranes: 'Cranes', molds: 'Molds', trucks: 'Trucks', people: 'People' };

export function ResourceList({ tab, onTab }: { tab: ResourceTab; onTab(t: ResourceTab): void }) {
  const snap = useTwinStore((s) => s.snapshot);
  const factory = useTwinStore((s) => s.factory);
  const selection = useTwinStore((s) => s.selection);
  const select = useTwinStore((s) => s.select);
  const setHover = useTwinStore((s) => s.setHover);
  const pieceMark = (id?: string) => (id ? (snap.pieces.find((p) => p.id === id)?.mark ?? id) : undefined);
  const roster = useRoster();
  const plantPeople = roster.filter((p) => p.place === 'plant');
  const nows = tab === 'people' ? plantPeople.map((p) => personNow(factory, snap, p)) : [];

  const counts: Record<ResourceTab, string> = {
    cranes: `${Object.values(snap.cranes).filter((c) => c.status === 'moving' || c.status === 'lifting').length}/${Object.keys(snap.cranes).length}`,
    molds: `${Object.values(snap.molds).filter((m) => m.status !== 'free').length}/${Object.keys(snap.molds).length}`,
    trucks: `${Object.values(snap.trucks).filter((t) => t.status !== 'parked').length}/${Object.keys(snap.trucks).length}`,
    people: String(plantPeople.filter((p) => onShift(factory, p, snap.t)).length),
  };

  const rows = tab === 'people' ? peopleRows(factory, snap, plantPeople, nows) : buildRows(tab, snap, factory, pieceMark);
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
  }, [tab, rows.length]);

  return (
    <section className="ui-equip" aria-label="Equipment">
      <div className="ui-tabs" role="tablist">
        {(Object.keys(TAB_LABEL) as ResourceTab[]).map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={t === tab}
            className={clsx(t === tab && 'is-on')}
            onClick={() => onTab(t)}
          >
            {TAB_LABEL[t]} <span>{counts[t]}</span>
          </button>
        ))}
      </div>
      <div className={clsx('ui-equip-body', more && 'has-more')} ref={body}>
        {rows.map((r) => {
          const on = selection?.kind === r.sel.kind && selection.id === r.sel.id;
          return (
            <button
              key={r.sel.id}
              type="button"
              className={clsx('ui-row', on && 'is-selected')}
              aria-pressed={on}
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
              <Tag spec={r.pill} />
              <span className="ui-row-bar">
                <small>{r.barLabel}</small>
                <Bar value={r.bar} color={r.barColor} />
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

const pct = (x: number) => `${Math.round(x * 100)}%`;

const PERSON_PILL = {
  working: { label: 'Working', color: statusColor.ok },
  idle: { label: 'Waiting', color: statusColor.warn },
  off: { label: 'Off shift', color: statusColor.off },
} as const;

/** Plant people: at work first (working, then waiting), then the other shifts. */
function peopleRows(f: FactoryDef, snap: SimSnapshot, people: Person[], nows: Now[]): Row[] {
  const order = { working: 0, idle: 1, off: 2 };
  return people
    .map((p, i) => ({ p, now: nows[i]! }))
    .sort((a, b) => order[a.now.state] - order[b.now.state])
    .map(({ p, now }) => {
      const h = hoursToday(f, p, snap.t);
      const shiftH = p.shift === 'day' ? DAY_JOB_HOURS : f.shifts.shiftHours;
      return {
        sel: { kind: 'person', id: p.id },
        name: p.name,
        info: `${p.role} · ${now.state === 'off' ? (p.shift === 'day' ? 'day job' : `shift ${p.shift}`) : now.text}`,
        pill: PERSON_PILL[now.state],
        bar: now.state === 'off' ? 0 : h / shiftH,
        barLabel: now.state === 'off' ? '' : `${h.toFixed(1)} h`,
      };
    });
}

function buildRows(tab: ResourceTab, snap: SimSnapshot, factory: FactoryDef, pieceMark: (id?: string) => string | undefined): Row[] {
  switch (tab) {
    case 'cranes':
      return factory.cranes
        .filter((def) => snap.cranes[def.id])
        .map((def) => {
          const c = snap.cranes[def.id]!;
          const mark = pieceMark(c.carryingPieceId ?? c.task?.pieceId);
          return {
            sel: { kind: 'crane', id: def.id },
            name: `${def.name.split(' ')[0]!} · ${def.kind === 'overhead' ? 'Hall crane' : 'Yard gantry'}`,
            info: c.task
              ? `${c.task.kind === 'demold' ? 'Lifting out' : c.task.kind === 'load' ? 'Loading' : c.task.cargo === 'cage' ? 'Cage into mold' : c.task.cargo === 'bucket' ? 'Concrete' : 'Moving'} ${mark ?? ''}`
              : `${c.liftsToday} lifts today`,
            pill: cranePill(c),
            bar: c.utilization,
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
          barColor: curing ? CURING_COLOR : undefined,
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
    case 'people':
      return [];
  }
}
