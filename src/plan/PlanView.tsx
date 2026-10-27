/**
 * The plan screen: what the planner decided for Maxima and Movie Studio, and why it is better.
 *
 *   1. The answer: both buildings done in N days, M days sooner than the old way; watch either live.
 *   2. Progress: how much of each building is up, day by day, plan vs old way.
 *   3. What limits it (mold use) and what would make it faster (suggested factory changes).
 *   4. Day by day: every mold's castings on a calendar; pick a day for its list of work.
 *
 * Opens from the top bar ("Plan"); the planner starts working when the screen first opens.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import clsx from 'clsx';
import { ArrowRight, CalendarDays, Check, Clock, Loader2, Play, Plus, Undo2, X } from 'lucide-react';
import type { MoldKind } from '@/types/factory';
import { useTwinStore } from '@/store/useTwinStore';
import { dayOf, formatClock, MIN_PER_DAY } from '@/lib/time';
import { sitePieceLabel } from '@/data/sites';
import { moldCode } from '@/ui/lookup';
import { changeById, type PlanOutcome, type SiteOutcome } from './planner';
import { usePlan } from './usePlan';
import { PLAN_KIND_LABEL, PLAN_KINDS, siteColor } from './planLook';
import PeopleView from '@/people/PeopleView';
import './plan.css';

const START_DAY = 1;
const days = (n: number) => `${Math.round(n)} ${Math.round(n) === 1 ? 'day' : 'days'}`;

/** Start planning quietly a few seconds after the app opens, so the plan is ready when asked for. */
let warmed = false;
function usePlanAhead() {
  useEffect(() => {
    if (warmed) return;
    warmed = true;
    const id = window.setTimeout(() => usePlan.getState().status === 'idle' && void usePlan.getState().make(), 4000);
    return () => window.clearTimeout(id);
  }, []);
}

export default function PlanView() {
  usePlanAhead();
  const open = useTwinStore((s) => s.planOpen);
  const status = usePlan((s) => s.status);
  const make = usePlan((s) => s.make);
  const tab = usePlan((s) => s.tab);
  // The planner starts the first time the screen opens.
  useEffect(() => {
    if (open && status === 'idle') void make();
  }, [open, status, make]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && useTwinStore.getState().setPlanOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);
  if (!open) return null;
  return (
    <div className="plan-layer">
      <div className="plan-page">
        <header className="plan-head">
          <div>
            <h1>Production plan</h1>
            <p>
              What the plant should cast each day, in which mold, so Maxima and Movie Studio both finish as soon as possible.
              Both buildings start from empty sites. <span className="ui-sample">Sample factory</span>
            </p>
          </div>
          <button type="button" className="ui-icon-btn plan-close" onClick={() => useTwinStore.getState().setPlanOpen(false)} aria-label="Close the plan" title="Close (Esc)">
            <X size={18} />
          </button>
        </header>
        <PlanTabs />
        {status !== 'ready' ? <Planning /> : tab === 'people' ? <PeopleReady /> : <PlanReady />}
      </div>
    </div>
  );
}

function PlanTabs() {
  const tab = usePlan((s) => s.tab);
  const setTab = usePlan((s) => s.setTab);
  return (
    <div className="plan-tabs" role="tablist" aria-label="Plan">
      <button type="button" role="tab" aria-selected={tab === 'plan'} className={clsx(tab === 'plan' && 'is-on')} onClick={() => setTab('plan')}>
        Plan
      </button>
      <button type="button" role="tab" aria-selected={tab === 'people'} className={clsx(tab === 'people' && 'is-on')} onClick={() => setTab('people')}>
        People &amp; cost
      </button>
    </div>
  );
}

function PeopleReady() {
  const best = usePlan((s) => s.best)!;
  const old = usePlan((s) => s.old)!;
  return <PeopleView best={best} old={old} />;
}

function Planning() {
  const { done, total } = usePlan((s) => s.progress);
  return (
    <section className="plan-card plan-working" aria-live="polite">
      <Loader2 size={22} className="plan-spin" />
      <div>
        <b>Planning…</b>
        <span>
          Trying {total - 1} plans and the old way in the simulation: {done} of {total} done.
        </span>
        <i className="plan-progress">
          <i style={{ width: `${total ? (done / total) * 100 : 0}%` }} />
        </i>
      </div>
    </section>
  );
}

