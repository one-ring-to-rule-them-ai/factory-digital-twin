/** What the app shows: the map, the factory, a site, the settings (⚙); each place's own view; the day on screen; what is selected. */
import { create } from 'zustand';
import type { TypeId } from '@/data/realPlant';
import type { Side } from './elements';

export type GrafikTab = 'map' | 'factory' | 'site' | 'plant';
export type FactoryView = 'today' | 'all' | 'project' | 'yard' | '3d';
export type SiteView = 'today' | 'plan' | 'order' | '3d';

export type GrafikDialog =
  | { kind: 'add' }
  | { kind: 'import'; what: 'journal' | 'queue' }
  | { kind: 'edit'; id: string }
  | { kind: 'start' }
  | null;

/** A block picked on the calendar. */
export interface CalendarBlock {
  project: string;
  type: TypeId;
  date: string;
}

interface GrafikUi {
  tab: GrafikTab;
  dialog: GrafikDialog;
  /** The site opened from the list; it also stands out on the calendar. */
  focus: string | null;
  /** The project the factory's 3D is on. */
  project: string | null;
  factoryView: FactoryView;
  siteView: SiteView;
  /** The day on screen; null follows today. */
  date: string | null;
  selected: ReadonlySet<string>;
  /** Tapping adds to the selection (phones have no Shift key). */
  multi: boolean;
  block: CalendarBlock | null;
  filterType: TypeId | null;
  /** Status filter: "2", "3,4,5,6", "defect" or "docs". */
  filterStatus: string | null;
  /** Asks the 3D to fly: to the selection or back to the whole building. */
  fly: { seq: number; to: 'selection' | 'home' };
  /** Phones: the 3D is opened on request on the Today screen. */
  show3d: boolean;
  /** On a project: whose work the 3D shows and sets, the factory's or the site's. */
  side: Side;
  setFactoryView(v: FactoryView): void;
  setSiteView(v: SiteView): void;
  setTab(tab: string): void;
  setDialog(d: GrafikDialog): void;
  setFocus(id: string | null): void;
  setProject(id: string | null): void;
  setDate(date: string | null): void;
  select(ids: Iterable<string>, opts?: { fly?: boolean; add?: boolean }): void;
  toggle(id: string): void;
  clear(): void;
  setMulti(on: boolean): void;
  setBlock(b: CalendarBlock | null): void;
  setFilterType(t: TypeId | null): void;
  setFilterStatus(f: string | null): void;
  flyHome(): void;
  setShow3d(on: boolean): void;
  setSide(side: Side): void;
  /** Opens a project: its 3D and its elements. */
  openProject(id: string, side?: Side): void;
  /** Phones: open the 3D, to show what was just picked. */
  window3d(): void;
}

/** The factory's or the site's work, from what is on screen. */
export const sideOf = (u: Pick<GrafikUi, 'tab' | 'side'>): Side => (u.tab === 'site' ? u.side : 'factory');
/** The view on screen within the place. */
export const viewOf = (u: Pick<GrafikUi, 'tab' | 'factoryView' | 'siteView'>) => (u.tab === 'site' ? u.siteView : u.factoryView);

type Route = Pick<GrafikUi, 'tab'> & Partial<Pick<GrafikUi, 'factoryView' | 'siteView'>>;

/** A screen's name (links, Claude's "show") to the place and view it lives in. */
export function routeOf(name: string | undefined): Route {
  if (name === 'map' || name === 'site' || name === 'plant' || name === 'factory') return { tab: name };
  if (name === 'projects') return { tab: 'plant' };
  if (name === 'today') return { tab: 'factory', factoryView: 'today' };
  if (name === 'all' || name === 'calendar') return { tab: 'factory', factoryView: 'all' };
  if (name === 'project') return { tab: 'factory', factoryView: 'project' };
  if (name === 'yard') return { tab: 'factory', factoryView: 'yard' };
  if (name === '3d') return { tab: 'factory', factoryView: '3d' };
  if (name === 'plan') return { tab: 'site', siteView: 'plan' };
  if (name === 'order') return { tab: 'site', siteView: 'order' };
  return { tab: 'site' };
}

