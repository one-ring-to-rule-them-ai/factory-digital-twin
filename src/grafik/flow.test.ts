import { describe, expect, it } from 'vitest';
import nikoraJson from '@/data/projects/nikora.json';
import type { ProjectData } from '@/data/projectData';
import { buildSiteFrom } from '@/data/sites';
import { DEFAULT_SEQUENCE, sequenceOrder } from './sequence';
import { buildableProject } from '../../server/grafik/buildable';
import { DEFAULT_SETUP, buildFlow, buildFlows, hallMolds, setupOf, type Flow } from './flow';
import { siteSteps, siteZones } from './zones';
import { buildGrafik, grafikPlan, mergeSetup, type GrafikEvent, type GrafikEventData, type GrafikEventType, type GrafikState } from './model';

const nikora = nikoraJson as unknown as ProjectData;
const def = buildSiteFrom('nikora', nikora, { projectId: 'nikora' });

let seq = 0;
const ev = <T extends GrafikEventType>(type: T, data: GrafikEventData[T]): GrafikEvent => ({ id: ++seq, at: '', type, data, who: 'owner' }) as GrafikEvent;

/** Nikora as the calendar takes it from Buildable. */
const nikoraLines = () => buildableProject('nikora')!.lines;

function state(extra: GrafikEvent[] = []): GrafikState {
  return buildGrafik([
    ev('grafik.started', { mode: 'zero', date: '2026-10-30' }),
    ev('grafik.project', { id: 'nikora', name: 'ნიკორა', due: '2027-07-01', color: '#A9D08E', source: 'buildable', ref: 'nikora', lines: nikoraLines() }),
    ev('grafik.project', { id: 'kmc', name: 'KMC', due: '2026-11-30', color: '#9BC2E6', source: 'manual', lines: [{ type: 'column', mark: '60x60', total: 24, left: 24 }, { type: 'purlin', mark: '', total: 120, left: 120 }, { type: 'socket', mark: '', total: 12, left: 12 }] }),
    ...extra,
  ]);
}

const run = (s: GrafikState) => buildFlow(s, grafikPlan(s), setupOf(s.setup), { project: 'nikora', def, data: nikora });

describe('the 3D flow: their hall', () => {
  it('has their molds where they put them, and the assumed ones beside it', () => {
    const molds = hallMolds(DEFAULT_SETUP);
    const own = molds.filter((m) => !m.assumed);
    expect(own.filter((m) => m.type === 'column').map((m) => m.section!.join('x'))).toEqual(['80x80', '80x80', '60x60', '60x60', '70x70', '70x70', '50x60', '50x60', '60x60', '60x60', '60x60', '60x60']);
    expect(own.find((m) => m.type === 'fachwerk')).toMatchObject({ id: 'F1', slots: 4, l: 14 });
    expect(own.filter((m) => m.type === 'socket')).toHaveLength(4);
    const assumed = molds.filter((m) => m.assumed);
    expect(new Set(assumed.map((m) => m.type))).toEqual(new Set(['truss', 'gutter', 'purlin', 'tt', 'beam', 'slab']));
    expect(assumed.every((m) => m.x > 18)).toBe(true);
    expect(assumed.filter((m) => m.type === 'purlin').reduce((a, m) => a + m.slots, 0)).toBe(12);
  });
});

