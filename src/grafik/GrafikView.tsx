/**
 * The real plant's work, in Georgian, over the rest of the app. Two places to work: the factory
 * (today's list, all the projects on the calendar, one project) and the site (today's list, the
 * assembly plan). One day on screen for all of them, picked on a calendar. The plant's settings
 * and the replay are in the menu. Opened from the top bar's tab or with ?view=grafik.
 */
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import clsx from 'clsx';
import { Factory, HardHat, History, Layers, Loader2, Map as MapIcon, Menu, PlayCircle, Plus, Sparkles, Undo2, X } from 'lucide-react';
import { useTwinStore } from '@/store/useTwinStore';
import { Mark } from '@/ui/primitives';
import { useAgent } from '@/agent/useAgent';
import { shifts } from '@/plan/daily';
import { grafikPlan, withDraft, type GrafikProject, type GrafikState } from './model';
import { siteToday, type Side } from './elements';
import { useGrafik, pollGrafik } from './useGrafik';
import { useGrafikUi, type GrafikTab } from './useGrafikUi';
import { formatKa } from './words';
import { Empty, usePlanOf } from './parts';
import CalendarScreen, { Finish } from './Calendar';
import DatePicker, { type DateInfo } from './DatePicker';
import Work, { who } from './Work';
import ProjectsScreen from './Projects';
import PlantScreen from './Plant';
import AddProject from './AddProject';
import { EditDialog, ImportDialog, Sheet, StartDialog } from './Dialogs';
import './grafik.css';
import './workspace.css';

const World3D = lazy(() => import('./World3D'));

const TABS: Record<Side, { id: GrafikTab; label: string }[]> = {
  factory: [
    { id: 'today', label: 'დღეს' },
    { id: 'all', label: 'ყველა პროექტი' },
    { id: 'project', label: 'ერთი პროექტი' },
  ],
  site: [
    { id: 'today', label: 'დღეს' },
    { id: 'project', label: 'მონტაჟის გეგმა' },
  ],
};
const isWork = (t: GrafikTab) => t === 'today' || t === 'all' || t === 'project';

export default function GrafikView() {
  const open = useGrafikUi((u) => u.open);
  useEffect(() => {
    if (!open) return;
    // The 3D scene stops drawing while the calendar covers it.
    useTwinStore.getState().setMapOpen(true);
    const stop = pollGrafik();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || useGrafik.getState().busy) return;
      const ui = useGrafikUi.getState();
      if (ui.dialog) ui.setDialog(null);
      else if (ui.selected.size) ui.clear();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      stop();
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);
  if (!open) return null;
  return (
    <div className="gk-layer gw" lang="ka">
      <Top />
      <Notices />
      <Body />
      <Dialog />
      <Toast />
    </div>
  );
}

/** The project on screen: the one picked, else the first with a 3D model. */
function useCurrentProject(s: GrafikState | null): GrafikProject | undefined {
  const project = useGrafikUi((u) => u.project);
  const side = useGrafikUi((u) => u.side);
  const setProject = useGrafikUi((u) => u.setProject);
  const list = s ? (side === 'site' ? s.projects.filter((p) => p.ref) : s.projects) : [];
  const current = list.find((p) => p.id === project) ?? list.find((p) => p.ref) ?? list[0];
  useEffect(() => {
    if (current && current.id !== project) setProject(current.id);
  }, [current?.id, project]);
  return current;
}

function dateInfo(s: GrafikState, side: Side, project: string | null): DateInfo {
  const marks: DateInfo['marks'] = new Map();
  if (side === 'factory') for (const d of s.days) marks.set(d.date, d.items.some((x) => x.done < x.planned) ? 'missed' : 'done');
  else if (project) for (const d of s.siteDays[project] ?? []) marks.set(d.date, d.items.some((x) => x.done < x.planned) ? 'missed' : 'done');
  return { today: side === 'site' && project ? siteToday(s, project) : s.today, marks };
}

