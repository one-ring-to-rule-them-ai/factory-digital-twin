/**
 * Pourline: the client's real plant and its sites. The map, the factory and a site, each place with
 * its own views and plans; ⚙ holds the projects and the plant's numbers. Claude sits on the right,
 * always open: it plans, and asks before it changes anything.
 */
import { lazy, Suspense, useEffect, useMemo } from 'react';
import clsx from 'clsx';
import { AlertTriangle, Building2, CalendarDays, Factory, History, Loader2, Map as MapIcon, RotateCcw, Settings, Sparkles, Undo2, X } from 'lucide-react';
import { shifts } from '@/plan/daily';
import { TYPE_IDS, typeName } from '@/data/realPlant';
import { grafikPlan, withDraft, type GrafikProject, type GrafikState } from './model';
import { siteToday, type Side } from './elements';
import { formatKa } from './words';
import { Empty, usePlanOf } from './parts';
import DatePicker, { type DateInfo } from './DatePicker';
import Work from './Work';
import './workspace.css';
import { useAgent } from '@/agent/useAgent';
import { useGrafik, pollGrafik } from './useGrafik';
import { followUrl, sideOf, useGrafikUi, type FactoryView, type GrafikTab, type SiteView } from './useGrafikUi';
import CalendarScreen, { Finish } from './Calendar';
import GrafikMap from './GrafikMap';
import { TimeBar } from './TimeBar';
import { useFlows } from './useFlows';
import { useGrafikClock, useGrafikTime } from './time';
import SitePlanScreen from './Order';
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
    // Claude stays beside the work when there is room; otherwise a button away.
    useAgent.getState().setOpen(window.innerWidth >= 1700);
    const stop = pollGrafik();
    const unfollow = followUrl((id) => useGrafik.getState().state?.projects.find((p) => p.id === id)?.ref ?? id);
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || useGrafik.getState().busy) return;
      const ui = useGrafikUi.getState();
      if (ui.dialog) ui.setDialog(null);
      else if (ui.selected.size) ui.clear();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      stop();
      unfollow();
      window.removeEventListener('keydown', onKey);
    };
  }, []);
  return (
    <div className={clsx('gk-layer gw', chat && 'has-chat')} lang="ka">
      <Top />
      <Notices />
      <Body />
      <Dialog />
      <Toast />
    </div>
  );
}

/** The project the work screens are on: the site opened, or the factory's pick (first with a 3D model). */
function useCurrentProject(s: GrafikState | null): GrafikProject | undefined {
  const tab = useGrafikUi((u) => u.tab);
  const focus = useGrafikUi((u) => u.focus);
  const project = useGrafikUi((u) => u.project);
  const setProject = useGrafikUi((u) => u.setProject);
  const list = s?.projects ?? [];
  const current = tab === 'site' ? list.find((p) => p.id === focus) : (list.find((p) => p.id === project) ?? list.find((p) => p.ref) ?? list[0]);
  useEffect(() => {
    if (tab !== 'site' && current && current.id !== project) setProject(current.id);
  }, [tab, current?.id, project]);
  return current;
}

function dateInfo(s: GrafikState, side: Side, project: string | null): DateInfo {
  const marks: DateInfo['marks'] = new Map();
  if (side === 'factory') for (const d of s.days) marks.set(d.date, d.items.some((x) => x.done < x.planned) ? 'missed' : 'done');
  else if (project) for (const d of s.siteDays) if (d.project === project) marks.set(d.date, d.missed > 0 ? 'missed' : 'done');
  return { today: side === 'site' && project ? siteToday(s, project) : s.today, marks };
}

