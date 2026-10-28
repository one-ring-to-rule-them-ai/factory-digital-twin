/**
 * The plant's casting journal (ჩასხმები.xlsx): one section per project (its name in column A),
 * one row per mark: size or length (A), mark (B), total (C), left (D, "დარჩენილი"), made (E,
 * "მზა"), then one column per day with the pieces cast that day. It is filled in by hand, so:
 * day headers are numbers like 25.1 (25 October) or text like "1,1,26"; "left" can be negative
 * (more cast than planned): what is left is counted per mark, never below zero; rows the app
 * cannot read are listed, not dropped quietly.
 */
import { isTypeId, typeOfMark, typeName, TYPE_IDS, type TypeId } from '@/data/realPlant';
import { addDays, daysBetween, weekday } from '@/plan/daily';
import type { GrafikLine, JournalInfo } from '@/grafik/model';
import { cellNumber, cellText, type CellValue, type Sheet } from './sheet';

export interface JournalProject {
  name: string;
  lines: GrafikLine[];
  /** Pieces made so far (column E), and the day of its last cast. */
  made: number;
  lastCast: string | null;
}

export interface JournalFact {
  date: string;
  project: string;
  type: TypeId;
  n: number;
}

export interface Journal {
  info: JournalInfo;
  /** Every project in the journal, finished ones too (nothing left). */
  projects: JournalProject[];
  facts: JournalFact[];
}

const TYPE_WORDS = ['სოკეტი', 'სვეტი', 'კოლონა', 'ფერმა', 'წყალმიმღები', 'გატერი', 'გრძივი', 'ფახვერკი', 'კოჭი', 'ფილა', 'კედელი'];

/** Column A starts a project when it is a name: it starts with a letter and is not a type word. */
function isName(v: CellValue | undefined): boolean {
  const s = cellText(v);
  return /^[\p{L}]/u.test(s) && !TYPE_WORDS.some((w) => s.startsWith(w)) && !/^[XxХх×]/.test(s);
}

/** What a day header can mean: day and month candidates (and the year, if written). */
function headerDates(v: CellValue | undefined): { d: number; m: number; y?: number }[] {
  if (v instanceof Date) return [{ d: v.getUTCDate(), m: v.getUTCMonth() + 1, y: v.getUTCFullYear() }];
  const s = typeof v === 'number' ? String(v) : cellText(v);
  const parts = s.split(/[.,/\-\s]+/).filter(Boolean);
  if (parts.length < 2 || !parts.every((p) => /^\d+$/.test(p))) return [];
  const d = Number(parts[0]);
  const raw = parts[1]!;
  const y = parts[2] ? (parts[2].length === 2 ? 2000 + Number(parts[2]) : Number(parts[2])) : undefined;
  // 25.1 is a number: "25.10" lost its trailing zero.
  const months = typeof v === 'number' && raw.length === 1 ? [Number(raw) * 10, Number(raw)] : [Number(raw)];
  return months.filter((m) => m >= 1 && m <= 12 && d >= 1 && d <= 31).map((m) => ({ d, m, ...(y ? { y } : {}) }));
}

const iso = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

/**
 * The date of each day column. The columns are consecutive days, so the first column's date is
 * the one most headers agree with; between equals, the one whose last day is nearest to `today`.
 */
export function dayColumns(headers: readonly (CellValue | undefined)[], today: string): (string | null)[] {
  const cands = headers.map(headerDates);
  const year = Number(today.slice(0, 4));
  const starts = new Set<string>();
  cands.slice(0, 40).forEach((list, k) => {
    for (const c of list) for (const y of c.y ? [c.y] : [year - 2, year - 1, year, year + 1]) starts.add(addDays(iso(y, c.m, c.d), -k));
  });
  let best: { start: string; score: number; dist: number } | null = null;
  for (const start of starts) {
    let score = 0;
    cands.forEach((list, k) => {
      const date = addDays(start, k);
      const [y, m, d] = date.split('-').map(Number) as [number, number, number];
      if (list.some((c) => c.d === d && c.m === m && (!c.y || c.y === y))) score++;
    });
    const dist = Math.abs(daysBetween(today, addDays(start, headers.length - 1)));
    if (!best || score > best.score || (score === best.score && dist < best.dist)) best = { start, score, dist };
  }
  if (!best || best.score < Math.min(3, cands.filter((c) => c.length).length)) return headers.map(() => null);
  return headers.map((_, k) => addDays(best!.start, k));
}

