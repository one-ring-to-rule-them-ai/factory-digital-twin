/**
 * The calendar as the plant's own Excel file ("KMC გეგმა გრაფიკი"): one pair of rows per type
 * (the mark on top, the pieces that day below), one column per day, the project's colour in each
 * cell, Sundays red; then each project's colour and dates, and a start / finish table per project
 * and type. What the plant manager fills in by hand today, made from the plan.
 */
import ExcelJS from 'exceljs';
import { typeName, TYPE_IDS, type TypeId } from '@/data/realPlant';
import { addDays, isOff, type DailyPlan } from '@/plan/daily';
import type { GrafikState } from '@/grafik/model';
import { formatDate, lateWords } from '@/grafik/words';

const argb = (hex: string) => `FF${hex.replace('#', '').toUpperCase()}`;
const solid = (hex: string): ExcelJS.Fill => ({ type: 'pattern', pattern: 'solid', fgColor: { argb: argb(hex) } });
const thin: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: 'FFBFBFBF' } },
  left: { style: 'thin', color: { argb: 'FFBFBFBF' } },
  bottom: { style: 'thin', color: { argb: 'FFBFBFBF' } },
  right: { style: 'thin', color: { argb: 'FFBFBFBF' } },
};
const HEADER = '#548235';
const SUNDAY = '#FF0000';
const LABEL = '#FFFF00';
const dateValue = (iso: string) => new Date(`${iso}T00:00:00Z`);

