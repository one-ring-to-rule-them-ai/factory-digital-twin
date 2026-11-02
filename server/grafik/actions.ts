/**
 * What people and Claude do to the plant calendar, in one place: say what happened to elements,
 * mark a defect, close the day (factory or site), ship, keep files, undo, propose a plan change.
 * The HTTP API and the doors both call these, so the rules are the same for everyone.
 *
 * What happened goes straight in. A change to the plan is a draft until a person uses it.
 */
import { randomUUID } from 'node:crypto';
import { typeById, type TypeId } from '@/data/realPlant';
import { dayOf, shifts } from '@/plan/daily';
import { elementIndex, isDefective, maySet, planElements, siteToday, statusAt, STATUS, type ElementIndex, type Side } from '@/grafik/elements';
import { grafikPlan, withDraft, type DayItem, type ElementGroup, type GrafikProject, type GrafikState, type MissReason, type NewGrafikEvent, type SiteDayItem } from '@/grafik/model';
import { formatKa } from '@/grafik/words';
import type { CompanyStore } from '../company/store';
import { DEFAULT_SEQUENCE, sequenceOf } from '@/grafik/sequence';
import { GrafikError, DRAFT_EVENTS, ensureStarted, prepared } from './api';
import { BUILDABLE } from './buildable';

const indexes = new Map<string, ElementIndex>();

/** A project's elements in its order of going up (cached: the design does not change while running). */
export function elementsOf(p: Pick<GrafikProject, 'ref' | 'id'> | undefined, s?: Pick<GrafikState, 'sequences'>): ElementIndex | null {
  const d = p?.ref ? BUILDABLE[p.ref] : undefined;
  if (!d || !p?.ref) return null;
  const seq = s ? sequenceOf(s, p.id) : DEFAULT_SEQUENCE;
  const key = `${p.ref}|${JSON.stringify(seq)}`;
  let idx = indexes.get(key);
  if (!idx) {
    idx = elementIndex(p.ref, d, seq);
    indexes.set(key, idx);
  }
  return idx;
}

function projectOf(s: GrafikState, id: string): GrafikProject {
  const p = s.projects.find((x) => x.id === id);
  if (!p) throw new GrafikError(400, `ასეთი პროექტი არ არის: ${id}`);
  return p;
}

function indexOf(s: GrafikState, p: GrafikProject): ElementIndex {
  const idx = elementsOf(p, s);
  if (!idx) throw new GrafikError(400, `${p.name}: ამ პროექტს 3D მოდელი არ აქვს, ელემენტები მხოლოდ რაოდენობითაა.`);
  return idx;
}

function groupsOf(idx: ElementIndex, ids: readonly string[]): ElementGroup[] {
  const m = new Map<string, ElementGroup>();
  for (const id of ids) {
    const e = idx.byId.get(id);
    if (!e) throw new GrafikError(400, `ასეთი ელემენტი არ არის: ${id}`);
    const k = `${e.type}|${e.mark}`;
    const g = m.get(k) ?? { type: e.type, mark: e.mark, ids: [] };
    g.ids.push(id);
    m.set(k, g);
  }
  return [...m.values()];
}

/** The day a side works on: today or a past day (a correction), never the future. */
function dayArg(s: GrafikState, today: string, date: string | undefined): string {
  const d = date ?? today;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) throw new GrafikError(400, `თარიღი ვერ გავიგე: ${d}`);
  if (d > today) throw new GrafikError(400, 'მომავალ დღეზე სტატუსი არ იწერება: ეს გეგმაა.');
  if (s.started && d < s.started.date) throw new GrafikError(400, `${formatKa(d)} დაწყებამდეა (${formatKa(s.started.date)}).`);
  return d;
}

const blockedByDraft = (s: GrafikState) => {
  if (s.draft) throw new GrafikError(409, 'ჯერ გადაწყვიტეთ მონახაზი: გამოიყენეთ ან გააუქმეთ.');
};

function answer<T extends object>(store: CompanyStore, added: { id: number }[], extra?: T) {
  return { state: store.grafik(), added: added.map((e) => e.id), ...(extra as T) };
}