function Top() {
  const ui = useGrafikUi();
  const s = useGrafik((x) => x.state);
  const canUndo = useGrafik((x) => x.undoStack.length > 0);
  const current = useCurrentProject(s);
  const [menu, setMenu] = useState(false);
  const info = useMemo(() => (s ? dateInfo(s, ui.side, current?.id ?? null) : null), [s, ui.side, current?.id]);
  const projects = s ? (ui.side === 'site' ? s.projects.filter((p) => p.ref) : s.projects) : [];
  const showPicker = ui.tab === 'project' || ui.tab === 'today';
  return (
    <header className="gw-top" data-occlude="top">
      <div className="ui-brand gk-brand">
        <Mark />
        <b>Pourline</b>
      </div>
      <div className="gw-side-switch" role="group" aria-label="სად ვმუშაობთ">
        <button type="button" className={clsx(ui.side === 'factory' && isWork(ui.tab) && 'is-on')} aria-pressed={ui.side === 'factory'} onClick={() => ui.go('factory', isWork(ui.tab) ? ui.tab : 'today')}>
          <Factory size={15} /> საწარმო
        </button>
        <button type="button" className={clsx(ui.side === 'site' && isWork(ui.tab) && 'is-on')} aria-pressed={ui.side === 'site'} onClick={() => ui.go('site', isWork(ui.tab) && ui.tab !== 'all' ? ui.tab : 'today')}>
          <HardHat size={15} /> ობიექტი
        </button>
      </div>
      <nav className="gk-tabs gw-tabs" aria-label="ეკრანები">
        {TABS[ui.side].map((t) => (
          <button key={t.id} type="button" className={clsx(ui.tab === t.id && 'is-on')} aria-current={ui.tab === t.id ? 'page' : undefined} onClick={() => ui.setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </nav>
      {showPicker && projects.length > 1 && (
        <label className="gw-project">
          <span className="gw-vh">პროექტი</span>
          <i style={{ background: current?.color }} />
          <select value={current?.id ?? ''} onChange={(e) => ui.setProject(e.target.value)}>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <span className="gk-spacer" />
      {s && info && isWork(ui.tab) && <DatePicker s={s} info={info} date={ui.date ?? info.today} onChange={ui.setDate} />}
      {canUndo && (
        <button type="button" className="ui-icon-btn gw-undo" onClick={() => void useGrafik.getState().undo()} title="ბოლო ცვლილების დაბრუნება" aria-label="ბოლო ცვლილების დაბრუნება">
          <Undo2 size={16} />
        </button>
      )}
      <button type="button" className="ui-btn ui-btn-primary gk-add" onClick={() => ui.setDialog({ kind: 'add' })}>
        <Plus size={15} /> პროექტი
      </button>
      <div className="gw-menu">
        <button type="button" className={clsx('ui-icon-btn', menu && 'is-on')} onClick={() => setMenu(!menu)} aria-expanded={menu} aria-label="მეტი">
          {menu ? <X size={16} /> : <Menu size={16} />}
        </button>
        {menu && (
          <div className="gw-menu-list" onClick={() => setMenu(false)}>
            <button type="button" onClick={() => ui.setTab('projects')}>
              <Layers size={15} /> პროექტები და ჟურნალი
            </button>
            <button type="button" onClick={() => ui.setTab('plant')}>
              <Factory size={15} /> საწარმოს პარამეტრები
            </button>
            <button type="button" onClick={() => ui.setTab('3d')}>
              <PlayCircle size={15} /> პროცესის დაკვრა 3D-ში
            </button>
            <button
              type="button"
              onClick={() => {
                ui.setOpen(false);
                useTwinStore.getState().setMapOpen(true);
              }}
            >
              <MapIcon size={15} /> სანიმუშო ქარხანა და რუკა
            </button>
          </div>
        )}
      </div>
    </header>
  );
}

/** A past or a coming day on screen, and a plan change waiting: always in plain sight. */
function Notices() {
  const ui = useGrafikUi();
  const s = useGrafik((x) => x.state);
  const busy = useGrafik((x) => x.busy);
  const project = ui.project;
  if (!s || !isWork(ui.tab)) return null;
  const now = ui.side === 'site' && project ? siteToday(s, project) : s.today;
  const date = ui.date ?? now;
  return (
    <>
      {s.draft && <DraftBar s={s} busy={!!busy} />}
      {date < now && (
        <div className="gw-notice is-past" role="status">
          <History size={16} />
          <span>ეს წარსული დღეა: {formatKa(date, { weekday: true, long: true })}. ცვლილება ამ დღეს გაასწორებს და ჩაიწერება, ვინ შეცვალა.</span>
          <button type="button" className="ui-btn" onClick={() => ui.setDate(null)}>
            დღევანდელზე დაბრუნება
          </button>
        </div>
      )}
      {date > now && (
        <div className="gw-notice is-future" role="status">
          <History size={16} />
          <span>ეს გეგმაა: {formatKa(date, { weekday: true, long: true })}. სტატუსი იცვლება მხოლოდ დღევანდელ დღემდე.</span>
          <button type="button" className="ui-btn" onClick={() => ui.setDate(null)}>
            დღევანდელზე დაბრუნება
          </button>
        </div>
      )}
    </>
  );
}

function DraftBar({ s, busy }: { s: GrafikState; busy: boolean }) {
  const side = useGrafikUi((u) => u.side);
  const moved = useMemo(() => shifts(grafikPlan(s), grafikPlan(withDraft(s))).filter((x) => x.days), [s]);
  const name = (id: string) => withDraft(s).projects.find((p) => p.id === id)?.name ?? id;
  const draft = s.draft!;
  return (
    <div className="gw-notice is-draft" role="status">
      {draft.by === 'claude' ? <Sparkles size={16} /> : <History size={16} />}
      <span className="gw-draft-text">
        <b>{draft.by === 'claude' ? 'Claude გთავაზობთ მონახაზს' : 'მონახაზი'}: ჯერ არაფერი შეცვლილა</b>
        <small>{draft.notes.join(' · ')}</small>
        {draft.why && <small>{draft.why}</small>}
        <small>{moved.length ? moved.map((m) => `${name(m.id)}: ${m.before ? formatKa(m.before) : '—'} → ${m.after ? formatKa(m.after) : '—'}`).join(' · ') : 'დასრულების თარიღი საწარმოში არ იცვლება.'}</small>
      </span>
      <span className="gw-actions">
        <button type="button" className="ui-btn ui-btn-primary" disabled={busy} onClick={() => void useGrafik.getState().decide(side, true)}>
          ამ გეგმის გამოყენება
        </button>
        <button type="button" className="ui-btn" disabled={busy} onClick={() => void useGrafik.getState().decide(side, false)}>
          გაუქმება
        </button>
      </span>
    </div>
  );
}

function Toast() {
  const toast = useGrafik((x) => x.toast);
  const canUndo = useGrafik((x) => x.undoStack.length > 0);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => useGrafik.getState().dismiss(), toast.canUndo ? 14000 : 6000);
    return () => clearTimeout(t);
  }, [toast?.seq]);
  if (!toast) return null;
  return (
    <div className="gw-toast" role="status">
      <span>{toast.text}</span>
      {toast.canUndo && canUndo && (
        <button type="button" onClick={() => void useGrafik.getState().undo()}>
          <Undo2 size={14} /> დაბრუნება
        </button>
      )}
      <button type="button" className="is-x" onClick={() => useGrafik.getState().dismiss()} aria-label="დახურვა">
        <X size={14} />
      </button>
    </div>
  );
}

function Body() {
  const tab = useGrafikUi((u) => u.tab);
  const side = useGrafikUi((u) => u.side);
  const s = useGrafik((x) => x.state);
  const status = useGrafik((x) => x.status);
  const error = useGrafik((x) => x.error);
  const dialog = useGrafikUi((u) => u.dialog);
  const current = useCurrentProject(s);
  if (!s)
    return (
      <main className="gk-body">
        <p className="gk-wait">{status === 'offline' ? 'სერვერთან კავშირი არ არის. ცოტა ხანში ისევ ვცდი…' : <><Loader2 size={18} className="gk-spin" /> იტვირთება…</>}</p>
      </main>
    );
  const work = isWork(tab);
  return (
    <main className={clsx('gk-body', tab === '3d' && 'is-3d', work && 'gw-body')} key={tab === 'project' || tab === 'today' ? `${side}-${tab}` : tab}>
      {error && !dialog && (
        <p className="gk-error gk-error-top" role="alert">
          {error}{' '}
          <button type="button" className="gk-link" onClick={() => useGrafik.getState().clearError()}>
            კარგი
          </button>
        </p>
      )}
      {work && !s.projects.length ? (
        <FirstProject />
      ) : tab === 'all' ? (
        <>
          <CalendarScreen />
          <Work p={current} />
          <FinishBelow s={s} />
        </>
      ) : tab === 'today' || tab === 'project' ? (
        <Work p={current} />
      ) : tab === '3d' ? (
        <Suspense
          fallback={
            <p className="gk-wait">
              <Loader2 size={18} className="gk-spin" /> 3D იტვირთება…
            </p>
          }
        >
          <World3D />
        </Suspense>
      ) : tab === 'projects' ? (
        <ProjectsScreen />
      ) : (
        <PlantScreen />
      )}
      {isPhone() && <AskClaude />}
    </main>
  );
}

const isPhone = () => window.matchMedia('(max-width: 760px)').matches;

/** Phones have no room for the Claude box: a button opens the chat. */
function AskClaude() {
  return (
    <button type="button" className="gw-fab" onClick={() => useAgent.getState().setOpen(true)}>
      <Sparkles size={16} /> Claude
    </button>
  );
}

function FirstProject() {
  const ui = useGrafikUi.getState();
  return (
    <Empty
      title="საწარმო ჯერ ცარიელია"
      actions={
        <>
          <button type="button" className="ui-btn ui-btn-primary gk-big-btn" onClick={() => ui.setDialog({ kind: 'add' })}>
            <Plus size={16} /> პროექტის დამატება
          </button>
          <button type="button" className="ui-btn gk-big-btn" onClick={() => ui.setDialog({ kind: 'import', what: 'journal' })}>
            ჟურნალის ატვირთვა
          </button>
        </>
      }
    >
      დაამატეთ პირველი პროექტი Buildable-დან ან რაოდენობებით, ან ატვირთეთ ჟურნალი (ჩასხმები.xlsx). მერე გეგმა თავისით აეწყობა.
    </Empty>
  );
}

function FinishBelow({ s }: { s: GrafikState }) {
  const shown = useMemo(() => withDraft(s), [s]);
  const plan = usePlanOf(shown)!;
  return (
    <div className="gw-finish-below">
      <Finish s={shown} plan={plan} />
    </div>
  );
}

function Dialog() {
  const d = useGrafikUi((u) => u.dialog);
  const s = useGrafik((x) => x.state);
  useEffect(() => {
    if (d) useGrafik.getState().clearError();
  }, [d]);
  if (!d || !s) return null;
  return (
    <Sheet wide={d.kind === 'add' || d.kind === 'edit'}>
      {d.kind === 'add' ? <AddProject /> : d.kind === 'import' ? <ImportDialog what={d.what} /> : d.kind === 'start' ? <StartDialog /> : <EditDialog id={d.id} />}
    </Sheet>
  );
}

export { who };
