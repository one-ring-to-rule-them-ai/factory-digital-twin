/**
 * Drafts on top of the factory plan: what happened, what Claude (or the planner) changed and why,
 * the effect on each project, whether it goes to the owner; Use this plan / Compare / Discard.
 * Compare draws the draft over the plan in use (solid = the draft, dashed = now).
 */
import clsx from 'clsx';
import { ArrowRight, Check, GitCompareArrows, X } from 'lucide-react';
import { siteColor } from '@/plan/planLook';
import { useCompany } from './useCompany';
import { useCompanyUi } from './useCompanyUi';
import { dateOfDay, formatDate } from './model';
import type { DraftRef } from './types';

const WHO: Record<string, string> = { owner: 'Owner', planner: 'Planner', claude: 'Claude', simulator: 'Simulator', system: 'Pourline' };

/** Which drafts go to the owner (a setting; default: a promised date moves, or a new customer). */
export function goesToOwner(d: DraftRef): string | null {
  if (d.kind === 'project') return 'a new customer';
  if (d.projects.some((p) => p.before != null && p.after != null && p.after > p.before)) return 'a promised date moves';
  return null;
}

export function DraftBanner({ compare, onCompare }: { compare: string | null; onCompare(id: string | null): void }) {
  const drafts = useCompany((s) => s.state?.drafts ?? []);
  const start = useCompany((s) => s.state?.started?.startDate ?? '2026-01-01');
  const busy = useCompany((s) => s.busy);
  const date = (d: number | null) => (d == null ? '—' : formatDate(dateOfDay(start, d)));
  return (
    <div className="dr-list">
      {drafts.map((d) => {
        const owner = goesToOwner(d);
        const on = compare === d.planId;
        return (
          <section key={d.planId} className={clsx('dr', on && 'is-compare')} aria-label={`Draft: ${d.label}`}>
            <div className="dr-main">
              <span className="dr-k">Draft</span>
              <button type="button" className="dr-title" onClick={() => useCompanyUi.getState().setOpen({ draft: d.planId })}>
                {d.label}
              </button>
              {d.reason && (
                <p className="dr-why">
                  <b>{WHO[d.reason.who]}:</b> {d.reason.text}
                </p>
              )}
              <p className="dr-why">{d.why}</p>
            </div>
            <ul className="dr-effects">
              {d.projects.map((p) => {
                const n = p.before != null && p.after != null ? p.after - p.before : null;
                return (
                  <li key={p.id} style={{ ['--site' as string]: siteColor(p.id) }}>
                    <i />
                    <b>{p.name}</b>
                    <span>
                      {p.before != null && (
                        <>
                          {date(p.before)} <ArrowRight size={11} />{' '}
                        </>
                      )}
                      {date(p.after)}
                    </span>
                    <em className={clsx(n == null ? 'is-new' : n > 0 ? 'is-bad' : n < 0 ? 'is-good' : 'is-same')}>
                      {n == null ? 'new' : n === 0 ? 'same' : `${n > 0 ? '+' : '−'}${Math.abs(n)} ${Math.abs(n) === 1 ? 'day' : 'days'}`}
                    </em>
                  </li>
                );
              })}
              <li className="dr-owner">{owner ? `Goes to the owner: ${owner}` : 'No promised date moves'}</li>
            </ul>
            <div className="dr-btns">
              <button type="button" className="ui-btn ui-btn-primary" disabled={!!busy} onClick={() => void useCompany.getState().apply(d.planId).then((ok) => ok && onCompare(null))}>
                <Check size={14} />
                Use this plan
              </button>
              <button type="button" className={clsx('ui-btn', on && 'is-active')} aria-pressed={on} onClick={() => onCompare(on ? null : d.planId)} title="Draw the draft over the plan in use">
                <GitCompareArrows size={14} />
                {on ? 'Comparing' : 'Compare'}
              </button>
              <button type="button" className="ui-btn" disabled={!!busy} onClick={() => void useCompany.getState().discard(d.planId).then(() => on && onCompare(null))}>
                <X size={14} />
                Discard
              </button>
            </div>
          </section>
        );
      })}
    </div>
  );
}
