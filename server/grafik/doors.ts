/**
 * Claude's doors for the plant calendar (გეგმა-გრაფიკი): `pourline grafik ...`. Reading doors and
 * "what if" are free. A door that changes the plan only opens a draft: nothing changes until a
 * person uses it (on the screen, or by approving grafik-draft-use in the chat). A door that says
 * what happened (statuses, closing a day, documents) is asked for approval in the chat first.
 * Answers are in JSON with Georgian dates.
 */
import { TYPE_IDS, isGuessed, typeById, typeName, type TypeId } from '@/data/realPlant';
import { addDays, dayOf, nextWorkday, shifts, whyFinish, type DailyPlan } from '@/plan/daily';
import { REASONS, grafikPlan, leftOf, totalOf, type GrafikProject, type GrafikState, type MissReason, type ProjectInput } from '@/grafik/model';
import { formatKa, formatN, WEEKDAYS } from '@/grafik/words';
import type { CompanyStore } from '../company/store';
import { GrafikError, buildableInput, ensureStarted, rowsArg, withBaselines } from './api';
import { closeFactoryDay, closeSiteDay, decideDraft, elementsOf, openDraft, setDefect, setElements, shipElements, siteTodos, undoEvents } from './actions';
import { STATUS, STATUS_NAMES, docsOn, isDefective, planElements, siteToday, statusAt, statusOn, type ElementIndex } from '@/grafik/elements';
import { withDraft, type NewGrafikEvent } from '@/grafik/model';
import { catchUp } from '@/grafik/catchup';
import { buildFlow, setupOf, type Flow, type FlowSetup } from '@/grafik/flow';
import { buildSiteFrom } from '@/data/sites';
import { BUILDABLE } from './buildable';
export { catchUp };
import { nextColor, projectId } from '@/grafik/model';

interface DoorInput {
  args: string[];
  flags: Record<string, string>;
}

interface Door {
  change: boolean;
  usage: string;
  help: string;
  run(c: { store: CompanyStore }, i: DoorInput): unknown;
}

const d = (iso: string | null | undefined) => (iso ? formatKa(iso, { weekday: true, year: true }) : null);
const why = (i: DoorInput) => i.flags.why?.slice(0, 500) || undefined;

function state(store: CompanyStore): GrafikState {
  ensureStarted(store);
  return store.grafik();
}

/** A date from "today", "tomorrow" or YYYY-MM-DD (today = the first day not closed yet). */
function dateArg(s: GrafikState, a: string | undefined): string {
  if (!a || a === 'today' || a === 'დღეს') return s.today;
  if (a === 'tomorrow' || a === 'ხვალ') return nextWorkday(s.plant, s.today);
  if (/^\d{4}-\d{2}-\d{2}$/.test(a)) return a;
  throw new GrafikError(400, `თარიღი ვერ გავიგე: ${a} (YYYY-MM-DD, today ან tomorrow)`);
}

/** A project by id or name (or the start of its name). */
function projectArg(s: GrafikState, a: string | undefined) {
  const q = (a ?? '').trim().toLowerCase();
  const p = s.projects.find((x) => x.id === q || x.name.toLowerCase() === q) ?? s.projects.find((x) => x.name.toLowerCase().startsWith(q));
  if (!q || !p) throw new GrafikError(400, `ასეთი პროექტი არ არის: ${a ?? ''} (${s.projects.map((x) => x.name).join(', ') || 'პროექტები ჯერ არ არის'})`);
  return p;
}

function typeArg(a: string | undefined): TypeId {
  const t = TYPE_IDS.find((id) => id === a || typeById[id].name === a);
  if (!t) throw new GrafikError(400, `ასეთი ტიპი არ ვიცით: ${a ?? ''} (${TYPE_IDS.map((id) => typeById[id].name).join(', ')})`);
  return t;
}

function decidedBy(s: GrafikState, plan: DailyPlan, id: string) {
  const w = whyFinish(plan, s.plant, id);
  if (!w) return null;
  const after = w.after.map((x) => s.projects.find((p) => p.id === x)?.name ?? x);
  return `${typeName(w.type)}: ${formatN(w.n)} ცალი, დღეში ${w.perDay}${w.waitsUntil ? `; ყალიბი ${formatKa(w.waitsUntil)}-მდე ${after.join(', ')}-ს უჭირავს` : ''}`;
}

/** The candidate project of grafik-whatif / grafik-add. */
function candidate(s: GrafikState, i: DoorInput): ProjectInput {
  const due = i.flags.due && /^\d{4}-\d{2}-\d{2}$/.test(i.flags.due) ? i.flags.due : null;
  if (i.flags.buildable) return buildableInput(s, i.flags.buildable, due);
  const name = (i.flags.name ?? i.args[0] ?? '').trim();
  if (!name) throw new GrafikError(400, 'სახელი: --name "პროექტი"');
  const lines = rowsArg(i.flags.rows ?? '');
  if (!lines.length) throw new GrafikError(400, 'რაოდენობები: --rows "სვეტი:24,ფერმა:29"');
  return { id: projectId(name, s.projects.map((p) => p.id)), name, due, color: nextColor(s.projects), source: 'manual', lines };
}

function whatIf(s: GrafikState, p: ProjectInput) {
  const before = grafikPlan(s);
  const after = grafikPlan(s, { with: [p] });
  const o = after.projects[p.id]!;
  return {
    newProject: { name: p.name, pieces: formatN(totalOf(p)), customerDate: d(p.due), finish: d(o.finish), daysLate: o.late, decidedBy: decidedBy({ ...s, projects: [...s.projects, { ...p, order: 999, baseline: null }] }, after, p.id), cannotMake: o.stuck.map(typeName) },
    others: shifts(before, after)
      .filter((x) => x.id !== p.id)
      .map((x) => ({ name: s.projects.find((q) => q.id === x.id)?.name ?? x.id, now: d(x.before), withIt: d(x.after), movedDays: x.days })),
  };
}

