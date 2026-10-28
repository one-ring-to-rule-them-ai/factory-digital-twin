/** What the plant calendar shows: open or not, which tab, which dialog. */
import { create } from 'zustand';

export type GrafikTab = 'calendar' | 'today' | 'projects' | 'plant';
export const GRAFIK_TABS: readonly GrafikTab[] = ['calendar', 'today', 'projects', 'plant'];

export type GrafikDialog =
  | { kind: 'add' }
  | { kind: 'import'; what: 'journal' | 'queue' }
  | { kind: 'edit'; id: string }
  | { kind: 'start' }
  | { kind: 'building'; id: string }
  | null;

interface GrafikUi {
  open: boolean;
  tab: GrafikTab;
  dialog: GrafikDialog;
  /** A project picked on the calendar: its cells stand out. */
  focus: string | null;
  setOpen(open: boolean, tab?: GrafikTab): void;
  setTab(tab: GrafikTab): void;
  setDialog(d: GrafikDialog): void;
  setFocus(id: string | null): void;
}

const fromUrl = () => {
  if (typeof window === 'undefined') return { open: false, tab: 'calendar' as GrafikTab };
  const v = new URLSearchParams(window.location.search).get('view') ?? '';
  const m = /^grafik(?:-(calendar|today|projects|plant))?$/.exec(v);
  return { open: !!m, tab: ((m?.[1] as GrafikTab) ?? 'calendar') as GrafikTab };
};

export const useGrafikUi = create<GrafikUi>()((set) => ({
  ...fromUrl(),
  dialog: null,
  focus: null,
  setOpen: (open, tab) => set((s) => ({ open, tab: tab ?? s.tab, dialog: open ? s.dialog : null })),
  setTab: (tab) => set({ tab }),
  setDialog: (dialog) => set({ dialog }),
  setFocus: (focus) => set({ focus }),
}));
