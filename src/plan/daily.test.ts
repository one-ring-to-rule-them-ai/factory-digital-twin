import { describe, expect, it } from 'vitest';
import { addDays, daysBetween, planDaily, priority, shifts, whyFinish, workdaysFor, type DailyPlant, type DailyProject } from './daily';
import { defaultPlant, typeOfBuildable, typeOfMark } from '@/data/realPlant';

const plant = (rates: DailyPlant['rates'], offDays = [0]): DailyPlant => ({ rates, offDays });
const project = (id: string, lines: DailyProject['lines'], due: string | null = null, order = 0): DailyProject => ({ id, name: id, due, order, lines });

describe('the real plant', () => {
  it('has the questionnaire numbers and Sunday off', () => {
    const p = defaultPlant();
    expect(p.rates).toMatchObject({ truss: 2, socket: 3, column: 3, gutter: 2, fachwerk: 4, purlin: 12, tt: 2 });
    expect(p.offDays).toEqual([0]);
    expect(p.rates.wall).toBe(0);
  });

  it('works out the questionnaire example: 100 Fachwerk at 4 a day are 25 working days', () => {
    expect(workdaysFor(100, 4)).toBe(25);
    // With three days off in between, 28 calendar days (their example)...
    const r = planDaily(plant({ fachwerk: 4 }, []), [project('a', [{ type: 'fachwerk', mark: 'FK', left: 100 }])], {
      from: '2026-11-02',
      extra: ['2026-11-05', '2026-11-12', '2026-11-19'].map((date) => ({ date, type: 'fachwerk' as const, n: 0 })),
    });
    expect(daysBetween('2026-11-02', r.projects.a!.finish!) + 1).toBe(28);
    // ...and with every Sunday off, the four Sundays it spans: 29.
    const s = planDaily(defaultPlant(), [project('a', [{ type: 'fachwerk', mark: 'FK', left: 100 }])], { from: '2026-11-02' });
    expect(s.projects.a!.finish).toBe('2026-11-30');
    expect(daysBetween('2026-11-02', s.projects.a!.finish!) + 1).toBe(29);
  });

  it('reads the journal marks and Buildable kinds as the plant types', () => {
    expect(['RT1', 'C2.2', 'GT5', 'P1', 'P 1', 'FCK4', 'C.FK 7', 'PBFK', 'TT2', 'BB1,1', '135x135', '145X135'].map((m) => typeOfMark(m))).toEqual([
      'truss',
      'column',
      'gutter',
      'purlin',
      'purlin',
      'fachwerk',
      'fachwerk',
      'fachwerk',
      'tt',
      'beam',
      'socket',
      'socket',
    ]);
    expect(typeOfMark('1', '135X135')).toBe('socket');
    expect(typeOfMark('ფილა')).toBe('slab');
    expect(typeOfMark('???')).toBeNull();
    expect(typeOfBuildable('column', 'ფ-12')).toBe('fachwerk');
    expect(typeOfBuildable('beam', 'TT-1694n')).toBe('tt');
    expect(typeOfBuildable('roofBeam', 'IB1')).toBe('truss');
    expect(typeOfBuildable('steelBeam', 'S1')).toBeNull();
  });
});