const MISS_WORDS: Record<string, MissReason> = { drawing: 'drawing', power: 'power', material: 'material', other: 'other', ნახაზი: 'drawing', დენი: 'power', მასალა: 'material', სხვა: 'other' };

const movedWordsOf = (s: GrafikState, list: { id: string; before: string | null; after: string | null; days: number | null }[]) =>
  list.map((x) => ({ name: s.projects.find((p) => p.id === x.id)?.name ?? x.id, before: d(x.before), after: d(x.after), days: x.days }));
const movedWords = movedWordsOf;

/** A plan change Claude proposes: only a draft. A person decides on the screen or in the chat. */
function draftChange(store: CompanyStore, note: string, events: NewGrafikEvent[], i: DoorInput) {
  const r = openDraft(store, { note, events, ...(why(i) ? { why: why(i) } : {}) }, 'claude');
  return { draftOpened: note, nothingChangedYet: true, moved: movedWordsOf(store.grafik(), r.moved), next: 'The draft is on the screen. Say what it moves, then ask. A person uses it there, or say yes and run grafik-draft-use.' };
}

/** Which project's elements: a Buildable project in the calendar. */
function modelArg(s: GrafikState, a: string | undefined): { p: GrafikProject; idx: ElementIndex } {
  const p = a ? projectArg(s, a) : s.projects.find((x) => x.ref);
  if (!p) throw new GrafikError(400, '3D მოდელიანი პროექტი კალენდარში არ არის.');
  const idx = elementsOf(p);
  if (!idx) throw new GrafikError(400, `${p.name}: ამ პროექტს 3D მოდელი არ აქვს, ელემენტები მხოლოდ რაოდენობითაა.`);
  return { p, idx };
}

const STATUS_WORDS: Record<string, number> = { planned: 0, mold: 1, cast: 2, shipped: 3, onsite: 4, 'on-site': 4, installed: 5, fixed: 6, ...Object.fromEntries(STATUS_NAMES.map((n, k) => [n, k])) };

function statusArg(a: string | undefined): number {
  const n = a === undefined ? undefined : STATUS_WORDS[a.trim().toLowerCase()];
  if (n === undefined) throw new GrafikError(400, `სტატუსი ვერ გავიგე: ${a ?? ''} (${STATUS_NAMES.join(', ')})`);
  return n;
}

/** The elements named by --ids, --mark and/or --type, in erection order, first --n of them. */
function pickElements(s: GrafikState, p: GrafikProject, idx: ElementIndex, i: DoorInput, keep?: (status: number) => boolean) {
  const ids = i.flags.ids ? new Set(i.flags.ids.split(/[,\s]+/).filter(Boolean)) : null;
  const mark = i.flags.mark?.trim().toLowerCase();
  const type = i.flags.type ? typeArg(i.flags.type) : null;
  if (!ids && !mark && !type) throw new GrafikError(400, 'რომელი ელემენტები: --ids, --mark ან --type');
  const date = i.flags.date ? dateArg(s, i.flags.date) : null;
  const recs = s.elements[p.id] ?? {};
  let list = idx.list.filter((e) => (!ids || ids.has(e.id)) && (!mark || e.mark.toLowerCase() === mark) && (!type || e.type === type));
  if (keep) list = list.filter((e) => keep(statusAt(recs[e.id], date ?? '9999-12-31')));
  if (i.flags.n) list = list.slice(0, Math.max(0, Math.round(Number(i.flags.n))));
  if (!list.length) throw new GrafikError(400, `ასეთი ელემენტი ვერ ვიპოვე (${p.name}).`);
  return list;
}

const sideArg = (i: DoorInput) => (i.flags.side === 'site' ? ('site' as const) : ('factory' as const));

/** Counts per status of a project on a day. */
function countsOn(s: GrafikState, p: GrafikProject, idx: ElementIndex, date: string) {
  const ep = planElements(withDraft(s), p, idx, grafikPlan(withDraft(s)));
  const recs = s.elements[p.id] ?? {};
  const counts = Object.fromEntries(STATUS_NAMES.map((n) => [n, 0])) as Record<string, number>;
  const byType: Record<string, Record<string, number>> = {};
  let defects = 0;
  let withDocs = 0;
  for (const e of idx.list) {
    const n = STATUS_NAMES[statusOn(ep.byId.get(e.id)!, recs[e.id], date, s.today)]!;
    counts[n]!++;
    const t = (byType[typeName(e.type)] ??= {});
    t[n] = (t[n] ?? 0) + 1;
    if (isDefective(recs[e.id], date)) defects++;
    if (docsOn(recs[e.id], date).length) withDocs++;
  }
  return { total: idx.list.length, counts, byType, defects, withDocs, factoryFinish: d(ep.factoryFinish), siteFinish: d(ep.siteFinish) };
}