function Top() {
  const tab = useGrafikUi((u) => u.tab);
  const side = useGrafikUi((u) => sideOf(u));
  const date = useGrafikUi((u) => u.date);
  const chat = useAgent((a) => a.open);
  const s = useGrafik((x) => x.state);
  const canUndo = useGrafik((x) => x.undoStack.length > 0);
  const current = useCurrentProject(s);
  const ui = useGrafikUi.getState();
  const projectId = current?.id ?? null;
  const info = useMemo(() => (s ? dateInfo(s, side, projectId) : null), [s, side, projectId]);
  return (
    <header className="gw-top" data-occlude="top">
      <div className="ui-brand gk-brand">
        <Mark />
        <b>Pourline</b>
      </div>
      <nav className="gk-tabs gk-seg gw-places" aria-label="ეკრანები">
        {TABS.map((t) => (
          <button key={t.id} type="button" className={clsx(tab === t.id && 'is-on')} aria-current={tab === t.id ? 'page' : undefined} onClick={() => (t.id === 'site' && ui.setFocus(null), ui.setTab(t.id))}>
            <t.icon size={15} />
            {t.label}
          </button>
        ))}
      </nav>
      <Views />
      <span className="gk-spacer" />
      {s && info && tab !== 'plant' && <DatePicker s={s} info={info} date={date ?? info.today} onChange={ui.setDate} place={side === 'site' ? 'ობიექტი' : 'საწარმო'} />}
      <button type="button" className="ui-btn gk-icon" disabled={!canUndo} onClick={() => void useGrafik.getState().undo()} title="ბოლო ცვლილების გაუქმება" aria-label="ბოლო ცვლილების გაუქმება">
        <Undo2 size={16} />
      </button>
      <button type="button" className={clsx('ui-btn gk-icon', tab === 'plant' && 'is-on')} onClick={() => ui.setTab(tab === 'plant' ? 'factory' : 'plant')} title="პროექტები და საწარმოს ციფრები" aria-label="პარამეტრები">
        <Settings size={16} />
      </button>
      {!chat && (
        <button type="button" className="ui-btn gw-claude" onClick={() => useAgent.getState().setOpen(true)} title="Claude" aria-label="Claude">
          <Sparkles size={16} /> Claude
        </button>
      )}
    </header>
  );
}