export function readJournal(sheet: Sheet, opts: { file: string; today: string }): Journal {
  const rows = sheet.rows;
  // The header row has "დარჩენილი" (left) and "მზა" (made).
  const hr = rows.findIndex((r) => r.some((v) => cellText(v) === 'დარჩენილი'));
  if (hr < 0) throw new Error('ეს ჟურნალი არ ჩანს: სვეტი „დარჩენილი“ ვერ ვიპოვე.');
  const header = rows[hr]!;
  const leftCol = header.findIndex((v) => cellText(v) === 'დარჩენილი');
  const madeCol = header.findIndex((v) => cellText(v) === 'მზა');
  const totalCol = leftCol - 1;
  const markCol = totalCol - 1;
  const sizeCol = markCol - 1;
  if (sizeCol < 0) throw new Error('ჟურნალის სვეტები ისე არ არის, როგორც ველოდით (A ზომა, B მარკა, C სულ, D დარჩენილი, E მზა).');
  const firstDay = Math.max(leftCol, madeCol) + 1;
  const width = Math.max(...rows.map((r) => r.length));
  const dates = dayColumns(Array.from({ length: width - firstDay }, (_, k) => header[firstDay + k]), opts.today);

  const projects: JournalProject[] = [];
  const facts = new Map<string, JournalFact>();
  const problems: string[] = [];
  let cur: JournalProject | null = null;
  let read = 0;
  for (let r = hr + 1; r < rows.length; r++) {
    const row = rows[r] ?? [];
    const a = row[sizeCol];
    if (isName(a)) {
      cur = { name: cellText(a), lines: [], made: 0, lastCast: null };
      projects.push(cur);
    }
    const mark = cellText(row[markCol]);
    if (!mark) continue;
    if (!cur) {
      problems.push(`სტრიქონი ${r + 1}: ${mark} — პროექტის სახელის გარეშე`);
      continue;
    }
    const type = typeOfMark(mark, isName(a) ? null : (a as string | number | null));
    if (!type) {
      problems.push(`${cur.name}, სტრიქონი ${r + 1}: „${mark}“ — ტიპი ვერ გავიგე`);
      cur.made += Math.max(0, Math.round(cellNumber(row[madeCol]) ?? 0));
      continue;
    }
    read++;
    const total = Math.max(0, Math.round(cellNumber(row[totalCol]) ?? 0));
    const leftRaw = cellNumber(row[leftCol]);
    const made = Math.max(0, Math.round(cellNumber(row[madeCol]) ?? 0));
    const left = Math.max(0, Math.round(leftRaw ?? total - made));
    cur.lines.push({ type, mark: mark.replace(/\s+/g, ' '), total: Math.max(total, left), left });
    cur.made += made;
    for (let k = 0; k < dates.length; k++) {
      const n = cellNumber(row[firstDay + k]);
      const date = dates[k];
      if (!date || !n || n <= 0) continue;
      const key = `${date}|${cur.name}|${type}`;
      const f = facts.get(key) ?? { date, project: cur.name, type, n: 0 };
      f.n += n;
      facts.set(key, f);
      if (!cur.lastCast || date > cur.lastCast) cur.lastCast = date;
    }
  }
  const list = [...facts.values()].sort((x, y) => x.date.localeCompare(y.date));
  const lastDate = list.at(-1)?.date ?? null;
  return { info: { file: opts.file, lastDate, ...paceOf(list, lastDate), rows: read, problems }, projects: projects.filter((p) => p.lines.length), facts: list };
}

/** Pieces a working day per type over the 12 weeks up to the journal's last day, and the most in a day. */
export function paceOf(facts: readonly JournalFact[], lastDate: string | null, weeks = 12): Pick<JournalInfo, 'pace' | 'most'> {
  const pace: JournalInfo['pace'] = {};
  const most: JournalInfo['most'] = {};
  if (!lastDate) return { pace, most };
  const from = addDays(lastDate, -7 * weeks + 1);
  let workdays = 0;
  for (let d = from; d <= lastDate; d = addDays(d, 1)) if (weekday(d) !== 0) workdays++;
  const perDay = new Map<string, number>();
  for (const f of facts) {
    if (f.date < from || f.date > lastDate) continue;
    pace[f.type] = (pace[f.type] ?? 0) + f.n;
    const k = `${f.date}|${f.type}`;
    perDay.set(k, (perDay.get(k) ?? 0) + f.n);
  }
  for (const t of TYPE_IDS) if (pace[t] != null) pace[t] = Math.round((pace[t]! / workdays) * 10) / 10;
  for (const [k, n] of perDay) {
    const t = k.split('|')[1]!;
    if (isTypeId(t)) most[t] = Math.max(most[t] ?? 0, n);
  }
  return { pace, most };
}

/** "სვეტი 72, გრძივი 756" for a project's lines (what is left). */
export const linesText = (lines: readonly GrafikLine[]) => {
  const m = new Map<TypeId, number>();
  for (const l of lines) if (l.left > 0) m.set(l.type, (m.get(l.type) ?? 0) + l.left);
  return [...m].map(([t, n]) => `${typeName(t)} ${n}`).join(', ');
};
