import { describe, expect, it } from 'vitest';
import { CompanyStore } from '../company/store';
import { GRAFIK_DOORS } from './doors';
import { parseDoorCommand } from '../company/doors';
import { startGrafik, addGrafik, buildableInput } from './api';
import { closeFactoryDay, closeSiteDay, decideDraft, elementsOf, openDraft, setDefect, setElements, shipElements, siteTodos, undoEvents, addFile } from './actions';
import { docsOn, isDefective, planElements, siteToday, statusAt, statusOf, statusOn, STATUS } from '@/grafik/elements';
import { buildGrafik, grafikPlan, withDraft } from '@/grafik/model';

const fresh = () => {
  const store = new CompanyStore(':memory:');
  startGrafik(store, 'zero', '2026-11-02', 'owner');
  addGrafik(store, [{ type: 'grafik.project', data: buildableInput(store.grafik(), 'nikora', null) }], 'owner');
  const p = store.grafik().projects[0]!;
  return { store, p, idx: elementsOf(p)! };
};
const door = (store: CompanyStore, cmd: string) => {
  const q = parseDoorCommand(cmd);
  if (!q) throw new Error(`not a door: ${cmd}`);
  return GRAFIK_DOORS[q.door]!.run({ store }, q.input) as Record<string, any>;
};
const lineLeft = (store: CompanyStore, project: string) => store.grafik().projects.find((p) => p.id === project)!.lines.reduce((a, l) => a + l.left, 0);