function PlanReady() {
  const best = usePlan((s) => s.best)!;
  const old = usePlan((s) => s.old)!;
  const [day, setDay] = useState<number | null>(null);
  return (
    <>
      <Answer best={best} old={old} />
      <section className="plan-card">
        <SectionTitle title="Progress" aside="share of each building installed, by day" />
        <ProgressChart best={best} old={old} />
      </section>
      <div className="plan-two">
        <section className="plan-card">
          <SectionTitle title="What limits it" aside="how busy each kind of mold is" />
          <MoldUse best={best} old={old} />
        </section>
        <section className="plan-card">
          <SectionTitle title="Make it faster" aside="changes to the factory, tried in the simulation" />
          <Suggestions />
        </section>
      </div>
      <section className="plan-card">
        <SectionTitle title="Day by day" aside="every mold's castings; click a day to see its work" />
        <MoldCalendar plan={best} day={day} onDay={setDay} />
        <DayWork plan={best} day={day ?? firstBusyDay(best)} />
      </section>
    </>
  );
}

function SectionTitle({ title, aside }: { title: string; aside?: string }) {
  return (
    <div className="plan-sec">
      <h2>{title}</h2>
      {aside && <span>{aside}</span>}
    </div>
  );
}

// --- 1. The answer ---------------------------------------------------------------------------

function Answer({ best, old }: { best: PlanOutcome; old: PlanOutcome }) {
  const applied = usePlan((s) => s.applied);
  const saved = old.days - best.days;
  const watch = (way: 'plan' | 'old') => {
    const s = useTwinStore.getState();
    s.setLive(way, { setup: best.setup, policy: way === 'plan' ? best.policy : null });
    s.setPlanOpen(false);
    s.setMapOpen(true);
  };
  return (
    <section className="plan-card plan-answer">
      <div className="plan-answer-main">
        <span className="plan-eyebrow">Both buildings done in</span>
        <b className="plan-big">{days(best.days)}</b>
        <span className="plan-vs">
          The old way takes {days(old.days)}.{' '}
          {saved >= 0.5 ? <em className="plan-good">{days(saved)} sooner</em> : <em>about the same</em>}
        </span>
        <ol className="plan-how">
          <li>
            <b>Sites:</b> the whole building, step by step: foundations, columns, beams, roof.
          </li>
          <li>
            <b>Plant:</b> each kind of mold makes its own pieces in that order, as late as it can and still be on time.
          </li>
          <li>
            <b>{limitLabel(best)}</b> are the slowest, so they start on day 1; otherwise the last step would wait.
          </li>
        </ol>
        {applied.length > 0 && (
          <span className="plan-applied-note">
            With {applied.map((id) => changeById(id)?.label.toLowerCase()).join(' and ')}.
          </span>
        )}
        <div className="plan-actions">
          <button type="button" className="ui-btn ui-btn-primary" onClick={() => watch('plan')}>
            <Play size={15} />
            Watch the plan
          </button>
          <button type="button" className="ui-btn" onClick={() => watch('old')}>
            Watch the old way
          </button>
        </div>
      </div>
      <table className="plan-sites">
        <thead>
          <tr>
            <th />
            <th>Plan</th>
            <th>Old way</th>
          </tr>
        </thead>
        <tbody>
          {best.sites.map((s, k) => {
            const o = old.sites[k]!;
            return (
              <SiteRows key={s.id} plan={s} old={o} />
            );
          })}
          <tr className="plan-site-name">
            <th colSpan={3}>Pieces waiting</th>
          </tr>
          <tr>
            <td title="From finished at the plant to lifted into place, on average">Days a piece waits</td>
            <td>
              <b>{best.stockDays.toFixed(1)} d</b>
            </td>
            <td>{old.stockDays.toFixed(1)} d</td>
          </tr>
          <tr>
            <td title="Finished pieces in the yard, on trucks or on the sites, at the busiest moment">Most at one time</td>
            <td>
              <b>{best.peakStock}</b>
            </td>
            <td>{old.peakStock}</td>
          </tr>
        </tbody>
      </table>
    </section>
  );
}

/** The kind of mold that limits a plan: the busiest. */
function limitLabel(o: PlanOutcome): string {
  const kinds = PLAN_KINDS.filter((k) => o.moldUse[k] !== undefined);
  const k = kinds.reduce((a, b) => ((o.moldUse[b] ?? 0) > (o.moldUse[a] ?? 0) ? b : a), kinds[0]!);
  return PLAN_KIND_LABEL[k] ?? 'The busiest molds';
}