export function setElements(store: CompanyStore, input: { side: Side; project: string; ids: string[]; status: number; date?: string; why?: string }, who: string) {
  ensureStarted(store);
  const s = store.grafik();
  blockedByDraft(s);
  const p = projectOf(s, input.project);
  const idx = indexOf(s, p);
  if (!Number.isInteger(input.status) || input.status < 0 || input.status > STATUS.fixed) throw new GrafikError(400, 'სტატუსი ვერ გავიგე.');
  if (!input.ids.length) throw new GrafikError(400, 'ელემენტი არ არის მონიშნული.');
  const today = input.side === 'site' ? siteToday(s, p.id) : s.today;
  const date = dayArg(s, today, input.date);
  const recs = s.elements[p.id] ?? {};
  const change: string[] = [];
  let skipped = 0;
  let same = 0;
  for (const id of input.ids) {
    const now = statusAt(recs[id], date);
    if (now === input.status) same++;
    else if (maySet(input.side, now, input.status)) change.push(id);
    else skipped++;
  }
  if (!change.length) return answer(store, [], { changed: 0, skipped, same });
  const [ev] = addEvents(store, [{ type: 'grafik.elements', data: { project: p.id, status: input.status, date, groups: groupsOf(idx, change) }, ...(input.why ? { why: input.why } : {}) }], who);
  return answer(store, ev ? [ev] : [], { changed: change.length, skipped, same });
}

const addEvents = (store: CompanyStore, events: NewGrafikEvent[], who: string) => store.addGrafik(events, who);

export function setDefect(store: CompanyStore, input: { project: string; ids: string[]; on: boolean; date?: string; note?: string; why?: string }, who: string) {
  ensureStarted(store);
  const s = store.grafik();
  blockedByDraft(s);
  const p = projectOf(s, input.project);
  const idx = indexOf(s, p);
  groupsOf(idx, input.ids);
  const date = dayArg(s, siteOrPlantToday(s, p.id), input.date);
  const recs = s.elements[p.id] ?? {};
  const change = input.ids.filter((id) => isDefective(recs[id], date) !== input.on);
  if (!change.length) return answer(store, [], { changed: 0 });
  const added = addEvents(store, [{ type: 'grafik.defect', data: { project: p.id, ids: change, on: input.on, date, ...(input.note ? { note: input.note } : {}) }, ...(input.why ? { why: input.why } : {}) }], who);
  return answer(store, added, { changed: change.length });
}

/** The later of the two sides' days: nothing either side can see as today is in the future. */
const siteOrPlantToday = (s: GrafikState, project: string) => {
  const t = siteToday(s, project);
  return t > s.today ? t : s.today;
};

export interface FactoryCloseItem {
  project: string;
  type: TypeId;
  /** Pieces done: everything planned when missing. */
  done?: number;
  reason?: MissReason;
}

/** Close the plant's day: what was planned was cast, except what `items` says was not. */
export function closeFactoryDay(store: CompanyStore, items: FactoryCloseItem[], who: string, why?: string) {
  ensureStarted(store);
  const s = store.grafik();
  blockedByDraft(s);
  const date = s.today;
  const day = dayOf(grafikPlan(s), s.plant, date);
  const events: NewGrafikEvent[] = [];
  const list: DayItem[] = [];
  for (const c of day.casts) {
    const said = items.find((x) => x.project === c.project && x.type === c.type);
    const done = Math.max(0, Math.min(c.n, Math.round(said?.done ?? c.n)));
    const p = s.projects.find((x) => x.id === c.project);
    const idx = elementsOf(p, s);
    const marks = c.marks.map((m) => m.mark);
    if (idx && p && done > 0) {
      const recs = s.elements[p.id] ?? {};
      let left = done;
      const ids: string[] = [];
      for (const m of c.marks) {
        const take = Math.min(left, m.n);
        left -= take;
        ids.push(...idx.list.filter((e) => e.type === c.type && e.mark === m.mark && statusAt(recs[e.id], date) < STATUS.cast).slice(0, take).map((e) => e.id));
      }
      if (ids.length) events.push({ type: 'grafik.elements', data: { project: p.id, status: STATUS.cast, date, groups: groupsOf(idx, ids) } });
    }
    list.push({ project: c.project, type: c.type, marks, planned: c.n, done, ...(idx ? { counted: true } : {}), ...(done < c.n ? { reason: said?.reason ?? 'other' } : {}) });
  }
  events.push({ type: 'grafik.day', data: { date, items: list }, ...(why ? { why } : {}) });
  const before = grafikPlan(s);
  const added = addEvents(store, events, who);
  const after = store.grafik();
  return answer(store, added, { closed: date, today: after.today, items: list, moved: shifts(before, grafikPlan(after)).filter((x) => x.days) });
}

