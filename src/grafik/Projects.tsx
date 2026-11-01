/**
 * The projects in the calendar: where each comes from, what is left, the customer's date (changed
 * right here), the finish and the first plan. Reading the journal or the quantities file, and
 * starting again, are here too.
 */
import clsx from 'clsx';
import { Box, FileSpreadsheet, Pencil, Plus, Trash2, Upload } from 'lucide-react';
import { typeName } from '@/data/realPlant';
import { byType, leftOf, totalOf, type GrafikProject, type ProjectSource } from './model';
import { useGrafik } from './useGrafik';
import { useGrafikUi } from './useGrafikUi';
import { formatDate, formatN } from './words';
import { Dot, Empty, Moved, Status, usePlanOf } from './parts';

export const SOURCE: Record<ProjectSource, string> = { buildable: 'Buildable', journal: 'From journal', queue: 'From quantities file', manual: 'By hand' };

export default function ProjectsScreen() {
  const s = useGrafik((x) => x.state)!;
  const plan = usePlanOf(s)!;
  const ui = useGrafikUi.getState();
  return (
    <div className="gk-screen">
      <div className="gk-head">
        <div>
          <h2>Projects</h2>
          <p className="gk-sub">
            {s.started?.mode === 'today' ? 'From today' : 'From scratch'}, {s.started ? formatDate(s.started.date, { weekday: true }) : ''}.
            {s.journal ? ` Journal: ${s.journal.file}, last entry ${s.journal.lastDate ? formatDate(s.journal.lastDate) : '—'}.` : ''}
          </p>
        </div>
        <div className="gk-head-actions">
          <button type="button" className="ui-btn" onClick={() => ui.setDialog({ kind: 'import', what: 'journal' })}>
            <Upload size={15} /> Journal
          </button>
          <button type="button" className="ui-btn" onClick={() => ui.setDialog({ kind: 'import', what: 'queue' })}>
            <FileSpreadsheet size={15} /> Quantities
          </button>
          <button type="button" className="ui-btn ui-btn-primary" onClick={() => ui.setDialog({ kind: 'add' })}>
            <Plus size={15} /> Project
          </button>
        </div>
      </div>
      {!s.projects.length ? (
        <Empty title="No projects yet">Add a project, or upload the journal: it shows what each project has left.</Empty>
      ) : (
        <div className="gk-projects">
          {plan.order.map((id) => (
            <ProjectCard key={id} p={s.projects.find((x) => x.id === id)!} />
          ))}
        </div>
      )}
    </div>
  );
}

function ProjectCard({ p }: { p: GrafikProject }) {
  const s = useGrafik((x) => x.state)!;
  const plan = usePlanOf(s)!;
  const o = plan.projects[p.id]!;
  const ui = useGrafikUi.getState();
  const left = leftOf(p);
  const total = totalOf(p);
  // A date input gives '' while a date is half typed: save only whole dates (or the clear button).
  const setDue = (due: string | null) => due !== p.due && (due === null || /^\d{4}-\d{2}-\d{2}$/.test(due)) && void useGrafik.getState().add([{ type: 'grafik.due', data: { id: p.id, due } }]);
  const remove = () => {
    if (window.confirm(`${p.name}: remove from the calendar?`)) void useGrafik.getState().add([{ type: 'grafik.removed', data: { id: p.id } }], 'Deleting');
  };
  return (
    <article className="gk-card gk-project" style={{ ['--p' as string]: p.color }}>
      <header>
        <Dot color={p.color} size={14} />
        <h3>{p.name}</h3>
        <span className="gk-src">{SOURCE[p.source]}</span>
        <span className="gk-spacer" />
        {p.ref && (
          <button type="button" className="ui-icon-btn" onClick={() => (ui.setFocus(p.id), ui.setTab('site'))} title="View in 3D" aria-label="3D">
            <Box size={15} />
          </button>
        )}
        <button type="button" className="ui-icon-btn" onClick={() => ui.setDialog({ kind: 'edit', id: p.id })} title="Edit quantities" aria-label="Edit">
          <Pencil size={14} />
        </button>
        <button type="button" className="ui-icon-btn" onClick={remove} title="Delete" aria-label="Delete">
          <Trash2 size={14} />
        </button>
      </header>
      <div className="gk-project-body">
        <div className="gk-project-big">
          <small>Finishes</small>
          <b>{o.finish ? formatDate(o.finish, { weekday: true }) : '—'}</b>
          <span className="gk-project-tags">
            <Status p={p} plan={plan} small />
            <Moved p={p} plan={plan} />
          </span>
        </div>
        <label className="gk-field">
          <span>Due (client)</span>
          <span className="gk-date">
            <input type="date" defaultValue={p.due ?? ''} key={p.due ?? ''} onChange={(e) => setDue(e.target.value)} />
            {p.due && (
              <button type="button" onClick={() => setDue(null)} title="Clear due date" aria-label="Clear due date">
                ×
              </button>
            )}
          </span>
        </label>
        <div className="gk-project-left">
          <small>Left</small>
          <b>
            {formatN(left)} <span>/ {formatN(total)}</span>
          </b>
          <i className="gk-progress">
            <i style={{ width: `${total ? ((total - left) / total) * 100 : 0}%`, background: p.color }} />
          </i>
        </div>
      </div>
      <ul className="gk-types">
        {byType(p.lines)
          .filter((t) => t.total > 0)
          .map((t) => (
            <li key={t.type} className={clsx(!t.left && 'is-done')}>
              {typeName(t.type)} <b>{formatN(t.left)}</b>
              {t.left !== t.total && <small>/{formatN(t.total)}</small>}
            </li>
          ))}
      </ul>
    </article>
  );
}