describe('the 3D flow: the calendar, day by day', () => {
  const s = state();
  const plan = grafikPlan(s);
  const f: Flow = run(s);
  const site = f.site!;

  it("casts in the molds exactly what the calendar says, never more than a mold holds", () => {
    for (const d of plan.days) {
      const k = f.dates.indexOf(d.date);
      const want = new Map(d.casts.map((c) => [`${c.project}|${c.type}`, c.n]));
      const got = new Map<string, number>();
      for (const c of f.casts[k]!) got.set(`${c.project}|${c.type}`, (got.get(`${c.project}|${c.type}`) ?? 0) + 1);
      expect(got).toEqual(want);
      const perMold = new Map<string, number>();
      for (const c of f.casts[k]!) perMold.set(c.mold, (perMold.get(c.mold) ?? 0) + 1);
      for (const [id, n] of perMold) expect(n).toBeLessThanOrEqual(f.molds.find((m) => m.id === id)!.slots);
    }
    expect(f.warnings.filter((w) => w.text.includes('ყალიბი'))).toEqual([]);
  });

  it("casts each of Nikora's pieces once, the ones the site needs first first", () => {
    const plant = site.plant.filter(Boolean).length;
    expect(plant).toBe(3125);
    expect(site.planned).toBe(plant);
    const castDays = [...site.cast].filter((_d, i) => site.plant[i]);
    expect(castDays.every((d) => d >= 0)).toBe(true);
    // Within a mark, pieces go in the order the site needs them.
    const byMark = new Map<string, number[]>();
    sequenceOrder(def, DEFAULT_SEQUENCE).forEach((i) => site.plant[i] && byMark.set(def.pieces[i]!.mark, [...(byMark.get(def.pieces[i]!.mark) ?? []), i]));
    for (const list of byMark.values()) for (let k = 1; k < list.length; k++) expect(site.cast[list[k]!]!).toBeGreaterThanOrEqual(site.cast[list[k - 1]!]!);
  });

  it('puts the building up in a valid order, with the trucks and the crane it has', () => {
    const setup = setupOf(s.setup);
    for (let i = 0; i < def.pieces.length; i++) {
      const up = site.installed[i]!;
      expect(up).toBeGreaterThanOrEqual(0);
      for (const j of def.pieces[i]!.restsOn) expect(site.installed[j]!).toBeLessThanOrEqual(up);
      if (!site.plant[i]) continue;
      expect(site.shipped[i]!).toBeGreaterThanOrEqual(site.ready[i]! + setup.yardDays);
      expect(site.shipped[i]!).toBeLessThanOrEqual(up);
    }
    f.dates.forEach((date, k) => {
      const trips = site.trips[k]!;
      expect(trips.length).toBeLessThanOrEqual(setup.trucks.count * setup.trucks.tripsPerDay);
      for (const t of trips) if (t.pieces.length > 1) expect(t.tonnes).toBeLessThanOrEqual(setup.trucks.tonnes);
      const minutes = site.lifts[k]!.filter((i) => site.plant[i]).reduce((a, i) => a + (setup.crane.minutes[site.type[i]!] ?? 30), 0);
      expect(minutes).toBeLessThanOrEqual(setup.crane.hoursPerDay * 60);
      expect(f.totals[k]!.waiting).toBeLessThanOrEqual(setup.laydown);
      if (new Date(`${date}T00:00:00Z`).getUTCDay() === 0) expect(trips.length + site.lifts[k]!.length).toBe(0);
    });
    expect(f.totals.at(-1)!.installed).toBe(3125);
  });

  it('keeps what a closed day cast in the yard the next day', () => {
    const plan0 = grafikPlan(s);
    const day0 = plan0.days[0]!;
    const items = day0.casts.map((c) => ({ project: c.project, type: c.type, marks: c.marks.map((m) => m.mark), planned: c.n, done: c.n }));
    const next = state([ev('grafik.day', { date: day0.date, items })]);
    const g = run(next);
    const kmcDone = items.filter((x) => x.project === 'kmc').reduce((a, x) => a + x.done, 0);
    const nikDone = items.filter((x) => x.project === 'nikora').reduce((a, x) => a + x.done, 0);
    expect(g.yard[0]!.kmc).toBe(kmcDone);
    expect(g.yard[0]!.nikora).toBe(nikDone);
  });

  it("follows the other projects' pieces through the yard", () => {
    const kmcYard = f.yard.map((y) => y.kmc ?? 0);
    expect(Math.max(...kmcYard)).toBeGreaterThan(0);
    expect(kmcYard.at(-1)).toBe(0);
  });

  it('says when a mold is missing for what the calendar casts', () => {
    const more = state([ev('grafik.plant', { rates: { ...s.plant.rates, column: 13 }, offDays: [0] })]);
    const g = run(more);
    expect(g.warnings.some((w) => w.text.includes('ყალიბი არ ჰყოფნის'))).toBe(true);
    const fewer = state([ev('grafik.setup', { molds: { truss: { count: 0, slots: 1 } } })]);
    expect(run(fewer).warnings.some((w) => w.text.includes('ფერმა') && w.text.includes('ყალიბი არ არის'))).toBe(true);
  });

  it('takes the assumptions changed in the app', () => {
    const slow = state([ev('grafik.setup', { trucks: { count: 1 } }), ev('grafik.setup', { crane: { hoursPerDay: 6 } })]);
    expect(slow.setup).toEqual({ trucks: { count: 1 }, crane: { hoursPerDay: 6, minutes: {} } });
    expect(setupOf(slow.setup).trucks).toEqual({ count: 1, tonnes: 45, tripsPerDay: 2 });
    const g = run(slow);
    expect(g.dates.length).toBeGreaterThan(f.dates.length);
    expect(mergeSetup({ molds: { truss: { count: 3, slots: 1 } } }, { molds: { tt: { count: 1, slots: 1 } } }).molds).toEqual({ truss: { count: 3, slots: 1 }, tt: { count: 1, slots: 1 } });
  });

  it('is quick enough to follow every change on screen', () => {
    const t0 = performance.now();
    run(s);
    expect(performance.now() - t0).toBeLessThan(1500);
  });
});

