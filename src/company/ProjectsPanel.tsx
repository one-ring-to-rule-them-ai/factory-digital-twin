/**
 * The owner's screen, on the left of the map: what needs them (drafts with one-tap answers), the
 * projects (the planned finish as the big number, on time or late against the customer's date,
 * status, progress, pieces cast and installed, money), the plant, and what happened since
 * yesterday. Everything follows the date at the top: the world on screen is at that time.
 */
import { useEffect, useMemo, useState } from 'react';
import clsx from 'clsx';
import { ArrowRight, Check, ChevronRight, Factory, Plus } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { useTwinStore } from '@/store/useTwinStore';
import { siteColor } from '@/plan/planLook';
import { gel } from '@/people/labour';
import { usePeople } from '@/people/usePeople';
import { castsOf, liftsOf, tripsOf } from './schedule';
import { useCompany } from './useCompany';
import { useCompanyUi } from './useCompanyUi';
import { useCurrentPlan } from './usePlans';
import { dateOfDay, dayOfDate, formatDate, worldDay } from './model';
import { projectMoney } from './money';
import type { DraftRef } from './types';
import './projects.css';

interface FeedItem {
  day: number;
  t: number;
  kind: 'decision' | 'fact';
  text: string;
  who?: string;
  why?: string;
  project?: string;
}

const WHO: Record<string, string> = { owner: 'Owner', planner: 'Planner', claude: 'Claude', simulator: 'Simulator', system: 'Pourline' };

export function ProjectsPanel({ onOpen }: { onOpen(place: string): void }) {
  const state = useCompany((s) => s.state);
  if (!state?.started) return null;
  return (
    <aside className="pj" data-occlude="left" aria-label="Projects">
      <header className="pj-head">
        <h2>Projects</h2>
        <span className="ui-sample" title="The plant, its numbers, customer dates and locations are sample data; the buildings are real (from Buildable)">
          Sample plant
        </span>
      </header>
      <div className="pj-scroll">
        <NeedsYou />
        <ProjectList onOpen={onOpen} />
        <PlantCard onOpen={onOpen} />
        <SinceYesterday />
        <StartOver />
      </div>
    </aside>
  );
}

/** The day on screen and today. */
function useDay() {
  const t = useTwinStore((s) => s.snapshot.t);
  const start = useCompany((s) => s.state?.started?.startDate ?? '2026-01-01');
  const today = useCompany((s) => (s.state ? worldDay(s.state.now) : 1));
  return { t, day: worldDay(t), today, start, date: (d: number) => formatDate(dateOfDay(start, d)) };
}

// --- Needs you -------------------------------------------------------------------------------

function NeedsYou() {
  const drafts = useCompany((s) => s.state?.drafts ?? []);
  return (
    <section className="pj-sec">
      <h3>
        Needs you {drafts.length > 0 && <em className="pj-count">{drafts.length}</em>}
      </h3>
      {drafts.length === 0 ? <p className="pj-quiet">Nothing waits for you.</p> : drafts.map((d) => <DecisionCard key={d.planId} d={d} />)}
    </section>
  );
}

function DecisionCard({ d }: { d: DraftRef }) {
  const busy = useCompany((s) => s.busy);
  const { date } = useDay();
  const moved = d.projects.filter((p) => p.before != null && p.after != null && p.after !== p.before);
  return (
    <div className="pj-decision">
      <button type="button" className="pj-decision-title" onClick={() => useCompanyUi.getState().setOpen({ draft: d.planId })} title="See the draft">
        <b>{d.label}</b>
        <ChevronRight size={15} />
      </button>
      {d.reason && (
        <p className="pj-decision-why">
          {WHO[d.reason.who]}: {d.reason.text}
        </p>
      )}
      <ul>
        {d.projects.map((p) => (
          <li key={p.id} style={{ ['--site' as string]: siteColor(p.id) }}>
            <i />
            {p.name}
            <span>
              {p.before != null && p.before !== p.after ? (
                <>
                  {date(p.before)} <ArrowRight size={11} />{' '}
                </>
              ) : null}
              <b>{p.after != null ? date(p.after) : '—'}</b>
              {p.before != null && p.after != null && p.after !== p.before && (
                <em className={p.after > p.before ? 'is-bad' : 'is-good'}>
                  {p.after > p.before ? '+' : '−'}
                  {Math.abs(p.after - p.before)}d
                </em>
              )}
              {p.before == null && d.kind === 'project' && p.id === d.project && <em className="is-new">new</em>}
            </span>
          </li>
        ))}
      </ul>
      {moved.length === 0 && d.kind !== 'project' && <p className="pj-decision-why">No date moves.</p>}
      <div className="pj-decision-btns">
        <button type="button" className="ui-btn" disabled={!!busy} onClick={() => void useCompany.getState().discard(d.planId)}>
          Not now
        </button>
        <button type="button" className="ui-btn ui-btn-primary" disabled={!!busy} onClick={() => void useCompany.getState().apply(d.planId)}>
          <Check size={14} />
          {d.kind === 'project' ? 'Accept' : 'Use this plan'}
        </button>
      </div>
    </div>
  );
}

