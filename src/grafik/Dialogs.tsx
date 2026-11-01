/** The calendar's dialogs: read an Excel file (journal or quantities), start again, change a project. */
import { useRef, useState } from 'react';
import clsx from 'clsx';
import { AlertTriangle, Check, FileSpreadsheet, Loader2, Plus, Upload, X } from 'lucide-react';
import { ELEMENT_TYPES, typeName, type TypeId } from '@/data/realPlant';
import { cleanLine, type GrafikLine } from './model';
import { useGrafik, type JournalPreview, type Preview, type QueuePreview } from './useGrafik';
import { useGrafikUi } from './useGrafikUi';
import { useGrafikTime } from './time';
import { useAgent } from '@/agent/useAgent';
import { formatDate, formatN } from './words';

const close = () => useGrafikUi.getState().setDialog(null);

export function ImportDialog({ what }: { what: 'journal' | 'queue' }) {
  const busy = useGrafik((x) => x.busy);
  const error = useGrafik((x) => x.error);
  const [got, setGot] = useState<{ preview: Preview; data: string } | null>(null);
  const [pick, setPick] = useState<Record<string, string | null | false>>({});
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const read = async (f: File | undefined) => {
    if (!f) return;
    const r = await useGrafik.getState().read(what, f);
    if (!r) return;
    setGot(r);
    if (r.preview.kind === 'queue') setPick(Object.fromEntries(r.preview.projects.map((p) => [p.name, p.match])));
  };
  const save = async () => {
    if (!got) return;
    const sel = got.preview.kind === 'queue' ? Object.entries(pick).filter(([, v]) => v !== false).map(([name, into]) => ({ name, into: into || null })) : undefined;
    const ok = await useGrafik.getState().save(what, got.preview.file, got.data, sel);
    if (ok) {
      close();
      useGrafikUi.getState().setTab('calendar');
    }
  };
  return (
    <>
      <header className="gk-dlg-head">
        <span className="gk-kicker">{what === 'journal' ? "Today's state" : 'Projects in the queue'}</span>
        <h2>{what === 'journal' ? 'Upload journal' : 'Upload quantities file'}</h2>
        <p>
          {what === 'journal'
            ? 'The casting journal (.xlsx): the app reads what is left per project and mark, and the plan starts today.'
            : 'A file with one column per project and one row per type (e.g. 2025 chamosaskhmeli.xlsx).'}
        </p>
      </header>
      {!got ? (
        <label
          className={clsx('gk-drop', over && 'is-over')}
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            void read(e.dataTransfer.files[0]);
          }}
        >
          {busy ? <Loader2 size={22} className="gk-spin" /> : <Upload size={22} />}
          <b>{busy ? 'Reading…' : 'Choose or drop an Excel file here'}</b>
          <small>.xlsx</small>
          <input ref={input} type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={(e) => void read(e.target.files?.[0])} hidden />
        </label>
      ) : got.preview.kind === 'journal' ? (
        <JournalSummary p={got.preview} />
      ) : (
        <QueueSummary p={got.preview} pick={pick} setPick={setPick} />
      )}
      {error && <p className="gk-error">{error}</p>}
      <footer className="gk-dlg-foot">
        <button type="button" className="ui-btn" onClick={got ? () => setGot(null) : close}>
          {got ? 'Other file' : 'Cancel'}
        </button>
        {got && (
          <button type="button" className="ui-btn ui-btn-primary" onClick={() => void save()} disabled={!!busy}>
            <Check size={15} /> {got.preview.kind === 'journal' ? 'Use it' : 'Add'}
          </button>
        )}
      </footer>
    </>
  );
}

