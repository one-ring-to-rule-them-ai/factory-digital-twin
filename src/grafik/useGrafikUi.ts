/** What the app shows: the map, the factory, a site, the settings (⚙); each place's own view; which dialog. */
import { create } from 'zustand';

export type GrafikTab = 'map' | 'factory' | 'site' | 'plant';
export type FactoryView = '3d' | 'today' | 'yard' | 'calendar';
export type SiteView = '3d' | 'plan' | 'report';

export type GrafikDialog =
  | { kind: 'add' }
  | { kind: 'import'; what: 'journal' | 'queue' }
  | { kind: 'edit'; id: string }
  | { kind: 'start' }
  | null;

interface GrafikUi {
  tab: GrafikTab;
  dialog: GrafikDialog;
  /** A project picked on the calendar: its cells stand out, and the site view shows its site. */
  focus: string | null;
  /** The plant's view: 3D, today's list, the yard form, its casting calendar. */
  factoryView: FactoryView;
  /** A site's view: 3D, its project's own plan, its daily report. */
  siteView: SiteView;
  setFactoryView(v: FactoryView): void;
  setSiteView(v: SiteView): void;
  setTab(tab: string): void;
  setDialog(d: GrafikDialog): void;
  setFocus(id: string | null): void;
}

type Route = Pick<GrafikUi, 'tab'> & Partial<Pick<GrafikUi, 'factoryView' | 'siteView'>>;

/** A screen's name (links, Claude's "show") to the place and view it lives in. */
export function routeOf(name: string | undefined): Route {
  if (name === 'map' || name === 'site' || name === 'plant' || name === 'factory') return { tab: name };
  if (name === 'projects') return { tab: 'plant' };
  if (name === 'today') return { tab: 'factory', factoryView: 'today' };
  if (name === 'calendar') return { tab: 'factory', factoryView: 'calendar' };
  if (name === 'yard') return { tab: 'factory', factoryView: 'yard' };
  if (name === 'order') return { tab: 'site', siteView: 'plan' };
  if (name === '3d') return { tab: 'factory', factoryView: '3d' };
  return { tab: 'map' };
}

/** What a link shows: ?view=sites, ?view=factory-calendar, ?site=nikora&view=plan. Old ?view=grafik-site too. */
const fromUrl = (): Route & Pick<GrafikUi, 'factoryView' | 'siteView' | 'focus'> => {
  const base = { factoryView: '3d' as FactoryView, siteView: '3d' as SiteView, focus: null as string | null };
  if (typeof window === 'undefined') return { ...base, ...routeOf('map') };
  const q = new URLSearchParams(window.location.search);
  const v = q.get('view') ?? '';
  const site = q.get('site');
  if (site) return { ...base, tab: 'site', focus: site, siteView: v === 'plan' || v === 'report' ? v : '3d' };
  if (v === 'sites') return { ...base, ...routeOf('site') };
  if (v === 'settings') return { ...base, ...routeOf('plant') };
  if (v === 'factory-today') return { ...base, ...routeOf('today') };
  if (v === 'factory-calendar') return { ...base, ...routeOf('calendar') };
  if (v === 'factory-yard') return { ...base, ...routeOf('yard') };
  if (v === 'factory') return { ...base, ...routeOf('factory') };
  return { ...base, ...routeOf(/^grafik-([a-z0-9]+)$/.exec(v)?.[1]) };
};

/** The link to what is on screen. */
function linkOf(u: GrafikUi, slug: (id: string) => string): string {
  if (u.tab === 'plant') return '?view=settings';
  if (u.tab === 'factory') return u.factoryView === '3d' ? '?view=factory' : `?view=factory-${u.factoryView}`;
  if (u.tab === 'site') return u.focus ? `?site=${encodeURIComponent(slug(u.focus))}${u.siteView === '3d' ? '' : `&view=${u.siteView}`}` : '?view=sites';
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

export const useGrafikUi = create<GrafikUi>()((set) => ({
  ...fromUrl(),
  dialog: null,
  setFactoryView: (factoryView) => set({ factoryView }),
  setSiteView: (siteView) => set({ siteView }),
  setTab: (tab) => set(routeOf(tab)),
  setDialog: (dialog) => set({ dialog }),
  setFocus: (focus) => set({ focus }),
}));