export const GRAFIK_DOORS: Record<string, Door> = {
  grafik: {
    change: false,
    usage: 'pourline grafik',
    help: 'The real plant calendar (გეგმა-გრაფიკი): today, the paces, each project (left, customer date, planned finish, late, the first plan, what decides its date), extra work.',
    run: ({ store }) => {
      const s = state(store);
      const plan = grafikPlan(s);
      return {
        what: "The real plant's calendar, from the plant's own numbers (not the simulated sample plant).",
        mode: s.started?.mode === 'today' ? "from today's state (the journal)" : 'from zero',
        today: d(s.today),
        plantPerDay: Object.fromEntries(TYPE_IDS.filter((t) => typeById[t].inPlant).map((t) => [typeName(t), s.plant.rates[t] ?? 0])),
        guessedPaces: TYPE_IDS.filter((t) => isGuessed(t, s.plant.rates[t] ?? 0)).map(typeName),
        daysOff: s.plant.offDays.map((k) => WEEKDAYS[k]),
        projects: plan.order.map((id) => {
          const p = s.projects.find((x) => x.id === id)!;
          const o = plan.projects[id]!;
          return {
            id,
            name: p.name,
            from: p.source,
            left: leftOf(p),
            total: totalOf(p),
            customerDate: d(p.due),
            finish: d(o.finish),
            daysLate: o.late,
            firstPlanFinish: d(p.baseline),
            movedSinceFirstPlan: p.baseline && o.finish ? Math.round((Date.parse(o.finish) - Date.parse(p.baseline)) / 86_400_000) : null,
            decidedBy: decidedBy(s, plan, id),
            cannotMake: o.stuck.map(typeName),
          };
        }),
        busyUntil: Object.fromEntries(Object.entries(plan.busyUntil).map(([t, v]) => [typeName(t as TypeId), d(v)])),
        extraWork: s.extra.filter((x) => x.date >= s.today).map((x) => ({ date: d(x.date), type: typeName(x.type), perDay: x.n, why: x.why ?? null })),
        journal: s.journal ? { file: s.journal.file, lastDay: d(s.journal.lastDate), realPacePerWorkday: Object.fromEntries(Object.entries(s.journal.pace).map(([t, v]) => [typeName(t as TypeId), v])), mostInOneDay: Object.fromEntries(Object.entries(s.journal.most).map(([t, v]) => [typeName(t as TypeId), v])) } : null,
        lastClosedDay: d(s.days.at(-1)?.date),
      };
    },
  },

  'grafik-day': {
    change: false,
    usage: 'pourline grafik-day [today|tomorrow|YYYY-MM-DD]',
    help: "One day's list for the plant: project, type, marks, pieces (and concrete when known). Closed days: what was done.",
    run: ({ store }, i) => {
      const s = state(store);
      const date = dateArg(s, i.args[0]);
      const closed = s.days.find((x) => x.date === date);
      if (closed) return { date: d(date), closed: true, items: closed.items.map((it) => ({ project: s.projects.find((p) => p.id === it.project)?.name ?? it.project, type: typeName(it.type), planned: it.planned, done: it.done, reason: it.reason ? REASONS[it.reason] : null })) };
      if (date < s.today) return { date: d(date), closed: false, note: 'ეს დღე დახურული არ არის და გეგმა დღეიდან იწყება.' };
      const day = dayOf(grafikPlan(s), s.plant, date);
      const m3 = day.casts.every((c) => c.m3 !== null) ? day.casts.reduce((a, c) => a + (c.m3 ?? 0), 0) : null;
      return {
        date: d(date),
        dayOff: day.off,
        pieces: day.casts.reduce((a, c) => a + c.n, 0),
        concreteM3: m3 === null ? null : Math.round(m3 * 10) / 10,
        list: day.casts.map((c) => ({ project: s.projects.find((p) => p.id === c.project)?.name ?? c.project, type: typeName(c.type), marks: c.marks.map((m) => `${m.mark || typeName(c.type)} ×${m.n}`).join(', '), pieces: c.n })),
      };
    },
  },

  'grafik-whatif': {
    change: false,
    usage: 'pourline grafik-whatif (--buildable nikora | --name "KMC" --rows "სვეტი 60x60:24,ფერმა:29,გრძივი:288") [--due YYYY-MM-DD]',
    help: '"What if we take it": the new project\'s finish and how every other project moves. Changes nothing.',
    run: ({ store }, i) => {
      const s = state(store);
      return { ...whatIf(s, candidate(s, i)), next: 'Tell the user; add it with grafik-add (same arguments) only when they say yes.' };
    },
  },

  'grafik-add': {
    change: false,
    usage: 'pourline grafik-add (--buildable nikora | --name "KMC" --rows "სვეტი:24,ფერმა:29") [--due YYYY-MM-DD] [--why "..."]',
    help: 'Propose taking the project: a draft on the screen, with its effect. It comes in when a person uses the draft (its first plan is kept).',
    run: ({ store }, i) => {
      const s = state(store);
      const p = candidate(s, i);
      if (s.projects.some((x) => x.id === p.id)) throw new GrafikError(409, `${p.name} უკვე გეგმაშია`);
      const effect = whatIf(s, p);
      const r = draftChange(store, `პროექტის მიღება: ${p.name}`, withBaselines(s, [{ type: 'grafik.project', data: p }]), i);
      return { proposed: p.name, ...effect, draft: r };
    },
  },

  'grafik-done': {
    change: true,
    usage: 'pourline grafik-done [--date today] [--missed "KMC/გრძივი:12:დენი;ნიკორა/ფერმა:1:ნახაზი"] [--why "..."]',
    help: "Close the day: everything planned was cast except the --missed ones (project/type:pieces not cast:reason ნახაზი|დენი|მასალა|სხვა). The plan starts again from the next working day.",
    run: ({ store }, i) => {
      const s = state(store);
      const date = dateArg(s, i.flags.date);
      if (date !== s.today) throw new GrafikError(400, `დღეს დასახურია ${d(s.today)}; სხვა დღე ჯერ ვერ დაიხურება.`);
      const missed = (i.flags.missed ?? '')
        .split(/;+/)
        .map((x) => x.trim())
        .filter(Boolean)
        .map((x) => {
          const m = /^(.+?)\s*\/\s*(.+?)\s*:\s*(\d+)\s*(?::\s*(.+))?$/.exec(x);
          if (!m) throw new GrafikError(400, `ვერ გავიგე: „${x}“ (ასე: KMC/გრძივი:12:დენი)`);
          return { project: projectArg(s, m[1]).id, type: typeArg(m[2]), n: Number(m[3]), reason: MISS_WORDS[(m[4] ?? 'other').trim()] ?? 'other' };
        });
      const planned = dayOf(grafikPlan(s), s.plant, date).casts;
      const r = closeFactoryDay(
        store,
        missed.map((x) => ({ project: x.project, type: x.type, done: Math.max(0, (planned.find((c) => c.project === x.project && c.type === x.type)?.n ?? 0) - x.n), reason: x.reason })),
        'claude',
        why(i),
      );
      return {
        closed: d(date),
        cast: r.items.reduce((a, x) => a + x.done, 0),
        notCast: r.items.filter((x) => x.done < x.planned).map((x) => ({ project: s.projects.find((p) => p.id === x.project)?.name, type: typeName(x.type), pieces: x.planned - x.done, reason: x.reason ? REASONS[x.reason] : null })),
        moved: movedWords(s, r.moved),
        today: d(store.grafik().today),
      };
    },
  },

  'grafik-catchup': {
    change: false,
    usage: 'pourline grafik-catchup',
    help: 'Ways to win back the days lost since the first plan: more of one type on the next working day (up to the most the journal shows in a day), or a Sunday. Each with its effect. Changes nothing.',
    run: ({ store }) => {
      const s = state(store);
      return { options: catchUp(s).map((o) => ({ ...o, date: d(o.date), type: typeName(o.type), effect: o.effect.map((e) => ({ ...e, before: d(e.before), after: d(e.after) })) })), next: 'Offer the best one; propose it with grafik-extra when the user says yes (a person then uses the draft).' };
    },
  },

  'grafik-extra': {
    change: false,
    usage: 'pourline grafik-extra --date YYYY-MM-DD --type გრძივი (--n 24 | --remove) [--why "..."]',
    help: 'Propose extra work (a draft): a different number of pieces of one type on one day (overtime, a Sunday; 0 = none that day). --remove goes back to the usual pace.',
    run: ({ store }, i) => {
      const s = state(store);
      const date = dateArg(s, i.flags.date);
      const type = typeArg(i.flags.type);
      const remove = i.flags.remove === 'true';
      const n = Number(i.flags.n);
      if (!remove && (!Number.isInteger(n) || n < 0 || n > 1000)) throw new GrafikError(400, '--n: 0-დან 1000-მდე (ან --remove)');
      return draftChange(store, `${typeName(type)}, ${formatKa(date, { weekday: true })}: ${remove ? 'ჩვეულებრივი ტემპი' : `${n} ცალი`}`, [remove ? { type: 'grafik.extraRemoved', data: { date, type } } : { type: 'grafik.extra', data: { date, type, n, ...(why(i) ? { why: why(i) } : {}) } }], i);
    },
  },

  'grafik-due': {
    change: false,
    usage: 'pourline grafik-due <project> <YYYY-MM-DD|none> [--why "..."]',
    help: "Propose a project's customer's date (a draft; the calendar puts the nearest date first).",
    run: ({ store }, i) => {
      const s = state(store);
      const p = projectArg(s, i.args[0]);
      const due = i.args[1] === 'none' ? null : i.args[1] && /^\d{4}-\d{2}-\d{2}$/.test(i.args[1]) ? i.args[1] : undefined;
      if (due === undefined) throw new GrafikError(400, 'თარიღი: YYYY-MM-DD ან none');
      return { project: p.name, customerDate: d(due), ...draftChange(store, `${p.name}: ვადა ${due ? formatKa(due, { year: true }) : 'არ აქვს'}`, [{ type: 'grafik.due', data: { id: p.id, due } }], i) };
    },
  },
};

