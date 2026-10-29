import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { defaultPlant } from '@/data/realPlant';
import { readSheets } from './sheet';
import { readJournal } from './journal';
import { journalInsight } from './insight';

it("reads the plant's year from its journal: on a day a type is cast, about the plant's pace; over the year, half or less", async () => {
  const [sheet] = await readSheets(readFileSync(new URL('../../files/ჩასხმები.xlsx', import.meta.url)));
  const j = readJournal(sheet!, { file: 'ჩასხმები.xlsx', today: '2026-10-30' });
  const x = journalInsight(j, defaultPlant())!;
  expect([x.from, x.to, x.workdays, x.idleWorkdays, x.sundaysCast, x.pieces]).toEqual(['2025-10-25', '2026-10-20', 309, 36, 5, 4038]);
  const t = Object.fromEntries(x.types.map((y) => [y.type, y]));
  expect(t.column).toMatchObject({ planPerDay: 3, pieces: 456, daysCast: 220, perWorkday: 1.5, perCastDay: 2.1, ofPlan: 50 });
  expect(t.purlin).toMatchObject({ planPerDay: 12, perCastDay: 12.7, mostInADay: 24, ofPlan: 53 });
  expect(t.fachwerk).toMatchObject({ daysCast: 96, ofPlan: 28 });
  expect(x.months.reduce((a, m) => a + m.pieces, 0)).toBe(4038);
});
