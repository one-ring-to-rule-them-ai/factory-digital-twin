/**
 * What the plant's journal (ჩასხმები.xlsx) says about the plant itself, set against the plant's own
 * numbers (the questionnaire's pieces a day): for each type, how many working days it was cast on,
 * how many a working day on average, how many on a day it was cast, the most in one day; how many
 * working days nothing at all was cast; each month's pieces. Plain counts over the journal's facts,
 * nothing estimated. Working day: not a Sunday.
 */
import { typeName, TYPE_IDS, type RealPlant, type TypeId } from '@/data/realPlant';
import { addDays, weekday } from '@/plan/daily';
import type { Journal } from './journal';

export interface TypeInsight {
  type: TypeId;
  name: string;
  /** The plant's own number (questionnaire), pieces a day. */
  planPerDay: number;
  pieces: number;
  /** Working days it was cast on. */
  daysCast: number;
  /** Pieces per working day over the whole journal. */
  perWorkday: number;
  /** Pieces on a day it was cast. */
  perCastDay: number;
  mostInADay: number;
  /** perWorkday against planPerDay, %. */
  ofPlan: number | null;
}

export interface JournalInsight {
  from: string;
  to: string;
  workdays: number;
  /** Working days with nothing cast at all. */
  idleWorkdays: number;
  /** Sundays something was cast on. */
  sundaysCast: number;
  pieces: number;
  types: TypeInsight[];
  months: { month: string; pieces: number; workdaysCast: number }[];
  projects: { name: string; made: number; left: number; lastCast: string | null }[];
}

const r1 = (x: number) => Math.round(x * 10) / 10;

export function journalInsight(j: Journal, plant: RealPlant): JournalInsight | null {
  const facts = j.facts;
  if (!facts.length) return null;
  const from = facts[0]!.date;
  const to = facts.at(-1)!.date;
  let workdays = 0;
  for (let d = from; d <= to; d = addDays(d, 1)) if (weekday(d) !== 0) workdays++;

  const dayAny = new Set<string>();
  const byType = new Map<TypeId, { pieces: number; days: Map<string, number> }>();
  const months = new Map<string, { pieces: number; days: Set<string> }>();
  for (const f of facts) {
    dayAny.add(f.date);
    const t = byType.get(f.type) ?? { pieces: 0, days: new Map() };
    t.pieces += f.n;
    t.days.set(f.date, (t.days.get(f.date) ?? 0) + f.n);
    byType.set(f.type, t);
    const m = months.get(f.date.slice(0, 7)) ?? { pieces: 0, days: new Set() };
    m.pieces += f.n;
    m.days.add(f.date);
    months.set(f.date.slice(0, 7), m);
  }
  const castDays = [...dayAny];
  const sundaysCast = castDays.filter((d) => weekday(d) === 0).length;
  const idleWorkdays = workdays - (castDays.length - sundaysCast);

  const types = TYPE_IDS.filter((t) => byType.has(t)).map((type): TypeInsight => {
    const t = byType.get(type)!;
    const planPerDay = plant.rates[type] ?? 0;
    const perWorkday = r1(t.pieces / workdays);
    return {
      type,
      name: typeName(type),
      planPerDay,
      pieces: t.pieces,
      daysCast: t.days.size,
      perWorkday,
      perCastDay: r1(t.pieces / t.days.size),
      mostInADay: Math.max(...t.days.values()),
      ofPlan: planPerDay ? Math.round((perWorkday / planPerDay) * 100) : null,
    };
  });

  return {
    from,
    to,
    workdays,
    idleWorkdays,
    sundaysCast,
    pieces: facts.reduce((a, f) => a + f.n, 0),
    types,
    months: [...months].map(([month, m]) => ({ month, pieces: m.pieces, workdaysCast: [...m.days].filter((d) => weekday(d) !== 0).length })),
    projects: j.projects.map((p) => ({ name: p.name, made: p.made, left: p.lines.reduce((a, l) => a + l.left, 0), lastCast: p.lastCast })),
  };
}