/** A past or a coming day on screen, and a plan change waiting: always in plain sight. */
function Notices() {
  const ui = useGrafikUi();
  const side = sideOf(ui);
  const s = useGrafik((x) => x.state);
  const busy = useGrafik((x) => x.busy);
  if (!s || ui.tab === 'plant') return null;
  const project = side === 'site' ? ui.focus : null;
  const now = project ? siteToday(s, project) : s.today;
  const date = ui.date ?? now;
  return (
    <>
      {s.draft && <DraftBar s={s} busy={!!busy} side={side} />}
      {date < now && (
        <div className="gw-notice is-past" role="status">
          <History size={16} />
          <span>ეს წარსული დღეა: {formatKa(date, { weekday: true, long: true })}. ცვლილება ამ დღის ჩანაწერს შეასწორებს; შეინახება, ვინ შეცვალა.</span>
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

function DraftBar({ s, busy, side }: { s: GrafikState; busy: boolean; side: Side }) {
  const { moved, changes } = useMemo(() => {
    const a = grafikPlan(s);
    const shown = withDraft(s);
    const b = grafikPlan(shown);
    const out: string[] = [];
    for (const id of b.order) {
      const name = shown.projects.find((p) => p.id === id)?.name ?? id;
      for (const t of TYPE_IDS) {
        const x = a.projects[id]?.byType[t];
        const y = b.projects[id]?.byType[t];
        if (x && y && (x.start !== y.start || x.finish !== y.finish)) out.push(`${name}, ${typeName(t)}: ${formatKa(x.start)} → ${formatKa(x.finish)} ხდება ${formatKa(y.start)} → ${formatKa(y.finish)}`);
      }
      const due = shown.projects.find((p) => p.id === id)?.due;
      const was = a.projects[id]?.byType;
      for (const t of TYPE_IDS) {
        const y = b.projects[id]?.byType[t];
        if (due && y && y.finish > due && !(was?.[t] && was[t]!.finish > due)) out.push(`${name}, ${typeName(t)}: ვადას (${formatKa(due)}) გადასცდება`);
      }
    }
    return { moved: shifts(a, b).filter((x) => x.days), changes: out };
  }, [s]);
  const name = (id: string) => withDraft(s).projects.find((p) => p.id === id)?.name ?? id;
  const draft = s.draft!;
  return (
    <div className="gw-notice is-draft" role="status">
      {draft.by === 'claude' ? <Sparkles size={16} /> : <AlertTriangle size={16} />}
      <span className="gw-draft-text">
        <b>{draft.by === 'claude' ? 'Claude გთავაზობთ ცვლილებას' : 'წინასწარი ხედი'}: გეგმა ჯერ არ შეცვლილა</b>
        <small>{draft.notes.join(' · ')}</small>
        {draft.why && <small>{draft.why}</small>}
        {changes.slice(0, 4).map((c) => (
          <small key={c}>{c}</small>
        ))}
        {changes.length > 4 && <small>და კიდევ {changes.length - 4}</small>}
        <small>{moved.length ? `პროექტის დასრულება: ${moved.map((m) => `${name(m.id)} ${m.before ? formatKa(m.before) : '—'} → ${m.after ? formatKa(m.after) : '—'}`).join(' · ')}` : 'პროექტების დასრულების თარიღი საწარმოში არ იცვლება.'}</small>
      </span>
      <span className="gw-actions">
        <button type="button" className="ui-btn ui-btn-primary" disabled={busy} onClick={() => void useGrafik.getState().decide(side, true)}>
          ცვლილების დადასტურება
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
          <Undo2 size={14} /> გაუქმება
        </button>
      )}
      <button type="button" className="is-x" onClick={() => useGrafik.getState().dismiss()} aria-label="დახურვა">
        <X size={14} />
      </button>
    </div>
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
            პროექტის დამატება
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

const FACTORY_VIEWS: { id: FactoryView; label: string }[] = [
  { id: 'today', label: 'დღეს' },
  { id: 'all', label: 'ყველა პროექტი' },
  { id: 'project', label: 'ერთი პროექტი' },
  { id: 'yard', label: 'ეზო' },
  { id: '3d', label: 'დაკვრა' },
];
const SITE_VIEWS: { id: SiteView; label: string }[] = [
  { id: 'today', label: 'დღეს' },
  { id: 'plan', label: 'მონტაჟის გეგმა' },
  { id: 'order', label: 'რიგი' },
  { id: '3d', label: 'დაკვრა' },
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
      {tab === 'site' && open && <b className="gk-views-name"><i style={{ background: open.color }} />{open.name}</b>}
      <div className="gk-seg gk-views" role="radiogroup" aria-label="ხედები">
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
  const current = useCurrentProject(s);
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
  const work = (tab === 'factory' && (factoryView === 'today' || factoryView === 'all' || factoryView === 'project')) || (tab === 'site' && !!open && (siteView === 'today' || siteView === 'plan'));
  return (
    <main className={clsx('gk-body', world && 'is-3d', work && 'gw-body')} key={world ? 'world' : `${tab}-${factoryView}-${siteView}`}>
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
          <div className="gw-reset">
            <button type="button" className="ui-btn" onClick={() => useGrafikUi.getState().setDialog({ kind: 'start' })}>
              <RotateCcw size={15} /> თავიდან დაწყება
            </button>
            <span className="gk-muted">ყველა პროექტი და დღე წაიშლება.</span>
          </div>
        </>
      ) : work && !s.projects.length ? (
        <FirstProject />
      ) : tab === 'site' ? (
        !open ? <SitesScreen /> : siteView === 'order' ? <SitePlanScreen /> : <Work p={open} />
      ) : factoryView === 'yard' ? (
        <YardScreen />
      ) : factoryView === 'all' ? (
        <>
          <CalendarScreen />
          <Work p={current} />
          <FinishBelow s={s} />
        </>
      ) : (
        <Work p={current} />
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
  // The replay and the calendar are one clock: picking a day goes there; playing moves the day.
  const date = useGrafikUi((u) => u.date);
  const dates = flows ? (flows.plant.dates.length > flows.last ? flows.plant.dates : ([...flows.sites.values()].map((x) => x.flow.dates).sort((a, b) => b.length - a.length)[0] ?? flows.plant.dates)) : null;
  useEffect(() => {
    if (!dates || useGrafikTime.getState().playing) return;
    const k = date ? dates.indexOf(date) : 0;
    if (k >= 0 || !date) useGrafikTime.getState().seek(Math.max(0, k));
    else useGrafikTime.getState().seek(date < dates[0]! ? 0 : dates.length - 1);
  }, [date, dates]);
  const k = useGrafikTime((t) => t.k);
  const playing = useGrafikTime((t) => t.playing);
  useEffect(() => {
    if (playing && dates?.[k]) useGrafikUi.getState().setDate(k === 0 ? null : dates[k]!);
  }, [k, playing]);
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