export interface SiteTodo {
  kind: SiteDayItem['kind'];
  type: TypeId;
  ids: string[];
  /** Marks, for showing. */
  marks: string[];
}

/** What a site has to do on its day: receive what is on the way, install, fix. */
export function siteTodos(s: GrafikState, p: GrafikProject, idx: ElementIndex): SiteTodo[] {
  const date = siteToday(s, p.id);
  const ep = planElements(s, p, idx, grafikPlan(s));
  const out: SiteTodo[] = [];
  const add = (kind: SiteTodo['kind'], list: typeof idx.list) => {
    const byType = new Map<TypeId, typeof list>();
    for (const e of list) byType.set(e.type, [...(byType.get(e.type) ?? []), e]);
    for (const [type, of] of byType) out.push({ kind, type, ids: of.map((e) => e.id), marks: [...new Set(of.map((e) => e.mark))] });
  };
  add('receive', idx.list.filter((e) => ep.byId.get(e.id)!.status === STATUS.shipped));
  add('install', idx.list.filter((e) => ep.byId.get(e.id)!.install === date && ep.byId.get(e.id)!.status === STATUS.onSite));
  add('fix', idx.list.filter((e) => ep.byId.get(e.id)!.status === STATUS.installed && (ep.byId.get(e.id)!.fix ?? '9') <= date));
  return out;
}

export interface SiteCloseItem {
  kind: SiteDayItem['kind'];
  type: TypeId;
  done?: number;
  reason?: string;
}

const NEXT_STATUS: Record<SiteDayItem['kind'], number> = { receive: STATUS.onSite, install: STATUS.installed, fix: STATUS.fixed };

/** Close a site's day: what was to do got done, except what `items` says was not. */
export function closeSiteDay(store: CompanyStore, project: string, items: SiteCloseItem[], who: string, why?: string) {
  ensureStarted(store);
  const s = store.grafik();
  blockedByDraft(s);
  const p = projectOf(s, project);
  const idx = indexOf(s, p);
  const date = siteToday(s, p.id);
  const events: NewGrafikEvent[] = [];
  const list: SiteDayItem[] = [];
  for (const t of siteTodos(s, p, idx)) {
    const said = items.find((x) => x.kind === t.kind && x.type === t.type);
    const done = Math.max(0, Math.min(t.ids.length, Math.round(said?.done ?? t.ids.length)));
    if (done > 0) events.push({ type: 'grafik.elements', data: { project: p.id, status: NEXT_STATUS[t.kind], date, groups: groupsOf(idx, t.ids.slice(0, done)) } });
    list.push({ kind: t.kind, type: t.type, planned: t.ids.length, done, ...(done < t.ids.length ? { reason: said?.reason ?? 'სხვა' } : {}) });
  }
  const installs = list.filter((x) => x.kind === 'install');
  const missed = installs.reduce((a, x) => a + x.planned - x.done, 0);
  const reason = installs.find((x) => x.reason)?.reason;
  events.push({ type: 'grafik.siteDay', data: { project: p.id, date, up: installs.reduce((a, x) => a + x.done, 0), missed, ...(reason ? { reason } : {}), items: list }, ...(why ? { why } : {}) });
  const added = addEvents(store, events, who);
  return answer(store, added, { closed: date, today: siteToday(store.grafik(), p.id), items: list });
}

