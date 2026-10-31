import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import { readSheets } from './sheet';
import { dayColumns, readJournal } from './journal';
import { readQueue } from './queue';
import { buildableProject } from './buildable';
import { calendarXlsx } from './export';
import { buildGrafik, grafikPlan, leftOf, type GrafikEvent, type GrafikEventData, type GrafikEventType } from '@/grafik/model';

const file = (name: string) => readFileSync(new URL(`../../files/${name}`, import.meta.url));
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

let seq = 0;
const ev = <T extends GrafikEventType>(type: T, data: GrafikEventData[T]): GrafikEvent => ({ id: ++seq, at: '', type, data, who: 'owner' }) as GrafikEvent;

describe("the plant's journal (ჩასხმები.xlsx)", async () => {
  const [sheet] = await readSheets(file('ჩასხმები.xlsx'));
  const j = readJournal(sheet!, { file: 'ჩასხმები.xlsx', today: '2026-10-30' });
  const byName = Object.fromEntries(j.projects.map((p) => [p.name, p]));

  it('reads the day headers as dates, even "25.1" and "1,1,26"', () => {
    expect(dayColumns([25.1, 26.1, 31.1, 1.11, 2.11], '2026-10-30')).toEqual(['2025-10-25', '2025-10-26', '2025-10-27', '2025-10-28', '2025-10-29'].map(() => expect.any(String)));
    expect(dayColumns([30.12, 31.12, '1,1,26', '2,1,26', 3.01], '2026-10-30')).toEqual(['2025-12-30', '2025-12-31', '2026-01-01', '2026-01-02', '2026-01-03']);
    expect(j.facts[0]!.date >= '2025-10-25').toBe(true);
    expect(j.info.lastDate).toBe('2026-10-20');
  });

  it('finds every project and the totals of docs/client-files.md', () => {
    expect(j.projects.map((p) => p.name)).toEqual(['ბორჯომი', 'საწარმო', 'alta', 'გრავიტა', 'საგურამო', 'საწყობი', 'სითიზენი', 'ფონიჭალა', 'კინოსტუდია 1', 'კინოსტუდია 2', 'KMC']);
    expect(byName['ბორჯომი']!.made).toBe(1468);
    expect(byName.KMC!.made).toBe(281);
    expect(sum(j.projects.map((p) => p.made))).toBe(4038);
  });

  it('counts what is left per mark, never below zero', () => {
    const left = Object.fromEntries(j.projects.filter((p) => leftOf(p) > 0).map((p) => [p.name, leftOf(p)]));
    // alta's "215" adds the minus rows in; its P 1 still has 240 to cast.
    expect(left).toEqual({ ბორჯომი: 16, alta: 240, გრავიტა: 32, საწყობი: 845, ფონიჭალა: 696, KMC: 118 });
    const kmc = byName.KMC!.lines.filter((l) => l.left > 0);
    expect(kmc.filter((l) => l.type === 'purlin').map((l) => [l.mark, l.left])).toEqual([['P1', 78], ['P3', 6]]);
    expect(kmc.find((l) => l.type === 'socket')).toMatchObject({ mark: '135x135', left: 3 });
  });

  it("measures the plant's real pace and its busiest days", () => {
    expect(j.info.most.purlin).toBe(24);
    expect(j.info.pace.purlin).toBeGreaterThan(8);
    expect(j.info.pace.purlin).toBeLessThan(14);
    expect(j.info.problems).toEqual([]);
  });
});

describe('the quantities file (2025 chamosaskhmeli.xlsx)', async () => {
  const [sheet] = await readSheets(file('2025 chamosaskhmeli (1).xlsx'));
  const q = readQueue(sheet!);
  it('reads each project by type, sizes as marks', () => {
    expect(q.projects.map((p) => p.name)).toEqual(['ფონიჭალა I', 'ფონიჭალა II', 'gamarjveba', 'TLC', 'ზუმერი', 'მაქსიმ']);
    const t = (name: string, type: string) => sum(q.projects.find((p) => p.name === name)!.lines.filter((l) => l.type === type).map((l) => l.total));
    expect([t('ფონიჭალა I', 'column'), t('ფონიჭალა I', 'truss'), t('ფონიჭალა I', 'purlin'), t('ფონიჭალა I', 'gutter'), t('ფონიჭალა I', 'beam'), t('ფონიჭალა I', 'fachwerk')]).toEqual([72, 72, 756, 84, 60, 68]);
    expect(q.projects.find((p) => p.name === 'TLC')!.lines.filter((l) => l.type === 'column').map((l) => l.mark)).toEqual(['60x60', '70x60']);
    const all = (type: string) => sum(q.projects.flatMap((p) => p.lines.filter((l) => l.type === type).map((l) => l.total)));
    expect([all('truss'), all('purlin'), all('gutter'), all('beam'), all('fachwerk')]).toEqual([229, 2433, 264, 110, 292]);
    expect(q.problems).toEqual([]);
  });
});

describe('projects from Buildable', () => {
  it('counts Nikora as the plant counts: by its types, with concrete', () => {
    const n = buildableProject('nikora')!;
    expect(n.pieces).toBe(3142);
    expect(Object.fromEntries(n.byType.map((x) => [x.type, x.n]))).toEqual({ socket: 377, column: 289, fachwerk: 138, truss: 184, purlin: 1720, beam: 251, tt: 166 });
    expect(n.plantPieces).toBe(3125);
    expect(n.m3).toBeGreaterThan(1000);
    expect(n.lines.every((l) => l.m3 && l.m3 > 0)).toBe(true);
    // The footings come first: the site needs them first.
    expect(n.lines[0]!.type).toBe('socket');
  });
});

describe('the Excel calendar', () => {
  it("writes the plan in the plant's format and reads back", async () => {
    const s = buildGrafik([
      ev('grafik.started', { mode: 'zero', date: '2026-10-30' }),
      ev('grafik.project', { id: 'kmc', name: 'KMC', due: '2026-11-20', color: '#A9D08E', source: 'manual', lines: [{ type: 'purlin', mark: 'P1', total: 30, left: 30 }, { type: 'column', mark: '60X60', total: 4, left: 4 }] }),
      ev('grafik.project', { id: 'tlc', name: 'TLC', due: '2026-12-20', color: '#FFD966', source: 'manual', lines: [{ type: 'column', mark: '70X60', total: 5, left: 5 }] }),
    ]);
    const buf = await calendarXlsx(s, grafikPlan(s));
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as unknown as ExcelJS.Buffer);
    const ws = wb.worksheets[0]!;
    expect(ws.name).toBe('გეგმა-გრაფიკი');
    expect(ws.getCell('A3').value).toBe('ტიპი');
    expect((ws.getCell('C3').value as Date).toISOString().slice(0, 10)).toBe('2026-10-30');
    // Sunday 1 November is red; the first rows are the columns (60X60 then 70X60).
    expect((ws.getCell('E3').fill as ExcelJS.FillPattern).fgColor?.argb).toBe('FFFF0000');
    expect(ws.getCell('A4').value).toBe('სვეტი');
    expect(ws.getCell('C4').value).toBe('60X60');
    expect(ws.getCell('C5').value).toBe(3);
    expect((ws.getCell('C5').fill as ExcelJS.FillPattern).fgColor?.argb).toBe('FFA9D08E');
    expect(ws.getCell('D5').value).toBe('1+2');
    expect(ws.getCell('A6').value).toBe('გრძივი');
    const text = JSON.stringify(ws.getSheetValues());
    expect(text).toContain('მორჩება');
    expect(text).toContain('დასრულება');
  });
});
