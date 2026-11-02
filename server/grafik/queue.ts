/**
 * The quantities file (2025 chamosaskhmeli.xlsx): what each project needs, by type. One column per
 * project (its name in the header row), one row per type ("კოლონა 60x60", "ფერმა", "გრძივი"...);
 * a column without a name is the total. Sizes become the mark ("60x60").
 */
import type { TypeId } from '@/data/realPlant';
import type { GrafikLine } from '@/grafik/model';
import { cellNumber, cellText, type Sheet } from './sheet';

export interface QueueProject {
  name: string;
  lines: GrafikLine[];
}

const WORDS: [RegExp, TypeId][] = [
  [/^სოკეტ/, 'socket'],
  [/^(კოლონა|სვეტი)/, 'column'],
  [/^ფერმ/, 'truss'],
  [/^(გატერ|წყალმიმღებ)/, 'gutter'],
  [/^გრძივ/, 'purlin'],
  [/^ფახვერკ/, 'fachwerk'],
  [/^კოჭ/, 'beam'],
  [/^TT/i, 'tt'],
  [/^ფილ/, 'slab'],
];

export function readQueue(sheet: Sheet): { projects: QueueProject[]; problems: string[] } {
  const rows = sheet.rows;
  // The header: the first row with two or more names after column A.
  const hr = rows.findIndex((r) => r.slice(1).filter((v) => /\p{L}/u.test(cellText(v))).length >= 2);
  if (hr < 0) throw new Error('პროექტების სახელები ვერ ვიპოვე (პირველი სტრიქონი: პროექტები, სვეტი A: ტიპები).');
  const header = rows[hr]!;
  const cols = header.map((v, c) => ({ c, name: cellText(v) })).filter((x) => x.c > 0 && x.name && !/^(სულ|ჯამი|total)$/i.test(x.name));
  const projects: QueueProject[] = cols.map((x) => ({ name: x.name, lines: [] }));
  const problems: string[] = [];
  for (let r = hr + 1; r < rows.length; r++) {
    const row = rows[r] ?? [];
    const label = cellText(row[0]);
    if (!label) continue;
    const type = WORDS.find(([re]) => re.test(label))?.[1];
    const size = /(\d+\s*[xXхХ×]\s*\d+)/.exec(label)?.[1]?.replace(/\s+/g, '').replace(/[хХ×]/g, 'x') ?? '';
    const any = cols.some((x) => (cellNumber(row[x.c]) ?? 0) > 0);
    if (!type) {
      if (any) problems.push(`სტრიქონი ${r + 1}: „${label}“ — ტიპი ვერ გავიგე`);
      continue;
    }
    cols.forEach((x, k) => {
      const n = Math.round(cellNumber(row[x.c]) ?? 0);
      if (n > 0) projects[k]!.lines.push({ type, mark: size, total: n, left: n });
    });
  }
  return { projects: projects.filter((p) => p.lines.length), problems };
}