/** The site of a Buildable project in the calendar, as the 3D view plays it. */
function siteRun(s: GrafikState, id: string, setup: FlowSetup) {
  const p = s.projects.find((x) => x.id === id);
  const data = p?.ref ? BUILDABLE[p.ref] : undefined;
  if (!p || !data) return null;
  const site = { project: p.id, data, def: buildSiteFrom(p.ref!, data, { projectId: p.id }) };
  return { p, flow: buildFlow(s, grafikPlan(s), setup, site) };
}

/** When a site's pieces are up: the first, half, all (dates), and what holds it. */
function siteSummary(f: Flow, setup: FlowSetup) {
  const sf = f.site!;
  const all = sf.plant.filter(Boolean).length;
  const dayOf = (n: number) => f.totals.findIndex((t) => t.installed >= n);
  const at = (k: number) => (k >= 0 ? f.dates[k]! : null);
  let craneUsed = 0;
  let craneDays = 0;
  let tripsUsed = 0;
  let waitDays = 0;
  f.dates.forEach((date, k) => {
    if (sf.lifts[k]!.length || sf.trips[k]!.length) {
      craneDays++;
      craneUsed += sf.lifts[k]!.filter((i) => sf.plant[i]).reduce((a, i) => a + (setup.crane.minutes[sf.type[i]!] ?? 30), 0);
      tripsUsed += sf.trips[k]!.length;
    }
    const t = f.totals[k]!;
    if (t.installed > 0 && t.installed < all && t.waiting === 0 && !sf.lifts[k]!.length && !/^0$/.test(String(new Date(`${date}T00:00:00Z`).getUTCDay()))) waitDays++;
  });
  return {
    pieces: all,
    firstUp: d(at(dayOf(1))),
    halfUp: d(at(dayOf(Math.ceil(all / 2)))),
    allUp: d(at(dayOf(all))),
    craneBusyPercent: craneDays ? Math.round((craneUsed / (craneDays * setup.crane.hoursPerDay * 60)) * 100) : 0,
    truckTripsUsedPercent: craneDays ? Math.round((tripsUsed / (craneDays * setup.trucks.count * setup.trucks.tripsPerDay)) * 100) : 0,
    daysTheCraneWaitedForPieces: waitDays,
    yardMost: Math.max(...f.totals.map((t) => t.yard)),
  };
}

