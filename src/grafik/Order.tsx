/**
 * A project's own plan (Site → Plan): how its site goes up (zone by zone or step by step, how many
 * zones, from which end, the steps in order) and what that gives, straight from the flow: for each
 * zone and step, when its pieces are cast (light) and when they go up (solid). Under it, the plant's
 * calendar for this project alone. Which project the plant casts first (CastOrder) is the plant's.
 */
import { useMemo } from 'react';
import clsx from 'clsx';
import { ArrowLeft, ArrowRight, Loader2, Minus, Plus } from 'lucide-react';
import CalendarScreen from './Calendar';
import { useGrafik } from './useGrafik';
import { useGrafikUi } from './useGrafikUi';
import { useFlows } from './useFlows';
import { usePlanOf } from './parts';
import { MONTHS_SHORT, formatDate, formatN } from './words';
import { STEP_WORDS, sequenceOf, stepOf, stepsIn, zonesOf, type Sequence } from './sequence';
import { siteSteps } from './zones';
import type { GrafikState } from './model';
import type { Flow, SiteInput } from './flow';

export default function SitePlanScreen() {
  const s = useGrafik((x) => x.state);
  const flows = useFlows();
  const focus = useGrafikUi((u) => u.focus);
  const setFocus = useGrafikUi((u) => u.setFocus);
  if (!s) return null;
  if (!s.projects.length) return <CalendarScreen />;
  const sites = flows ? [...flows.sites.values()] : [];
  const id = s.projects.some((p) => p.id === focus) ? focus! : (sites[0]?.site.project ?? s.projects[0]!.id);
  const cur = sites.find((x) => x.site.project === id);
  return (
    <div className="gk-order">
      {s.projects.length > 1 && (
        <div className="gk-order-row" role="radiogroup" aria-label="Project">
          {s.projects.map((p) => (
            <button key={p.id} type="button" role="radio" aria-checked={p.id === id} className={clsx('gk-chip', p.id === id && 'is-on')} onClick={() => setFocus(p.id)}>
              <i style={{ background: p.color }} />
              <b>{p.name}</b>
            </button>
          ))}
        </div>
      )}
      {!flows ? (
        <p className="gk-wait">
          <Loader2 size={18} className="gk-spin" /> Loading…
        </p>
      ) : cur ? (
        <SiteOrder s={s} site={cur.site} flow={cur.flow} />
      ) : (
        <p className="gk-muted">No site yet.</p>
      )}
      <CalendarScreen only={id} />
    </div>
  );
}

const save = (events: Parameters<ReturnType<typeof useGrafik.getState>['add']>[0]) => void useGrafik.getState().add(events, 'Saving');

/** Which project the plant casts first: the order now, moved by hand. */
export function CastOrder({ s }: { s: GrafikState }) {
  const plan = usePlanOf(s);
  const order = plan?.order ?? [];
  const name = (id: string) => s.projects.find((p) => p.id === id);
  const move = (k: number, d: -1 | 1) => {
    const next = [...order];
    [next[k], next[k + d]] = [next[k + d]!, next[k]!];
    save([{ type: 'grafik.priority', data: { order: next } }]);
  };
  return (
    <section className="gk-order-sec">
      <h3>Casting order</h3>
      <div className="gk-order-row">
        {order.map((id, k) => {
          const p = name(id)!;
          const o = plan!.projects[id];
          return (
            <span key={id} className="gk-step">
              <button type="button" className="gk-step-btn" disabled={k === 0} onClick={() => move(k, -1)} aria-label="Earlier">
                <ArrowLeft size={14} />
              </button>
              <span className="gk-step-name">
                <i style={{ background: p.color }} />
                <b>{k + 1}</b> {p.name}
                <small>{o?.finish ? formatDate(o.finish) : '—'}</small>
              </span>
              <button type="button" className="gk-step-btn" disabled={k === order.length - 1} onClick={() => move(k, 1)} aria-label="Later">
                <ArrowRight size={14} />
              </button>
            </span>
          );
        })}
        {s.priority.length > 0 && (
          <button type="button" className="ui-btn gk-order-reset" onClick={() => save([{ type: 'grafik.priority', data: { order: [] } }])}>
            By due
          </button>
        )}
      </div>
    </section>
  );
}