describe('elements: one record each', () => {
  it('knows every element the plant makes, in erection order, as the lines count them', () => {
    const { p, idx } = fresh();
    expect(idx.list).toHaveLength(p.lines.reduce((a, l) => a + l.total, 0));
    expect(idx.list.map((e) => e.place)).toEqual([...idx.list.map((e) => e.place)].sort((a, b) => a - b));
  });

  it('a status says what happened, and the lines and plan follow', () => {
    const { store, p, idx } = fresh();
    const left = lineLeft(store, p.id);
    const e = idx.list[0]!;
    const r = setElements(store, { side: 'factory', project: p.id, ids: [e.id], status: STATUS.cast }, 'factory');
    expect(r.changed).toBe(1);
    const rec = store.grafik().elements[p.id]![e.id]!;
    expect(statusOf(rec)).toBe(STATUS.cast);
    expect(rec.hist).toEqual([['2026-11-02', 1], ['2026-11-02', 2]]);
    expect(lineLeft(store, p.id)).toBe(left - 1);
    // Back to planned: as it was.
    setElements(store, { side: 'factory', project: p.id, ids: [e.id], status: STATUS.planned }, 'factory');
    expect(lineLeft(store, p.id)).toBe(left);
  });

  it('the factory and the site each set their own steps', () => {
    const { store, p, idx } = fresh();
    const e = idx.list[0]!.id;
    // A fact is not refused: the site can say it is up before the factory shipped it.
    const other = idx.list[1]!.id;
    expect(setElements(store, { side: 'site', project: p.id, ids: [other], status: STATUS.installed }, 'site').changed).toBe(1);
    expect(setElements(store, { side: 'factory', project: p.id, ids: [other], status: STATUS.cast }, 'factory').skipped).toBe(1);
    setElements(store, { side: 'factory', project: p.id, ids: [e], status: STATUS.shipped }, 'factory');
    expect(setElements(store, { side: 'site', project: p.id, ids: [e], status: STATUS.fixed }, 'site').changed).toBe(1);
    expect(setElements(store, { side: 'factory', project: p.id, ids: [e], status: STATUS.cast }, 'factory').skipped).toBe(1);
    expect(statusOf(store.grafik().elements[p.id]![e])).toBe(STATUS.fixed);
  });

  it('never writes the future; a past day is a correction with who and when', () => {
    const { store, p, idx } = fresh();
    closeFactoryDay(store, [], 'factory');
    const e = idx.list.find((x) => !store.grafik().elements[p.id]?.[x.id])!.id;
    expect(() => setElements(store, { side: 'factory', project: p.id, ids: [e], status: STATUS.cast, date: '2027-01-01' }, 'factory')).toThrow(/მომავალ/);
    setElements(store, { side: 'factory', project: p.id, ids: [e], status: STATUS.cast, date: '2026-11-02' }, 'factory');
    const rec = store.grafik().elements[p.id]![e]!;
    expect(rec.fixes).toMatchObject([{ date: '2026-11-02', status: STATUS.cast, who: 'factory' }]);
    expect(statusAt(rec, '2026-11-02')).toBe(STATUS.cast);
    expect(statusAt(rec, '2026-11-01')).toBe(0);
  });

  it('defects and documents are per element, dated, and survive a rebuild from events', () => {
    const { store, p, idx } = fresh();
    const [a, b] = [idx.list[0]!.id, idx.list[1]!.id];
    setDefect(store, { project: p.id, ids: [a], on: true, note: 'ბზარი' }, 'site');
    const { file } = addFile(store, { name: 'პასპორტი.pdf', type: 'application/pdf', data: Buffer.from('%PDF').toString('base64') });
    store.addGrafik([{ type: 'grafik.doc', data: { project: p.id, ids: [a, b], doc: { ...file, kind: 'passport', date: '2026-11-02' } } }], 'factory');
    const g = store.grafik();
    expect(isDefective(g.elements[p.id]![a], '2026-11-02')).toBe(true);
    expect(isDefective(g.elements[p.id]![a], '2026-11-01')).toBe(false);
    expect(docsOn(g.elements[p.id]![b], '2026-11-02')[0]).toMatchObject({ kind: 'passport', name: 'პასპორტი.pdf', who: 'factory' });
    expect(store.file(file.file)?.data.toString()).toBe('%PDF');
    expect(buildGrafik(store.grafikEvents())).toEqual(g);
  });

  it('undo: as if it never happened, closed days too', () => {
    const { store, p } = fresh();
    const before = store.grafik();
    const r = closeFactoryDay(store, [], 'factory');
    expect(store.grafik().today).toBe('2026-11-03');
    expect(lineLeft(store, p.id)).toBeLessThan(before.projects[0]!.lines.reduce((a, l) => a + l.left, 0));
    undoEvents(store, r.added, 'factory');
    const after = store.grafik();
    expect(after.today).toBe('2026-11-02');
    expect(after.elements).toEqual(before.elements);
    expect(after.days).toEqual([]);
    expect(lineLeft(store, p.id)).toBe(before.projects[0]!.lines.reduce((a, l) => a + l.left, 0));
    expect(buildGrafik(store.grafikEvents())).toEqual(after);
  });
});

describe('closing days', () => {
  it('the factory: what was not done stays planned, with its reason, and is cast later', () => {
    const { store, p, idx } = fresh();
    const day = grafikPlan(store.grafik()).days[0]!;
    const c = day.casts[0]!;
    const r = closeFactoryDay(store, [{ project: p.id, type: c.type, done: c.n - 1, reason: 'power' }], 'factory');
    expect(r.closed).toBe('2026-11-02');
    expect(r.items.find((x) => x.type === c.type)).toMatchObject({ done: c.n - 1, reason: 'power', counted: true });
    const g = store.grafik();
    const casted = idx.list.filter((e) => statusOf(g.elements[p.id]?.[e.id]) === STATUS.cast);
    expect(casted).toHaveLength(day.casts.reduce((a, x) => a + x.n, 0) - 1);
    expect(p.lines.reduce((a, l) => a + l.left, 0) - lineLeft(store, p.id)).toBe(casted.length);
    // The plan from the new day has the one not done.
    expect(grafikPlan(g).projects[p.id]!.pieces).toBe(lineLeft(store, p.id));
  });

  it('the site: receives what was shipped, installs in a valid order, fixes, then its day moves on', () => {
    const { store, p, idx } = fresh();
    closeFactoryDay(store, [], 'factory');
    const cast = idx.list.filter((e) => statusOf(store.grafik().elements[p.id]?.[e.id]) === STATUS.cast);
    expect(cast.length).toBeGreaterThan(0);
    const type = cast[0]!.type;
    shipElements(store, p.id, type, 2, 'factory');
    const g = store.grafik();
    const todos = siteTodos(g, p, idx);
    expect(todos.find((t) => t.kind === 'receive')).toMatchObject({ type });
    expect(siteToday(g, p.id)).toBe('2026-11-03');
    const r = closeSiteDay(store, p.id, [], 'site');
    expect(r.closed).toBe('2026-11-03');
    expect(siteToday(store.grafik(), p.id)).toBe('2026-11-04');
    const got = idx.list.filter((e) => statusOf(store.grafik().elements[p.id]?.[e.id]) >= STATUS.onSite);
    expect(got).toHaveLength(2);
  });
});