/** What a link shows: ?view=sites, ?view=factory-all, ?site=nikora&view=plan. Older links too. */
const fromUrl = (): Route & Pick<GrafikUi, 'factoryView' | 'siteView' | 'focus' | 'side'> => {
  const side: Side = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('side') === 'site' ? 'site' : 'factory';
  const base = { factoryView: 'today' as FactoryView, siteView: 'today' as SiteView, focus: null as string | null, side };
  if (typeof window === 'undefined') return { ...base, ...routeOf('map') };
  const q = new URLSearchParams(window.location.search);
  const v = q.get('view') ?? '';
  const site = q.get('site');
  if (site) return { ...base, tab: 'site', focus: site, siteView: v === 'order' || v === '3d' ? v : 'today' };
  if (v === 'sites') return { ...base, ...routeOf('site') };
  if (v === 'map') return { ...base, ...routeOf('map') };
  if (v === 'settings') return { ...base, ...routeOf('plant') };
  const f = /^factory(?:-(today|all|calendar|project|yard|3d))?$/.exec(v);
  if (f) return { ...base, ...routeOf(f[1] ?? 'factory') };
  return { ...base, ...routeOf(/^grafik-([a-z0-9]+)$/.exec(v)?.[1]) };
};

/** The link to what is on screen. */
function linkOf(u: GrafikUi, slug: (id: string) => string): string {
  if (u.tab === 'plant') return '?view=settings';
  if (u.tab === 'map') return '?view=map';
  if (u.tab === 'factory') return u.factoryView === 'today' ? '?view=factory' : `?view=factory-${u.factoryView}`;
  if (u.tab === 'site') return u.focus ? `?site=${encodeURIComponent(slug(u.focus))}${u.siteView === 'today' || u.siteView === 'plan' ? '' : `&view=${u.siteView}`}${u.side === 'site' ? '&side=site' : ''}` : '?view=sites';
  return '';
}

/** Keeps the address on what is on screen, so it can be shared, and Back works. `slug`: a project's name in links. Returns how to stop. */
export function followUrl(slug: (id: string) => string) {
  const here = () => window.location.pathname + window.location.search;
  const target = () => window.location.pathname + linkOf(useGrafikUi.getState(), slug);
  window.history.replaceState(null, '', target());
  const stop = useGrafikUi.subscribe(() => {
    if (target() !== here()) window.history.pushState(null, '', target());
  });
  const back = () => useGrafikUi.setState(fromUrl());
  window.addEventListener('popstate', back);
  return () => {
    stop();
    window.removeEventListener('popstate', back);
  };
}

const NONE: ReadonlySet<string> = new Set();
/** Moving to another screen or project starts with nothing picked. */
const FRESH = { selected: NONE, block: null, filterStatus: null, filterType: null, show3d: false };

export const useGrafikUi = create<GrafikUi>()((set) => ({
  ...fromUrl(),
  dialog: null,
  project: null,
  date: null,
  selected: NONE,
  multi: false,
  block: null,
  filterType: null,
  filterStatus: null,
  fly: { seq: 0, to: 'home' },
  show3d: false,
  setFactoryView: (factoryView) => set({ factoryView, ...FRESH }),
  setSiteView: (siteView) => set({ siteView, ...FRESH }),
  setTab: (tab) => set({ ...routeOf(tab), ...FRESH }),
  setDialog: (dialog) => set({ dialog }),
  setFocus: (focus) => set((s) => (s.focus === focus ? {} : { focus, ...FRESH })),
  setProject: (project) => set((s) => (s.project === project ? {} : { project, selected: NONE, block: null, filterStatus: null, filterType: null })),
  setDate: (date) => set({ date }),
  select: (ids, opts) =>
    set((s) => {
      const list = [...ids];
      return { selected: new Set(opts?.add ? [...s.selected, ...list] : list), ...(opts?.fly ? { fly: { seq: s.fly.seq + 1, to: 'selection' as const } } : {}) };
    }),
  toggle: (id) =>
    set((s) => {
      const next = new Set(s.selected);
      if (!next.delete(id)) next.add(id);
      return { selected: next };
    }),
  clear: () => set({ selected: NONE, block: null }),
  setMulti: (multi) => set({ multi }),
  setBlock: (block) => set({ block }),
  setFilterType: (filterType) => set({ filterType }),
  setFilterStatus: (filterStatus) => set({ filterStatus }),
  flyHome: () => set((s) => ({ selected: NONE, block: null, filterStatus: null, filterType: null, fly: { seq: s.fly.seq + 1, to: 'home' } })),
  setShow3d: (show3d) => set({ show3d }),
  setSide: (side) => set({ side }),
  openProject: (id, side) => set((s) => ({ tab: 'site', focus: id, siteView: 'today', side: side ?? s.side, ...FRESH })),
  window3d: () => set({ show3d: true }),
}));

if (import.meta.env.DEV) (globalThis as unknown as { __grafikUi?: typeof useGrafikUi }).__grafikUi = useGrafikUi;
