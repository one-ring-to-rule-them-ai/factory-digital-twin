/** Small pieces shared by the calendar's screens: the plan from the state, status tags, dots. */
import { useMemo, type ReactNode } from 'react';
import clsx from 'clsx';
import { AlertTriangle, Check } from 'lucide-react';
import { grafikPlan, type GrafikProject, type GrafikState } from './model';
import { formatKa, formatN, lateWords, moveWords } from './words';
import { daysBetween, type DailyPlan } from '@/plan/daily';

/** The plan from today (fresh whenever the state changes; a few milliseconds). */
export function usePlanOf(s: GrafikState | null): DailyPlan | null {
  return useMemo(() => (s ? grafikPlan(s) : null), [s]);
}

export const Dot = ({ color, size = 12 }: { color: string; size?: number }) => <i className="gk-dot" style={{ background: color, width: size, height: size }} />;

/** ✓ ვადაშია / ⚠ N დღით გვიან / ვადის გარეშე / ვერ მორჩება. */
export function Status({ p, plan, small }: { p: Pick<GrafikProject, 'id' | 'due'>; plan: DailyPlan; small?: boolean }) {
  const o = plan.projects[p.id];
  if (!o) return null;
  if (!o.finish) return <span className={clsx('gk-tag is-bad', small && 'is-small')}>ტემპი აკლია</span>;
  if (!p.due) return <span className={clsx('gk-tag', small && 'is-small')}>ვადის გარეშე</span>;
  return o.late ? (
    <span className={clsx('gk-tag is-bad', small && 'is-small')}>
      <AlertTriangle size={small ? 11 : 13} /> {lateWords(o.late)}
    </span>
  ) : (
    <span className={clsx('gk-tag is-ok', small && 'is-small')}>
      <Check size={small ? 11 : 13} /> ვადაშია
    </span>
  );
}

/** "+2 დღე პირველ გეგმასთან" when the finish moved from the first plan. */
export function Moved({ p, plan }: { p: Pick<GrafikProject, 'id' | 'baseline'>; plan: DailyPlan }) {
  const f = plan.projects[p.id]?.finish;
  if (!p.baseline || !f) return null;
  const d = daysBetween(p.baseline, f);
  if (!d) return <span className="gk-moved">პირველი გეგმით</span>;
  return (
    <span className={clsx('gk-moved', d > 0 ? 'is-later' : 'is-sooner')} title={`პირველი გეგმით: ${formatKa(p.baseline, { weekday: true })}`}>
      {moveWords(d)} პირველ გეგმასთან
    </span>
  );
}

export const Day = ({ iso, weekday = false, year }: { iso: string | null | undefined; weekday?: boolean; year?: boolean }) => <>{iso ? formatKa(iso, { weekday, year }) : '—'}</>;

export const N = ({ n }: { n: number }) => <>{formatN(n)}</>;

export function Empty({ title, children, actions }: { title: string; children?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="gk-empty">
      <h3>{title}</h3>
      {children && <p>{children}</p>}
      {actions && <div className="gk-empty-actions">{actions}</div>}
    </div>
  );
}

/** Concrete of a list of casts: the total if every one has it, else what is known. */
export function concrete(casts: readonly { m3: number | null }[]): { m3: number; all: boolean } | null {
  const known = casts.filter((c) => c.m3 !== null);
  if (!known.length) return null;
  return { m3: Math.round(known.reduce((a, c) => a + (c.m3 ?? 0), 0) * 10) / 10, all: known.length === casts.length };
}
