/** What the app shows: the map, the factory, a site, the settings (⚙); each place's own view; which dialog. */
import { create } from 'zustand';

export type GrafikTab = 'map' | 'factory' | 'site' | 'plant';
export type FactoryView = '3d' | 'today' | 'calendar';
export type SiteView = '3d' | 'plan';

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
  /** The plant's view: 3D, today's list, its casting calendar. */
  factoryView: FactoryView;
  /** A site's view: 3D, or its project's own plan. */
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
  if (name === 'order') return { tab: 'site', siteView: 'plan' };
  if (name === '3d') return { tab: 'factory', factoryView: '3d' };
  return { tab: 'map' };
}

/** A link to one screen: ?view=grafik-site. */
const fromUrl = () => {
  if (typeof window === 'undefined') return routeOf('map');
  const v = new URLSearchParams(window.location.search).get('view') ?? '';
  return routeOf(/^grafik-([a-z0-9]+)$/.exec(v)?.[1]);
};

export const useGrafikUi = create<GrafikUi>()((set) => ({
  factoryView: '3d',
  siteView: '3d',
  ...fromUrl(),
  dialog: null,
  focus: null,
  setFactoryView: (factoryView) => set({ factoryView }),
  setSiteView: (siteView) => set({ siteView }),
  setTab: (tab) => set(routeOf(tab)),
  setDialog: (dialog) => set({ dialog }),
  setFocus: (focus) => set({ focus }),
}));