it('an assumed mold type gets enough molds for its pace', () => {
  expect(setupOf(undefined, { beam: 2 }).molds.beam).toEqual({ count: 2, slots: 1 });
  expect(setupOf(undefined, { purlin: 12 }).molds.purlin).toEqual({ count: 2, slots: 6 });
});

it("cuts the site into zones in its order of going up, and each zone's steps go up in that order", () => {
  const f = run(state());
  const zones = siteZones(def, f.site!, DEFAULT_SEQUENCE);
  expect(zones).toHaveLength(4);
  expect(zones.reduce((a, z) => a + z.total, 0)).toBe(f.site!.plant.filter(Boolean).length);
  for (const z of zones) {
    expect(z.first).toBeGreaterThanOrEqual(0);
    expect(z.upBy(f.dates.length)).toBe(z.total);
    expect(z.upBy(z.first - 1)).toBe(0);
  }
  // Zone by zone: each zone starts going up no sooner than the one before it.
  for (let k = 1; k < zones.length; k++) expect(zones[k]!.first).toBeGreaterThanOrEqual(zones[k - 1]!.first);
  const steps = siteSteps(def, f.site!, DEFAULT_SEQUENCE);
  expect(steps[0]!.step).toBe('footing');
  expect(steps.reduce((a, z) => a + z.total, 0)).toBe(f.site!.plant.filter(Boolean).length);
});

it('a site set to go up step by step from the far end: all footings first, the far zone first; the plant casts its footings first', () => {
  const seq = { ...DEFAULT_SEQUENCE, by: 'step' as const, reverse: true };
  const order = sequenceOrder(def, seq);
  const kinds = order.map((i) => def.pieces[i]!.kind);
  const lastFooting = kinds.lastIndexOf('footing');
  expect(kinds.slice(0, lastFooting + 1).every((k) => k === 'footing')).toBe(true);
  expect(def.pieces[order[0]!]!.zone).toBeGreaterThanOrEqual(Math.floor((def.zones.length * 3) / 4));
  const lines = buildableProject('nikora', seq)!.lines;
  expect(lines[0]!.type).toBe('socket');
  const s = buildGrafik([
    { id: 1, at: '', type: 'grafik.started', data: { mode: 'zero', date: '2026-10-30' }, who: 't' },
    { id: 2, at: '', type: 'grafik.project', data: { id: 'nikora', name: 'ნიკორა', due: null, color: '#9BC2E6', source: 'buildable', ref: 'nikora', lines: buildableProject('nikora')!.lines }, who: 't' },
    { id: 3, at: '', type: 'grafik.sequence', data: { project: 'nikora', seq, lines: lines.map(({ left: _l, ...l }) => l) }, who: 't' },
  ] as GrafikEvent[]);
  expect(s.sequences.nikora).toEqual(seq);
  expect(s.projects[0]!.lines.map((l) => l.mark)).toEqual(lines.map((l) => l.mark));
});

