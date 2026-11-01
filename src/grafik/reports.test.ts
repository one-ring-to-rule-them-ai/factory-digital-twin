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
});
