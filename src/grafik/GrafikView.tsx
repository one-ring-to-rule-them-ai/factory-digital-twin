/**
 * Pourline: the client's real plant and its sites. The map, the factory and a site, each place with
 * its own views and plans; ⚙ holds the projects and the plant's numbers. Claude sits on the right,
 * always open: it plans, and asks before it changes anything.
 */
import { lazy, Suspense, useEffect } from 'react';
import clsx from 'clsx';
import { Building2, CalendarDays, Factory, Loader2, Map as MapIcon, RotateCcw, Settings, Sparkles } from 'lucide-react';
import { useAgent } from '@/agent/useAgent';
import { useGrafik, pollGrafik } from './useGrafik';
import { followUrl, useGrafikUi, type FactoryView, type GrafikTab, type SiteView } from './useGrafikUi';
import CalendarScreen from './Calendar';
import GrafikMap from './GrafikMap';
import { TimeBar } from './TimeBar';
import { useFlows } from './useFlows';
import { useGrafikClock, useGrafikTime } from './time';
import TodayScreen from './Today';
import SitePlanScreen from './Order';
import SiteReportScreen from './SiteReport';
import SitesScreen from './Sites';
import YardScreen from './Yard';
import ProjectsScreen from './Projects';
import PlantScreen from './Plant';
import AddProject from './AddProject';
import { EditDialog, ImportDialog, Sheet, StartDialog } from './Dialogs';
import './grafik.css';

const World3D = lazy(() => import('./World3D'));

const TABS: { id: GrafikTab; label: string; icon: typeof CalendarDays }[] = [
  { id: 'map', label: 'რუკა', icon: MapIcon },
  { id: 'factory', label: 'საწარმო', icon: Factory },
  { id: 'site', label: 'ობიექტები', icon: Building2 },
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
  const focus = useGrafikUi((u) => u.focus);
  const projects = useGrafik((x) => x.state?.projects);
  // A link names a project by its Buildable id (?site=ponichala): find the project it means.
  useEffect(() => {
    const p = projects?.find((x) => x.ref === focus && x.id !== focus);
    if (p) useGrafikUi.getState().setFocus(p.id);
  }, [focus, projects]);
  useEffect(() => {
    useAgent.getState().setOpen(true);
    const stop = pollGrafik();
    const unfollow = followUrl((id) => useGrafik.getState().state?.projects.find((p) => p.id === id)?.ref ?? id);
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || useGrafik.getState().busy) return;
      const ui = useGrafikUi.getState();
      if (ui.dialog) ui.setDialog(null);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      stop();
      unfollow();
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
          <button key={t.id} type="button" className={clsx(tab === t.id && 'is-on')} aria-current={tab === t.id ? 'page' : undefined} onClick={() => (t.id === 'site' && ui.setFocus(null), ui.setTab(t.id))}>
            <t.icon size={15} />
            {t.label}
          </button>
        ))}
      </nav>
      <Views />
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

const FACTORY_VIEWS: { id: FactoryView; label: string }[] = [
  { id: '3d', label: '3D' },
  { id: 'today', label: 'Today' },
  { id: 'yard', label: 'Yard' },
  { id: 'calendar', label: 'Calendar' },
];
const SITE_VIEWS: { id: SiteView; label: string }[] = [
  { id: '3d', label: '3D' },
  { id: 'plan', label: 'Plan' },
  { id: 'report', label: 'Report' },
];

/** The place's own views, beside the tabs. */
function Views() {
  const tab = useGrafikUi((u) => u.tab);
  const factory = useGrafikUi((u) => u.factoryView);
  const site = useGrafikUi((u) => u.siteView);
  const open = useOpenSite();
  const ui = useGrafikUi.getState();
  if (tab !== 'factory' && !(tab === 'site' && open)) return null;
  const views = tab === 'factory' ? FACTORY_VIEWS : SITE_VIEWS;
  const on = tab === 'factory' ? factory : site;
  return (
    <>
      {tab === 'site' && open && <b className="gk-views-name">{open.name}</b>}
      <div className="gk-seg gk-views" role="radiogroup" aria-label="Views">
        {views.map((v) => (
          <button key={v.id} type="button" role="radio" aria-checked={on === v.id} className={clsx(on === v.id && 'is-on')} onClick={() => (tab === 'factory' ? ui.setFactoryView(v.id as FactoryView) : ui.setSiteView(v.id as SiteView))}>
            {v.label}
          </button>
        ))}
      </div>
    </>
  );
}

/** The site opened from the list; none means the list. */
function useOpenSite() {
  const focus = useGrafikUi((u) => u.focus);
  return useGrafik((x) => x.state?.projects.find((p) => p.id === focus) ?? null);
}

function Body() {
  const tab = useGrafikUi((u) => u.tab);
  const factoryView = useGrafikUi((u) => u.factoryView);
  const siteView = useGrafikUi((u) => u.siteView);
  const open = useOpenSite();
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
  const world = tab === 'map' || (tab === 'factory' && factoryView === '3d') || (tab === 'site' && !!open && siteView === '3d');
  return (
    <main className={clsx('gk-body', world && 'is-3d')} key={world ? 'world' : `${tab}-${factoryView}-${siteView}`}>
      {error && !dialog && (
        <p className="gk-error gk-error-top" role="alert">
          {error}{' '}
          <button type="button" className="gk-link" onClick={() => useGrafik.getState().clearError()}>
            კარგი
          </button>
        </p>
      )}
      {world ? (
        <Places tab={tab as 'map' | 'factory' | 'site'} />
      ) : tab === 'plant' ? (
        <>
          <ProjectsScreen />
          <PlantScreen />
        </>
      ) : tab === 'site' ? (
        !open ? <SitesScreen /> : siteView === 'report' ? <SiteReportScreen /> : <SitePlanScreen />
      ) : factoryView === 'today' ? (
        <TodayScreen />
      ) : factoryView === 'yard' ? (
        <YardScreen />
      ) : (
        <CalendarScreen />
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
