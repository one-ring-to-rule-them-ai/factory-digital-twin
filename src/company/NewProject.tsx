/**
 * A new project comes in: pick one of the projects from Buildable, give the customer's date, and
 * see "what if we take it" (a draft plan from today) before it becomes real. The what-if screen
 * shows the new project's ready date as the biggest number, each other project's date before ->
 * after, one bar per project over the weeks, and why; Accept makes it real, Not now drops it.
 */
import { useEffect, useState } from 'react';
import clsx from 'clsx';
import { ArrowRight, Building2, Check, Loader2, X } from 'lucide-react';
import { useCompany, type AvailableProject } from './useCompany';
import { useCompanyUi } from './useCompanyUi';
import { dateOfDay, dayOfDate, formatDate, worldDay } from './model';
import type { DraftRef } from './types';
import { siteColor } from '@/plan/planLook';
import './company.css';

export default function CompanyScreens() {
  const open = useCompanyUi((s) => s.open);
  const close = () => useCompanyUi.getState().setOpen(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !useCompany.getState().busy && close();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);
  if (!open) return null;
  return (
    <div className="co-layer" onMouseDown={(e) => e.target === e.currentTarget && !useCompany.getState().busy && close()}>
      <div className="co-sheet" role="dialog" aria-modal="true">
        <button type="button" className="co-close" onClick={close} aria-label="Close" title="Close (Esc)">
          <X size={16} />
        </button>
        {open === 'new' ? <PickProject /> : <WhatIf planId={open.draft} />}
      </div>
    </div>
  );
}

function PickProject() {
  const [list, setList] = useState<AvailableProject[] | null>(null);
  const [pick, setPick] = useState<string | null>(null);
  const [date, setDate] = useState('');
  const busy = useCompany((s) => s.busy);
  const error = useCompany((s) => s.error);
  useEffect(() => {
    let live = true;
    void useCompany
      .getState()
      .available()
      .then((l) => {
        if (!live) return;
        setList(l);
        const first = l.find((p) => !p.inCompany);
        if (first) {
          setPick(first.id);
          setDate(first.customerDate);
        }
      })
      .catch(() => live && setList([]));
    return () => {
      live = false;
    };
  }, []);
  const open = list?.filter((p) => !p.inCompany) ?? [];
  const chosen = open.find((p) => p.id === pick);

  const takeIt = async () => {
    if (!chosen) return;
    const draft = await useCompany.getState().draftProject(chosen.id, date || null, chosen.location);
    if (draft) useCompanyUi.getState().setOpen({ draft: draft.planId });
  };

  return (
    <>
      <header className="co-head">
        <span className="co-kicker">New project</span>
        <h2>Which project comes in?</h2>
        <p>From Buildable: the building, piece by piece. Give the customer's date, then see what taking it does to every project.</p>
      </header>
      {!list ? (
        <p className="co-wait">
          <Loader2 size={16} className="co-spin" /> Looking at Buildable…
        </p>
      ) : open.length === 0 ? (
        <p className="co-note">Both real projects are in already. Phase 1 has only these two.</p>
      ) : (
        <>
          <div className="co-projects" role="radiogroup" aria-label="Project">
            {open.map((p) => (
              <button
                key={p.id}
                type="button"
                role="radio"
                aria-checked={pick === p.id}
                className={clsx('co-project', pick === p.id && 'is-on')}
                style={{ ['--site' as string]: siteColor(p.id) }}
                onClick={() => {
                  setPick(p.id);
                  setDate(p.customerDate);
                }}
              >
                <Building2 size={18} />
                <span>
                  <b>{p.name}</b>
                  <small>
                    {p.pieces} pieces · {p.plantPieces} from the plant · {p.weightT.toLocaleString('en')} t
                  </small>
                </span>
                {pick === p.id && <Check size={16} className="co-tick" />}
              </button>
            ))}
          </div>
          {chosen && (
            <div className="co-fields">
              <label>
                <span>Customer's date</span>
                <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
                <small>Sample date: Buildable has none.</small>
              </label>
              <label>
                <span>Site</span>
                <output>
                  {chosen.location[0].toFixed(3)}, {chosen.location[1].toFixed(3)}
                </output>
                <small>Sample spot near Tbilisi.</small>
              </label>
            </div>
          )}
          {error && <p className="co-error">{error}</p>}
          <footer className="co-foot">
            <button type="button" className="ui-btn" onClick={() => useCompanyUi.getState().setOpen(null)} disabled={!!busy}>
              Cancel
            </button>
            <button type="button" className="ui-btn ui-btn-primary" onClick={takeIt} disabled={!chosen || !!busy}>
              {busy ? <Loader2 size={15} className="co-spin" /> : <ArrowRight size={15} />}
              {busy ? 'Trying plans in the simulator…' : 'What if we take it'}
            </button>
          </footer>
        </>
      )}
    </>
  );
}

