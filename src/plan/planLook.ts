/** Plan screen words and colours shared by the plan screen, the map and the agent. */
import type { MoldKind } from '@/types/factory';

/** The kinds of mold the two buildings use, in the order the pieces go up (footings first). */
export const PLAN_KINDS: MoldKind[] = ['stairMold', 'columnMold', 'beamMold', 'slabBed'];

/** What each kind of mold makes for these buildings. */
export const PLAN_KIND_LABEL: Partial<Record<MoldKind, string>> = {
  stairMold: 'Footing molds',
  columnMold: 'Column molds',
  beamMold: 'Beam molds',
  slabBed: 'Purlin beds',
};

/** One colour per building (validated as a colour-blind-safe pair on the paper background). */
const SITE_COLORS: Record<string, string> = { maxima: '#d4580f', 'movie-studio': '#2f6db5' };
export const siteColor = (id: string) => SITE_COLORS[id] ?? '#7a746b';
