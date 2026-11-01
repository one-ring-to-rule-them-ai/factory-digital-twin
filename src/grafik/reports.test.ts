import { describe, expect, it } from 'vitest';
import { buildGrafik, type GrafikEvent } from './model';

const events = (list: Pick<GrafikEvent, 'type' | 'data'>[]) => list.map((e, k) => ({ id: k + 1, at: '', who: 'owner', ...e })) as GrafikEvent[];

describe("the managers' daily forms", () => {
  it('keeps each site report and adds up what was installed', () => {
    const s = buildGrafik(
      events([
        { type: 'grafik.started', data: { mode: 'zero', date: '2026-11-02' } },
        { type: 'grafik.siteDay', data: { project: 'a', date: '2026-11-02', up: 6, missed: 2, reason: 'Wind' } },
        { type: 'grafik.siteDay', data: { project: 'a', date: '2026-11-03', up: 8, missed: 0 } },
      ]),
    );
    expect(s.sites.a).toMatchObject({ up: 14, delayed: 0 });
    expect(s.siteDays.map((d) => d.date)).toEqual(['2026-11-02', '2026-11-03']);
  });

  it('adds up the yard, and keeps the last place written', () => {
    const row = { project: 'a', type: 'column' as const };
    const s = buildGrafik(
      events([
        { type: 'grafik.started', data: { mode: 'zero', date: '2026-11-02' } },
        { type: 'grafik.yardDay', data: { date: '2026-11-02', rows: [{ ...row, ready: 5, acts: 5, out: 0, place: 'North' }] } },
        { type: 'grafik.yardDay', data: { date: '2026-11-03', rows: [{ ...row, ready: 1, acts: 0, out: 4 }] } },
      ]),
    );
    expect(s.yard['a|column']).toEqual({ ready: 6, acts: 5, out: 4, place: 'North' });
  });
});
