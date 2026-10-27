import { afterAll, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CompanyStore } from './store';
import { startCompany } from './api';
import { CompanyWorld } from './companyWorld';
import { inlineSimulate } from './runner';
import { World } from '@/company/world';
import { buildState, dayStart, worldDay } from '@/company/model';

const dir = mkdtempSync(join(tmpdir(), 'pourline-world-'));
const file = join(dir, 'company.db');
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('the world', () => {
  it('plays out the same whatever steps it is run in', () => {
    const spec = { seed: 42, setup: new CompanyWorld(new CompanyStore(':memory:'), inlineSimulate).spec().setup, decisions: [{ t: dayStart(1), kind: 'open' as const, site: 'maxima' }] };
    const a = new World(spec);
    a.runTo(dayStart(6));
    const b = new World(spec);
    for (let t = dayStart(1); t < dayStart(6); t += 137) b.runTo(Math.min(dayStart(6), t + 137));
    const sa = a.sim.siteById.get('maxima')!;
    const sb = b.sim.siteById.get('maxima')!;
    expect(sa.castAt.some((x) => x !== null)).toBe(true);
    expect(sb.castAt).toEqual(sa.castAt);
    expect(sb.installedAt).toEqual(sa.installedAt);
  });
});

describe('company world (test mode)', () => {
  it('starts empty, takes a project, runs day by day, and plans again from a later day keeping what is made', async () => {
    const store = new CompanyStore(file);
    startCompany(store, '2026-11-02');
    const cw = new CompanyWorld(store, inlineSimulate);
    await expect(cw.makePlan({ who: 'planner' })).rejects.toThrow(/No project/);

    // Day 1: Maxima comes in, the calculator plans, the plan is applied.
    // "What if we take it": a draft, waiting for approval.
    const { plan: p1, draft } = await cw.makeDraft('project', { who: 'owner', project: { id: 'maxima', customerDate: '2026-12-15' } });
    expect(store.state().drafts.map((d) => d.planId)).toEqual([p1.id]);
    expect(store.state().projects).toEqual([]);
    expect(draft.projects).toEqual([{ id: 'maxima', name: 'Maxima', before: null, after: worldDay(p1.outcome.doneAt!), customerDate: '2026-12-15' }]);
    expect(draft.why).toMatch(/Maxima would be ready on/);
    expect(p1.outcome.sites.map((s) => s.id)).toEqual(['maxima']);
    expect(p1.outcome.doneAt).not.toBeNull();
    expect(p1.outcome.doneAt!).toBeLessThan(p1.old.doneAt!);
    await cw.applyPlan(p1.id, 'owner');
    expect(store.state().projects.map((p) => p.id)).toEqual(['maxima']);
    expect(store.state().projects[0]!.customerDate).toBe('2026-12-15');
    expect(store.state().drafts).toEqual([]);
    expect(store.state().plan?.id).toBe(p1.id);

    // The simulator runs 8 days and writes what happened.
    await cw.advance(8);
    const s8 = store.state();
    expect(worldDay(s8.now)).toBe(9);
    const mx = s8.projects[0]!;
    expect(mx.cast).toBeGreaterThan(50);
    expect(mx.installed).toBeGreaterThan(0);
    const site = cw.world().sim.siteById.get('maxima')!;
    expect(mx.installed).toBe(site.countInstalled());
    // The live world follows the plan it was given: what is cast so far is what the plan said.
    const planned = p1.outcome.sites[0]!;
    site.castAt.forEach((t, i) => t !== null && expect([i, t]).toEqual([i, planned.castAt[i]]));

    // Day 9: Movie Studio comes in. The new plan keeps everything already made exactly as it was.
    const { plan: p2, draft: d2 } = await cw.makeDraft('project', { who: 'owner', project: { id: 'movie-studio' } });
    // Maxima keeps about its date: the new project is fitted in around it.
    expect(d2.projects.find((p) => p.id === 'maxima')).toMatchObject({ before: worldDay(p1.outcome.doneAt!) });
    expect(d2.projects.find((p) => p.id === 'maxima')!.after! - worldDay(p1.outcome.doneAt!)).toBeLessThanOrEqual(3);
    const kept = p2.outcome.sites.find((s) => s.id === 'maxima')!;
    let made = 0;
    site.castAt.forEach((t, i) => {
      if (t === null) return;
      made++;
      expect(kept.castAt[i]).toBe(t);
      expect(kept.mold[i]).toBe(site.mold[i]);
      expect(kept.installedAt[i] === null || kept.installedAt[i]! >= (site.installedAt[i] ?? 0)).toBe(true);
    });
    expect(made).toBe(mx.cast);
    site.installedAt.forEach((t, i) => t !== null && expect(kept.installedAt[i]).toBe(t));
    expect(p2.outcome.sites.map((s) => s.id).sort()).toEqual(['maxima', 'movie-studio']);
    await cw.applyPlan(p2.id, 'owner');
    expect(store.state().projects.map((p) => p.id)).toEqual(['maxima', 'movie-studio']);

    await cw.advance(5);
    const s11 = store.state();
    expect(s11.projects[1]!.cast).toBeGreaterThan(0);
    expect(s11.projects[0]!.installed).toBeGreaterThan(mx.installed);
    // The state is the fold of the events.
    expect(buildState(store.events())).toEqual(s11);
    store.close();

    // After a restart the world is rebuilt from the events and matches the facts on record.
    const again = new CompanyStore(file);
    const cw2 = new CompanyWorld(again, inlineSimulate);
    expect(cw2.check()).toBe(false);
    expect(again.state()).toEqual(s11);
    expect(cw2.world().sim.siteById.get('movie-studio')!.countInstalled()).toBe(s11.projects[1]!.installed);
    // A plan made on another day cannot be applied.
    await expect(cw2.applyPlan(p1.id, 'owner')).rejects.toThrow(/another day/);
    again.close();
  }, 300_000);
});
