/**
 * Pourline: the client's real plant and its sites, in Georgian. The map, the factory and a site
 * (3D, day by day) and the plan; ⚙ holds the projects and the plant's numbers. Claude sits on the right,
 * always open: it plans, and asks before it changes anything.
 */
import { lazy, Suspense, useEffect } from 'react';
import clsx from 'clsx';
import { Building2, CalendarDays, Factory, Loader2, Map as MapIcon, RotateCcw, Settings, Sparkles } from 'lucide-react';
import { useAgent } from '@/agent/useAgent';
import { useGrafik, pollGrafik } from './useGrafik';
import { useGrafikUi, type GrafikTab } from './useGrafikUi';
import CalendarScreen from './Calendar';
import GrafikMap from './GrafikMap';
import { TimeBar } from './TimeBar';
import { useFlows } from './useFlows';
import { useGrafikClock, useGrafikTime } from './time';
import TodayScreen from './Today';
import OrderScreen from './Order';
import ProjectsScreen from './Projects';
import PlantScreen from './Plant';
import AddProject from './AddProject';
import { EditDialog, ImportDialog, Sheet, StartDialog } from './Dialogs';
import './grafik.css';

const World3D = lazy(() => import('./World3D'));

const TABS: { id: GrafikTab; label: string; icon: typeof CalendarDays }[] = [
  { id: 'map', label: 'რუკა', icon: MapIcon },
  { id: 'factory', label: 'ქარხანა', icon: Factory },
  { id: 'site', label: 'ობიექტი', icon: Building2 },
  { id: 'calendar', label: 'გეგმა', icon: CalendarDays },
];

function Mark({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 26 26" aria-hidden className="ui-mark">
      <rect width="26" height="26" rx="3" fill="var(--orange)" />
      <path d="M4 9h18l-1 8H5z" fill="var(--ink)" />
      {[8.2, 13, 17.8].map((x) => (
        <circle key={x} cx={x} cy="13" r="1.9" fill="var(--orange)" />
      ))}
    </svg>
  );
}

export default function GrafikView() {
  const chat = useAgent((a) => a.open);
  useEffect(() => {
    useAgent.getState().setOpen(true);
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
  }, []);
  return (
    <div className={clsx('gk-layer', chat && 'has-chat')} lang="ka">
      <Top />
      <Body />
      <Dialog />
    </div>
  );
}

function Top() {
  const tab = useGrafikUi((u) => u.tab);
  const chat = useAgent((a) => a.open);
  const ui = useGrafikUi.getState();
  return (
    <header className="gk-top" data-occlude="top">
      <div className="ui-brand gk-brand">
        <Mark />
        <b>Pourline</b>
      </div>
      <nav className="gk-tabs gk-seg" aria-label="ეკრანები">
        {TABS.map((t) => (
          <button key={t.id} type="button" className={clsx(tab === t.id && 'is-on')} aria-current={tab === t.id ? 'page' : undefined} onClick={() => ui.setTab(t.id)}>
            <t.icon size={15} />
            {t.label}
          </button>
        ))}
      </nav>
      <span className="gk-spacer" />
      <button type="button" className="ui-btn" onClick={() => ui.setDialog({ kind: 'start' })} title="ყველა პროექტი და დღე წაიშლება">
        <RotateCcw size={15} /> თავიდან
      </button>
      <button type="button" className={clsx('ui-btn gk-icon', tab === 'plant' && 'is-on')} onClick={() => ui.setTab(tab === 'plant' ? 'map' : 'plant')} title="პროექტები და ქარხნის ციფრები" aria-label="პარამეტრები">
        <Settings size={16} />
      </button>
      {!chat && (
        <button type="button" className="ui-btn gk-icon" onClick={() => useAgent.getState().setOpen(true)} title="Claude" aria-label="Claude">
          <Sparkles size={16} />
        </button>
      )}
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
    <main className={clsx('gk-body', (tab === 'map' || tab === 'factory' || tab === 'site') && 'is-3d')} key={tab === 'map' || tab === 'site' ? 'factory' : tab}>
      {error && !dialog && (
        <p className="gk-error gk-error-top" role="alert">
          {error}{' '}
          <button type="button" className="gk-link" onClick={() => useGrafik.getState().clearError()}>
            კარგი
          </button>
        </p>
      )}
      {tab === 'map' || tab === 'factory' || tab === 'site' ? (
        <Places tab={tab} />
      ) : tab === 'plant' ? (
        <>
          <ProjectsScreen />
          <PlantScreen />
        </>
      ) : (
        <PlanScreens />
      )}
    </main>
  );
}

/** The map, the plant and the sites: one flow, one clock, the bar under them. */
function Places({ tab }: { tab: 'map' | 'factory' | 'site' }) {
  const flows = useFlows();
  useGrafikClock();
  useEffect(() => {
    if (flows) useGrafikTime.getState().set({ last: flows.last });
    if (import.meta.env.DEV) (globalThis as unknown as { __flows?: unknown }).__flows = flows;
  }, [flows]);
  if (!flows)
    return (
      <p className="gk-wait">
        <Loader2 size={18} className="gk-spin" /> იტვირთება…
      </p>
    );
  return (
    <div className="gk-world">
      <div className="gk-world-stage">
        {tab === 'map' ? (
          <GrafikMap flows={flows} />
        ) : (
          <Suspense
            fallback={
              <p className="gk-wait">
                <Loader2 size={18} className="gk-spin" /> 3D იტვირთება…
              </p>
            }
          >
            <World3D flows={flows} place={tab} />
          </Suspense>
        )}
      </div>
      <TimeBar flows={flows} />
    </div>
  );
}

/** The plan: the calendar, or today's list to tick by hand (what Claude also does from the chat). */
function PlanScreens() {
  const which = useGrafikUi((u) => u.plan);
  const setWhich = useGrafikUi((u) => u.setPlan);
  return (
    <>
      <div className="gk-seg gk-plan-switch" role="radiogroup" aria-label="გეგმა">
        {(
          [
            ['order', 'რიგი'],
            ['calendar', 'ჩამოსხმა'],
            ['today', 'დღეს'],
          ] as const
        ).map(([v, label]) => (
          <button key={v} type="button" role="radio" aria-checked={which === v} className={clsx(which === v && 'is-on')} onClick={() => setWhich(v)}>
            {label}
          </button>
        ))}
      </div>
      {which === 'order' ? <OrderScreen /> : which === 'calendar' ? <CalendarScreen /> : <TodayScreen />}
    </>
  );
}

export function Dialog() {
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