Object.assign(GRAFIK_DOORS, {
  'grafik-elements': {
    change: false,
    usage: 'pourline grafik-elements <project> [--mark C1] [--type სვეტი] [--status ჩამოსხმული] [--defective] [--docs] [--limit 40]',
    help: 'Find elements of a project with a 3D model: id, mark, type, status, planned dates, defect, documents. With no filter: the counts.',
    run: ({ store }, i) => {
      const s = state(store);
      const { p, idx } = modelArg(s, i.args[0]);
      if (!i.flags.mark && !i.flags.type && !i.flags.status && !i.flags.defective && !i.flags.docs) return { project: p.name, today: d(s.today), ...countsOn(s, p, idx, s.today) };
      const ep = planElements(s, p, idx, grafikPlan(s));
      const recs = s.elements[p.id] ?? {};
      const want = i.flags.status ? statusArg(i.flags.status) : null;
      const found = idx.list.filter((e) => {
        const r = recs[e.id];
        if (i.flags.mark && e.mark.toLowerCase() !== i.flags.mark.toLowerCase()) return false;
        if (i.flags.type && e.type !== typeArg(i.flags.type)) return false;
        if (want !== null && ep.byId.get(e.id)!.status !== want) return false;
        if (i.flags.defective && !r?.defect) return false;
        if (i.flags.docs && !r?.docs.length) return false;
        return true;
      });
      const limit = Math.max(1, Math.min(200, Number(i.flags.limit ?? 40)));
      return {
        project: p.name,
        found: found.length,
        shown: found.slice(0, limit).map((e) => {
          const x = ep.byId.get(e.id)!;
          const r = recs[e.id];
          return { id: e.id, mark: e.mark, type: typeName(e.type), status: STATUS_NAMES[x.status], cast: d(x.cast), onSite: d(x.onSite), install: d(x.install), fix: d(x.fix), defective: !!r?.defect, documents: r?.docs.length ?? 0 };
        }),
      };
    },
  },

  'grafik-element': {
    change: false,
    usage: 'pourline grafik-element <project> <id or mark>',
    help: "One element's whole record: status, what happened and when, the plan, defect, documents, corrected days.",
    run: ({ store }, i) => {
      const s = state(store);
      const { p, idx } = modelArg(s, i.args[0]);
      const q = (i.args[1] ?? '').toLowerCase();
      const e = idx.byId.get(i.args[1] ?? '') ?? idx.list.find((x) => x.mark.toLowerCase() === q);
      if (!e) throw new GrafikError(400, `ასეთი ელემენტი ვერ ვიპოვე: ${i.args[1] ?? ''}`);
      const x = planElements(s, p, idx, grafikPlan(s)).byId.get(e.id)!;
      const r = s.elements[p.id]?.[e.id];
      return {
        project: p.name,
        id: e.id,
        mark: e.mark,
        type: typeName(e.type),
        weightT: e.weightT,
        status: STATUS_NAMES[x.status],
        happened: (r?.hist ?? []).map(([date, st]) => ({ status: STATUS_NAMES[st], date: d(date) })),
        plan: { cast: d(x.cast), ship: d(x.ship), onSite: d(x.onSite), install: d(x.install), fix: d(x.fix) },
        defective: r?.defect ? { since: d(r.defect.date), by: r.defect.who, note: r.defect.note ?? null } : null,
        documents: (r?.docs ?? []).map((v) => ({ file: v.file, kind: v.kind, name: v.name, date: d(v.date), by: v.who })),
        corrected: (r?.fixes ?? []).map((f) => ({ day: d(f.date), status: STATUS_NAMES[f.status], by: f.who, when: f.at })),
      };
    },
  },

  'grafik-at': {
    change: false,
    usage: 'pourline grafik-at <date|yesterday|today> [project]',
    help: 'What things looked like on a day (the plan, for a day still to come): per project, how many elements in each status, defects, documents, and what the factory and the site closed that day.',
    run: ({ store }, i) => {
      const s = state(store);
      const date = i.args[0] === 'yesterday' || i.args[0] === 'გუშინ' ? addDays(s.today, -1) : dateArg(s, i.args[0]);
      const projects = (i.args[1] ? [projectArg(s, i.args[1])] : s.projects.filter((p) => p.ref)).flatMap((p) => {
        const idx = elementsOf(p);
        return idx ? [{ project: p.name, ...countsOn(s, p, idx, date) }] : [];
      });
      const closed = s.days.find((x) => x.date === date);
      return {
        date: d(date),
        kind: date < s.today ? 'what happened' : date === s.today ? 'today' : 'what the plan says',
        projects,
        factoryDay: closed ? closed.items.map((x) => ({ project: s.projects.find((p) => p.id === x.project)?.name ?? x.project, type: typeName(x.type), planned: x.planned, done: x.done, reason: x.reason ? REASONS[x.reason] : null })) : null,
      };
    },
  },

  'grafik-status': {
    change: true,
    usage: 'pourline grafik-status <project> --status ჩამოსხმული (--ids o1,o2 | --mark C1 | --type სვეტი) [--n 3] [--date YYYY-MM-DD] [--side factory|site] [--why "..."]',
    help: 'Say what happened to elements: the factory sets დაგეგმილი, ყალიბში, ჩამოსხმული, გაგზავნილი; the site (--side site) sets ობიექტზე, დამონტაჟებული, დამაგრებული, on what the factory shipped. A past --date corrects that day and is recorded.',
    run: ({ store }, i) => {
      const s = state(store);
      const { p, idx } = modelArg(s, i.args[0]);
      const status = statusArg(i.flags.status);
      const side = i.flags.side ? sideArg(i) : status >= STATUS.onSite ? 'site' : 'factory';
      // "The next three": only those that can still take this status.
      const list = pickElements(s, p, idx, i, i.flags.n ? (now) => now < status : undefined);
      const r = setElements(store, { side, project: p.id, ids: list.map((e) => e.id), status, ...(i.flags.date ? { date: dateArg(s, i.flags.date) } : {}), ...(why(i) ? { why: why(i) } : {}) }, 'claude');
      return { set: STATUS_NAMES[status], changed: r.changed, leftAsTheyAre: r.skipped, alreadySo: r.same, marks: [...new Set(list.map((e) => e.mark))].slice(0, 12), ids: list.slice(0, 20).map((e) => e.id), undo: 'grafik-undo' };
    },
  },

  'grafik-defect': {
    change: true,
    usage: 'pourline grafik-defect <project> (--ids o1 | --mark C1 | --type სვეტი) [--n 1] [--off] [--note "ბზარი"] [--why "..."]',
    help: 'Mark elements defective, or clear the mark with --off.',
    run: ({ store }, i) => {
      const s = state(store);
      const { p, idx } = modelArg(s, i.args[0]);
      const list = pickElements(s, p, idx, i);
      const on = i.flags.off !== 'true';
      const r = setDefect(store, { project: p.id, ids: list.map((e) => e.id), on, ...(i.flags.note ? { note: i.flags.note.slice(0, 300) } : {}), ...(why(i) ? { why: why(i) } : {}) }, 'claude');
      return { defective: on, changed: r.changed, ids: list.slice(0, 20).map((e) => e.id), marks: [...new Set(list.map((e) => e.mark))].slice(0, 12), undo: 'grafik-undo' };
    },
  },

  'grafik-doc': {
    change: true,
    usage: 'pourline grafik-doc <project> --file <id from the chat> --name "ფოტო.jpg" --kind photo|passport|other (--ids o1 | --mark C1 | --type სვეტი) [--n 1] [--why "..."]',
    help: 'Put a file the user attached in the chat on elements (the message says its id and name). One file can go on many elements.',
    run: ({ store }, i) => {
      const s = state(store);
      const { p, idx } = modelArg(s, i.args[0]);
      const f = i.flags.file ? store.file(i.flags.file) : null;
      if (!f) throw new GrafikError(400, 'ფაილი ვერ ვიპოვე: მომხმარებელმა ჩატში უნდა მიამაგროს (--file <id>).');
      const kind = i.flags.kind === 'photo' || i.flags.kind === 'passport' ? i.flags.kind : 'other';
      const list = pickElements(s, p, idx, i);
      store.addGrafik([{ type: 'grafik.doc', data: { project: p.id, ids: list.map((e) => e.id), doc: { file: i.flags.file!, kind, name: f.name, type: f.type, size: f.size, date: s.today } }, ...(why(i) ? { why: why(i) } : {}) }], 'claude');
      return { added: f.name, kind, on: list.length, marks: [...new Set(list.map((e) => e.mark))].slice(0, 12), undo: 'grafik-undo' };
    },
  },

  'grafik-ship': {
    change: true,
    usage: 'pourline grafik-ship <project> --type სვეტი --n 6 [--why "..."]',
    help: 'The next N elements of a type that are cast left the factory for the site.',
    run: ({ store }, i) => {
      const s = state(store);
      const { p } = modelArg(s, i.args[0]);
      const r = shipElements(store, p.id, typeArg(i.flags.type), Number(i.flags.n ?? 0), 'claude', why(i));
      return { shipped: r.changed, undo: 'grafik-undo' };
    },
  },

  'grafik-site-day': {
    change: false,
    usage: 'pourline grafik-site-day <project>',
    help: "The site's list for its day: what to receive, install and fix.",
    run: ({ store }, i) => {
      const s = state(store);
      const { p, idx } = modelArg(s, i.args[0]);
      return { project: p.name, date: d(siteToday(s, p.id)), list: siteTodos(s, p, idx).map((t) => ({ what: { receive: 'მისაღები', install: 'დასამონტაჟებელი', fix: 'დასამაგრებელი' }[t.kind], type: typeName(t.type), pieces: t.ids.length, marks: t.marks.slice(0, 12) })) };
    },
  },

  'grafik-site-done': {
    change: true,
    usage: 'pourline grafik-site-done <project> [--missed "დასამონტაჟებელი/სვეტი:2:დენი"] [--why "..."]',
    help: "Close the site's day: everything on its list was done, except the --missed ones.",
    run: ({ store }, i) => {
      const s = state(store);
      const { p, idx } = modelArg(s, i.args[0]);
      const KIND: Record<string, 'receive' | 'install' | 'fix'> = { მისაღები: 'receive', დასამონტაჟებელი: 'install', დასამაგრებელი: 'fix', receive: 'receive', install: 'install', fix: 'fix' };
      const todos = siteTodos(s, p, idx);
      const items = (i.flags.missed ?? '')
        .split(/;+/)
        .map((x) => x.trim())
        .filter(Boolean)
        .map((x) => {
          const m = /^(.+?)\s*\/\s*(.+?)\s*:\s*(\d+)\s*(?::\s*(.+))?$/.exec(x);
          const kind = m ? KIND[m[1]!] : undefined;
          if (!m || !kind) throw new GrafikError(400, `ვერ გავიგე: „${x}“ (ასე: დასამონტაჟებელი/სვეტი:2:დენი)`);
          const type = typeArg(m[2]);
          const planned = todos.find((t) => t.kind === kind && t.type === type)?.ids.length ?? 0;
          return { kind, type, done: Math.max(0, planned - Number(m[3])), reason: MISS_WORDS[(m[4] ?? 'other').trim()] ?? ('other' as MissReason) };
        });
      const r = closeSiteDay(store, p.id, items, 'claude', why(i));
      return { project: p.name, closed: d(r.closed), done: r.items.reduce((a, x) => a + x.done, 0), notDone: r.items.filter((x) => x.done < x.planned).map((x) => ({ type: typeName(x.type), pieces: x.planned - x.done, reason: x.reason ? REASONS[x.reason] : null })), today: d(r.today) };
    },
  },

  'grafik-move': {
    change: false,
    usage: 'pourline grafik-move <project> --type სვეტი (--days 7 | --start YYYY-MM-DD | --clear) [--side factory|site] [--why "..."]',
    help: "Propose moving a type of a project later or earlier (a draft): at the factory, or on site with --side site. Says what it moves. Nothing changes until a person uses it.",
    run: ({ store }, i) => {
      const s = withDraft(state(store));
      const p = projectArg(s, i.args[0]);
      const type = typeArg(i.flags.type);
      const side = sideArg(i);
      let start: string | null = null;
      if (i.flags.clear !== 'true') {
        if (i.flags.start) start = dateArg(s, i.flags.start);
        else {
          const days = Number(i.flags.days);
          if (!Number.isInteger(days) || days === 0) throw new GrafikError(400, '--days N (მაგ. 7 ან -7), --start თარიღი ან --clear');
          const idx = elementsOf(p);
          const from = side === 'factory' ? grafikPlan(s).projects[p.id]?.byType[type]?.start : idx ? planElements(s, p, idx, grafikPlan(s)).site.find((x) => x.type === type)?.first : null;
          if (!from) throw new GrafikError(400, `${p.name}: ${typeName(type)} გეგმაში აღარ არის.`);
          start = addDays(from, days);
          if (start < s.today) start = s.today;
        }
      }
      return draftChange(store, `${p.name}, ${typeName(type)}${side === 'site' ? ' (ობიექტი)' : ''}: ${start ? `იწყება ${formatKa(start)}` : 'რაც შეიძლება მალე'}`, [{ type: 'grafik.move', data: { side, project: p.id, type, start } }], i);
    },
  },

  'grafik-first': {
    change: false,
    usage: 'pourline grafik-first <project> --type სვეტი [--why "..."]',
    help: 'Propose this project going first on a type, ahead of the customer dates (a draft).',
    run: ({ store }, i) => {
      const s = state(store);
      const p = projectArg(s, i.args[0]);
      const type = typeArg(i.flags.type);
      return draftChange(store, `${p.name} პირველი: ${typeName(type)}`, [{ type: 'grafik.first', data: { project: p.id, type } }], i);
    },
  },

  'grafik-next': {
    change: false,
    usage: 'pourline grafik-next <project> --mark C1 [--side factory|site] [--why "..."]',
    help: 'Propose casting this mark next within its project, or installing it next with --side site (a draft).',
    run: ({ store }, i) => {
      const s = state(store);
      const { p, idx } = modelArg(s, i.args[0]);
      const list = pickElements(s, p, idx, i);
      const marks = [...new Set(list.map((e) => e.mark))];
      if (sideArg(i) === 'site') return draftChange(store, `${p.name}: შემდეგი მონტაჟი ${marks.join(', ')}`, [{ type: 'grafik.siteNext', data: { project: p.id, ids: list.map((e) => e.id) } }], i);
      return draftChange(store, `${p.name}: შემდეგი ჩასხმა ${marks.join(', ')}`, [...new Set(list.map((e) => e.type))].map((type) => ({ type: 'grafik.next' as const, data: { project: p.id, type, marks: [...new Set(list.filter((e) => e.type === type).map((e) => e.mark))] } })), i);
    },
  },

  'grafik-draft': {
    change: false,
    usage: 'pourline grafik-draft',
    help: 'The open draft: who proposed it, what it changes, and what it moves.',
    run: ({ store }) => {
      const s = state(store);
      if (!s.draft) return { draft: null };
      return { draft: { by: s.draft.by, changes: s.draft.notes, why: s.draft.why ?? null }, moved: movedWordsOf(s, shifts(grafikPlan(s), grafikPlan(withDraft(s))).filter((x) => x.days)) };
    },
  },

  'grafik-draft-use': {
    change: true,
    usage: 'pourline grafik-draft-use [--why "..."]',
    help: 'Use the open draft: the plan changes. Only after the user says yes to it.',
    run: ({ store }, i) => {
      const s = state(store);
      const moved = movedWordsOf(s, shifts(grafikPlan(s), grafikPlan(withDraft(s))).filter((x) => x.days));
      decideDraft(store, true, 'claude', why(i));
      return { applied: true, moved };
    },
  },

  'grafik-draft-drop': {
    change: true,
    usage: 'pourline grafik-draft-drop [--why "..."]',
    help: 'Throw the open draft away: the plan stays as it was.',
    run: ({ store }, i) => {
      decideDraft(store, false, 'claude', why(i));
      return { discarded: true };
    },
  },

  'grafik-undo': {
    change: true,
    usage: 'pourline grafik-undo [--who claude] [--why "..."]',
    help: 'Undo the newest change still in force (of that person, with --who): as if it never happened; it stays on record.',
    run: ({ store }, i) => {
      const r = undoEvents(store, null, 'claude', i.flags.who);
      return { undone: r.undone };
    },
  },

  'grafik-show': {
    change: false,
    usage: 'pourline grafik-show [--side factory|site] [--tab today|all|project] [--project ნიკორა] [--mark C1 | --type სვეტი | --ids o1] [--date YYYY-MM-DD]',
    help: 'Open a screen for the user and highlight elements in the 3D, on a day.',
    run: ({ store }, i) => {
      const s = state(store);
      const p = i.flags.project ? projectArg(s, i.flags.project) : null;
      return { shown: { side: i.flags.side ?? 'factory', tab: i.flags.tab ?? 'today', project: p?.name ?? null, date: i.flags.date ?? null } };
    },
  },
} satisfies Record<string, Door>);