export async function calendarXlsx(s: GrafikState, plan: DailyPlan, opts: { to?: string } = {}): Promise<Buffer> {
  const from = plan.from;
  const lastCast = Object.values(plan.busyUntil).sort().at(-1) ?? from;
  const to = opts.to ?? (lastCast > addDays(from, 13) ? lastCast : addDays(from, 13));
  const days: string[] = [];
  for (let d = from; d <= to && days.length < 400; d = addDays(d, 1)) days.push(d);
  const color = new Map(s.projects.map((p) => [p.id, p.color]));
  const name = new Map(s.projects.map((p) => [p.id, p.name]));
  const byDay = new Map(plan.days.map((d) => [d.date, d]));
  const types = TYPE_IDS.filter((t) => plan.days.some((d) => d.casts.some((c) => c.type === t)));

  const wb = new ExcelJS.Workbook();
  wb.creator = 'Pourline';
  const ws = wb.addWorksheet('Plant calendar', { views: [{ state: 'frozen', xSplit: 2, ySplit: 3 }], pageSetup: { orientation: 'landscape', fitToPage: true, fitToHeight: 0 } });
  ws.getColumn(1).width = 16;
  ws.getColumn(2).width = 11;
  for (let k = 0; k < days.length; k++) ws.getColumn(3 + k).width = 7;

  ws.getCell(1, 1).value = 'Plant calendar';
  ws.getCell(1, 1).font = { bold: true, size: 14 };
  ws.getCell(1, 3).value = `${formatDate(from, { year: true })} – ${formatDate(to, { year: true })} · Pourline`;
  ws.getCell(1, 3).font = { color: { argb: 'FF595959' } };

  const head = ws.getRow(3);
  head.getCell(1).value = 'Type';
  head.getCell(2).value = 'Quantity';
  days.forEach((d, k) => {
    const c = head.getCell(3 + k);
    c.value = dateValue(d);
    c.numFmt = 'dd.mm';
    c.fill = solid(isOff(s.plant, d) ? SUNDAY : HEADER);
    c.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 9 };
    c.alignment = { horizontal: 'center' };
  });
  for (const c of [head.getCell(1), head.getCell(2)]) c.font = { bold: true };

  let r = 4;
  for (const t of types) {
    const top = ws.getRow(r);
    const bottom = ws.getRow(r + 1);
    ws.mergeCells(r, 1, r + 1, 1);
    const label = top.getCell(1);
    label.value = typeName(t as TypeId);
    label.fill = solid(LABEL);
    label.font = { bold: true };
    label.alignment = { vertical: 'middle' };
    top.getCell(2).value = s.projects.reduce((a, p) => a + p.lines.filter((l) => l.type === t).reduce((x, l) => x + l.left, 0), 0);
    days.forEach((d, k) => {
      const c1 = top.getCell(3 + k);
      const c2 = bottom.getCell(3 + k);
      c1.border = thin;
      c2.border = thin;
      if (isOff(s.plant, d) && !byDay.get(d)?.casts.some((c) => c.type === t)) {
        c1.fill = solid(SUNDAY);
        c2.fill = solid(SUNDAY);
        return;
      }
      const casts = byDay.get(d)?.casts.filter((c) => c.type === t) ?? [];
      if (!casts.length) return;
      const main = [...casts].sort((a, b) => b.n - a.n)[0]!;
      const fill = solid(color.get(main.project) ?? '#D9D9D9');
      // The mark (or size) on top, as the plant writes it; empty when only the type is known.
      const marks = [...new Set(casts.flatMap((c) => c.marks.map((m) => m.mark)).filter(Boolean))];
      if (marks.length) c1.value = marks.slice(0, 3).join('/');
      c2.value = casts.length === 1 ? main.n : casts.map((c) => c.n).join('+');
      c1.fill = fill;
      c2.fill = fill;
      c1.font = { size: 8 };
      c2.font = { bold: true, size: 9 };
      c1.alignment = { horizontal: 'center' };
      c2.alignment = { horizontal: 'center' };
      if (casts.length > 1) c2.note = casts.map((c) => `${name.get(c.project) ?? c.project}: ${c.n}`).join('\n');
    });
    r += 2;
  }

  // The projects: colour, finish, customer's date.
  r += 1;
  ws.getCell(r, 1).value = 'Projects';
  ws.getCell(r, 1).font = { bold: true };
  r++;
  for (const id of plan.order) {
    const p = s.projects.find((x) => x.id === id);
    const o = plan.projects[id];
    if (!p || !o) continue;
    ws.getCell(r, 1).fill = solid(p.color);
    ws.getCell(r, 1).value = p.name;
    ws.getCell(r, 2).value = o.finish ? `Finishes ${formatDate(o.finish, { year: true })}` : 'Will not finish: no pace';
    ws.getCell(r, 2).alignment = { horizontal: 'left' };
    ws.mergeCells(r, 2, r, 6);
    ws.getCell(r, 7).value = p.due ? `Due ${formatDate(p.due, { year: true })}${o.late ? ` · ${lateWords(o.late)}` : ''}` : 'No due date';
    if (o.late) ws.getCell(r, 7).font = { color: { argb: 'FFC00000' }, bold: true };
    r++;
  }

  // Start and finish per project and type, side by side (as in their file).
  r += 1;
  let c0 = 1;
  const top = r;
  for (const id of plan.order) {
    const p = s.projects.find((x) => x.id === id);
    const o = plan.projects[id];
    if (!p || !o) continue;
    let rr = top;
    ws.getCell(rr, c0).value = p.name;
    ws.getCell(rr, c0).fill = solid(p.color);
    ws.getCell(rr, c0).font = { bold: true };
    ws.getCell(rr, c0 + 1).value = 'Start';
    ws.getCell(rr, c0 + 2).value = 'Finish';
    rr++;
    for (const t of TYPE_IDS) {
      const span = o.byType[t];
      if (!span) continue;
      ws.getCell(rr, c0).value = typeName(t);
      ws.getCell(rr, c0).fill = solid(p.color);
      for (const [k, v] of [[1, span.start], [2, span.finish]] as const) {
        const c = ws.getCell(rr, c0 + k);
        c.value = dateValue(v);
        c.numFmt = 'dd.mm.yyyy';
      }
      rr++;
    }
    c0 += 4;
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}
