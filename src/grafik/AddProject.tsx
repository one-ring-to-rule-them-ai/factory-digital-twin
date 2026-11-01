/**
 * A project comes in: from Buildable (every piece, with its concrete) or by quantities ("Column
 * 60x60: 24"), with the customer's date. "What if we take it" plans it with everything else at
 * once: its finish as the biggest number, each other project before -> after, one bar per project,
 * and why. Accept puts it in; Not now drops it.
 */
import { useEffect, useMemo, useState } from 'react';
import clsx from 'clsx';
import { ArrowLeft, ArrowRight, Building2, Check, Loader2, Plus, X } from 'lucide-react';
import { ELEMENT_TYPES, isGuessed, typeName, type TypeId } from '@/data/realPlant';
import { addDays, daysBetween, shifts, whyFinish, type DailyPlan } from '@/plan/daily';
import { grafikPlan, nextColor, projectId, totalOf, type GrafikState, type ProjectInput } from './model';
import { useGrafik, type BuildableSummary } from './useGrafik';
import { useGrafikUi } from './useGrafikUi';
import { formatDate, formatN, lateWords, moveWords } from './words';
import { Dot } from './parts';

interface Row {
  type: TypeId;
  mark: string;
  n: string;
}

export default function AddProject() {
  const s = useGrafik((x) => x.state)!;
  const busy = useGrafik((x) => x.busy);
  const error = useGrafik((x) => x.error);
  const [source, setSource] = useState<'buildable' | 'manual'>('buildable');
  const [list, setList] = useState<BuildableSummary[] | null>(null);
  const [pick, setPick] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [rows, setRows] = useState<Row[]>([{ type: 'column', mark: '', n: '' }]);
  const [due, setDue] = useState('');
  const [cand, setCand] = useState<ProjectInput | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let live = true;
    void useGrafik
      .getState()
      .buildable()
      .then((l) => {
        if (!live) return;
        setList(l);
        const first = l.find((p) => !p.inPlan);
        setPick(first?.id ?? null);
        if (!first) setSource('manual');
      })
      .catch(() => live && setList([]));
    return () => {
      live = false;
    };
  }, []);

  const manual = useMemo<ProjectInput | null>(() => {
    const lines = rows.map((r) => ({ type: r.type, mark: r.mark.trim(), n: Math.round(Number(r.n)) })).filter((r) => r.n > 0).map((r) => ({ type: r.type, mark: r.mark, total: r.n, left: r.n }));
    if (!name.trim() || !lines.length) return null;
    return { id: projectId(name.trim(), s.projects.map((p) => p.id)), name: name.trim(), due: due || null, color: nextColor(s.projects), source: 'manual', lines };
  }, [rows, name, due, s.projects]);
  const ready = source === 'manual' ? !!manual : !!pick;

  const whatIf = async () => {
    if (source === 'manual') return setCand(manual);
    if (!pick) return;
    setLoading(true);
    const p = await useGrafik.getState().buildableProject(pick, due || null);
    setLoading(false);
    if (p) setCand({ ...p, due: due || null });
  };

  if (cand) return <WhatIf s={s} cand={cand} onBack={() => setCand(null)} />;

  return (
    <>
      <header className="gk-dlg-head">
        <span className="gk-kicker">New project</span>
        <h2>Which project is coming in?</h2>
        <p>From Buildable (every piece, with concrete and 3D) or by hand, by quantities. Then you see what taking it changes.</p>
      </header>
      <div className="gk-seg is-wide" role="tablist">
        <button type="button" role="tab" aria-selected={source === 'buildable'} className={clsx(source === 'buildable' && 'is-on')} onClick={() => setSource('buildable')}>
          From Buildable
        </button>
        <button type="button" role="tab" aria-selected={source === 'manual'} className={clsx(source === 'manual' && 'is-on')} onClick={() => setSource('manual')}>
          By quantities
        </button>
      </div>
      {source === 'buildable' ? (
        !list ? (
          <p className="gk-wait">
            <Loader2 size={16} className="gk-spin" /> Reading Buildable…
          </p>
        ) : (
          <div className="gk-pick" role="radiogroup" aria-label="Project">
            {list.map((p) => (
              <button key={p.id} type="button" role="radio" aria-checked={pick === p.id} disabled={p.inPlan} className={clsx('gk-pick-card', pick === p.id && 'is-on')} onClick={() => setPick(p.id)}>
                <Building2 size={18} />
                <span>
                  <b>{p.name}</b>
                  <small>
                    {p.fullName} · {formatN(p.pieces)} piece{p.pieces === 1 ? '' : 's'} · {formatN(p.m3)} m³
                  </small>
                  <small className="gk-pick-types">{p.byType.map((t) => `${typeName(t.type)} ${formatN(t.n)}`).join(' · ')}</small>
                  {p.inPlan && <em>Already in the plan</em>}
                </span>
                {pick === p.id && <Check size={16} className="gk-tick" />}
              </button>
            ))}
          </div>
        )
      ) : (
        <div className="gk-manual">
          <label className="gk-field">
            <span>Name</span>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. KMC" autoFocus />
          </label>
          <div className="gk-rows" role="table" aria-label="Quantities">
            <div className="gk-rows-h" role="row">
              <span>Type</span>
              <span>Size or mark</span>
              <span>Quantity</span>
              <span />
            </div>
            {rows.map((r, k) => (
              <div key={k} className="gk-rows-r" role="row">
                <select value={r.type} onChange={(e) => setRows(rows.map((x, j) => (j === k ? { ...x, type: e.target.value as TypeId } : x)))} aria-label="Type">
                  {ELEMENT_TYPES.filter((t) => t.inPlant).map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
                <input value={r.mark} onChange={(e) => setRows(rows.map((x, j) => (j === k ? { ...x, mark: e.target.value } : x)))} placeholder="60x60" aria-label="Size or mark" />
                <input inputMode="numeric" value={r.n} onChange={(e) => setRows(rows.map((x, j) => (j === k ? { ...x, n: e.target.value.replace(/[^\d]/g, '') } : x)))} placeholder="0" aria-label="Quantity" />
                <button type="button" className="ui-icon-btn" onClick={() => setRows(rows.length > 1 ? rows.filter((_, j) => j !== k) : rows)} aria-label="Delete row">
                  <X size={14} />
                </button>
              </div>
            ))}
            <div className="gk-rows-add">
              {ELEMENT_TYPES.filter((t) => t.inPlant).map((t) => (
                <button key={t.id} type="button" onClick={() => setRows([...rows.filter((x) => x.n || x.mark), { type: t.id, mark: '', n: '' }])}>
                  <Plus size={12} /> {t.name}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
      <label className="gk-field gk-due">
        <span>Client due</span>
        <input type="date" value={due} min={s.today} onChange={(e) => setDue(e.target.value)} />
        <small>If unknown, leave empty: a project with no due date goes last.</small>
      </label>
      {error && <p className="gk-error">{error}</p>}
      <footer className="gk-dlg-foot">
        <button type="button" className="ui-btn" onClick={() => useGrafikUi.getState().setDialog(null)}>
          Cancel
        </button>
        <button type="button" className="ui-btn ui-btn-primary" disabled={!ready || loading || !!busy} onClick={() => void whatIf()}>
          {loading ? <Loader2 size={15} className="gk-spin" /> : null} What if we take it? <ArrowRight size={15} />
        </button>
      </footer>
    </>
  );
}

function WhatIf({ s, cand, onBack }: { s: GrafikState; cand: ProjectInput; onBack: () => void }) {
  const busy = useGrafik((x) => x.busy);
  // Once accepted, the project is in the state: plan it once, not twice.
  const inState = s.projects.some((p) => p.id === cand.id);
  const before = useMemo(() => grafikPlan(inState ? { ...s, projects: s.projects.filter((p) => p.id !== cand.id) } : s), [s, inState, cand.id]);
  const after = useMemo(() => (inState ? grafikPlan(s) : grafikPlan(s, { with: [cand] })), [s, cand, inState]);
  const o = after.projects[cand.id]!;
  const moves = shifts(before, after).filter((x) => x.id !== cand.id);
  const late = o.late;
  const w = whyFinish(after, s.plant, cand.id);
  const ahead = w?.after.map((x) => s.projects.find((p) => p.id === x)?.name ?? x) ?? [];
  const accept = async () => {
    const ok = await useGrafik.getState().add([{ type: 'grafik.project', data: cand }], 'Saving');
    if (ok) {
      // The new project's plan comes first: how its site goes up, where it stands at the plant.
      const ui = useGrafikUi.getState();
      ui.setDialog(null);
      ui.setFocus(cand.id);
      ui.setPlan('order');
      ui.setTab('calendar');
    }
  };
  return (
    <>
      <header className="gk-dlg-head">
        <span className="gk-kicker">What if we take it?</span>
        <h2>
          {cand.name} <small>· {formatN(totalOf(cand))} piece{totalOf(cand) === 1 ? '' : 's'}</small>
        </h2>
      </header>
      <div className="gk-answer" style={{ ['--p' as string]: cand.color }}>
        <span>Finishes</span>
        <b>{o.finish ? formatDate(o.finish, { weekday: true, year: true }) : "Can't finish"}</b>
        {o.finish && cand.due ? (
          <em className={clsx(late ? 'is-bad' : 'is-ok')}>
            {late ? `⚠ ${lateWords(late)}` : '✓ On time'} (Due {formatDate(cand.due, { year: true })})
          </em>
        ) : o.finish ? (
          <em>No due date</em>
        ) : null}
        <p className="gk-why">
          {o.stuck.length
            ? `${o.stuck.map(typeName).join(', ')}: no daily pace set in Plant.`
            : w
              ? `Decided by ${typeName(w.type)}: ${formatN(w.n)} piece${w.n === 1 ? '' : 's'}, ${w.perDay} a day${isGuessed(w.type, w.perDay) ? ' (this pace is our guess: confirm it in Plant)' : ''}${w.waitsUntil ? `. Mold held by ${ahead.join(', ')} until ${formatDate(w.waitsUntil, { year: true })}` : ''}.`
              : ''}
        </p>
      </div>
      {moves.length > 0 && (
        <div className="gk-moves">
          <h4>Other projects</h4>
          {moves.map((m) => {
            const p = s.projects.find((x) => x.id === m.id)!;
            return (
              <div key={m.id} className={clsx('gk-move', (m.days ?? 0) > 0 && 'is-later')}>
                <Dot color={p.color} />
                <b>{p.name}</b>
                <span>
                  {m.before ? formatDate(m.before) : '—'} → {m.after ? formatDate(m.after) : '—'}
                </span>
                <em>{m.days ? moveWords(m.days) : 'No change'}</em>
              </div>
            );
          })}
        </div>
      )}
      <Bars s={s} cand={cand} before={before} after={after} />
      <footer className="gk-dlg-foot">
        <button type="button" className="ui-btn" onClick={onBack}>
          <ArrowLeft size={15} /> Back
        </button>
        <span className="gk-spacer" />
        <button type="button" className="ui-btn" onClick={() => useGrafikUi.getState().setDialog(null)}>
          Not now
        </button>
        <button type="button" className="ui-btn ui-btn-primary" onClick={() => void accept()} disabled={!!busy}>
          <Check size={15} /> Take it
        </button>
      </footer>
    </>
  );
}

/** One bar per project from today: dashed = now, solid = if we take it; the customer's date marked. */
function Bars({ s, cand, before, after }: { s: GrafikState; cand: ProjectInput; before: DailyPlan; after: DailyPlan }) {
  const ids = after.order;
  const ends = ids.flatMap((id) => [before.projects[id]?.finish, after.projects[id]?.finish, s.projects.find((p) => p.id === id)?.due ?? (id === cand.id ? cand.due : null)]).filter((x): x is string => !!x);
  const end = ends.sort().at(-1) ?? addDays(s.today, 30);
  const span = Math.max(14, daysBetween(s.today, end) + 3);
  const x = (iso: string) => `${(Math.max(0, daysBetween(s.today, iso)) / span) * 100}%`;
  const project = (id: string) => (id === cand.id ? { name: cand.name, color: cand.color, due: cand.due } : s.projects.find((p) => p.id === id)!);
  // Month starts, at least 1/9 of the width apart.
  const months: string[] = [];
  for (let d = s.today; d <= addDays(s.today, span); d = addDays(d, 1))
    if ((d.endsWith('-01') || d === s.today) && (!months.length || daysBetween(months.at(-1)!, d) >= span / 9)) months.push(d);
  return (
    <div className="gk-bars" aria-label="Plan by week">
      <div className="gk-bars-axis">
        {months.map((m) => (
          <span key={m} style={{ left: x(m) }}>
            {formatDate(m)}
          </span>
        ))}
      </div>
      {ids.map((id) => {
        const p = project(id);
        const b = before.projects[id];
        const a = after.projects[id];
        return (
          <div key={id} className="gk-bars-row">
            <span className="gk-bars-name">
              <Dot color={p.color} size={10} /> {p.name}
            </span>
            <span className="gk-bars-track">
              {b?.finish && <i className="gk-bar is-now" style={{ left: x(b.start ?? s.today), width: `calc(${x(b.finish)} - ${x(b.start ?? s.today)} + 4px)` }} title={`Now: ${formatDate(b.finish)}`} />}
              {a?.finish && <i className="gk-bar is-with" style={{ left: x(a.start ?? s.today), width: `calc(${x(a.finish)} - ${x(a.start ?? s.today)} + 4px)`, background: p.color }} title={`If taken: ${formatDate(a.finish)}`} />}
              {p.due && <i className="gk-flag" style={{ left: x(p.due) }} title={`Due: ${formatDate(p.due)}`} />}
            </span>
          </div>
        );
      })}
      <p className="gk-bars-key">
        <i className="gk-bar is-now" /> Now <i className="gk-bar is-with" /> If taken <i className="gk-flag" /> Client due
      </p>
    </div>
  );
}
