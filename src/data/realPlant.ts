/**
 * The client's real plant, as the plant manager describes it (questionnaire answers in
 * `files/Buildable მოკლე კითხვარი…docx`, question 3): how many pieces of each type the plant makes
 * in 24 hours, and that Sunday is not a working day. The 24-hour cycle already covers rebar,
 * setting the mold, pouring and demolding.
 *
 * The plant thinks in days ("type X: N a day"), not in minutes, so the daily calculator
 * (src/plan/daily.ts) works from these numbers. Everything here can be changed in the app.
 */
import type { SitePieceKind } from '@/types/factory';

/** The piece types the plant plans by (their own words, see docs/product.md). */
export type TypeId = 'socket' | 'column' | 'truss' | 'gutter' | 'purlin' | 'fachwerk' | 'beam' | 'tt' | 'slab' | 'wall';

export interface ElementType {
  id: TypeId;
  /** Its name. */
  name: string;
  /** Pieces a day (24 h) by default; null when the plant has not said. */
  perDay: number | null;
  /** Made in the plant (false: cast in place on site, not planned here). */
  inPlant: boolean;
}

/** In the order the plant's own calendar lists them. */
export const ELEMENT_TYPES: readonly ElementType[] = [
  { id: 'socket', name: 'Socket', perDay: 3, inPlant: true },
  { id: 'column', name: 'Column', perDay: 3, inPlant: true },
  { id: 'truss', name: 'Truss', perDay: 2, inPlant: true },
  { id: 'gutter', name: 'Gutter', perDay: 2, inPlant: true },
  { id: 'purlin', name: 'Purlin', perDay: 12, inPlant: true },
  { id: 'fachwerk', name: 'Fachwerk', perDay: 4, inPlant: true },
  // Not in the questionnaire: the journal shows about one a day on the days they cast beams.
  { id: 'beam', name: 'Beam', perDay: null, inPlant: true },
  { id: 'tt', name: 'TT', perDay: 2, inPlant: true },
  { id: 'slab', name: 'Slab', perDay: null, inPlant: true },
  { id: 'wall', name: 'Wall', perDay: null, inPlant: false },
];

export const TYPE_IDS: readonly TypeId[] = ELEMENT_TYPES.map((t) => t.id);
export const typeById = Object.fromEntries(ELEMENT_TYPES.map((t) => [t.id, t])) as Record<TypeId, ElementType>;
export const typeName = (id: TypeId) => typeById[id]?.name ?? id;
export const isTypeId = (s: unknown): s is TypeId => typeof s === 'string' && (TYPE_IDS as readonly string[]).includes(s);

/** The types' old Georgian words, still accepted from people. */
const TYPE_ALIASES = new Map<string, TypeId>([
  ['სოკეტი', 'socket'],
  ['სვეტი', 'column'],
  ['ფერმა', 'truss'],
  ['წყალმიმღები', 'gutter'],
  ['გრძივი', 'purlin'],
  ['ფახვერკი', 'fachwerk'],
  ['კოჭი', 'beam'],
  ['ფილა', 'slab'],
  ['კედელი', 'wall'],
]);

/** A type from its id, its name or its old Georgian word. */
export function typeFromWord(word: string | undefined): TypeId | null {
  const w = (word ?? '').trim().toLowerCase();
  return TYPE_IDS.find((id) => id === w || typeById[id].name.toLowerCase() === w) ?? TYPE_ALIASES.get(w) ?? null;
}

/**
 * The paces in the plant's own plan for KMC (files/KMC გეგმა გრაფიკი გაერთიანებულლი.xlsx): footings
 * 2 a day (weekdays), columns 1 a day of each size (two sizes at once), trusses and gutters 1,
 * purlins 12, Fachwerk 4 every other day. Slower than the questionnaire: shown next to it.
 */
export const OWN_PLAN_PACE: Partial<Record<TypeId, { perDay: number; note?: string }>> = {
  socket: { perDay: 2 },
  column: { perDay: 2, note: '1 per size' },
  truss: { perDay: 1 },
  gutter: { perDay: 1 },
  purlin: { perDay: 12 },
  fachwerk: { perDay: 2, note: '4 every other day' },
};