/** The what-if screen of a draft. */
function WhatIf({ planId }: { planId: string }) {
  const state = useCompany((s) => s.state);
  const busy = useCompany((s) => s.busy);
  const error = useCompany((s) => s.error);
  const draft = state?.drafts.find((d) => d.planId === planId);
  if (!state?.started) return null;
  if (!draft)
    return (
      <>
        <header className="co-head">
          <span className="co-kicker">Draft</span>
          <h2>This draft is gone</h2>
          <p>It was used, dropped, or a new day started since it was made. Make it again from today.</p>
        </header>
        <footer className="co-foot">
          <button type="button" className="ui-btn" onClick={() => useCompanyUi.getState().setOpen(null)}>
            Close
          </button>
        </footer>
      </>
    );
  const start = state.started.startDate;
  const date = (day: number | null) => (day == null ? '—' : formatDate(dateOfDay(start, day)));
  const fresh = draft.projects.find((p) => p.id === draft.project);
  const others = draft.projects.filter((p) => p.id !== draft.project);
  const late = (p: DraftRef['projects'][number]) => (p.customerDate && p.after != null ? p.after - dayOfDate(start, p.customerDate) : null);

  const accept = async () => {
    if (await useCompany.getState().apply(planId)) useCompanyUi.getState().setOpen(null);
  };
  const notNow = async () => {
    await useCompany.getState().discard(planId);
    useCompanyUi.getState().setOpen(null);
  };

  return (
    <>
      <header className="co-head">
        <span className="co-kicker">What if · draft</span>
        <h2>{draft.label}</h2>
      </header>
      {fresh && (
        <div className="co-big" style={{ ['--site' as string]: siteColor(fresh.id) }}>
          <span className="co-big-k">{fresh.name} would be ready on</span>
          <b className="co-big-v">{date(fresh.after)}</b>
          <Verdict late={late(fresh)} customerDate={fresh.customerDate} />
        </div>
      )}
      {others.length > 0 && (
        <ul className="co-moves">
          {others.map((p) => {
            const d = p.before != null && p.after != null ? p.after - p.before : 0;
            return (
              <li key={p.id} style={{ ['--site' as string]: siteColor(p.id) }}>
                <i className="co-dot" />
                <b>{p.name}</b>
                <span className="co-move">
                  {date(p.before)} <ArrowRight size={13} /> <b>{date(p.after)}</b>
                </span>
                <em className={clsx(d > 0 ? 'is-bad' : d < 0 ? 'is-good' : 'is-same')}>
                  {d === 0 ? 'keeps its date' : d > 0 ? `${d} ${d === 1 ? 'day' : 'days'} later` : `${-d} ${d === -1 ? 'day' : 'days'} sooner`}
                </em>
                <Verdict late={late(p)} customerDate={p.customerDate} small />
              </li>
            );
          })}
        </ul>
      )}
      <Weeks
        draft={draft}
        start={start}
        today={worldDay(state.now)}
        added={Object.fromEntries(state.projects.map((p) => [p.id, worldDay(p.addedAt)]))}
        solidLabel={draft.kind === 'project' ? 'if we take it' : 'with the draft'}
      />
      <div className="co-why">
        <span className="co-kicker">Why</span>
        {draft.reason && (
          <p className="co-reason">
            <b>{draft.reason.who === 'claude' ? 'Claude' : draft.reason.who === 'planner' ? 'Planner' : 'Owner'}:</b> {draft.reason.text}
          </p>
        )}
        <p>{draft.why}</p>
      </div>
      {error && <p className="co-error">{error}</p>}
      <footer className="co-foot">
        <button type="button" className="ui-btn" onClick={notNow} disabled={!!busy}>
          Not now
        </button>
        <button type="button" className="ui-btn ui-btn-primary" onClick={accept} disabled={!!busy}>
          {busy ? <Loader2 size={15} className="co-spin" /> : <Check size={15} />}
          {draft.kind === 'project' ? 'Accept' : 'Use this plan'}
        </button>
      </footer>
    </>
  );
}

