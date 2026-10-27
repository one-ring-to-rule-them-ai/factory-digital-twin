/**
 * The company in the top bar: today's date, the SIMULATED tag with "Next day" (the simulator runs
 * the world one day on), drafts waiting, and "+ Project".
 */
import { ChevronRight, FileClock, Loader2, Plus } from 'lucide-react';
import { useCompany } from './useCompany';
import { useCompanyUi } from './useCompanyUi';
import { dateOfDay, formatDate, worldDay } from './model';

export function CompanyControls() {
  const state = useCompany((s) => s.state);
  const status = useCompany((s) => s.status);
  const busy = useCompany((s) => s.busy);
  if (status === 'offline') return <span className="co-offline" title="The server is not reachable: nothing can be saved">Offline</span>;
  if (!state?.started) return null;
  const day = worldDay(state.now);
  const draft = state.drafts[state.drafts.length - 1];
  return (
    <div className="co-bar">
      <span className="co-today-chip" title={`Today in the company: day ${day} since it started on ${formatDate(state.started.startDate, { year: true })}`}>
        <b>{formatDate(dateOfDay(state.started.startDate, day))}</b>
        <small>Day {day}</small>
      </span>
      <span className="co-sim" title="The simulator plays the real world (no real reports yet)">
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
      {draft && (
        <button type="button" className="ui-btn co-draft-btn" onClick={() => useCompanyUi.getState().setOpen({ draft: draft.planId })} title="A draft plan waits for approval">
          <FileClock size={15} />
          {state.drafts.length === 1 ? 'Draft' : `${state.drafts.length} drafts`}
        </button>
      )}
      <button type="button" className="ui-btn ui-btn-primary co-new-btn" onClick={() => useCompanyUi.getState().setOpen('new')} disabled={!!busy} title="A new project from Buildable">
        <Plus size={15} />
        Project
      </button>
    </div>
  );
}
