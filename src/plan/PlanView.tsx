/**
 * The factory plan: the plan the company has in use, as the calculator made it from the moment it
 * was made (history before that, the plan after it), next to the old way.
 *
 *   1. The answer: when each project is done, against the old way and the customer's date.
 *   2. Make: every mold's castings on a calendar (a row per mold, a column per day).
 *   3. Deliver: every truck's trips on a timeline. Assemble: what each crane puts up each day.
 *   4. The day plan: one day's list for each lead (plant, trucks, each site).
 *
 * Opens from the top bar ("Factory plan"). The plan comes from the server (GET /api/company/plans/:id).
 */
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import clsx from 'clsx';
import { CalendarDays, Clock, Factory, Loader2, Play, Plus, Truck, X } from 'lucide-react';
import type { FactoryDef, MoldKind } from '@/types/factory';
import { useTwinStore } from '@/store/useTwinStore';
import { formatClock, MIN_PER_DAY } from '@/lib/time';
import { moldCode } from '@/ui/lookup';
import type { PlanOutcome, SiteOutcome } from './planner';
import { usePlan } from './usePlan';
import { PLAN_KIND_LABEL, PLAN_KINDS, siteColor } from './planLook';
import PeopleView from '@/people/PeopleView';
import { useCompany } from '@/company/useCompany';
import { useCompanyUi } from '@/company/useCompanyUi';
import { useCurrentPlan, usePlanById } from '@/company/usePlans';
import { DraftBanner } from '@/company/DraftBanner';
import { Weeks } from '@/company/NewProject';
import type { StoredPlan } from '@/company/plans';
import { dateOfDay, dayOfDate, dayStart, formatDate, worldDay } from '@/company/model';
import { castsOf, liftsOf, perDay, tripsOf, type Cast, type Trip } from '@/company/schedule';
import './plan.css';

const START_DAY = 1;
const days = (n: number) => `${Math.round(n)} ${Math.round(n) === 1 ? 'day' : 'days'}`;
/** World day of a sim minute (days turn at 05:00, as in the company's world). */
const dayOf = worldDay;

/** Dates for world days, from the company's start date. */
function useDates() {
  const start = useCompany((s) => s.state?.started?.startDate ?? '2026-01-01');
  const today = useCompany((s) => (s.state ? worldDay(s.state.now) : 1));
  return { start, today, date: (day: number) => formatDate(dateOfDay(start, day)), short: (day: number) => formatDate(dateOfDay(start, day)).slice(4) };
}

