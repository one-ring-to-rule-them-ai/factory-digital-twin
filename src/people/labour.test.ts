import { describe, expect, it } from 'vitest';
import { plantFromZero } from '@/data/sites';
import { baseSetup, simulate } from '@/plan/planner';
import { costPerDay, labourBill, plantRoles, siteRoles, withEdits } from './labour';

describe('labour', () => {
  const f = plantFromZero;
  const plant = plantRoles(f);
  const sites = Object.fromEntries(f.sites!.map((d) => [d.id, siteRoles(d)]));
  const h = { shifts: 2, shiftHours: 8 };

  it('counts step crews from the plant, per shift', () => {
    const molds = plant.find((r) => r.id === 'intoMold')!;
    const st = f.stations.find((s) => s.id === 'intoMold')!;
    expect(molds.people).toBe(st.crews * st.workersPerCrew);
    expect(costPerDay(molds, h)).toBe(molds.people * 2 * 8 * molds.rate);
  });

  it('applies edits to people and rate', () => {
    const r = withEdits('plant', plant, { 'plant:cranes': { people: 5, rate: 20 } }).find((x) => x.id === 'cranes')!;
    expect([r.people, r.rate]).toEqual([5, 20]);
  });

  it('costs less with the plan than the old way, because it takes fewer days', () => {
    const plan = labourBill(simulate(baseSetup(), { leadDays: 30, biasDays: 2 }), f, plant, sites, h);
    const old = labourBill(simulate(baseSetup(), null), f, plant, sites, h);
    expect(plan.total).toBeLessThan(old.total);
    expect(plan.sites.every((s) => s.days > 0 && s.total > 0)).toBe(true);
  });
});
