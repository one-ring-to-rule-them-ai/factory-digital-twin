/** What the app shows: the factory or a site (both 3D), the plan, the settings (⚙); which dialog. */
import { create } from 'zustand';

export type GrafikTab = 'factory' | 'site' | 'calendar' | 'plant';
export const GRAFIK_TABS: readonly GrafikTab[] = ['factory', 'site', 'calendar', 'plant'];

export type GrafikDialog =
  | { kind: 'add' }
  | { kind: 'import'; what: 'journal' | 'queue' }
  | { kind: 'edit'; id: string }
  | { kind: 'start' }
  | null;

interface GrafikUi {
  open: boolean;
  tab: GrafikTab;
  dialog: GrafikDialog;
  /** A project picked on the calendar: its cells stand out, and the site view shows its site. */
  focus: string | null;
  setOpen(open: boolean, tab?: string): void;
  setTab(tab: string): void;
  setDialog(d: GrafikDialog): void;
  setFocus(id: string | null): void;
}

/** Older names (links, Claude's "show") to the screens there are now. */
export function tabOf(name: string | undefined): GrafikTab {
  if (name === 'site' || name === 'calendar' || name === 'plant' || name === 'factory') return name;
  if (name === 'projects') return 'plant';
  if (name === 'today') return 'calendar';
  return 'factory';
}

/** The real plant is the app; ?view=sample opens the old sample plant instead. */
const fromUrl = () => {
  if (typeof window === 'undefined') return { open: true, tab: 'factory' as GrafikTab };
  const v = new URLSearchParams(window.location.search).get('view') ?? '';
  if (v === 'sample') return { open: false, tab: 'factory' as GrafikTab };
  const m = /^grafik(?:-([a-z0-9]+))?$/.exec(v);
  return { open: true, tab: tabOf(m?.[1] === '3d' ? 'factory' : m?.[1]) };
};

export const useGrafikUi = create<GrafikUi>()((set) => ({
  ...fromUrl(),
  dialog: null,
  focus: null,
  setOpen: (open, tab) => set((s) => ({ open, tab: tab ? tabOf(tab === '3d' ? 'factory' : tab) : s.tab, dialog: open ? s.dialog : null })),
  setTab: (tab) => set({ tab: tabOf(tab === '3d' ? 'factory' : tab) }),
  setDialog: (dialog) => set({ dialog }),
  setFocus: (focus) => set({ focus }),
}));