/** How one site goes up, and what that gives. */
function SiteOrder({ s, site, flow }: { s: GrafikState; site: SiteInput; flow: Flow }) {
  const seq = sequenceOf(s, site.project);
  const set = (c: Partial<Sequence>) => save([{ type: 'grafik.sequence', data: { project: site.project, seq: { ...seq, ...c } } }]);
  const steps = stepsIn(site.def, seq);
  const bays = site.def.zones.length;
  const ends = useMemo(() => zonesOf(site.def, { zones: 1, reverse: false }).names[0]!.split('–'), [site.def]);
  const moveStep = (k: number, d: -1 | 1) => {
    const next = [...steps];
    [next[k], next[k + d]] = [next[k + d]!, next[k]!];
    set({ steps: next });
  };
  return (
    <section className="gk-order-sec">
      <h3>Install order</h3>
      <div className="gk-order-row">
        <div className="gk-seg" role="radiogroup" aria-label="How">
          {(
            [
              ['zone', 'Zone by zone'],
              ['step', 'Step by step'],
            ] as const
          ).map(([v, label]) => (
            <button key={v} type="button" role="radio" aria-checked={seq.by === v} className={clsx(seq.by === v && 'is-on')} onClick={() => seq.by !== v && set({ by: v })}>
              {label}
            </button>
          ))}
        </div>
        <span className="gk-stepper" aria-label="Zones">
          <button type="button" className="gk-step-btn" disabled={seq.zones <= 1} onClick={() => set({ zones: seq.zones - 1 })} aria-label="Fewer zones">
            <Minus size={14} />
          </button>
          <b>{Math.min(seq.zones, bays)}</b> zone{Math.min(seq.zones, bays) === 1 ? '' : 's'}
          <button type="button" className="gk-step-btn" disabled={seq.zones >= bays} onClick={() => set({ zones: seq.zones + 1 })} aria-label="More zones">
            <Plus size={14} />
          </button>
        </span>
        <div className="gk-seg" role="radiogroup" aria-label="From where">
          {([false, true] as const).map((r) => (
            <button key={String(r)} type="button" role="radio" aria-checked={seq.reverse === r} className={clsx(seq.reverse === r && 'is-on')} onClick={() => seq.reverse !== r && set({ reverse: r })}>
              {r ? `${ends[1]} → ${ends[0]}` : `${ends[0]} → ${ends[1]}`}
            </button>
          ))}
        </div>
      </div>
      <div className="gk-order-row">
        {steps.map((x, k) => (
          <span key={x} className="gk-step">
            <button type="button" className="gk-step-btn" disabled={k === 0} onClick={() => moveStep(k, -1)} aria-label="Earlier">
              <ArrowLeft size={14} />
            </button>
            <span className="gk-step-name">
              <b>{k + 1}</b> {STEP_WORDS[x]}
            </span>
            <button type="button" className="gk-step-btn" disabled={k === steps.length - 1} onClick={() => moveStep(k, 1)} aria-label="Later">
              <ArrowRight size={14} />
            </button>
          </span>
        ))}
      </div>
      <Gantt site={site} flow={flow} seq={seq} color={s.projects.find((p) => p.id === site.project)?.color ?? '#9BC2E6'} />
    </section>
  );
}

/** Each zone's steps: cast (light) and up (solid), on one time line. */
function Gantt({ site, flow, seq, color }: { site: SiteInput; flow: Flow; seq: Sequence; color: string }) {
  const sf = flow.site!;
  const rows = useMemo(() => {
    const list = siteSteps(site.def, sf, seq);
    const { of } = zonesOf(site.def, seq);
    return list.map((r) => {
      let c0 = Infinity;
      let c1 = -1;
      site.def.pieces.forEach((p, i) => {
        if (!sf.plant[i] || of[i] !== r.zone || stepOf(p.kind) !== r.step) return;
        const c = sf.cast[i]!;
        if (c >= 0) {
          c0 = Math.min(c0, c);
          c1 = Math.max(c1, c);
        }
      });
      return { ...r, c0: c1 >= 0 ? c0 : -1, c1 };
    });
  }, [site, sf, seq]);
  const n = Math.max(1, ...rows.map((r) => Math.max(r.last, r.c1) + 1));
  const x = (k: number) => `${(k / n) * 100}%`;
  const w = (a: number, b: number) => `${(Math.max(1, b - a + 1) / n) * 100}%`;
  const months = useMemo(() => {
    const out: { k: number; label: string }[] = [];
    flow.dates.slice(0, n).forEach((d, k) => d.endsWith('-01') && out.push({ k, label: MONTHS_SHORT[Number(d.slice(5, 7)) - 1]! }));
    return out;
  }, [flow.dates, n]);
  let zone = -1;
  return (
    <div className="gk-gantt" style={{ '--c': color } as React.CSSProperties}>
      <div className="gk-gantt-head">
        <span />
        <span className="gk-gantt-track">
          {months.map((m) => (
            <i key={m.k} style={{ left: x(m.k) }}>
              {m.label}
            </i>
          ))}
        </span>
      </div>
      {rows.map((r) => {
        const first = r.zone !== zone;
        zone = r.zone;
        return (
          <div key={`${r.zone}|${r.step}`} className={clsx('gk-gantt-row', first && 'is-first')}>
            <span className="gk-gantt-name">
              <b>{first ? r.name : ''}</b>
              {STEP_WORDS[r.step]} <small>{formatN(r.total)}</small>
            </span>
            <span className="gk-gantt-track" title={`Casting ${r.c0 >= 0 ? `${formatDate(flow.dates[r.c0]!)}–${formatDate(flow.dates[r.c1]!)}` : '—'} · Install ${r.first >= 0 ? `${formatDate(flow.dates[r.first]!)}–${r.last >= 0 ? formatDate(flow.dates[r.last]!) : '…'}` : '—'}`}>
              {months.map((m) => (
                <i key={m.k} className="gk-gantt-tick" style={{ left: x(m.k) }} />
              ))}
              {r.c0 >= 0 && <em className="is-cast" style={{ left: x(r.c0), width: w(r.c0, r.c1) }} />}
              {r.first >= 0 && <em className="is-up" style={{ left: x(r.first), width: w(r.first, r.last >= 0 ? r.last : n - 1) }} />}
            </span>
          </div>
        );
      })}
      <div className="gk-gantt-key">
        <span>
          <em className="is-cast" /> Casting
        </span>
        <span>
          <em className="is-up" /> Install
        </span>
      </div>
    </div>
  );
}
