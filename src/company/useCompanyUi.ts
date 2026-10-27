/** Which company screen is open over the app: a new project, or a draft (what if we take it, a broken mold). */
import { create } from 'zustand';

export interface CompanyUi {
  /** 'new': pick a project; a plan id: that draft's what-if screen. */
  open: null | 'new' | { draft: string };
  setOpen(open: CompanyUi['open']): void;
}

export const useCompanyUi = create<CompanyUi>()((set) => ({
  open: null,
  setOpen: (open) => set({ open }),
}));