function SiteRows({ plan, old }: { plan: SiteOutcome; old: SiteOutcome }) {
  const fin = (s: SiteOutcome) => (s.finishAt === null ? 'not done' : `Day ${dayOf(s.finishAt)}`);
  return (
    <>
      <tr className="plan-site-name">
        <th colSpan={3}>
          <i style={{ background: siteColor(plan.id) }} />
          {plan.name}
        </th>
      </tr>
      <tr>
        <td>Finished</td>
        <td>
          <b>{fin(plan)}</b>
        </td>
        <td>{fin(old)}</td>
      </tr>
      <tr>
        <td title="Hours the site crane stood idle because its next pieces were still at the plant">Crane waiting for pieces</td>
        <td>
          <b>{Math.round(plan.waitedHours)} h</b>
        </td>
        <td>{Math.round(old.waitedHours)} h</td>
      </tr>
    </>
  );
}

// --- 2. Progress chart -----------------------------------------------------------------------

function useWidth<T extends HTMLElement>(): [React.RefObject<T>, number] {
  const ref = useRef<T>(null);
  const [w, setW] = useState(600);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    setW(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

/** Share installed at the end of each day, from the plan's start day to `last`. */
function progressByDay(s: SiteOutcome, last: number): number[] {
  const n = s.installedAt.length;
  const perDay = new Array(last - START_DAY + 2).fill(0);
  for (const t of s.installedAt) if (t !== null) perDay[Math.max(0, dayOf(t) - START_DAY + 1)]++;
  let acc = 0;
  return perDay.map((v) => (acc += v) / n);
}

function SiteLegend({ sites }: { sites: { id: string; name: string }[] }) {
  return (
    <>
      {sites.map((s) => (
        <span key={s.id}>
          <i style={{ background: siteColor(s.id) }} />
          {s.name}
        </span>
      ))}
    </>
  );
}

function ProgressChart({ best, old }: { best: PlanOutcome; old: PlanOutcome }) {
  const [box, W] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const lastDay = Math.max(...[best, old].flatMap((o) => o.sites.map((s) => (s.finishAt ? dayOf(s.finishAt) : dayOf(o.days * MIN_PER_DAY)))));
  const series = useMemo(
    () =>
      best.sites.flatMap((s, k) => [
        { id: s.id, name: s.name, way: 'plan' as const, v: progressByDay(s, lastDay) },
        { id: s.id, name: s.name, way: 'old' as const, v: progressByDay(old.sites[k]!, lastDay) },
      ]),
    [best, old, lastDay],
  );
  const H = 230;
  const m = { l: 40, r: 30, t: 12, b: 28 };
  const n = lastDay - START_DAY + 1;
  const x = (i: number) => m.l + (i / n) * (W - m.l - m.r);
  const y = (v: number) => m.t + (1 - v) * (H - m.t - m.b);
  const path = (v: number[]) => v.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p).toFixed(1)}`).join('');
  const ticks = Array.from({ length: n + 1 }, (_, i) => i).filter((i) => i % (n > 30 ? 5 : 2) === 0);
  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const i = Math.round(((e.clientX - r.left - m.l) / (W - m.l - m.r)) * n);
    setHover(i >= 0 && i <= n ? i : null);
  };
  return (
    <div className="plan-chart" ref={box}>
      <div className="plan-legend">
        <SiteLegend sites={best.sites} />
        <span className="plan-legend-line">
          <svg width="22" height="8" aria-hidden>
            <path d="M0 4H22" stroke="var(--ink-2)" strokeWidth="2" />
          </svg>
          Plan
        </span>
        <span className="plan-legend-line">
          <svg width="22" height="8" aria-hidden>
            <path d="M0 4H22" stroke="var(--ink-2)" strokeWidth="2" strokeDasharray="4 3" />
          </svg>
          Old way
        </span>
      </div>
      <svg width={W} height={H} onPointerMove={onMove} onPointerLeave={() => setHover(null)} role="img" aria-label="Share of each building installed by day, plan and old way">
        {[0, 0.25, 0.5, 0.75, 1].map((v) => (
          <g key={v}>
            <line x1={m.l} x2={W - m.r} y1={y(v)} y2={y(v)} className="plan-grid" />
            <text x={m.l - 6} y={y(v) + 4} textAnchor="end" className="plan-axis">
              {v * 100}%
            </text>
          </g>
        ))}
        {ticks.map((i) => (
          <text key={i} x={x(i)} y={H - 8} textAnchor="middle" className="plan-axis">
            {i === 0 ? 'Start' : `Day ${START_DAY + i - 1}`}
          </text>
        ))}
        {series.map((s) => (
          <path
            key={`${s.id}-${s.way}`}
            d={path(s.v)}
            fill="none"
            stroke={siteColor(s.id)}
            strokeWidth={2}
            strokeDasharray={s.way === 'old' ? '5 4' : undefined}
            strokeLinejoin="round"
            opacity={s.way === 'old' ? 0.75 : 1}
          />
        ))}
        {hover !== null && (
          <g>
            <line x1={x(hover)} x2={x(hover)} y1={m.t} y2={H - m.b} className="plan-cross" />
            {series.map((s) => (
              <circle key={`${s.id}-${s.way}`} cx={x(hover)} cy={y(s.v[hover] ?? 1)} r={4} fill={siteColor(s.id)} stroke="var(--paper)" strokeWidth={2} />
            ))}
          </g>
        )}
      </svg>
      {hover !== null && (
        <div className="plan-tip" style={{ left: Math.min(W - 190, Math.max(0, x(hover) + 12)) }}>
          <b>{hover === 0 ? 'At the start' : `End of day ${START_DAY + hover - 1}`}</b>
          {best.sites.map((s) => {
            const p = series.find((q) => q.id === s.id && q.way === 'plan')!.v[hover] ?? 1;
            const o = series.find((q) => q.id === s.id && q.way === 'old')!.v[hover] ?? 1;
            return (
              <span key={s.id}>
                <i style={{ background: siteColor(s.id) }} />
                {s.name}: <b>{Math.round(p * 100)}%</b> plan · {Math.round(o * 100)}% old
              </span>
            );
          })}
        </div>
      )}
    </div>
  );
}

// --- 3. Limits and suggestions ---------------------------------------------------------------

function MoldUse({ best, old }: { best: PlanOutcome; old: PlanOutcome }) {
  const kinds = PLAN_KINDS.filter((k) => best.moldUse[k] !== undefined);
  const limit = kinds.reduce((a, k) => ((best.moldUse[k] ?? 0) > (best.moldUse[a] ?? 0) ? k : a), kinds[0]!);
  return (
    <div className="plan-use">
      {kinds.map((k) => {
        const p = best.moldUse[k] ?? 0;
        const o = old.moldUse[k] ?? 0;
        return (
          <div key={k} className={clsx('plan-use-row', k === limit && 'is-limit')}>
            <span className="plan-use-name">
              {PLAN_KIND_LABEL[k]} <small>×{best.moldCount[k]}</small>
            </span>
            <span className="plan-use-bars">
              <span className="plan-use-bar" title={`Plan: busy ${Math.round(p * 100)}% of the time`}>
                <i style={{ width: `${p * 100}%` }} />
              </span>
              <span className="plan-use-bar is-old" title={`Old way: busy ${Math.round(o * 100)}% of the time`}>
                <i style={{ width: `${o * 100}%` }} />
              </span>
            </span>
            <span className="plan-use-num">
              <b>{Math.round(p * 100)}%</b>
              <small>{Math.round(o * 100)}% old</small>
            </span>
          </div>
        );
      })}
      <p className="plan-note">
        <b>{PLAN_KIND_LABEL[limit]}</b> are the limit: the busiest molds decide when the last pieces are ready. The old way leaves molds
        empty while the sites ask for one kind of piece at a time; the plan keeps every kind of mold working on what the cranes need next.
      </p>
    </div>
  );
}

function Suggestions() {
  const suggestions = usePlan((s) => s.suggestions);
  const applied = usePlan((s) => s.applied);
  const { apply, remove } = usePlan.getState();
  const sorted = [...suggestions].sort((a, b) => (b.days ?? -99) - (a.days ?? -99));
  return (
    <div className="plan-sugg">
      {applied.length > 0 && (
        <div className="plan-applied">
          {applied.map((id) => (
            <span key={id} className="plan-chip">
              <Check size={13} />
              {changeById(id)?.label}
              <button type="button" onClick={() => remove(id)} aria-label={`Undo: ${changeById(id)?.label}`} title="Undo">
                <Undo2 size={13} />
              </button>
            </span>
          ))}
        </div>
      )}
      <ul>
        {sorted.map((s) => (
          <li key={s.id}>
            <span className="plan-sugg-label">{s.label}</span>
            <span className={clsx('plan-sugg-days', s.days !== null && s.days >= 0.5 && 'is-good')}>
              {s.days === null ? (
                <Loader2 size={14} className="plan-spin" />
              ) : s.days >= 0.5 ? (
                `${days(s.days)} sooner`
              ) : (
                'no faster'
              )}
            </span>
            <button type="button" className="ui-btn" disabled={s.days === null || s.days < 0.5} onClick={() => apply(s.id)}>
              <Plus size={14} />
              Add
            </button>
          </li>
        ))}
      </ul>
      <p className="plan-note">Each change is tried on top of the current plan. Adding one plans again with it.</p>
    </div>
  );
}

// --- 4. Day by day ---------------------------------------------------------------------------

interface Cast {
  site: string;
  siteName: string;
  i: number;
  mark: string;
  kind: string;
  mold: string;
  from: number;
  to: number;
}

function castsOf(plan: PlanOutcome): Cast[] {
  const sites = useTwinStore.getState().factory.sites ?? [];
  const out: Cast[] = [];
  for (const s of plan.sites) {
    const def = sites.find((d) => d.id === s.id);
    s.mold.forEach((m, i) => {
      const a = s.castAt[i];
      if (!m || a == null) return;
      const p = def?.pieces[i];
      out.push({
        site: s.id,
        siteName: s.name,
        i,
        mark: p?.mark ?? `#${i}`,
        kind: p ? sitePieceLabel[p.kind] : '',
        mold: m,
        from: a,
        to: s.stackedAt[i] ?? a + 12 * 60,
      });
    });
  }
  return out;
}