/** The next `n` elements of a type ready to go (cast, in erection order) left for the site. */
export function shipElements(store: CompanyStore, project: string, type: TypeId, n: number, who: string, why?: string) {
  ensureStarted(store);
  const s = store.grafik();
  blockedByDraft(s);
  const p = projectOf(s, project);
  const idx = indexOf(s, p);
  if (!typeById[type]) throw new GrafikError(400, `ასეთი ტიპი არ ვიცით: ${type}`);
  const recs = s.elements[p.id] ?? {};
  const ids = idx.list.filter((e) => e.type === type && statusAt(recs[e.id], s.today) === STATUS.cast).slice(0, Math.max(0, Math.round(n))).map((e) => e.id);
  if (!ids.length) throw new GrafikError(400, 'გასაგზავნი ელემენტი არ არის.');
  // The yard form counts what left, too.
  const added = addEvents(store, [{ type: 'grafik.elements', data: { project: p.id, status: STATUS.shipped, date: s.today, groups: groupsOf(idx, ids) }, ...(why ? { why } : {}) }, { type: 'grafik.yardDay', data: { date: s.today, rows: [{ project: p.id, type, ready: 0, acts: 0, out: ids.length }] } }], who);
  return answer(store, added, { changed: ids.length });
}

const FILE_MAX = 20 * 1024 * 1024;

/** Keep a file; a `grafik.doc` event then puts it on elements. */
export function addFile(store: CompanyStore, b: { name?: unknown; type?: unknown; data?: unknown }) {
  if (typeof b.data !== 'string' || !b.data) throw new GrafikError(400, 'ფაილი ცარიელია');
  const data = Buffer.from(b.data, 'base64');
  if (!data.length) throw new GrafikError(400, 'ფაილი ცარიელია');
  if (data.length > FILE_MAX) throw new GrafikError(413, 'ფაილი 20 მბ-ზე დიდია.');
  const name = (typeof b.name === 'string' && b.name.trim() ? b.name.trim() : 'ფაილი').slice(0, 200);
  const type = typeof b.type === 'string' && /^[\w.+-]+\/[\w.+-]+$/.test(b.type) ? b.type : 'application/octet-stream';
  const id = randomUUID();
  store.addFile({ id, name, type, data });
  return { file: { file: id, name, type, size: data.length } };
}

/** Undo these events, or the newest batch (of `by`, if given). */
export function undoEvents(store: CompanyStore, ids: number[] | null, who: string, by?: string) {
  ensureStarted(store);
  const list = ids?.length ? ids : store.lastGrafikBatch(by).map((e) => e.id);
  if (!list.length) throw new GrafikError(400, 'გასაუქმებელი არაფერია.');
  const added = addEvents(store, [{ type: 'grafik.undo', data: { ids: list } }], who);
  return answer(store, added, { undone: list.length });
}

/** A plan change that waits for a person: what it moves shows at once, nothing changes yet. */
export function openDraft(store: CompanyStore, input: { note: string; events: NewGrafikEvent[]; why?: string }, who: string) {
  ensureStarted(store);
  for (const e of input.events) {
    if (!(DRAFT_EVENTS as readonly string[]).includes(e.type)) throw new GrafikError(400, `მონახაზში ეს არ შეიძლება: ${e.type}`);
  }
  const shown = withDraft(store.grafik());
  const before = grafikPlan(shown);
  const added = addEvents(store, [{ type: 'grafik.draft', data: { note: input.note, events: prepared(shown, input.events), ...(input.why ? { why: input.why } : {}) } }], who);
  const after = withDraft(store.grafik());
  return answer(store, added, { draft: store.grafik().draft, moved: shifts(before, grafikPlan(after)).filter((x) => x.days) });
}

export function decideDraft(store: CompanyStore, use: boolean, who: string, why?: string) {
  ensureStarted(store);
  if (!store.grafik().draft) throw new GrafikError(400, 'მონახაზი არ არის.');
  const added = addEvents(store, [{ type: use ? 'grafik.draftUsed' : 'grafik.draftDropped', data: why ? { why } : {} }], who);
  return answer(store, added);
}

