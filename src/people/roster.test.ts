import { describe, expect, it } from 'vitest';
import { plantWithSites } from '@/data/sites';
import { baselineScenario } from '@/data/samplePlant';
import { createSim } from '@/sim';
import { buildRoster, onShift, personNow, whoDid } from './roster';
import { plantRoles, siteRoles } from './labour';

describe('roster', () => {
  const f = plantWithSites;
  const roster = buildRoster(f, 2, {});

  it('has one person per role place, per shift for shift roles', () => {
    const plant = plantRoles(f).reduce((n, r) => n + r.people * (r.perShift ? 2 : 1), 0);
    const sites = f.sites!.reduce((n, d) => n + siteRoles(d).reduce((m, r) => m + r.people, 0), 0);
    expect(roster.length).toBe(plant + sites);
    expect(new Set(roster.map((p) => p.id)).size).toBe(roster.length);
  });

  it('fills each step crew with its workers, on each shift', () => {
    for (const st of f.stations.filter((s) => s.crews > 0))
      for (let c = 1; c <= st.crews; c++)
        for (const shift of ['A', 'B'])
          expect(roster.filter((p) => p.crewId === `crew-${st.id}-${c}` && p.shift === shift).length).toBe(st.workersPerCrew);
  });

  it('puts shift A at work at 10:00 and shift B at 18:00', () => {
    const a = roster.find((p) => p.shift === 'A')!;
    const b = roster.find((p) => p.shift === 'B')!;
    expect(onShift(f, a, 10 * 60)).toBe(true);
    expect(onShift(f, b, 10 * 60)).toBe(false);
    expect(onShift(f, b, 18 * 60)).toBe(true);
  });

  it('says what each person does, and names who worked a piece', () => {
    const sim = createSim(f, baselineScenario, 7);
    sim.step(8 * 60);
    const snap = sim.snapshot();
    for (const p of roster) expect(personNow(f, snap, p).text.length).toBeGreaterThan(3);
    const rec = snap.pieces.flatMap((pc) => pc.history).find((h) => h.crewId && h.startedAt !== undefined)!;
    expect(rec).toBeTruthy();
    expect(whoDid(f, roster, rec.crewId!, rec.startedAt!).length).toBeGreaterThan(0);
  });
});