/** The first day anything is cast (the day the day list opens on). */
function firstBusyDay(plan: PlanOutcome): number {
  let first = Infinity;
  for (const s of plan.sites) for (const t of s.castAt) if (t !== null && t < first) first = t;
  return Number.isFinite(first) ? dayOf(first) : START_DAY;
}

function MoldCalendar({ plan, day, onDay }: { plan: PlanOutcome; day: number | null; onDay(d: number): void }) {
  const [box, W] = useWidth<HTMLDivElement>();
  const casts = useMemo(() => castsOf(plan), [plan]);
  const molds = useMemo(() => {
    const used = new Set(casts.map((c) => c.mold));
    return PLAN_KINDS.flatMap((k) =>
      Array.from({ length: plan.moldCount[k] }, (_, i) => `${k}-${i + 1}`).filter((id) => used.has(id) || plan.moldUse[k] !== undefined),
    );
  }, [casts, plan]);
  const last = plan.doneAt ? dayOf(plan.doneAt) : dayOf(plan.days * MIN_PER_DAY);
  const n = last - START_DAY + 1;
  const L = 46;
  const rowH = 13;
  const groupHead = 20;
  const kindOf = (id: string) => PLAN_KINDS.find((k) => id.startsWith(`${k}-`))!;
  let yy = 16;
  let prevKind: MoldKind | null = null;
  const rows = molds.map((id) => {
    const k = kindOf(id);
    // Each kind of mold gets a heading line of its own.
    if (k !== prevKind) yy += groupHead;
    const row = { id, kind: k, y: yy, first: k !== prevKind };
    prevKind = k;
    yy += rowH;
    return row;
  });
  const H = yy + 6;
  const dayW = Math.max(6, (W - L - 4) / n);
  const x = (t: number) => L + ((t - (START_DAY - 1) * MIN_PER_DAY) / MIN_PER_DAY) * dayW;
  const rowOf = new Map(rows.map((r) => [r.id, r]));
  const sel = day ?? firstBusyDay(plan);
  return (
    <div className="plan-cal" ref={box}>
      <div className="plan-legend">
        <SiteLegend sites={plan.sites} />
        <span>Each block is one piece in its mold, from casting to demolding.</span>
      </div>
      <svg width={W} height={H} role="img" aria-label="Castings per mold and day">
        {Array.from({ length: n }, (_, i) => START_DAY + i).map((d) => (
          <g key={d} onClick={() => onDay(d)} className="plan-cal-day">
            <rect x={L + (d - START_DAY) * dayW} y={0} width={dayW} height={H} className={clsx('plan-cal-col', d === sel && 'is-sel', d % 2 === 0 && 'is-even')} />
            {(n <= 40 || d % 2 === 0) && (
              <text x={L + (d - START_DAY + 0.5) * dayW} y={11} textAnchor="middle" className="plan-axis">
                {d}
              </text>
            )}
          </g>
        ))}
        {rows
          .filter((r) => r.first)
          .map((r) => (
            <text key={r.kind} x={0} y={r.y - 6} className="plan-cal-kind">
              {PLAN_KIND_LABEL[r.kind]}
            </text>
          ))}
        {rows.map((r) => (
          <text key={r.id} x={0} y={r.y + 9} className="plan-cal-mold">
            {moldCode(r.id)}
          </text>
        ))}
        {casts.map((c) => {
          const r = rowOf.get(c.mold);
          if (!r) return null;
          const a = x(c.from);
          const b = Math.max(a + 2, x(c.to) - 1);
          return (
            <rect
              key={`${c.site}-${c.i}`}
              x={a}
              y={r.y + 1}
              width={b - a}
              height={rowH - 3}
              rx={2}
              fill={siteColor(c.site)}
              className="plan-cal-cast"
              onClick={() => onDay(dayOf(c.from))}
            >
              <title>
                {c.mark} · {c.kind} for {c.siteName}
                {'\n'}
                {moldCode(c.mold)} · cast day {dayOf(c.from)} {formatClock(c.from)}, out day {dayOf(c.to)} {formatClock(c.to)}
              </title>
            </rect>
          );
        })}
      </svg>
    </div>
  );
}