export default function PlanView() {
  const open = useTwinStore((s) => s.planOpen);
  const tab = usePlan((s) => s.tab);
  const planRef = useCompany((s) => s.state?.plan ?? null);
  const current = useCurrentPlan();
  // Compare: the draft is drawn solid over the plan in use (dashed).
  const [compare, setCompare] = useState<string | null>(null);
  const drafts = useCompany((s) => s.state?.drafts ?? []);
  const comparing = compare && drafts.some((d) => d.planId === compare) ? compare : null;
  const draftPlan = usePlanById(comparing);
  const plan = comparing && draftPlan ? draftPlan : current;
  const { date } = useDates();
  useLayoutEffect(() => {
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
            <h1>Factory plan</h1>
            <p>
              What the plant casts each day and in which mold, what the trucks take to each site, and what each crane puts up.
              {plan && (
                <>
                  {' '}
                  Made on {date(worldDay(plan.madeAt))} by {plan.who === 'claude' ? 'Claude' : `the ${plan.who}`}; {plan.tried} plans tried.
                </>
              )}{' '}
              <span className="ui-sample">Sample factory</span>
            </p>
          </div>
          <button type="button" className="ui-icon-btn plan-close" onClick={() => useTwinStore.getState().setPlanOpen(false)} aria-label="Close the plan" title="Close (Esc)">
            <X size={18} />
          </button>
        </header>
        {drafts.length > 0 && <DraftBanner compare={comparing} onCompare={setCompare} />}
        {!planRef ? (
          <NoPlan />
        ) : !plan ? (
          <section className="plan-card plan-working" aria-live="polite">
            <Loader2 size={22} className="plan-spin" />
            <div>
              <b>Loading the plan…</b>
            </div>
          </section>
        ) : (
          <>
            <PlanTabs />
            {tab === 'people' ? (
              <PeopleView best={plan.outcome} old={plan.old} />
            ) : (
              <PlanReady plan={plan} ghost={comparing && current && plan !== current ? current : null} />
            )}
          </>
        )}
      </div>
    </div>
  );
}

function NoPlan() {
  return (
    <section className="plan-card plan-working">
      <Factory size={22} />
      <div>
        <b>No plan yet</b>
        <span>The factory is empty. Add a project from Buildable and the calculator plans it.</span>
        <div className="plan-actions">
          <button type="button" className="ui-btn ui-btn-primary" onClick={() => useCompanyUi.getState().setOpen('new')}>
            <Plus size={15} />
            Project
          </button>
        </div>
      </div>
    </section>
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

function PlanReady({ plan, ghost }: { plan: StoredPlan; ghost: StoredPlan | null }) {
  const factory = useTwinStore((s) => s.factory);
  const { today } = useDates();
  const best = plan.outcome;
  const old = plan.old;
  const last = Math.max(today, best.doneAt ? dayOf(best.doneAt) : dayOf(best.days * MIN_PER_DAY));
  const [day, setDay] = useState<number | null>(null);
  const casts = useMemo(() => castsOf(best, factory), [best, factory]);
  const trips = useMemo(() => tripsOf(best, factory), [best, factory]);
  // Comparing: the casts of the plan in use that the draft moves, drawn dashed.
  const ghosts = useMemo(() => {
    if (!ghost) return [];
    const now = new Map(casts.map((c) => [`${c.site}:${c.i}`, c]));
    return castsOf(ghost.outcome, factory).filter((c) => {
      const d = now.get(`${c.site}:${c.i}`);
      return !d || d.mold !== c.mold || d.from !== c.from;
    });
  }, [ghost, casts, factory]);
  return (
    <>
      <BigPlan plan={plan} ghost={ghost} />
      <Answer plan={plan} />
      <section className="plan-card">
        <SectionTitle title="Make" aside="each mold, each day: which piece (click a day for its list)" />
        <MoldCalendar plan={best} casts={casts} ghosts={ghosts} last={last} day={day ?? today} onDay={setDay} />
      </section>
      <section className="plan-card">
        <SectionTitle title="Deliver" aside="each truck's trips: which pieces to which site" />
        <TruckTimeline trips={trips} last={last} day={day ?? today} onDay={setDay} factory={factory} />
      </section>
      <section className="plan-card">
        <SectionTitle title="Assemble" aside="share of each building installed, by day: plan and the old way" />
        <ProgressChart best={best} old={old} />
        <CraneDays plan={best} last={last} day={day ?? today} onDay={setDay} factory={factory} />
      </section>
      <section className="plan-card" id="plan-day">
        <SectionTitle title="Day plan" aside="the list for each lead" />
        <DayPlan plan={best} casts={casts} trips={trips} day={day ?? today} onDay={setDay} last={last} />
      </section>
      <section className="plan-card">
        <SectionTitle title="What limits it" aside="how busy each kind of mold is, from the day the plan was made" />
        <MoldUse best={best} old={old} />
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

// --- The big plan: one bar per project over the weeks --------------------------------------

function BigPlan({ plan, ghost }: { plan: StoredPlan; ghost: StoredPlan | null }) {
  const state = useCompany((s) => s.state);
  if (!state?.started) return null;
  const projects = plan.outcome.sites.map((s) => {
    const p = state.projects.find((x) => x.id === s.id);
    const g = ghost?.outcome.sites.find((x) => x.id === s.id);
    return {
      id: s.id,
      name: s.name,
      before: g?.finishAt != null ? worldDay(g.finishAt) : null,
      after: s.finishAt != null ? worldDay(s.finishAt) : null,
      customerDate: p?.customerDate ?? null,
    };
  });
  const added = Object.fromEntries(state.projects.map((p) => [p.id, worldDay(p.addedAt)]));
  return (
    <section className="plan-card">
      <SectionTitle title="Big plan" aside={ghost ? 'solid: the draft · dashed: the plan in use' : 'each project from the day it came in to its finish; flags: customer dates'} />
      <Weeks draft={{ projects }} start={state.started.startDate} today={worldDay(state.now)} added={added} solidLabel={ghost ? 'the draft' : 'the plan'} />
    </section>
  );
}

// --- 1. The answer ---------------------------------------------------------------------------

function Answer({ plan }: { plan: StoredPlan }) {
  const best = plan.outcome;
  const old = plan.old;
  const projects = useCompany((s) => s.state?.projects ?? []);
  const { start, date } = useDates();
  const saved = old.doneAt !== null && best.doneAt !== null ? (old.doneAt - best.doneAt) / MIN_PER_DAY : 0;
  const watch = () => {
    const s = useTwinStore.getState();
    s.setPlanOpen(false);
    s.setMapOpen(true);
    s.setSpeed(300);
    s.play();
  };
  const fin = (s?: SiteOutcome) => (s?.finishAt == null ? 'not done' : date(dayOf(s.finishAt)));
  return (
    <section className="plan-card plan-answer">
      <div className="plan-answer-main">
        <span className="plan-eyebrow">{best.sites.length > 1 ? 'Every project done on' : `${best.sites[0]?.name ?? 'The project'} done on`}</span>
        <b className="plan-big">{best.doneAt ? date(dayOf(best.doneAt)) : 'not done'}</b>
        <span className="plan-vs">
          The old way: {old.doneAt ? date(dayOf(old.doneAt)) : 'not done'}.{' '}
          {saved >= 0.5 ? <em className="plan-good">{days(saved)} sooner</em> : <em>about the same</em>}
        </span>
        <ol className="plan-how">
          <li>
            <b>Sites:</b> each building goes up step by step: foundations, columns, beams, roof.
          </li>
          <li>
            <b>Plant:</b> each kind of mold makes its own pieces in the order the cranes need them, as late as it can and still be on time.
          </li>
          <li>
            <b>Projects already in</b> keep their plan; a new one is fitted in around them. <b>{limitLabel(best)}</b> are the busiest.
          </li>
        </ol>
        <div className="plan-actions">
          <button type="button" className="ui-btn ui-btn-primary" onClick={watch}>
            <Play size={15} />
            Watch the plan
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
          {best.sites.map((s) => {
            const o = old.sites.find((x) => x.id === s.id);
            const p = projects.find((x) => x.id === s.id);
            const due = p?.customerDate ? dayOfDate(start, p.customerDate) : null;
            const late = due !== null && s.finishAt !== null ? dayOf(s.finishAt) - due : null;
            return (
              <SiteRows
                key={s.id}
                plan={s}
                old={o}
                fin={fin}
                due={p?.customerDate ? formatDate(p.customerDate) : null}
                late={late}
                oldLate={due !== null && o?.finishAt != null ? dayOf(o.finishAt) - due : null}
              />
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

function SiteRows({
  plan,
  old,
  fin,
  due,
  late,
  oldLate,
}: {
  plan: SiteOutcome;
  old?: SiteOutcome;
  fin(s?: SiteOutcome): string;
  due: string | null;
  late: number | null;
  oldLate: number | null;
}) {
  const verdict = (n: number | null) =>
    n === null ? null : n > 0 ? <small className="plan-late">{days(n)} late</small> : <small className="plan-ontime">on time</small>;
  return (
    <>
      <tr className="plan-site-name">
        <th colSpan={3}>
          <i style={{ background: siteColor(plan.id) }} />
          {plan.name}
          {due && <small> · customer's date {due}</small>}
        </th>
      </tr>
      <tr>
        <td>Finished</td>
        <td>
          <b>{fin(plan)}</b> {verdict(late)}
        </td>
        <td>
          {fin(old)} {verdict(oldLate)}
        </td>
      </tr>
      <tr>
        <td title="Hours the site crane stood idle because its next pieces were still at the plant">Crane waiting for pieces</td>
        <td>
          <b>{Math.round(plan.waitedHours)} h</b>
        </td>
        <td>{old ? Math.round(old.waitedHours) : '—'} h</td>
      </tr>
    </>
  );
}

// --- Charts ----------------------------------------------------------------------------------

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
  const { date, short } = useDates();
  const lastDay = Math.max(...[best, old].flatMap((o) => o.sites.map((s) => (s.finishAt ? dayOf(s.finishAt) : dayOf(o.days * MIN_PER_DAY)))));
  const series = useMemo(
    () =>
      best.sites.flatMap((s) => [
        { id: s.id, name: s.name, way: 'plan' as const, v: progressByDay(s, lastDay) },
        { id: s.id, name: s.name, way: 'old' as const, v: progressByDay(old.sites.find((o) => o.id === s.id) ?? s, lastDay) },
      ]),
    [best, old, lastDay],
  );
  const H = 230;
  const m = { l: 40, r: 30, t: 12, b: 28 };
  const n = lastDay - START_DAY + 1;
  const x = (i: number) => m.l + (i / n) * (W - m.l - m.r);
  const y = (v: number) => m.t + (1 - v) * (H - m.t - m.b);
  const path = (v: number[]) => v.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p).toFixed(1)}`).join('');
  const ticks = Array.from({ length: n + 1 }, (_, i) => i).filter((i) => i % (n > 30 ? 7 : 3) === 0);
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
            {i === 0 ? 'Start' : short(START_DAY + i - 1)}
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
          <b>{hover === 0 ? 'At the start' : `End of ${date(START_DAY + hover - 1)}`}</b>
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

// --- Limits ---------------------------------------------------------------------------------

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

// --- Day columns shared by the calendars -----------------------------------------------------

const LABEL_W = 52;

/** Day columns from Day 1 to `last`: x of a sim minute, the day under the pointer, today shaded. */
function useDays(W: number, last: number) {
  const n = Math.max(1, last - START_DAY + 1);
  const dayW = Math.max(6, (W - LABEL_W - 4) / n);
  const x0 = dayStart(START_DAY);
  const x = (t: number) => LABEL_W + ((t - x0) / MIN_PER_DAY) * dayW;
  return { n, dayW, x };
}

/** "12" for a day of the month; "1 Dec" on the first of a month (or with `month`). */
function dayLabel(short: string, month: boolean): string {
  const [dm] = short.split(' ');
  return month || dm === '1' ? short : dm!;
}

function DayColumns({ W, H, last, day, onDay, top = 16 }: { W: number; H: number; last: number; day: number; onDay(d: number): void; top?: number }) {
  const { n, dayW } = useDays(W, last);
  const { today, short } = useDates();
  const every = dayW >= 22 ? 1 : dayW >= 11 ? 2 : 7;
  return (
    <>
      {Array.from({ length: n }, (_, i) => START_DAY + i).map((d) => (
        <g key={d} onClick={() => onDay(d)} className="plan-cal-day">
          <rect
            x={LABEL_W + (d - START_DAY) * dayW}
            y={0}
            width={dayW}
            height={H}
            className={clsx('plan-cal-col', d === day && 'is-sel', d % 2 === 0 && 'is-even', d < today && 'is-past')}
          />
          {(d - START_DAY) % every === 0 && (
            <text x={LABEL_W + (d - START_DAY + 0.5) * dayW} y={11} textAnchor="middle" className="plan-axis">
              {dayLabel(short(d), (d === START_DAY && dayW >= 34) || every === 7)}
            </text>
          )}
        </g>
      ))}
      <line x1={LABEL_W + (today - START_DAY) * dayW} x2={LABEL_W + (today - START_DAY) * dayW} y1={top - 2} y2={H} className="plan-today" />
    </>
  );
}

// --- Make: the mold calendar -----------------------------------------------------------------

function MoldCalendar({ plan, casts, ghosts, last, day, onDay }: { plan: PlanOutcome; casts: Cast[]; ghosts: Cast[]; last: number; day: number; onDay(d: number): void }) {
  const [box, W] = useWidth<HTMLDivElement>();
  const broken = useCompany((s) => s.state?.broken ?? []);
  const molds = useMemo(() => {
    const used = new Set(casts.map((c) => c.mold));
    return PLAN_KINDS.flatMap((k) =>
      Array.from({ length: plan.moldCount[k] }, (_, i) => `${k}-${i + 1}`).filter((id) => used.has(id) || plan.moldUse[k] !== undefined),
    );
  }, [casts, plan]);
  const rowH = 13;
  const groupHead = 20;
  const kindOf = (id: string) => PLAN_KINDS.find((k) => id.startsWith(`${k}-`))!;
  let yy = 16;
  let prevKind: MoldKind | null = null;
  const rows = molds.map((id) => {
    const k = kindOf(id);
    if (k !== prevKind) yy += groupHead;
    const row = { id, kind: k, y: yy, first: k !== prevKind };
    prevKind = k;
    yy += rowH;
    return row;
  });
  const H = yy + 6;
  const { x } = useDays(W, last);
  const { date } = useDates();
  const rowOf = new Map(rows.map((r) => [r.id, r]));
  return (
    <div className="plan-cal" ref={box}>
      <div className="plan-legend">
        <SiteLegend sites={plan.sites} />
        <span>
          Each block is one piece in its mold, from casting to demolding. Shaded days are past.
          {ghosts.length > 0 && ` Dashed: where the plan in use has the ${ghosts.length} pieces the draft moves.`}
        </span>
      </div>
      <svg width={W} height={H} role="img" aria-label="Castings per mold and day">
        <DayColumns W={W} H={H} last={last} day={day} onDay={onDay} />
        {rows
          .filter((r) => r.first)
          .map((r) => (
            <text key={r.kind} x={0} y={r.y - 6} className="plan-cal-kind">
              {PLAN_KIND_LABEL[r.kind]}
            </text>
          ))}
        {rows.map((r) => (
          <text key={r.id} x={0} y={r.y + 9} className={clsx('plan-cal-mold', broken.includes(r.id) && 'is-broken')}>
            {moldCode(r.id)}
            {broken.includes(r.id) ? ' ✕' : ''}
          </text>
        ))}
        {ghosts.map((c) => {
          const r = rowOf.get(c.mold);
          if (!r) return null;
          const a = x(c.from);
          return <rect key={`g-${c.site}-${c.i}`} x={a} y={r.y + 1} width={Math.max(2, x(c.to) - 1 - a)} height={rowH - 3} rx={2} className="plan-cal-ghost" stroke={siteColor(c.site)} />;
        })}
        {casts.map((c) => {
          const r = rowOf.get(c.mold);
          if (!r) return null;
          const a = x(c.from);
          const b = Math.max(a + 2, x(c.to) - 1);
          return (
            <rect key={`${c.site}-${c.i}`} x={a} y={r.y + 1} width={b - a} height={rowH - 3} rx={2} fill={siteColor(c.site)} className="plan-cal-cast" onClick={() => onDay(dayOf(c.from))}>
              <title>
                {c.mark} · {c.kind}
                {'\n'}
                {moldCode(c.mold)} · cast {date(dayOf(c.from))} {formatClock(c.from)}, out {date(dayOf(c.to))} {formatClock(c.to)}
              </title>
            </rect>
          );
        })}
      </svg>
    </div>
  );
}

// --- Deliver: the truck timeline -------------------------------------------------------------

function TruckTimeline({ trips, last, day, onDay, factory }: { trips: Trip[]; last: number; day: number; onDay(d: number): void; factory: FactoryDef }) {
  const [box, W] = useWidth<HTMLDivElement>();
  const { x } = useDays(W, last);
  const { date } = useDates();
  const trucks = useMemo(() => [...new Set(trips.map((t) => t.truck))].sort(), [trips]);
  const name = (id: string) => factory.trucks.find((t) => t.id === id)?.name ?? id;
  const rowH = 18;
  const H = 22 + trucks.length * rowH + 4;
  const siteName = (id: string) => factory.sites?.find((s) => s.id === id)?.name ?? id;
  if (!trips.length) return <p className="plan-note">No trips yet.</p>;
  return (
    <div className="plan-cal" ref={box}>
      <div className="plan-legend">
        <span>Each block is one trip: loaded and out to the site (solid), back to the plant (pale). {trips.length} trips.</span>
      </div>
      <svg width={W} height={H} role="img" aria-label="Truck trips per day">
        <DayColumns W={W} H={H} last={last} day={day} onDay={onDay} />
        {trucks.map((tr, k) => (
          <text key={tr} x={0} y={22 + k * rowH + 12} className="plan-cal-mold">
            {name(tr)}
          </text>
        ))}
        {trips.map((t) => {
          const k = trucks.indexOf(t.truck);
          const y = 22 + k * rowH + 2;
          const a = x(t.leave);
          const b = Math.max(a + 2, x(t.arrive));
          const c = Math.max(b + 1, x(t.back));
          return (
            <g key={`${t.truck}-${t.arrive}`} onClick={() => onDay(dayOf(t.leave))} className="plan-trip">
              <rect x={a} y={y} width={b - a} height={rowH - 5} rx={2} fill={siteColor(t.site)} />
              <rect x={b} y={y} width={c - b} height={rowH - 5} rx={2} fill={siteColor(t.site)} opacity={0.3} />
              <title>
                {name(t.truck)} to {siteName(t.site)} · {t.pieces.length} pieces, {t.tonnes.toFixed(1)} t{'\n'}
                leaves {date(dayOf(t.leave))} {formatClock(t.leave)}, arrives {formatClock(t.arrive)}{'\n'}
                {t.pieces.map((p) => p.mark).join(', ')}
              </title>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

// --- Assemble: what each crane puts up each day ----------------------------------------------

function CraneDays({ plan, last, day, onDay, factory }: { plan: PlanOutcome; last: number; day: number; onDay(d: number): void; factory: FactoryDef }) {
  const [box, W] = useWidth<HTMLDivElement>();
  const { x, dayW } = useDays(W, last);
  const lifts = useMemo(() => liftsOf(plan, factory), [plan, factory]);
  const rows = plan.sites.map((s) => ({ s, days: perDay(lifts.filter((l) => l.site === s.id), (l) => l.at, last) }));
  const max = Math.max(1, ...rows.flatMap((r) => r.days.map((d) => d.length)));
  const rowH = 34;
  const H = 22 + rows.length * (rowH + 6);
  return (
    <div className="plan-cal plan-cranes" ref={box}>
      <div className="plan-legend">
        <span>Pieces each site's crane (and in-situ crew) puts in, per day. Taller = more.</span>
      </div>
      <svg width={W} height={H} role="img" aria-label="Pieces installed per site and day">
        <DayColumns W={W} H={H} last={last} day={day} onDay={onDay} />
        {rows.map((r, k) => {
          const y0 = 22 + k * (rowH + 6);
          return (
            <g key={r.s.id}>
              <text x={0} y={y0 + rowH / 2 + 4} className="plan-cal-mold">
                {r.s.name.split(' ')[0]}
              </text>
              {r.days.map((list, d) => {
                if (!list.length) return null;
                const h = Math.max(2, (list.length / max) * rowH);
                return (
                  <rect key={d} x={x(dayStart(d + 1)) + 1} y={y0 + rowH - h} width={Math.max(2, dayW - 2)} height={h} fill={siteColor(r.s.id)} rx={1}>
                    <title>
                      {r.s.name}: {list.length} pieces installed
                    </title>
                  </rect>
                );
              })}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

// --- The day plan ----------------------------------------------------------------------------

function DayPlan({ plan, casts, trips, day, onDay, last }: { plan: PlanOutcome; casts: Cast[]; trips: Trip[]; day: number; onDay(d: number): void; last: number }) {
  const factory = useTwinStore((s) => s.factory);
  const { date, today } = useDates();
  const inDay = (t: number | null | undefined) => t != null && dayOf(t) === day;
  const dayCasts = casts.filter((c) => inDay(c.from));
  const dayTrips = trips.filter((t) => inDay(t.leave));
  const lifts = liftsOf(plan, factory).filter((l) => inDay(l.at));
  const truckName = (id: string) => factory.trucks.find((t) => t.id === id)?.name ?? id;
  const siteName = (id: string) => factory.sites?.find((s) => s.id === id)?.name ?? id;
  const when = day < today ? 'what happened' : day === today ? 'today' : 'planned';
  return (
    <div className="plan-day">
      <div className="plan-day-head">
        <button type="button" className="ui-icon-btn" onClick={() => onDay(Math.max(START_DAY, day - 1))} aria-label="Day before" disabled={day <= START_DAY}>
          ‹
        </button>
        <b>{date(day)}</b>
        <button type="button" className="ui-icon-btn" onClick={() => onDay(Math.min(last, day + 1))} aria-label="Day after" disabled={day >= last}>
          ›
        </button>
        <span>
          {when} · {dayCasts.length} cast · {dayTrips.length} trips · {lifts.length} installed
        </span>
        {day !== today && (
          <button type="button" className="ui-btn" onClick={() => onDay(today)}>
            Today
          </button>
        )}
      </div>
      <div className="plan-day-cols">
        <div className="plan-day-col">
          <h3>
            <CalendarDays size={14} />
            Plant lead: cast <small>{dayCasts.length}</small>
          </h3>
          <ul>
            {dayCasts.map((c) => (
              <li key={`${c.site}-${c.i}`}>
                <i style={{ background: siteColor(c.site) }} title={siteName(c.site)} />
                <b>{c.mark}</b>
                <span>{c.kind}</span>
                <code>{moldCode(c.mold)}</code>
                <time>
                  <Clock size={11} />
                  {formatClock(c.from)}
                </time>
              </li>
            ))}
            {!dayCasts.length && <li className="plan-empty">Nothing to cast</li>}
          </ul>
        </div>
        <div className="plan-day-col">
          <h3>
            <Truck size={14} />
            Transport: trips <small>{dayTrips.length}</small>
          </h3>
          <ul>
            {dayTrips.map((t) => (
              <li key={`${t.truck}-${t.arrive}`} title={t.pieces.map((p) => p.mark).join(', ')}>
                <i style={{ background: siteColor(t.site) }} title={siteName(t.site)} />
                <b>{truckName(t.truck)}</b>
                <span>
                  {t.pieces.length} to {siteName(t.site)}
                </span>
                <time>
                  <Clock size={11} />
                  {formatClock(t.leave)}
                </time>
              </li>
            ))}
            {!dayTrips.length && <li className="plan-empty">No trips</li>}
          </ul>
        </div>
        {plan.sites.map((s) => {
          const list = lifts.filter((l) => l.site === s.id);
          return (
            <div key={s.id} className="plan-day-col">
              <h3>
                <i className="plan-day-dot" style={{ background: siteColor(s.id) }} />
                {s.name} lead: install <small>{list.length}</small>
              </h3>
              <ul>
                {list.map((l) => (
                  <li key={l.i}>
                    <i style={{ background: siteColor(s.id) }} />
                    <b>{l.mark}</b>
                    <span>
                      {l.kind}
                      {l.source === 'supplier' ? ' (steel)' : l.source === 'site' ? ' (cast on site)' : ''}
                    </span>
                    <time>
                      <Clock size={11} />
                      {formatClock(l.at)}
                    </time>
                  </li>
                ))}
                {!list.length && <li className="plan-empty">Nothing to install</li>}
              </ul>
            </div>
          );
        })}
      </div>
    </div>
  );
}