/** The pace used when the plant has not given one (asked in the app with a "?"). */
export const GUESSED_PER_DAY: Partial<Record<TypeId, number>> = { beam: 1, slab: 1 };

/** Days of the week the plant does not work (0 = Sunday). */
export const DEFAULT_OFF_DAYS: readonly number[] = [0];

export interface RealPlant {
  /** Pieces a day for each type made in the plant. */
  rates: Record<TypeId, number>;
  /** Days of the week off (0 = Sunday ... 6 = Saturday). */
  offDays: number[];
}

/** The plant as the questionnaire describes it (guessed paces where it says nothing). */
export function defaultPlant(): RealPlant {
  const rates = {} as Record<TypeId, number>;
  for (const t of ELEMENT_TYPES) rates[t.id] = t.inPlant ? (t.perDay ?? GUESSED_PER_DAY[t.id] ?? 0) : 0;
  return { rates, offDays: [...DEFAULT_OFF_DAYS] };
}

/** True when the pace of this type is our guess, not the plant's number. */
export const isGuessed = (id: TypeId, rate: number) => !!typeById[id]?.inPlant && typeById[id].perDay == null && rate === (GUESSED_PER_DAY[id] ?? 0);

const norm = (s: string) => s.trim().toUpperCase().replace(/\s+/g, ' ');

/**
 * The type of a row in the plant's journal (ჩასხმები.xlsx), from its mark (column B) and size
 * or length (column A). Marks: RT Truss, C Column, GT Gutter, P Purlin, FK / PBFK / FCK /
 * C.FK / FC Fachwerk, TT, BB / B / BI / BR / RB Beam; a footing is written by its size (135x135)
 * or as F1 / S1. Null when the mark says nothing we know.
 */
export function typeOfMark(mark: string, size?: string | number | null): TypeId | null {
  const m = norm(String(mark ?? ''));
  const a = norm(String(size ?? ''));
  if (!m) return null;
  if (/ფილა/i.test(m)) return 'slab';
  if (/FK|FCK|^FC\s?\d/.test(m)) return 'fachwerk';
  if (/^TT/.test(m)) return 'tt';
  if (/^RT/.test(m)) return 'truss';
  if (/^GT/.test(m)) return 'gutter';
  if (/^P\s?\d/.test(m) || m === 'P') return 'purlin';
  if (/^(BB|BI|BR|RB|BM|DL|EB|LB|B)\s?[\d,.]/.test(m)) return 'beam';
  if (/^C\s?\d/.test(m)) return 'column';
  if (/^\d{2,3}\s?[XХ×]\s?\d{2,3}$/.test(m) || /^[FS]\s?\d/.test(m)) return 'socket';
  // A bare number as the mark, with a footing size beside it (გრავიტა: 135X135 / 1).
  if (/^\d+([.,]\d+)?$/.test(m) && /^1\d{2}\s?[XХ×]\s?\d{2,4}/.test(a)) return 'socket';
  return null;
}

/** The plant's type of a Buildable piece (its kind and mark), or null if the plant does not make it. */
export function typeOfBuildable(kind: SitePieceKind, mark: string): TypeId | null {
  const m = norm(mark);
  switch (kind) {
    case 'footing':
      return 'socket';
    case 'column':
      // Facade (Fachwerk) columns are marked ფ… or FK… in the design.
      return /^ფ|FK|FACHWERK/i.test(m) ? 'fachwerk' : 'column';
    case 'roofBeam':
      return 'truss';
    case 'gutter':
      return 'gutter';
    case 'purlin':
      return 'purlin';
    case 'beam':
    case 'groundBeam':
      // Ponichala's hollow-core floor slabs are beams in the design, marked HC.
      return /^TT/.test(m) ? 'tt' : /^HC/.test(m) ? 'slab' : 'beam';
    case 'slab':
      return 'slab';
    case 'wall':
      return 'wall';
    default:
      return null;
  }
}