GRAFIK_DOORS['grafik-site'] = {
  change: false,
  usage: 'pourline grafik-site [project] [--trucks N] [--crane-hours H] [--yard-days D]',
  help: "The whole process for a Buildable project, as the 3D view shows it: when its first piece, half and all are up on site; how busy the crane and the trucks are; how long the crane waits for pieces; the yard at its fullest. With --trucks / --crane-hours / --yard-days: the same with that assumption changed (nothing is saved). Lists what is assumed.",
  run: ({ store }, i) => {
    const s = state(store);
    const id = i.args[0] ? projectArg(s, i.args[0]).id : s.projects.find((p) => p.ref)?.id;
    if (!id) throw new GrafikError(400, 'Buildable-ის პროექტი კალენდარში არ არის (მაგ. ნიკორა): 3D-ს ობიექტი სჭირდება.');
    const base = setupOf(s.setup);
    const changed: FlowSetup = {
      ...base,
      trucks: { ...base.trucks, ...(i.flags.trucks ? { count: Math.max(0, Math.round(Number(i.flags.trucks))) } : {}) },
      crane: { ...base.crane, ...(i.flags['crane-hours'] ? { hoursPerDay: Math.max(1, Math.min(24, Number(i.flags['crane-hours']))) } : {}) },
      ...(i.flags['yard-days'] ? { yardDays: Math.max(0, Math.round(Number(i.flags['yard-days']))) } : {}),
    };
    const r = siteRun(s, id, base);
    if (!r) throw new GrafikError(400, 'ეს პროექტი Buildable-დან არ არის: 3D ობიექტი არ აქვს.');
    const what = i.flags.trucks || i.flags['crane-hours'] || i.flags['yard-days'];
    const alt = what ? siteRun(s, id, changed) : null;
    return {
      project: r.p.name,
      calendarFinish: d(grafikPlan(s).projects[id]?.finish),
      site: siteSummary(r.flow, base),
      ...(alt ? { withTheChange: { trucks: changed.trucks.count, craneHours: changed.crane.hoursPerDay, yardDays: changed.yardDays, site: siteSummary(alt.flow, changed) } } : {}),
      assumed: {
        moldsNotInTheirLayout: Object.fromEntries(Object.entries(base.molds).map(([t, m]) => [typeName(t as TypeId), m])),
        trucks: base.trucks,
        crane: base.crane,
        yardDays: base.yardDays,
        laydown: base.laydown,
        note: 'Assumptions until the plant tells us (changed in the app: საწარმო). The molds in their layout file are real: 12 for columns, 1 for ფახვერკი (4 grooves), 4 for sockets.',
      },
      warnings: r.flow.warnings.slice(0, 6).map((w) => w.text),
    };
  },
};