it('the plant casts the project set first by hand first, whatever the dates', () => {
  const p = (id: string, due: string) => ({ id, name: id, due, color: '#9BC2E6', source: 'manual', lines: [{ type: 'column', mark: '', total: 30, left: 30 }] });
  const ev0 = [
    { id: 1, at: '', type: 'grafik.started', data: { mode: 'zero', date: '2026-10-30' }, who: 't' },
    { id: 2, at: '', type: 'grafik.project', data: p('a', '2027-01-01'), who: 't' },
    { id: 3, at: '', type: 'grafik.project', data: p('b', '2027-06-01'), who: 't' },
  ] as GrafikEvent[];
  expect(grafikPlan(buildGrafik(ev0)).order).toEqual(['a', 'b']);
  const s = buildGrafik([...ev0, { id: 4, at: '', type: 'grafik.priority', data: { order: ['b'] }, who: 't' } as GrafikEvent]);
  expect(grafikPlan(s).order).toEqual(['b', 'a']);
});

it("starts the site from what it reported: the pieces up stay up, the held ones go up first", () => {
  const f = run(state([ev('grafik.siteDay', { project: 'nikora', date: '2026-10-30', up: 40, missed: 2, reason: 'ქარი' })]));
  const sf = f.site!;
  const before = sf.plant.filter((x, i) => x && sf.before[i]).length;
  expect(before).toBe(40);
  const held = [...sf.delayed.keys()].filter((i) => sf.delayed[i]);
  expect(held).toHaveLength(2);
  for (const i of held) expect(sf.installed[i]).toBe(0);
  expect(f.totals[0]!.installed).toBeGreaterThanOrEqual(42);
});

it('a bad day on site never brings the end nearer: the calendar still casts as it did, the rest keep their days', () => {
  const was = run(state());
  const now = run(state([ev('grafik.siteDay', { project: 'nikora', date: '2026-10-30', up: 6, missed: 2, reason: 'ქარი' })]));
  const a = was.site!;
  const b = now.site!;
  let moved = 0;
  for (let i = 0; i < a.cast.length; i++) if (b.cast[i]! >= 0 && b.cast[i] !== a.cast[i]) moved++;
  expect(moved).toBe(0);
  expect(Math.max(...b.cast)).toBe(Math.max(...a.cast));
});

it('sites share one fleet: together they never send more trips a day than the trucks can make', () => {
  const s = state([ev('grafik.project', { id: 'nikora2', name: 'ნიკორა 2', due: '2027-09-01', color: '#FFD966', source: 'buildable', ref: 'nikora', lines: nikoraLines() })]);
  const def2 = buildSiteFrom('nikora', nikora, { projectId: 'nikora2' });
  const flows = buildFlows(s, grafikPlan(s), setupOf(s.setup), [
    { project: 'nikora', def, data: nikora },
    { project: 'nikora2', def: def2, data: nikora },
  ]);
  const cap = DEFAULT_SETUP.trucks.count * DEFAULT_SETUP.trucks.tripsPerDay;
  const a = flows.get('nikora')!.flow.site!.trips;
  const b = flows.get('nikora2')!.flow.site!.trips;
  for (let k = 0; k < Math.max(a.length, b.length); k++) expect((a[k]?.length ?? 0) + (b[k]?.length ?? 0)).toBeLessThanOrEqual(cap);
  expect(b.some((d) => d.length > 0)).toBe(true);
});