// --- Projects --------------------------------------------------------------------------------

function ProjectList({ onOpen }: { onOpen(place: string): void }) {
  const projects = useCompany((s) => s.state?.projects ?? []);
  if (!projects.length)
    return (
      <section className="pj-sec">
        <h3>Projects</h3>
        <div className="pj-empty">
          <p>The factory is empty. A project comes in from Buildable: see what taking it would do, then accept it.</p>
          <button type="button" className="ui-btn ui-btn-primary" onClick={() => useCompanyUi.getState().setOpen('new')}>
            <Plus size={15} />
            Project
          </button>
        </div>
      </section>
    );
  return (
    <section className="pj-sec">
      <h3>Projects</h3>
      {projects.map((p) => (
        <ProjectCard key={p.id} id={p.id} onOpen={onOpen} />
      ))}
    </section>
  );
}

function ProjectCard({ id, onOpen }: { id: string; onOpen(place: string): void }) {
  const p = useCompany((s) => s.state?.projects.find((x) => x.id === id))!;
  const plan = useCurrentPlan();
  const factory = useTwinStore((s) => s.factory);
  const edits = usePeople((s) => s.edits);
  const { t, day, start, date } = useDay();
  const [opened, installed, total, cast, plantTotal, waiting, today, finishedAt] = useTwinStore(
    useShallow((s) => {
      const st = s.snapshot.sites?.[id];
      const def = s.factory.sites?.find((d) => d.id === id);
      const castN = st ? st.castAt.reduce<number>((n, x) => n + (x != null ? 1 : 0), 0) : 0;
      return [
        st?.opened !== false && !!st,
        st?.counts.installed ?? 0,
        def?.pieces.length ?? 0,
        castN,
        def?.pieces.filter((x) => x.source === 'factory').length ?? 0,
        st?.waiting && st.waiting.factory > 0 ? st.waiting.text : '',
        st?.installedToday ?? 0,
        st?.finishedAt ?? null,
      ] as const;
    }),
  );
  const site = useTwinStore.getState().snapshot.sites?.[id];
  const out = plan?.outcome.sites.find((s) => s.id === id);
  const finish = out?.finishAt != null ? worldDay(out.finishAt) : null;
  // The day its first piece goes up in the plan (before that, waiting is the plan, not a problem).
  const firstUp = out ? out.installedAt.reduce<number | null>((m, x) => (x != null && (m == null || x < m) ? x : m), null) : null;
  const due = p.customerDate ? dayOfDate(start, p.customerDate) : null;
  const late = finish != null && due != null ? finish - due : null;
  const money = useMemo(() => (plan ? projectMoney(plan.outcome, factory, edits, id, site, t) : null), [plan, factory, edits, id, site, t]);
  const notYet = !opened;
  const status = notYet
    ? `Comes in on ${date(worldDay(p.addedAt))}`
    : finishedAt != null
      ? `Finished on ${date(worldDay(finishedAt))}`
      : installed === 0 && firstUp != null && firstUp > t
        ? `First pieces go up on ${date(worldDay(firstUp))}`
        : waiting
        ? waiting
        : installed > 0
          ? `Going up: ${today} ${today === 1 ? 'piece' : 'pieces'} today`
          : cast > 0
            ? 'Pieces being made at the plant'
            : 'Waiting for its first pieces';
  return (
    <button type="button" className={clsx('pj-card', notYet && 'is-future')} style={{ ['--site' as string]: siteColor(id) }} onClick={() => onOpen(id)} title={`Go to ${p.name} in 3D`}>
      <span className="pj-card-top">
        <b className="pj-name">{p.name}</b>
        {late == null ? (
          <span className="pj-verdict">{p.customerDate ? '' : 'no customer date'}</span>
        ) : late > 0 ? (
          <span className="pj-verdict is-bad">{late} {late === 1 ? 'day' : 'days'} late</span>
        ) : (
          <span className="pj-verdict is-good">on time</span>
        )}
      </span>
      <span className="pj-date">
        <b>{finish != null ? date(finish) : '—'}</b>
        <small>{finishedAt != null ? 'finished' : 'planned finish'}{p.customerDate ? ` · customer's date ${formatDate(p.customerDate)}` : ''}</small>
      </span>
      <span className={clsx('pj-status', waiting && status === waiting && 'is-wait')}>{status}</span>
      <span className="pj-bar" aria-label={`${Math.round((installed / Math.max(1, total)) * 100)}% installed`}>
        <i style={{ width: `${(installed / Math.max(1, total)) * 100}%` }} />
      </span>
      <span className="pj-nums">
        <span>
          <b>{cast}</b>/{plantTotal} cast
        </span>
        <span>
          <b>{installed}</b>/{total} installed
        </span>
        {money && (
          <span className="pj-money" title="Labour at sample rates (People & cost); materials not counted yet">
            <b>{gel(money.soFar)}</b> of {gel(money.planned)}
          </span>
        )}
      </span>
      {day < worldDay(p.addedAt) && <span className="pj-future-note">Not in yet on this day</span>}
    </button>
  );
}

