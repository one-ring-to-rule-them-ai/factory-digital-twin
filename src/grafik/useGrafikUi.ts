/** What the app shows: the map, the factory or a site (both 3D), the plan, the settings (⚙); which dialog. */
import { create } from 'zustand';

export type GrafikTab = 'map' | 'factory' | 'site' | 'calendar' | 'plant';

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
  /** The plan's screen: the orders, the casting calendar, today. */
  plan: 'order' | 'calendar' | 'today';
  setPlan(p: GrafikUi['plan']): void;
  setTab(tab: string): void;
  setDialog(d: GrafikDialog): void;
  setFocus(id: string | null): void;
}

/** Older names (links, Claude's "show") to the screens there are now. */
export function tabOf(name: string | undefined): GrafikTab {
  if (name === 'map' || name === 'site' || name === 'calendar' || name === 'plant' || name === 'factory') return name;
  if (name === 'projects') return 'plant';
  if (name === 'today') return 'calendar';
  if (name === '3d') return 'factory';
  return 'map';
}

/** A link to one screen: ?view=grafik-site. */
const fromUrl = () => {
  if (typeof window === 'undefined') return { tab: 'map' as GrafikTab };
  const v = new URLSearchParams(window.location.search).get('view') ?? '';
  return { tab: tabOf(/^grafik-([a-z0-9]+)$/.exec(v)?.[1]) };
};

export const useGrafikUi = create<GrafikUi>()((set) => ({
  ...fromUrl(),
  dialog: null,
  focus: null,
  plan: 'calendar',
  setPlan: (plan) => set({ plan }),
  setTab: (tab) => set({ tab: tabOf(tab) }),
  setDialog: (dialog) => set({ dialog }),
  setFocus: (focus) => set({ focus }),
}));
