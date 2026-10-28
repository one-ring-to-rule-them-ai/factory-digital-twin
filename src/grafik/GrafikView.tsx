/**
 * გეგმა-გრაფიკი: the real plant's calendar, in Georgian, over the rest of the app. Its own top
 * bar (Pourline, the four screens, today, + project) and the screens: the calendar, today's list,
 * the projects, the plant. Opened from the top bar's tab or with ?view=grafik.
 */
import { lazy, Suspense, useEffect } from 'react';
import clsx from 'clsx';
import { Box, CalendarDays, ClipboardCheck, Factory, Layers, Loader2, Map as MapIcon, Plus } from 'lucide-react';
import { useTwinStore } from '@/store/useTwinStore';
import { Mark } from '@/ui/primitives';
import { dayOf } from '@/plan/daily';
import { useGrafik, pollGrafik } from './useGrafik';
import { useGrafikUi, type GrafikTab } from './useGrafikUi';
import { formatKa } from './words';
import { usePlanOf } from './parts';
import CalendarScreen from './Calendar';
import TodayScreen from './Today';
import ProjectsScreen from './Projects';
import PlantScreen from './Plant';
import AddProject from './AddProject';
import { EditDialog, ImportDialog, Sheet, StartDialog } from './Dialogs';
import './grafik.css';

const World3D = lazy(() => import('./World3D'));

const TABS: { id: GrafikTab; label: string; icon: typeof CalendarDays }[] = [
  { id: 'calendar', label: 'კალენდარი', icon: CalendarDays },
  { id: 'today', label: 'დღეს', icon: ClipboardCheck },
  { id: '3d', label: '3D', icon: Box },
  { id: 'projects', label: 'პროექტები', icon: Layers },
  { id: 'plant', label: 'საწარმო', icon: Factory },
];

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
    };
    window.addEventListener('keydown', onKey);
    return () => {
      stop();
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);
  if (!open) return null;
  return (
    <div className="gk-layer" lang="ka">
      <Top />
      <Body />
      <Dialog />
    </div>
  );
}

function Top() {
  const tab = useGrafikUi((u) => u.tab);
  const s = useGrafik((x) => x.state);
  const plan = usePlanOf(s);
  const todayCount = s && plan ? dayOf(plan, s.plant, s.today).casts.length : 0;
  const ui = useGrafikUi.getState();
  return (
    <header className="gk-top" data-occlude="top">
      <div className="ui-brand gk-brand">
        <Mark />
        <b>Pourline</b>
        <span className="gk-brand-sub">გეგმა-გრაფიკი</span>
      </div>
      <nav className="gk-tabs" aria-label="ეკრანები">
        {TABS.map((t) => (
          <button key={t.id} type="button" className={clsx(tab === t.id && 'is-on')} aria-current={tab === t.id ? 'page' : undefined} onClick={() => ui.setTab(t.id)}>
            <t.icon size={15} />
            {t.label}
            {t.id === 'today' && todayCount > 0 && <em>{todayCount}</em>}
            {t.id === 'projects' && s && s.projects.length > 0 && <em className="is-quiet">{s.projects.length}</em>}
          </button>
        ))}
      </nav>
      <span className="gk-spacer" />
      {s && (
        <button type="button" className="gk-today-pill" onClick={() => ui.setTab('today')} title="დღე, რომელსაც ვგეგმავთ (საღამოს იხურება)">
          <small>დღეს</small>
          <b>{formatKa(s.today, { weekday: true })}</b>
        </button>
      )}
      <button type="button" className="ui-btn ui-btn-primary gk-add" onClick={() => ui.setDialog({ kind: 'add' })}>
        <Plus size={15} /> პროექტი
      </button>
      <button
        type="button"
        className="ui-btn gk-back"
        onClick={() => {
          ui.setOpen(false);
          useTwinStore.getState().setMapOpen(true);
        }}
        title="სანიმუშო ქარხანა: რუკა და 3D (ინგლისურად, სიმულაცია)"
      >
        <MapIcon size={15} /> 3D და რუკა
      </button>
    </header>
  );
}

function Body() {
  const tab = useGrafikUi((u) => u.tab);
  const s = useGrafik((x) => x.state);
  const status = useGrafik((x) => x.status);
  const error = useGrafik((x) => x.error);
  const dialog = useGrafikUi((u) => u.dialog);
  if (!s)
    return (
      <main className="gk-body">
        <p className="gk-wait">{status === 'offline' ? 'სერვერთან კავშირი არ არის. ცოტა ხანში ისევ ვცდი…' : <><Loader2 size={18} className="gk-spin" /> იტვირთება…</>}</p>
      </main>
    );
  return (
    <main className={clsx('gk-body', tab === '3d' && 'is-3d')} key={tab}>
      {error && !dialog && (
        <p className="gk-error gk-error-top" role="alert">
          {error}{' '}
          <button type="button" className="gk-link" onClick={() => useGrafik.getState().clearError()}>
            კარგი
          </button>
        </p>
      )}
      {tab === 'calendar' ? (
        <CalendarScreen />
      ) : tab === 'today' ? (
        <TodayScreen />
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
    </main>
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
