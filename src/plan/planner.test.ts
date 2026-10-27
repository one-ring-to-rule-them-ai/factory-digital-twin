import { describe, expect, it } from 'vitest';
import { plantFromZero } from '@/data/sites';
import { idealNeedTimes } from './needDates';
import { PLAN_START, baseSetup, simulate } from './planner';

describe('erection order', () => {
  it('builds the whole building step by step: every footing before the first column, every column before the first purlin', () => {
    for (const site of plantFromZero.sites!) {
      const at = (kind: string, last: boolean) => {
        const ks = site.order.map((i, k) => (site.pieces[i]!.kind === kind ? k : -1)).filter((k) => k >= 0);
        return last ? Math.max(...ks) : Math.min(...ks);
      };
      expect(at('footing', true)).toBeLessThan(at('column', false));
      expect(at('column', true)).toBeLessThan(at('purlin', false));
    }
  });
});

describe('need dates', () => {
  it('follow the erection order and stay inside site working hours', () => {
    for (const site of plantFromZero.sites!) {
      const need = idealNeedTimes(site, PLAN_START);
      for (let k = 1; k < site.order.length; k++) expect(need[site.order[k]!]!).toBeGreaterThanOrEqual(need[site.order[k - 1]!]!);
      for (const t of need) {
        const h = (t % 1440) / 60;
        expect(h).toBeGreaterThanOrEqual(site.shift.startHour);
        expect(h).toBeLessThan(site.shift.endHour);
      }
    }
  });
});

describe('planner', () => {
  const old = simulate(baseSetup(), null);
  const plan = simulate(baseSetup(), { leadDays: 30, biasDays: 2 });

  it('finishes both buildings, sooner than the old way', () => {
    expect(old.doneAt).not.toBeNull();
    expect(plan.doneAt).not.toBeNull();
    expect(plan.days).toBeLessThan(old.days - 3);
  });

  it('casts every plant piece once, in a mold, before it is delivered and installed', () => {
    for (const s of plan.sites) {
      const def = plantFromZero.sites!.find((d) => d.id === s.id)!;
      def.pieces.forEach((p, i) => {
        expect(s.installedAt[i]).not.toBeNull();
        if (p.source !== 'factory') return;
        expect(s.mold[i]).toBeTruthy();
        expect(s.castAt[i]!).toBeLessThanOrEqual(s.stackedAt[i]!);
        expect(s.stackedAt[i]!).toBeLessThanOrEqual(s.deliveredAt[i]!);
        expect(s.deliveredAt[i]!).toBeLessThanOrEqual(s.installedAt[i]!);
      });
    }
  });

  it('installs nothing before what it rests on', () => {
    for (const s of plan.sites) {
      const def = plantFromZero.sites!.find((d) => d.id === s.id)!;
      def.pieces.forEach((p, i) => p.restsOn.forEach((r) => expect(s.installedAt[r]!).toBeLessThanOrEqual(s.installedAt[i]!)));
    }
  });

  it('is repeatable: the same plan gives the same days', () => {
    expect(simulate(baseSetup(), { leadDays: 30, biasDays: 2 }).doneAt).toBe(plan.doneAt);
  });
});