describe('the daily calculator', () => {
  it('puts the nearest customer date first and gives the rest of the day to the next project', () => {
    const r = planDaily(plant({ column: 3 }), [project('late', [{ type: 'column', mark: 'C1', left: 4 }], '2027-01-01', 0), project('soon', [{ type: 'column', mark: 'C9', left: 2 }], '2026-12-01', 1)], {
      from: '2026-11-02',
    });
    expect(r.order).toEqual(['soon', 'late']);
    expect(r.days[0]!.casts).toEqual([
      { project: 'soon', type: 'column', n: 2, marks: [{ mark: 'C9', n: 2 }], m3: null },
      { project: 'late', type: 'column', n: 1, marks: [{ mark: 'C1', n: 1 }], m3: null },
    ]);
    expect(r.projects.soon!.finish).toBe('2026-11-02');
    expect(r.projects.late!.finish).toBe('2026-11-03');
  });

  it('skips Sundays, works a Sunday only for the extra work given, and counts concrete', () => {
    const r = planDaily(plant({ purlin: 12, column: 3 }), [project('a', [{ type: 'purlin', mark: 'P1', left: 30, m3: 0.5 }, { type: 'column', mark: 'C1', left: 9 }])], {
      from: '2026-10-31', // a Saturday
      extra: [{ date: '2026-11-01', type: 'purlin', n: 12 }],
    });
    expect(r.days.map((d) => [d.date, d.off, d.casts.map((c) => `${c.type}:${c.n}`).join(' ')])).toEqual([
      ['2026-10-31', false, 'column:3 purlin:12'],
      ['2026-11-01', false, 'purlin:12'],
      ['2026-11-02', false, 'column:3 purlin:6'],
      ['2026-11-03', false, 'column:3'],
    ]);
    expect(r.days[0]!.casts.find((c) => c.type === 'purlin')!.m3).toBe(6);
    expect(r.projects.a!.last).toBe('column');
  });

  it('cannot finish a project that needs a type the plant has no pace for', () => {
    const r = planDaily(plant({ column: 3 }), [project('a', [{ type: 'column', mark: 'C1', left: 3 }, { type: 'beam', mark: 'B1', left: 2 }])], { from: '2026-11-02' });
    expect(r.projects.a!.finish).toBeNull();
    expect(r.projects.a!.stuck).toEqual(['beam']);
    expect(r.days).toHaveLength(1);
  });

  it('says what a new project does to the others, and why it ends when it does', () => {
    const p = plant({ purlin: 12, column: 3 });
    const a = project('a', [{ type: 'purlin', mark: 'P1', left: 120 }], '2026-12-01', 0);
    const b = project('b', [{ type: 'purlin', mark: 'P', left: 24 }, { type: 'column', mark: 'C', left: 3 }], '2027-01-01', 1);
    const before = planDaily(p, [a], { from: '2026-11-02' });
    const after = planDaily(p, [a, b], { from: '2026-11-02' });
    expect(shifts(before, after)).toEqual([
      { id: 'a', before: '2026-11-12', after: '2026-11-12', days: 0 },
      { id: 'b', before: null, after: '2026-11-14', days: null },
    ]);
    expect(whyFinish(after, p, 'b')).toEqual({ type: 'purlin', n: 24, perDay: 12, after: ['a'], waitsUntil: '2026-11-12' });
    // b first: a moves two working days later.
    const first = planDaily(p, [{ ...b, due: '2026-11-20' }, a], { from: '2026-11-02' });
    expect(shifts(after, first).find((s) => s.id === 'a')).toEqual({ id: 'a', before: '2026-11-12', after: '2026-11-14', days: 2 });
    expect(after.projects.b!.late).toBe(0);
    expect(planDaily(p, [{ ...b, due: '2026-11-10' }], { from: '2026-11-02' }).projects.b!.late).toBe(0);
  });

  it('orders projects without a customer date last, in the order they came in', () => {
    const list = [project('x', [], null, 0), project('y', [], '2027-02-01', 1), project('z', [], null, 2), project('w', [], '2026-12-01', 3)];
    expect(priority(list).map((p) => p.id)).toEqual(['w', 'y', 'x', 'z']);
  });

  // The plant's own plan (files/KMC გეგმა გრაფიკი გაერთიანებულლი.xlsx), KMC: the same arithmetic
  // gives the same dates. Their paces there: purlins 12, trusses 1, Fachwerk 4 every other day,
  // footings 2 on weekdays only.
  it('gives the dates of the plant\'s own KMC plan from its starts and paces', () => {
    const one = (type: 'purlin' | 'truss' | 'fachwerk' | 'socket', n: number, perDay: number, from: string, off = [0]) =>
      planDaily(plant({ [type]: perDay }, off), [project('kmc', [{ type, mark: '', left: n }])], { from }).projects.kmc!.finish!;
    expect(one('purlin', 288, 12, '2026-10-03')).toBe('2026-10-30');
    expect(one('socket', 47, 2, '2026-09-15', [0, 6])).toBe('2026-10-16');
    expect(Math.abs(daysBetween('2026-11-06', one('truss', 29, 1, '2026-10-03')))).toBeLessThanOrEqual(1);
    expect(Math.abs(daysBetween('2026-10-30', one('fachwerk', 45, 2, '2026-10-06')))).toBeLessThanOrEqual(1);
  });

  it('is fast enough for every what-if: a big project with everything else in a few milliseconds', () => {
    const lines = [
      { type: 'purlin' as const, mark: 'P', left: 1720 },
      { type: 'column' as const, mark: 'C', left: 289 },
      { type: 'socket' as const, mark: 'F', left: 377 },
      { type: 'truss' as const, mark: 'IB', left: 184 },
    ];
    const list = Array.from({ length: 8 }, (_, k) => project(`p${k}`, lines, addDays('2027-01-01', k * 30), k));
    const t0 = performance.now();
    const r = planDaily(defaultPlant(), list, { from: '2026-10-30' });
    expect(performance.now() - t0).toBeLessThan(500);
    expect(Object.values(r.projects).every((o) => o.finish)).toBe(true);
  });
});
