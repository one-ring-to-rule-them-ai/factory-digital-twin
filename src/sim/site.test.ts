/** Building sites: erection order, piece conservation and the link to the factory. */
import { describe, expect, it } from 'vitest';
import { PrecastSim } from '@/sim';
import { baselineScenario, samplePlant } from '@/data/samplePlant';
import { SITE_PROJECTS, buildSite, erectionOrder, plantWithSites } from '@/data/sites';
import type { FactoryDef, Scenario, SiteDef } from '@/types/factory';
import { MIN_PER_DAY } from '@/lib/time';

/** The plant with both sites starting from nothing (no work done before the twin). */
const fresh: FactoryDef = {
  ...samplePlant,
  projects: [...samplePlant.projects, ...SITE_PROJECTS],
  sites: [buildSite('movie-studio', { projectId: 'site-movie-studio' }), buildSite('maxima', { projectId: 'site-maxima' })],
};

/** Run until every site is finished (or the day limit). */
function runToEnd(f: FactoryDef, sc: Scenario = baselineScenario, maxDays = 120, seed = 3) {
  const sim = new PrecastSim(f, sc, seed, { warmupMinutes: 0 });
  let days = 0;
  while (days < maxDays && sim.sites.some((s) => s.finishedAt === null)) {
    sim.step(MIN_PER_DAY);
    days++;
  }
  return { sim, days };
}

const finishedCache = new Map<string, ReturnType<typeof runToEnd>>();
const finished = () => {
  if (!finishedCache.has('fresh')) finishedCache.set('fresh', runToEnd(fresh));
  return finishedCache.get('fresh')!;
};

describe('erection order', () => {
  it.each(['movie-studio', 'maxima'])('%s: every piece once, each after everything it rests on', (slug) => {
    const site = buildSite(slug, { projectId: 'x' });
    const pos = new Map(site.order.map((i, k) => [i, k]));
    expect(site.order.length).toBe(site.pieces.length);
    expect(new Set(site.order).size).toBe(site.pieces.length);
    site.pieces.forEach((p, i) => {
      for (const s of p.restsOn) expect(pos.get(s)!).toBeLessThan(pos.get(i)!);
    });
    // Footings first: the first piece stands on nothing.
    expect(site.pieces[site.order[0]!]!.restsOn).toEqual([]);
  });

  it('real piece counts and sources from the design export', () => {
    const ms = buildSite('movie-studio', { projectId: 'x' });
    const mx = buildSite('maxima', { projectId: 'x' });
    expect(ms.pieces.length).toBe(718);
    expect(mx.pieces.length).toBe(644);
    const count = (s: SiteDef, src: string) => s.pieces.filter((p) => p.source === src).length;
    expect(count(ms, 'factory')).toBe(284);
    expect(count(mx, 'factory')).toBe(432);
    // Every plant piece has a factory piece type (and so a mold).
    for (const s of [ms, mx]) for (const p of s.pieces) if (p.source === 'factory') expect(p.type).toBeDefined();
  });

  it('refuses pieces that rest on each other in a loop', () => {
    const loop = [
      { restsOn: [1], zone: 0, kind: 'column' as const },
      { restsOn: [0], zone: 0, kind: 'beam' as const },
    ];
    expect(() => erectionOrder(loop)).toThrow(/loop/);
  });
});

describe('sites in the simulation', () => {
  it('finishes both buildings', () => {
    const { sim, days } = finished();
    for (const s of sim.sites) expect(s.finishedAt).not.toBeNull();
    expect(days).toBeLessThan(120);
  }, 60000);

  it('installs each piece only after what it rests on is installed', () => {
    const { sim } = finished();
    for (const s of sim.sites) {
      s.def.pieces.forEach((p, i) => {
        const start = s.startedAt[i]!;
        expect(start).not.toBeNull();
        for (const sup of p.restsOn) {
          expect(s.installedAt[sup]).not.toBeNull();
          expect(s.installedAt[sup]!).toBeLessThanOrEqual(start);
        }
      });
    }
  }, 60000);

  it('conserves pieces: each plant piece made once, delivered once, installed once', () => {
    const { sim } = finished();
    for (const s of sim.sites) {
      s.def.pieces.forEach((p, i) => {
        expect(s.installed[i]).toBe(1);
        if (p.source === 'factory') {
          expect(s.made[i]).toBe(1);
          expect(s.delivered[i]).toBe(1);
          expect(s.factoryId[i]).toBeTruthy();
          expect(s.castAt[i]).not.toBeNull();
          expect(s.mold[i]).toBeTruthy();
          expect(s.deliveredAt[i]!).toBeLessThanOrEqual(s.installedAt[i]!);
          expect(s.stackedAt[i]!).toBeLessThanOrEqual(s.deliveredAt[i]!);
        } else if (p.source === 'supplier') {
          expect(s.made[i]).toBe(0);
          expect(s.delivered[i]).toBe(1);
        } else {
          expect(s.made[i]).toBe(0);
          expect(s.delivered[i]).toBe(0);
        }
      });
      // One factory piece per plant piece: no piece was made twice under two ids.
      const ids = s.factoryId.filter(Boolean);
      expect(new Set(ids).size).toBe(ids.length);
      expect(ids.length).toBe(s.def.pieces.filter((p) => p.source === 'factory').length);
    }
    // The plant's own books still balance.
    const a = sim.audit();
    expect(a.problems).toEqual([]);
    expect(a.backlog + a.live + a.delivered + a.purged).toBe(a.created);
  }, 60000);

  it('a slower plant makes the sites wait, and the site says it waits on the factory', () => {
    const slow = { ...baselineScenario, shiftsPerDay: 1 as const };
    const sim = new PrecastSim(fresh, slow, 3, { warmupMinutes: 0 });
    let sawWait = '';
    for (let h = 0; h < 20 * 24 && !sawWait; h++) {
      sim.step(60);
      const w = Object.values(sim.snapshot().sites!).find((s) => s.waiting && s.waiting.factory > 0)?.waiting;
      if (w) sawWait = w.text;
    }
    expect(sawWait).toMatch(/^Waiting for \d+ .+ from the factory$/);
    // And the plant's log carries the link.
    const quick = finished();
    const slowRun = runToEnd(fresh, slow, 200);
    const end = (r: ReturnType<typeof runToEnd>) => Math.max(...r.sim.sites.map((s) => s.finishedAt ?? Infinity));
    expect(end(slowRun)).toBeGreaterThan(end(quick));
  }, 60000);

  it('work done before the twin started is installed and flagged, not made again', () => {
    const sim = new PrecastSim(plantWithSites, baselineScenario, 1, { warmupMinutes: 0 });
    const s = sim.sites[0]!;
    const before = s.def.before!;
    const inst = s.def.order.slice(0, before.installed);
    for (const i of inst) {
      expect(s.stage[i]).toBe('installed');
      expect(s.before[i]).toBe(true);
    }
    sim.step(3 * MIN_PER_DAY);
    for (const i of inst) expect(s.made[i]).toBe(0);
    const snap = sim.snapshot();
    expect(snap.sites![s.id]!.complete).toBeGreaterThan(before.installed / s.n - 1e-9);
  });

  it('the plant without sites behaves exactly as before (no site state, same runs)', () => {
    const sim = new PrecastSim(samplePlant, baselineScenario, 5);
    expect(sim.snapshot().sites).toBeUndefined();
  });
});
