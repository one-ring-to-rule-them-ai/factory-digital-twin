/** What the plant calendar shows: factory or site, which screen, which day, what is selected. */
import { create } from 'zustand';
import type { TypeId } from '@/data/realPlant';
import type { Side } from './elements';

/** today, all and project are the work; the others are the plant's settings and the replay. */
export type GrafikTab = 'today' | 'all' | 'project' | '3d' | 'projects' | 'plant';
export const GRAFIK_TABS: readonly GrafikTab[] = ['today', 'all', 'project', '3d', 'projects', 'plant'];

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
  open: boolean;
  side: Side;
  tab: GrafikTab;
  dialog: GrafikDialog;
  /** The project the 3D and the site's screens are on. */
  project: string | null;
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
  setOpen(open: boolean, tab?: GrafikTab): void;
  go(side: Side, tab?: GrafikTab): void;
  setTab(tab: GrafikTab): void;
  setDialog(d: GrafikDialog): void;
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
  /** Phones: open the 3D, to show what was just picked. */
  window3d(): void;
}

const fromUrl = () => {
  if (typeof window === 'undefined') return { open: false, side: 'factory' as Side, tab: 'today' as GrafikTab };
  const v = new URLSearchParams(window.location.search).get('view') ?? '';
  const m = /^grafik(?:-(site))?(?:-(today|all|project|3d|projects|plant))?$/.exec(v);
  return { open: !!m, side: (m?.[1] ? 'site' : 'factory') as Side, tab: ((m?.[2] as GrafikTab) ?? 'today') as GrafikTab };
};

const NONE: ReadonlySet<string> = new Set();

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
  setOpen: (open, tab) => set((s) => ({ open, tab: tab ?? s.tab, dialog: open ? s.dialog : null })),
  go: (side, tab) => set((s) => ({ side, tab: tab ?? (side === 'site' && s.tab === 'all' ? 'today' : s.tab), selected: NONE, block: null, filterStatus: null, filterType: null, show3d: false })),
  setTab: (tab) => set({ tab, selected: NONE, block: null, filterStatus: null, filterType: null, show3d: false }),
  setDialog: (dialog) => set({ dialog }),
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
  window3d: () => set({ show3d: true }),
}));
