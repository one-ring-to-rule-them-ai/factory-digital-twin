/**
 * The company's own Excel files (files/), read for the interviewer. People's names, personal
 * numbers, contacts, pay and bank details are hidden: the columns stay, so the shape of their
 * reports is seen, but not what is private.
 */
import { readFile, readdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { cellText, readSheets } from '../grafik/sheet';

/** Column headers whose values are private. */
const PRIVATE = /გვარ|სახელ|სახ\.|პ\/ნ|ტელ|საკონტაქტო|ტარიფ|ჯამი|ღირებულ|ხელფას|ანაზღაურ|თანხა|ბანკ|ბარათ|IBAN|name|salary|phone/i;

export async function listFiles(dir: string): Promise<string[]> {
  return (await readdir(dir)).filter((f) => f.endsWith('.xlsx')).sort();
}

/** A file's sheets as text rows: headers kept, private columns shown as •. */
export async function readCompanyFile(dir: string, name: string, opts: { sheet?: string; from?: number; rows?: number } = {}): Promise<string> {
  const path = resolve(dir, name);
  if (!path.startsWith(resolve(dir)) || !path.endsWith('.xlsx')) throw new Error('Only .xlsx files in files/');
  const sheets = await readSheets(await readFile(path));
  const from = Math.max(0, opts.from ?? 0);
  const n = Math.min(80, Math.max(1, opts.rows ?? 25));
  const out: string[] = [];
  for (const s of sheets) {
    if (opts.sheet && s.name.trim() !== opts.sheet.trim()) continue;
    const hidden = new Set<number>();
    for (const row of s.rows.slice(0, 15)) row.forEach((v, c) => PRIVATE.test(cellText(v)) && hidden.add(c));
    out.push(`## Sheet "${s.name}" (${s.rows.length} rows; rows ${from}–${Math.min(s.rows.length, from + n) - 1})`);
    s.rows.slice(from, from + n).forEach((row, i) => {
      const cells = row.map((v, c) => {
        const t = cellText(v);
        // The header itself stays; values under it are hidden.
        return hidden.has(c) && t && !PRIVATE.test(t) ? '•' : t;
      });
      if (cells.some(Boolean)) out.push(`${from + i}: ${cells.join(' | ')}`);
    });
  }
  return out.join('\n') || 'No such sheet.';
}

export const filesDir = (repo: string) => join(repo, 'files');