function JournalSummary({ p }: { p: JournalPreview }) {
  const s = useGrafik((x) => x.state);
  const replaces = s?.projects.filter((x) => x.source === 'journal').length ?? 0;
  return (
    <div className="gk-preview">
      <p className="gk-preview-line">
        <FileSpreadsheet size={16} />
        <span>
          <b>{p.file}</b>: {formatN(p.rows)} row{p.rows === 1 ? '' : 's'}, {formatN(p.made)} piece{p.made === 1 ? '' : 's'} cast. Last entry: {p.lastDate ? formatDate(p.lastDate, { weekday: true, year: true }) : '—'}.
        </span>
      </p>
      <h4>Current projects: what is left</h4>
      <ul className="gk-preview-list">
        {p.projects.map((x) => (
          <li key={x.id}>
            <b>{x.name}</b>
            <span>
              Left <b>{formatN(x.left)}</b> / {formatN(x.total)}
            </span>
            <small>{x.lastCast ? `Last cast ${formatDate(x.lastCast)}` : 'Not started'}</small>
          </li>
        ))}
      </ul>
      {p.finished.length > 0 && <p className="gk-muted">Finished: {p.finished.join(', ')}.</p>}
      {p.problems.length > 0 && (
        <div className="gk-problems">
          <AlertTriangle size={15} />
          <div>
            <b>Could not read these rows ({p.problems.length}):</b>
            <ul>
              {p.problems.slice(0, 8).map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          </div>
        </div>
      )}
      {replaces > 0 && <p className="gk-muted">The previous journal's projects will be replaced (due dates and the first plan stay).</p>}
    </div>
  );
}

function QueueSummary({ p, pick, setPick }: { p: QueuePreview; pick: Record<string, string | null | false>; setPick: (x: Record<string, string | null | false>) => void }) {
  const s = useGrafik((x) => x.state);
  return (
    <div className="gk-preview">
      <h4>Projects in the file</h4>
      <ul className="gk-preview-list is-pick">
        {p.projects.map((x) => {
          const v = pick[x.name];
          return (
            <li key={x.name} className={clsx(v === false && 'is-off')}>
              <label className="gk-checkline">
                <input type="checkbox" checked={v !== false} onChange={(e) => setPick({ ...pick, [x.name]: e.target.checked ? x.match : false })} />
                <b>{x.name}</b>
              </label>
              <span>{formatN(x.total)} piece{x.total === 1 ? '' : 's'}</span>
              <select value={v === false ? '' : (v ?? '')} disabled={v === false} onChange={(e) => setPick({ ...pick, [x.name]: e.target.value || null })} aria-label={`${x.name}: where`}>
                <option value="">New project</option>
                {s?.projects.map((q) => (
                  <option key={q.id} value={q.id}>
                    Add to: {q.name}
                  </option>
                ))}
              </select>
              {v && x.match === v && x.newTypes.length > 0 && <small>Adds: {x.newTypes.map(typeName).join(', ')} (not in the journal)</small>}
            </li>
          );
        })}
      </ul>
      <p className="gk-muted">“Add to” adds only the types the project does not have yet.</p>
      {p.problems.length > 0 && <p className="gk-error">{p.problems.join(' · ')}</p>}
    </div>
  );
}

export function StartDialog() {
  const busy = useGrafik((x) => x.busy);
  const [mode, setMode] = useState<'zero' | 'today'>('zero');
  const go = async () => {
    const ok = await useGrafik.getState().start(mode);
    if (!ok) return;
    // Nothing of the old calendar stays on screen: the chat, the day shown, the project picked.
    useAgent.getState().reset();
    useGrafikTime.getState().set({ k: 0, p: 0.5, playing: false });
    useGrafikUi.getState().setFocus(null);
    useGrafikUi.getState().setFactoryView('3d');
    useGrafikUi.getState().setSiteView('3d');
    if (mode === 'today') useGrafikUi.getState().setDialog({ kind: 'import', what: 'journal' });
    else {
      close();
      useGrafikUi.getState().setTab('map');
    }
  };
  return (
    <>
      <header className="gk-dlg-head">
        <span className="gk-kicker">Start over</span>
        <h2>How to start?</h2>
        <p>All projects and closed days will be deleted. Plant figures (pace, days off) stay.</p>
      </header>
      <div className="gk-pick" role="radiogroup">
        <button type="button" role="radio" aria-checked={mode === 'zero'} className={clsx('gk-pick-card', mode === 'zero' && 'is-on')} onClick={() => setMode('zero')}>
          <Plus size={18} />
          <span>
            <b>From scratch</b>
            <small>An empty plant. Projects come in one by one.</small>
          </span>
        </button>
        <button type="button" role="radio" aria-checked={mode === 'today'} className={clsx('gk-pick-card', mode === 'today' && 'is-on')} onClick={() => setMode('today')}>
          <Upload size={18} />
          <span>
            <b>From today</b>
            <small>Upload the journal: what each project has left. The plan starts today.</small>
          </span>
        </button>
      </div>
      <footer className="gk-dlg-foot">
        <button type="button" className="ui-btn" onClick={close}>
          Cancel
        </button>
        <button type="button" className="ui-btn ui-btn-primary" onClick={() => void go()} disabled={!!busy}>
          Start
        </button>
      </footer>
    </>
  );
}

export function EditDialog({ id }: { id: string }) {
  const p = useGrafik((x) => x.state?.projects.find((q) => q.id === id));
  const busy = useGrafik((x) => x.busy);
  const [name, setName] = useState(p?.name ?? '');
  const [lines, setLines] = useState<GrafikLine[]>(p?.lines ?? []);
  if (!p) return null;
  const many = lines.length > 60;
  const set = (k: number, patch: Partial<GrafikLine>) => setLines(lines.map((l, j) => (j === k ? { ...l, ...patch } : l)));
  const save = async () => {
    const clean = lines.map((l) => cleanLine(l)).filter((l): l is GrafikLine => !!l);
    const ok = await useGrafik.getState().add([{ type: 'grafik.project', data: { id: p.id, name: name.trim() || p.name, due: p.due, color: p.color, source: p.source, ...(p.ref ? { ref: p.ref } : {}), lines: clean } }]);
    if (ok) close();
  };
  return (
    <>
      <header className="gk-dlg-head">
        <span className="gk-kicker">Edit project</span>
        <h2>{p.name}</h2>
        <p>“Total”: how many in the project. “Left”: how many still to cast.</p>
      </header>
      <label className="gk-field">
        <span>Name</span>
        <input value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      {many ? (
        <p className="gk-muted">
          {formatN(lines.length)} mark{lines.length === 1 ? '' : 's'}: this project and its marks come from Buildable. Only the name changes here.
        </p>
      ) : (
        <div className="gk-rows is-edit" role="table">
          <div className="gk-rows-h" role="row">
            <span>Type</span>
            <span>Mark / size</span>
            <span>Total</span>
            <span>Left</span>
            <span />
          </div>
          {lines.map((l, k) => (
            <div key={k} className="gk-rows-r" role="row">
              <select value={l.type} onChange={(e) => set(k, { type: e.target.value as TypeId })} aria-label="Type">
                {ELEMENT_TYPES.filter((t) => t.inPlant).map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
              <input value={l.mark} onChange={(e) => set(k, { mark: e.target.value })} aria-label="Mark" />
              <input inputMode="numeric" value={l.total} onChange={(e) => set(k, { total: Number(e.target.value.replace(/\D/g, '')) || 0 })} aria-label="Total" />
              <input inputMode="numeric" value={l.left} onChange={(e) => set(k, { left: Number(e.target.value.replace(/\D/g, '')) || 0 })} aria-label="Left" />
              <button type="button" className="ui-icon-btn" onClick={() => setLines(lines.filter((_, j) => j !== k))} aria-label="Delete">
                <X size={14} />
              </button>
            </div>
          ))}
          <div className="gk-rows-add">
            <button type="button" onClick={() => setLines([...lines, { type: 'column', mark: '', total: 0, left: 0 }])}>
              <Plus size={12} /> Row
            </button>
          </div>
        </div>
      )}
      <footer className="gk-dlg-foot">
        <button type="button" className="ui-btn" onClick={close}>
          Cancel
        </button>
        <button type="button" className="ui-btn ui-btn-primary" onClick={() => void save()} disabled={!!busy}>
          <Check size={15} /> Save
        </button>
      </footer>
    </>
  );
}

export function Sheet({ children, wide }: { children: React.ReactNode; wide?: boolean }) {
  return (
    <div className="gk-dlg-layer" onMouseDown={(e) => e.target === e.currentTarget && !useGrafik.getState().busy && close()}>
      <div className={clsx('gk-dlg', wide && 'is-wide')} role="dialog" aria-modal="true">
        <button type="button" className="gk-dlg-x" onClick={close} aria-label="Close" title="Close (Esc)">
          <X size={16} />
        </button>
        {children}
      </div>
    </div>
  );
}