function DayWork({ plan, day }: { plan: PlanOutcome; day: number }) {
  const sites = useTwinStore((s) => s.factory.sites ?? []);
  const inDay = (t: number | null) => t !== null && dayOf(t) === day;
  const lists = plan.sites.map((s) => {
    const def = sites.find((d) => d.id === s.id);
    const items = (arr: (number | null)[]) =>
      arr.flatMap((t, i) => (inDay(t) ? [{ i, t: t!, mark: def?.pieces[i]?.mark ?? `#${i}`, kind: def ? sitePieceLabel[def.pieces[i]!.kind] : '', mold: s.mold[i] }] : []));
    const fromPlant = (x: { i: number }) => def?.pieces[x.i]?.source === 'factory';
    const delivered = items(s.deliveredAt);
    return {
      s,
      cast: items(s.castAt).filter((x) => x.mold),
      delivered: delivered.filter(fromPlant),
      steel: delivered.filter((x) => !fromPlant(x)).length,
      installed: items(s.installedAt),
    };
  });
  const total = (k: 'cast' | 'delivered' | 'installed') => lists.reduce((n, l) => n + l[k].length, 0);
  const steel = lists.reduce((n, l) => n + l.steel, 0);
  const cols: { key: 'cast' | 'delivered' | 'installed'; title: string; icon: React.ReactNode }[] = [
    { key: 'cast', title: 'Cast at the plant', icon: <CalendarDays size={14} /> },
    { key: 'delivered', title: 'Delivered from the plant', icon: <ArrowRight size={14} /> },
    { key: 'installed', title: 'Installed', icon: <Check size={14} /> },
  ];
  return (
    <div className="plan-day">
      <div className="plan-day-head">
        <b>Day {day}</b>
        <span>
          {total('cast')} cast · {total('delivered')} delivered · {total('installed')} installed
        </span>
      </div>
      <div className="plan-day-cols">
        {cols.map((c) => (
          <div key={c.key} className="plan-day-col">
            <h3>
              {c.icon}
              {c.title} <small>{total(c.key)}</small>
            </h3>
            <ul>
              {lists
                .flatMap((l) => l[c.key].map((x) => ({ ...x, site: l.s })))
                .sort((a, b) => a.t - b.t)
                .map((x) => (
                  <li key={`${x.site.id}-${x.i}`}>
                    <i style={{ background: siteColor(x.site.id) }} title={x.site.name} />
                    <b>{x.mark}</b>
                    <span>{x.kind}</span>
                    {c.key === 'cast' && x.mold && <code>{moldCode(x.mold)}</code>}
                    <time>
                      <Clock size={11} />
                      {formatClock(x.t)}
                    </time>
                  </li>
                ))}
              {total(c.key) === 0 && <li className="plan-empty">Nothing this day</li>}
            </ul>
            {c.key === 'delivered' && steel > 0 && <p className="plan-day-more">+ {steel} steel items from the steel supplier</p>}
          </div>
        ))}
      </div>
    </div>
  );
}
