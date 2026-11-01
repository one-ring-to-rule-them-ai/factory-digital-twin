import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { CompanyStore } from '../company/store';
import { parseDoorCommand } from '../company/doors';
import { GRAFIK_DOORS, catchUp } from './doors';
import { addGrafik, buildableInput, checkGrafikEvent, importFile, startGrafik } from './api';
import { grafikPlan, leftOf } from '@/grafik/model';

const dir = mkdtempSync(join(tmpdir(), 'grafik-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const door = (store: CompanyStore, cmd: string) => {
  const p = parseDoorCommand(cmd);
  if (!p) throw new Error(`not a door: ${cmd}`);
  return GRAFIK_DOORS[p.door]!.run({ store }, p.input) as Record<string, any>;
};

const KMC = '--name KMC --rows "Socket:47,Column 60x60:24,Column 70x60:23,Truss:29,Gutter:32,Purlin:288,Fachwerk:45" --due 2026-11-30';

describe('the plant calendar, through the doors (as Claude uses it)', () => {
  const file = join(dir, 'company.db');
  const store = new CompanyStore(file);
  startGrafik(store, 'zero', '2026-10-30', 'owner');

  it('starts from zero with the plant as the questionnaire describes it', () => {
    const g = door(store, 'pourline grafik');
    expect(g.today).toBe('Fri, 30 Oct 2026');
    expect(g.plantPerDay).toMatchObject({ Socket: 3, Truss: 2, Purlin: 12, Fachwerk: 4 });
    expect(g.guessedPaces).toEqual(['Beam', 'Slab']);
    expect(g.projects).toEqual([]);
  });

  it('tries Nikora from Buildable, then takes it: its first plan is kept', () => {
    const w = door(store, 'pourline grafik-whatif --buildable nikora --due 2027-07-01');
    expect(w.newProject.name).toBe('Nikora');
    expect(w.newProject.finish).toMatch(/2027$/);
    expect(w.newProject.decidedBy).toContain('Beam');
    expect(w.others).toEqual([]);
    expect(store.grafik().projects).toEqual([]);
    const a = door(store, 'pourline grafik-add --buildable nikora --due 2027-07-01 --why "the customer signed"');
    expect(a.added).toBe('Nikora');
    const p = store.grafik().projects[0]!;
    expect(p).toMatchObject({ id: 'nikora', source: 'buildable', ref: 'nikora', due: '2027-07-01' });
    expect(p.baseline).toBe(grafikPlan(store.grafik()).projects[p.id]!.finish);
  });

  it('adds KMC by quantities: the nearer date goes first and Nikora moves', () => {
    const w = door(store, `pourline grafik-whatif ${KMC}`);
    expect(w.others).toHaveLength(1);
    expect(w.others[0].name).toBe('Nikora');
    door(store, `pourline grafik-add ${KMC}`);
    const plan = grafikPlan(store.grafik());
    expect(plan.order).toEqual(['kmc', 'nikora']);
    const day = door(store, 'pourline grafik-day today');
    expect(day.list.find((x: { project: string; type: string }) => x.project === 'KMC' && x.type === 'Purlin').pieces).toBe(12);
    // Concrete only when every piece of the day has it (KMC by quantities does not).
    expect(day.concreteM3).toBeNull();
  });

  it('closes the day with the purlins not cast, and offers a way to catch up', () => {
    const before = grafikPlan(store.grafik());
    const r = door(store, 'pourline grafik-done --missed "KMC/Purlin:12:Power"');
    expect(r.closed).toBe('Fri, 30 Oct 2026');
    expect(r.notCast).toEqual([{ project: 'KMC', type: 'Purlin', pieces: 12, reason: 'Power' }]);
    expect(r.today).toBe('Sat, 31 Oct 2026');
    const g = store.grafik();
    const kmc = g.projects.find((p) => p.id === 'kmc')!;
    expect(kmc.lines.find((l) => l.type === 'purlin')!.left).toBe(288);
    expect(kmc.lines.find((l) => l.type === 'socket')!.left).toBe(44);
    expect(g.days.at(-1)!.items.find((x) => x.type === 'purlin')).toMatchObject({ planned: 12, done: 0, reason: 'power' });
    // KMC ends one working day later than its first plan: purlins decide it.
    const after = grafikPlan(g);
    expect(after.projects.kmc!.last).toBe('purlin');
    expect(after.projects.kmc!.finish! > before.projects.kmc!.finish!).toBe(true);
    const options = catchUp(g);
    expect(options[0]).toMatchObject({ date: '2026-10-31', type: 'purlin', n: 24, backOnPlan: true });
    const c = door(store, 'pourline grafik-catchup');
    expect(c.options[0].type).toBe('Purlin');
    door(store, 'pourline grafik-extra --date 2026-10-31 --type Purlin --n 24 --why "two shifts on Saturday"');
    expect(grafikPlan(store.grafik()).projects.kmc!.finish).toBe(kmc.baseline);
  });

  it('says when Nikora is up on site, and what a change of the assumptions does', () => {
    const r = door(store, 'pourline grafik-site Nikora --trucks 1');
    expect(r.project).toBe('Nikora');
    expect(r.site.pieces).toBe(3125);
    expect(r.site.allUp).toMatch(/2027$/);
    expect(r.withTheChange.trucks).toBe(1);
    // One truck instead of three: the building is half up later.
    expect(r.withTheChange.site.halfUp).not.toBe(r.site.halfUp);
    expect(r.assumed.trucks.count).toBe(3);
  });

  it("sets how Nikora's site goes up and which project the plant casts first", () => {
    const left = leftOf(store.grafik().projects.find((p) => p.ref === 'nikora')!);
    const r = door(store, 'pourline grafik-sequence Nikora --by step --zones 3 --from end --steps "Footing,Column,Truss,Beam"');
    expect(r.order).toMatchObject({ by: 'step by step', zones: 3, fromEnd: true });
    expect(r.order.steps.slice(0, 4)).toEqual(['Footing', 'Column', 'Truss', 'Beam']);
    expect(r.zones).toHaveLength(3);
    const p = store.grafik().projects.find((x) => x.ref === 'nikora')!;
    // The same pieces left, now a line per mark and zone, the footings first.
    expect(leftOf(p)).toBe(left);
    expect(p.lines[0]!.type).toBe('socket');
    const z = door(store, 'pourline grafik-zones Nikora');
    expect(z.steps[0].step).toBe('Footing');
    const q = door(store, 'pourline grafik-priority "Nikora,KMC"');
    expect(q.order.slice(0, 2)).toEqual(['Nikora', 'KMC']);
    door(store, 'pourline grafik-priority none');
    expect(store.grafik().priority).toEqual([]);
  });

  it('keeps everything after a restart', () => {
    store.close();
    const again = new CompanyStore(file);
    const g = again.grafik();
    expect(g.projects.map((p) => p.name)).toEqual(['Nikora', 'KMC']);
    expect(g.today).toBe('2026-10-31');
    expect(g.extra).toEqual([{ date: '2026-10-31', type: 'purlin', n: 24, why: 'two shifts on Saturday' }]);
    again.close();
  });
});

describe('the plant calendar from today: the journal', () => {
  const store = new CompanyStore(':memory:');
  startGrafik(store, 'today', '2026-10-30', 'owner');
  const data = readFileSync(new URL('../../files/ჩასხმები.xlsx', import.meta.url)).toString('base64');

  it('reads the journal first, and puts it in only when asked', async () => {
    const r = (await importFile(store, { kind: 'journal', file: 'ჩასხმები.xlsx', data }, 'owner')) as { preview: { projects: { name: string; left: number }[]; finished: string[]; made: number } };
    expect(r.preview.made).toBe(4038);
    // Without customer's dates, the projects cast most lately go first (then the smaller ones).
    expect(r.preview.projects.map((p) => [p.name, p.left])).toEqual([
      ['KMC', 118],
      ['ფონიჭალა', 696],
      ['საწყობი', 845],
      ['გრავიტა', 32],
      ['alta', 240],
      ['ბორჯომი', 16],
    ]);
    expect(r.preview.finished).toEqual(['საწარმო', 'საგურამო', 'სითიზენი', 'კინოსტუდია 1', 'კინოსტუდია 2']);
    expect(store.grafik().projects).toEqual([]);
    await importFile(store, { kind: 'journal', file: 'ჩასხმები.xlsx', data, save: true }, 'owner');
    const g = store.grafik();
    expect(g.projects).toHaveLength(6);
    expect(g.projects.every((p) => p.baseline)).toBe(true);
    expect(g.journal?.most.purlin).toBe(24);
    expect(new Set(g.projects.map((p) => p.color)).size).toBe(6);
  });

  it('adds the quantities file: ფონიჭალა I fills in what the journal does not list yet', async () => {
    const q = readFileSync(new URL('../../files/2025 chamosaskhmeli (1).xlsx', import.meta.url)).toString('base64');
    const r = (await importFile(store, { kind: 'queue', data: q }, 'owner')) as { preview: { projects: { name: string; match: string | null; newTypes: string[] }[] } };
    const pon = r.preview.projects.find((p) => p.name === 'ფონიჭალა I')!;
    expect(pon.match).toBe('ფონიჭალა');
    expect(pon.newTypes).toEqual(['truss', 'gutter', 'beam', 'fachwerk']);
    // ფონიჭალა II is another building: offered as a new project.
    expect(r.preview.projects.find((p) => p.name === 'ფონიჭალა II')!.match).toBeNull();
    const before = leftOf(store.grafik().projects.find((p) => p.name === 'ფონიჭალა')!);
    await importFile(store, { kind: 'queue', data: q, save: true, pick: [{ name: 'ფონიჭალა I', into: 'ფონიჭალა' }, { name: 'TLC' }] }, 'owner');
    const g = store.grafik();
    const pon2 = g.projects.find((p) => p.name === 'ფონიჭალა')!;
    expect(leftOf(pon2)).toBe(before + 284);
    expect(pon2.lines.filter((l) => l.type === 'truss').reduce((a, l) => a + l.left, 0)).toBe(72);
    expect(g.projects.find((p) => p.name === 'TLC')).toMatchObject({ source: 'queue' });
    expect(g.projects).toHaveLength(7);
  });

  it('checks what the app sends', () => {
    expect(() => checkGrafikEvent({ type: 'grafik.journal', data: {} })).toThrow();
    expect(() => checkGrafikEvent({ type: 'grafik.extra', data: { date: 'soon', type: 'purlin', n: 2 } })).toThrow();
    expect(checkGrafikEvent({ type: 'grafik.due', data: { id: 'kmc', due: '2026-12-01' } })).toEqual({ type: 'grafik.due', data: { id: 'kmc', due: '2026-12-01' } });
    const s = addGrafik(store, [checkGrafikEvent({ type: 'grafik.plant', data: { rates: { truss: 1 }, offDays: [0, 6] } })], 'owner');
    expect(s.plant.rates.truss).toBe(1);
    expect(s.plant.rates.purlin).toBe(12);
    expect(s.plant.offDays).toEqual([0, 6]);
  });
});

describe('the old Georgian words', () => {
  const started = () => {
    const store = new CompanyStore(':memory:');
    startGrafik(store, 'zero', '2026-10-30', 'owner');
    return store;
  };

  it('are still taken by the doors: projects, types, steps, reasons, wind', () => {
    const store = started();
    door(store, 'pourline grafik-add --buildable nikora --due 2027-07-01');
    door(store, 'pourline grafik-add --name KMC --rows "სვეტი 60x60:9,გრძივი:24" --due 2026-11-30');
    expect(store.grafik().projects.find((p) => p.id === 'kmc')!.lines.map((l) => [l.type, l.mark])).toEqual([['column', '60x60'], ['purlin', '']]);
    expect(door(store, 'pourline grafik-site ნიკორა').project).toBe('Nikora');
    expect(door(store, 'pourline grafik-sequence ნიკორა --steps "საძირკველი,ფერმა"').order.steps.slice(0, 2)).toEqual(['Footing', 'Truss']);
    expect(door(store, 'pourline grafik-try --pace "კოჭი:2"').change.pace).toBe('კოჭი:2');
    expect(door(store, 'pourline grafik-done --missed "KMC/გრძივი:12:დენი"').notCast).toEqual([{ project: 'KMC', type: 'Purlin', pieces: 12, reason: 'Power' }]);
    expect(door(store, 'pourline grafik-site-done ნიკორა --up 6 --missed 2 --reason ქარი').reason).toBe('Wind');
  });

  it('in saved events: the Buildable names and a site reason read in English, the ids stay', () => {
    const store = started();
    const nikora = buildableInput(store.grafik(), 'nikora', null);
    addGrafik(store, [{ type: 'grafik.project', data: { ...nikora, id: 'ნიკორა', name: 'ნიკორა' } }], 'owner');
    addGrafik(store, [{ type: 'grafik.siteDay', data: { project: 'ნიკორა', date: '2026-10-30', up: 6, missed: 2, reason: 'ქარი' } }], 'owner');
    const g = store.grafik();
    expect(g.projects[0]).toMatchObject({ id: 'ნიკორა', name: 'Nikora' });
    expect(g.sites['ნიკორა']!.reason).toBe('Wind');
    expect(door(store, 'pourline grafik-site Nikora').project).toBe('Nikora');
    expect(door(store, 'pourline grafik-site ნიკორა').project).toBe('Nikora');
  });

  it("join a Georgian file's name to an English project: ფონიჭალა I is Ponichala", async () => {
    const store = started();
    door(store, 'pourline grafik-add --buildable ponichala');
    const data = readFileSync(new URL('../../files/2025 chamosaskhmeli (1).xlsx', import.meta.url)).toString('base64');
    const r = (await importFile(store, { kind: 'queue', data }, 'owner')) as { preview: { projects: { name: string; match: string | null }[] } };
    expect(r.preview.projects.find((p) => p.name === 'ფონიჭალა I')!.match).toBe('ponichala');
    expect(r.preview.projects.find((p) => p.name === 'ფონიჭალა II')!.match).toBeNull();
  });
});

describe('grafik-try', () => {
  it('a second beam mold brings Nikora in on time; nothing is saved', () => {
    const store = new CompanyStore(join(dir, 'try.db'));
    startGrafik(store, 'zero', '2026-10-30', 'owner');
    const before = store.grafik().lastEventId;
    const r = door(store, 'pourline grafik-try --buildable nikora --due 2027-07-01 --pace "Beam:2"');
    const n = r.projects.find((p: { name: string }) => p.name === 'Nikora');
    expect(n.lateNow).toBeGreaterThan(0);
    expect(n.lateWithChange).toBe(0);
    expect(store.grafik().lastEventId).toBe(before);
  });
});