describe('the plan of each element', () => {
  it('every element gets dates, each one after what it rests on, and fixed last', () => {
    const { store, p, idx } = fresh();
    const g = store.grafik();
    const ep = planElements(g, p, idx, grafikPlan(g));
    for (const e of idx.list) {
      const x = ep.byId.get(e.id)!;
      expect(x.cast, e.id).toBeTruthy();
      expect(x.install! >= x.onSite!).toBe(true);
      expect(x.fix! > x.install!).toBe(true);
      for (const r of e.restsOn) expect(ep.byId.get(r)!.install! <= x.install!).toBe(true);
    }
    expect(ep.factoryFinish).toBe(grafikPlan(g).projects[p.id]!.finish);
    expect(ep.siteFinish! > ep.factoryFinish!).toBe(true);
  });

  it('says the status of a coming day from the plan, and of a past day from what happened', () => {
    const { store, p, idx } = fresh();
    const g0 = store.grafik();
    const e = idx.list[0]!;
    const x0 = planElements(g0, p, idx, grafikPlan(g0)).byId.get(e.id)!;
    expect(statusOn(x0, undefined, x0.fix!, g0.today)).toBe(STATUS.fixed);
    expect(statusOn(x0, undefined, x0.install!, g0.today)).toBe(STATUS.installed);
    expect(statusOn(x0, undefined, g0.today, g0.today)).toBe(STATUS.planned);
  });
});

describe('plan changes are drafts until a person uses them', () => {
  it('a move shows its effect, changes nothing, and can be dropped or used', () => {
    const { store, p } = fresh();
    const before = grafikPlan(store.grafik());
    const type = before.projects[p.id]!.last!;
    const start = '2027-06-01';
    const r = openDraft(store, { note: 'გადატანა', events: [{ type: 'grafik.move', data: { side: 'factory', project: p.id, type, start } }] }, 'factory');
    expect(r.moved[0]!.days).toBeGreaterThan(0);
    const g = store.grafik();
    expect(grafikPlan(g).projects[p.id]!.finish).toBe(before.projects[p.id]!.finish);
    expect(grafikPlan(withDraft(g)).projects[p.id]!.finish! > before.projects[p.id]!.finish!).toBe(true);
    decideDraft(store, false, 'factory');
    expect(store.grafik().draft).toBeNull();
    expect(grafikPlan(store.grafik()).projects[p.id]!.finish).toBe(before.projects[p.id]!.finish);
    openDraft(store, { note: 'გადატანა', events: [{ type: 'grafik.move', data: { side: 'factory', project: p.id, type, start } }] }, 'factory');
    decideDraft(store, true, 'factory');
    expect(grafikPlan(store.grafik()).projects[p.id]!.byType[type]!.start >= start).toBe(true);
  });

  it('what happened waits while a draft is open; drafts hold only plan changes', () => {
    const { store, p, idx } = fresh();
    openDraft(store, { note: 'x', events: [{ type: 'grafik.first', data: { project: p.id, type: 'column' } }] }, 'factory');
    expect(() => setElements(store, { side: 'factory', project: p.id, ids: [idx.list[0]!.id], status: 2 }, 'factory')).toThrow(/დაადასტურეთ/);
    expect(() => closeFactoryDay(store, [], 'factory')).toThrow(/დაადასტურეთ/);
    expect(() => openDraft(store, { note: 'x', events: [{ type: 'grafik.day', data: { date: '2026-11-02', items: [] } }] }, 'factory')).toThrow();
  });

  it('putting a project first on a type moves it ahead of another project', () => {
    const { store, p } = fresh();
    addGrafik(store, [{ type: 'grafik.project', data: buildableInput(store.grafik(), 'ponichala', null) }], 'owner');
    const second = store.grafik().projects[1]!;
    const type = 'purlin' as const;
    const before = grafikPlan(store.grafik());
    expect(before.projects[p.id]!.byType[type]!.start < before.projects[second.id]!.byType[type]!.start).toBe(true);
    openDraft(store, { note: 'x', events: [{ type: 'grafik.first', data: { project: second.id, type } }] }, 'factory');
    decideDraft(store, true, 'factory');
    const after = grafikPlan(store.grafik());
    expect(after.projects[second.id]!.byType[type]!.start).toBe('2026-11-02');
    expect(after.projects[p.id]!.byType[type]!.start > '2026-11-02').toBe(true);
  });
});

