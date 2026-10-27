/**
 * The company in the top bar: the date on screen with back / forward / Today (yesterday shows what
 * happened, next week shows the plan: everything on screen follows), the SIMULATED tag with
 * "Next day" (the simulator runs the world one day on), and "+ Project".
 */
import clsx from 'clsx';
import { ChevronLeft, ChevronRight, Loader2, Plus } from 'lucide-react';
import { useTwinStore } from '@/store/useTwinStore';
import { MIN_PER_DAY, formatClock } from '@/lib/time';
import { useCompany } from './useCompany';
import { useCompanyUi } from './useCompanyUi';
import { dateOfDay, formatDate, worldDay } from './model';
import { showAt } from './worldSync';

export function TimeNav() {
  const state = useCompany((s) => s.state);
  const t = useTwinStore((s) => s.snapshot.t);
  const syncing = useTwinStore((s) => s.syncing);
  const live = useTwinStore((s) => s.live);
  if (!state?.started || live !== 'today') return null;
  const day = worldDay(t);
  const today = worldDay(state.now);
  const when = day === today ? 'Today' : day < today ? 'What happened' : 'The plan';
  return (
    <div className={clsx('co-time', day < today && 'is-past', day > today && 'is-future')}>
      <button type="button" onClick={() => void showAt(t - MIN_PER_DAY)} disabled={day <= 1 || syncing} aria-label="The day before" title="The day before">
        <ChevronLeft size={16} />
      </button>
      <span className="co-time-date" title={day < today ? 'A past day: what happened' : day > today ? 'A day ahead: what the plan in use says' : 'Today'}>
        <b>
          {syncing && <Loader2 size={12} className="co-spin" />} {formatDate(dateOfDay(state.started.startDate, day))}
        </b>
        <small>
          {when} · {formatClock(t)}
        </small>
      </span>
      <button type="button" onClick={() => void showAt(t + MIN_PER_DAY)} disabled={syncing} aria-label="The day after" title="The day after">
        <ChevronRight size={16} />
      </button>
      {day !== today && (
        <button type="button" className="co-time-today" onClick={() => void showAt(state.now)} disabled={syncing} title="Back to today">
          Today
        </button>
      )}
    </div>
  );
}

export function SimTag() {
  const state = useCompany((s) => s.state);
  const busy = useCompany((s) => s.busy);
  const status = useCompany((s) => s.status);
  if (status === 'offline') return <span className="co-offline" title="The server is not reachable: nothing can be saved">Offline</span>;
  if (!state?.started) return null;
  return (
    <span className="co-sim" title="Test mode: the simulator plays the real world (no real reports yet). The plant is a sample.">
      Simulated
      <button
        type="button"
        onClick={() => void useCompany.getState().simulate(1)}
        disabled={!!busy || !state.projects.length}
        title={state.projects.length ? 'The simulator runs the factory and the sites one day on' : 'Add a project first'}
      >
        {busy?.startsWith('Running') ? <Loader2 size={13} className="co-spin" /> : <ChevronRight size={13} />}
        Next day
      </button>
    </span>
  );
}

export function NewProjectButton() {
  const busy = useCompany((s) => s.busy);
  const ready = useCompany((s) => !!s.state?.started);
  if (!ready) return null;
  return (
    <button type="button" className="ui-btn ui-btn-primary co-new-btn" onClick={() => useCompanyUi.getState().setOpen('new')} disabled={!!busy} title="A new project from Buildable">
      <Plus size={15} />
      Project
    </button>
  );
}