function Verdict({ late, customerDate, small }: { late: number | null; customerDate: string | null; small?: boolean }) {
  if (!customerDate) return small ? null : <span className="co-verdict">No customer's date</span>;
  const when = formatDate(customerDate);
  if (late == null) return null;
  return (
    <span className={clsx('co-verdict', late > 0 ? 'is-bad' : 'is-good', small && 'is-small')}>
      {late > 0 ? `${late} ${late === 1 ? 'day' : 'days'} late` : late === 0 ? 'on time, to the day' : `on time, ${-late} ${late === -1 ? 'day' : 'days'} to spare`}
      {!small && <small> · customer's date {when}</small>}
    </span>
  );
}

/** One bar per project over the weeks: dashed = the plan in use now, solid = with the draft. Customer dates marked. */
export function Weeks({
  draft,
  start,
  today,
  added,
  solidLabel = 'if we take it',
}: {
  draft: Pick<DraftRef, 'projects'>;
  start: string;
  today: number;
  added: Record<string, number>;
  solidLabel?: string;
}) {
  const rows = draft.projects.map((p) => ({
    ...p,
    from: added[p.id] ?? today,
    due: p.customerDate ? dayOfDate(start, p.customerDate) : null,
  }));
  const lo = Math.min(today, ...rows.map((r) => r.from)) - 1;
  const hi = Math.max(today + 14, ...rows.flatMap((r) => [r.after ?? 0, r.before ?? 0, r.due ?? 0])) + 3;
  const W = 640;
  const L = 112;
  const rowH = 34;
  const H = rows.length * rowH + 30;
  const x = (day: number) => L + ((day - lo) / (hi - lo)) * (W - L - 8);
  // Week lines on Mondays.
  const weeks: number[] = [];
  for (let d = lo; d <= hi; d++) if (new Date(`${dateOfDay(start, d)}T00:00:00Z`).getUTCDay() === 1) weeks.push(d);
  return (
    <figure className="co-weeks">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Each project over the weeks, now and with the draft">
        {weeks.map((d) => (
          <g key={d}>
            <line x1={x(d)} x2={x(d)} y1={0} y2={H - 22} className="co-week" />
            <text x={x(d) + 3} y={H - 8} className="co-axis">
              {formatDate(dateOfDay(start, d)).slice(4)}
            </text>
          </g>
        ))}
        <line x1={x(today)} x2={x(today)} y1={0} y2={H - 22} className="co-today" />
        <text x={x(today) + 3} y={10} className="co-axis co-today-t">
          today
        </text>
        {rows.map((r, k) => {
          const y = k * rowH + 14;
          const c = siteColor(r.id);
          return (
            <g key={r.id}>
              <text x={0} y={y + 13} className="co-row-name">
                {r.name}
              </text>
              {r.after != null && <rect x={x(r.from)} y={y + 2} width={Math.max(2, x(r.after + 1) - x(r.from))} height={16} rx={2} fill={c} opacity={0.85} />}
              {r.before != null && (
                <rect x={x(r.from)} y={y} width={Math.max(2, x(r.before + 1) - x(r.from))} height={20} rx={2} fill="none" stroke="var(--ink)" strokeDasharray="4 3" strokeWidth={1.2} />
              )}
              {r.due != null && (
                <g className="co-due">
                  <line x1={x(r.due + 1)} x2={x(r.due + 1)} y1={y - 3} y2={y + 23} />
                  <path d={`M${x(r.due + 1)} ${y - 3} l7 3.5 l-7 3.5 z`} />
                </g>
              )}
            </g>
          );
        })}
      </svg>
      <figcaption>
        <span>
          <i className="co-key-solid" /> {solidLabel}
        </span>
        {draft.projects.some((p) => p.before != null) && (
          <span>
            <i className="co-key-dashed" /> the plan now
          </span>
        )}
        <span>
          <i className="co-key-due" /> customer's date
        </span>
      </figcaption>
    </figure>
  );
}