export const GRAFIK_LABELS: Record<string, string> = {
  grafik: 'კალენდარს ვკითხულობ',
  'grafik-day': 'დღის სიას ვუყურებ',
  'grafik-whatif': 'კალენდარზე ვცდი',
  'grafik-add': 'პროექტს ვამატებ',
  'grafik-done': 'დღეს ვხურავ',
  'grafik-catchup': 'დაწევის გზებს ვეძებ',
  'grafik-extra': 'დამატებით სამუშაოს ვწერ',
  'grafik-due': 'ვადას ვწერ',
  'grafik-site': 'ობიექტს 3D-ში ვამოწმებ',
  'grafik-elements': 'ელემენტებს ვეძებ',
  'grafik-element': 'ელემენტს ვკითხულობ',
  'grafik-at': 'იმ დღეს ვუყურებ',
  'grafik-status': 'სტატუსს ვწერ',
  'grafik-defect': 'დეფექტს ვნიშნავ',
  'grafik-doc': 'ფაილს ვამატებ',
  'grafik-ship': 'გაგზავნას ვწერ',
  'grafik-site-day': 'ობიექტის სიას ვუყურებ',
  'grafik-site-done': 'ობიექტის დღეს ვხურავ',
  'grafik-move': 'მონახაზს ვამზადებ',
  'grafik-first': 'მონახაზს ვამზადებ',
  'grafik-next': 'მონახაზს ვამზადებ',
  'grafik-draft': 'მონახაზს ვკითხულობ',
  'grafik-draft-use': 'გეგმას ვიყენებ',
  'grafik-draft-drop': 'მონახაზს ვაუქმებ',
  'grafik-undo': 'ცვლილებას ვაბრუნებ',
  'grafik-show': 'ეკრანს ვხსნი',
};