function PlantCard({ onOpen }: { onOpen(place: string): void }) {
  const broken = useCompany((s) => s.state?.broken.length ?? 0);
  const molds = useTwinStore((s) => Object.keys(s.snapshot.molds).length);
  const made = useTwinStore((s) => s.snapshot.kpis.finishedToday);
  const yard = useTwinStore((s) => s.snapshot.kpis.inYard);
  return (
    <section className="pj-sec">
      <button type="button" className="pj-plant" onClick={() => onOpen('factory')} title="Go into the plant in 3D">
        <Factory size={18} />
        <span>
          <b>Sample precast plant</b>
          <small>
            {molds} molds{broken ? <em> · {broken} broken</em> : ''} · {made} made today · {yard} in the yard
          </small>
        </span>
        <ChevronRight size={15} />
      </button>
    </section>
  );
}

// --- Since yesterday -------------------------------------------------------------------------

function SinceYesterday() {
  const { day, today, date } = useDay();
  const last = useCompany((s) => s.state?.lastEventId ?? 0);
  const [items, setItems] = useState<FeedItem[]>([]);
  const future = day > today;
  useEffect(() => {
    if (future) return;
    let live = true;
    const id = window.setTimeout(() => {
      void fetch(`api/company/feed?day=${day}&days=2`)
        .then((r) => (r.ok ? (r.json() as Promise<FeedItem[]>) : []))
        .then((x) => live && setItems(x))
        .catch(() => undefined);
    }, 150);
    return () => {
      live = false;
      window.clearTimeout(id);
    };
  }, [day, last, future]);
  return (
    <section className="pj-sec">
      <h3>{future ? `Planned for ${date(day)}` : day === today ? 'Since yesterday' : `${date(day - 1)} and ${date(day)}`}</h3>
      {future ? <PlannedDay day={day} /> : items.length === 0 ? <p className="pj-quiet">Nothing yet.</p> : (
        <ol className="pj-feed">
          {items.slice(0, 30).map((x, k) => (
            <li key={k} className={clsx(x.kind === 'decision' && 'is-decision')} style={x.project ? { ['--site' as string]: siteColor(x.project) } : undefined}>
              <i />
              <span>
                {x.text}
                {x.kind === 'decision' && x.who && (
                  <small>
                    {' '}
                    · {WHO[x.who] ?? x.who}
                    {x.why ? `: ${x.why}` : ''}
                  </small>
                )}
              </span>
              <time>{date(x.day).slice(0, 3)}</time>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

/** A day after today: what the plan in use has for it. */
function PlannedDay({ day }: { day: number }) {
  const plan = useCurrentPlan();
  const factory = useTwinStore((s) => s.factory);
  const counts = useMemo(() => {
    if (!plan) return null;
    const inDay = (t: number) => worldDay(t) === day;
    return {
      cast: castsOf(plan.outcome, factory).filter((c) => inDay(c.from)).length,
      trips: tripsOf(plan.outcome, factory).filter((x) => inDay(x.leave)).length,
      installed: plan.outcome.sites.map((s) => ({ id: s.id, name: s.name, n: liftsOf(plan.outcome, factory).filter((l) => l.site === s.id && inDay(l.at)).length })),
    };
  }, [plan, factory, day]);
  if (!counts) return <p className="pj-quiet">No plan yet.</p>;
  return (
    <ol className="pj-feed">
      <li>
        <i />
        <span>The plant casts {counts.cast} pieces</span>
      </li>
      <li>
        <i />
        <span>The trucks make {counts.trips} trips</span>
      </li>
      {counts.installed.map((s) => (
        <li key={s.id} style={{ ['--site' as string]: siteColor(s.id) }}>
          <i />
          <span>
            {s.name}: {s.n} pieces installed
          </span>
        </li>
      ))}
    </ol>
  );
}

/** Start again from an empty factory today (for a new demo). The old company stays in the history. */
function StartOver() {
  const busy = useCompany((s) => s.busy);
  return (
    <section className="pj-sec pj-start">
      <button
        type="button"
        className="pj-link"
        disabled={!!busy}
        onClick={() => {
          if (window.confirm('Start again with an empty factory today? Projects, plans and drafts start from nothing (the old ones stay in the history).'))
            void useCompany.getState().startOver();
        }}
      >
        Start over with an empty factory
      </button>
    </section>
  );
}
