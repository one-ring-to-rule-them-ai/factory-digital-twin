/**
 * Excel files in and out (exceljs, on the server only). A sheet is read into a plain grid of
 * values, so the readers (journal.ts, queue.ts) are plain functions over rows.
 */
import ExcelJS from 'exceljs';

export type CellValue = string | number | Date | null;

export interface Sheet {
  name: string;
  /** rows[r][c], 0-based; missing cells are null. */
  rows: CellValue[][];
}

/** A cell's value as text, number or date (formulas give their result, rich text its text). */
function plain(v: ExcelJS.CellValue): CellValue {
  if (v == null) return null;
  if (typeof v === 'number' || typeof v === 'string') return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (v instanceof Date) return v;
  const o = v as unknown as Record<string, unknown>;
  if ('result' in o) return plain(o.result as ExcelJS.CellValue);
  if ('richText' in o && Array.isArray(o.richText)) return (o.richText as { text: string }[]).map((t) => t.text).join('');
  if ('text' in o && typeof o.text === 'string') return o.text;
  if ('error' in o) return null;
  return null;
}

export async function readSheets(data: ArrayBuffer | Uint8Array): Promise<Sheet[]> {
  const wb = new ExcelJS.Workbook();
  const buf = data instanceof Uint8Array ? data : new Uint8Array(data);
  await wb.xlsx.load(buf as unknown as ExcelJS.Buffer);
  return wb.worksheets.map((ws) => {
    const rows: CellValue[][] = [];
    ws.eachRow({ includeEmpty: true }, (row, r) => {
      const out: CellValue[] = [];
      row.eachCell({ includeEmpty: true }, (cell, c) => {
        out[c - 1] = plain(cell.value);
      });
      rows[r - 1] = Array.from({ length: out.length }, (_, k) => out[k] ?? null);
    });
    return { name: ws.name, rows: Array.from({ length: rows.length }, (_, k) => rows[k] ?? []) };
  });
}

export const cellText = (v: CellValue | undefined): string => (v == null ? '' : v instanceof Date ? v.toISOString().slice(0, 10) : String(v).trim());
export const cellNumber = (v: CellValue | undefined): number | null => {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && /^-?\d+([.,]\d+)?$/.test(v.trim())) return Number(v.trim().replace(',', '.'));
  return null;
};