describe('the doors: Claude can do the same', () => {
  it('finds a column, marks it defective, undoes it', () => {
    const { store, p } = fresh();
    const found = door(store, `pourline grafik-elements ${p.name} --type სვეტი --limit 1`);
    expect(found.found).toBeGreaterThan(0);
    const id = found.shown[0].id;
    door(store, `pourline grafik-defect ${p.name} --ids ${id} --note "ბზარი"`);
    expect(door(store, `pourline grafik-element ${p.name} ${id}`).defective.note).toBe('ბზარი');
    door(store, 'pourline grafik-undo --who claude');
    expect(door(store, `pourline grafik-element ${p.name} ${id}`).defective).toBeNull();
  });

  it('moves columns a week later only as a draft, and says what it moves', () => {
    const { store, p } = fresh();
    const before = grafikPlan(store.grafik()).projects[p.id]!.byType.column!.start;
    const r = door(store, `pourline grafik-move ${p.name} --type სვეტი --days 7 --why test`);
    expect(r.nothingChangedYet).toBe(true);
    expect(grafikPlan(store.grafik()).projects[p.id]!.byType.column!.start).toBe(before);
    door(store, 'pourline grafik-draft-use');
    expect(grafikPlan(store.grafik()).projects[p.id]!.byType.column!.start > before).toBe(true);
  });

  it('closes the day with one not done, and tells a past day', () => {
    const { store, p } = fresh();
    const c = grafikPlan(store.grafik()).days[0]!.casts[0]!;
    const name = { socket: 'სოკეტი', column: 'სვეტი', truss: 'ფერმა', gutter: 'წყალმიმღები', purlin: 'გრძივი', fachwerk: 'ფახვერკი', beam: 'კოჭი', tt: 'TT', slab: 'ფილა', wall: 'კედელი' }[c.type];
    const r = door(store, `pourline grafik-done --missed "${p.name}/${name}:1:დენი"`);
    expect(r.notCast).toEqual([{ project: p.name, type: name, pieces: 1, reason: 'დენი' }]);
    const at = door(store, 'pourline grafik-at 2026-11-02');
    expect(at.kind).toBe('what happened');
    expect(at.factoryDay.find((x: { type: string }) => x.type === name)).toMatchObject({ reason: 'დენი' });
  });

  it('puts an attached file on elements, and refuses a file that is not there', () => {
    const { store, p } = fresh();
    const { file } = addFile(store, { name: 'ფოტო.jpg', type: 'image/jpeg', data: Buffer.from('jpg').toString('base64') });
    expect(() => door(store, `pourline grafik-doc ${p.name} --file nope --kind photo --type სვეტი --n 1`)).toThrow(/ფაილი/);
    const r = door(store, `pourline grafik-doc ${p.name} --file ${file.file} --kind photo --type სვეტი --n 1`);
    expect(r.on).toBe(1);
    expect(door(store, `pourline grafik-elements ${p.name} --docs true`).found).toBe(1);
  });
});