/** What the user approves for a calendar door (in Georgian, as the calendar speaks). */
export function grafikApproval(store: CompanyStore, door: string, args: string[], flags: Record<string, string>): { title: string; detail?: string } | null {
  const s = store.grafik();
  const reason = flags.why;
  const what = (f: Record<string, string>) => [f.ids && `${f.ids.split(/[,\s]+/).length} ელემენტი`, f.mark, f.type, f.n && `${f.n} ცალი`].filter(Boolean).join(' · ');
  if (door === 'grafik-done') {
    const date = flags.date && /^\d{4}-\d{2}-\d{2}$/.test(flags.date) ? flags.date : s.today;
    return { title: `დღის დახურვა: ${formatKa(date, { weekday: true })}${flags.missed ? ` (არ გაკეთდა: ${flags.missed})` : ', ყველაფერი შესრულდა'}`, detail: reason };
  }
  if (door === 'grafik-site-done') return { title: `ობიექტის დღის დახურვა: ${args[0] ?? ''}${flags.missed ? ` (არ გაკეთდა: ${flags.missed})` : ', ყველაფერი შესრულდა'}`, detail: reason };
  if (door === 'grafik-status') return { title: `სტატუსი „${flags.status ?? ''}“: ${args[0] ?? ''} · ${what(flags)}${flags.date ? ` (${formatKa(flags.date, { weekday: true })}-ის შესწორება)` : ''}`, detail: reason };
  if (door === 'grafik-defect') return { title: `${flags.off === 'true' ? 'დეფექტის მოხსნა' : 'დეფექტურია'}: ${args[0] ?? ''} · ${what(flags)}`, detail: reason ?? flags.note };
  if (door === 'grafik-doc') return { title: `ფაილი „${flags.name ?? ''}“ → ${args[0] ?? ''} · ${what(flags)}`, detail: reason };
  if (door === 'grafik-ship') return { title: `გაგზავნა: ${args[0] ?? ''} · ${what(flags)}`, detail: reason };
  if (door === 'grafik-draft-use') return { title: `მონახაზის გამოყენება: ${s.draft?.notes.join('; ') ?? ''}`, detail: reason };
  if (door === 'grafik-draft-drop') return { title: `მონახაზის გაუქმება: ${s.draft?.notes.join('; ') ?? ''}`, detail: reason };
  if (door === 'grafik-undo') {
    const b = store.lastGrafikBatch(flags.who);
    return { title: `ბოლო ცვლილების დაბრუნება${b.length ? ` (${b.map((e) => e.type.replace('grafik.', '')).join(', ')}, ${b[0]!.who})` : ''}`, detail: reason };
  }
  return null;
}
