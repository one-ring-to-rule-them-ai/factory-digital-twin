/**
 * Claude's doors for the plant calendar (გეგმა-გრაფიკი): `pourline grafik ...`. Reading doors and
 * "what if" are free. A door that changes the plan only opens a draft: nothing changes until a
 * person uses it (on the screen, or by approving grafik-draft-use in the chat). A door that says
 * what happened (statuses, closing a day, documents) is asked for approval in the chat first.
 * Answers are in JSON with Georgian dates.
 */
import { TYPE_IDS, isGuessed, typeById, typeName, type RealPlant, type TypeId } from '@/data/realPlant';
import { addDays, dayOf, nextWorkday, shifts, weekday, whyFinish, type DailyPlan } from '@/plan/daily';
import { REASONS, grafikPlan, leftOf, totalOf, type GrafikProject, type GrafikState, type MissReason, type ProjectInput } from '@/grafik/model';
import { formatKa, formatN, WEEKDAYS } from '@/grafik/words';
import type { CompanyStore } from '../company/store';
import { GrafikError, buildableInput, ensureStarted, rowsArg, withBaselines } from './api';
import { closeFactoryDay, closeSiteDay, decideDraft, elementsOf, openDraft, setDefect, setElements, shipElements, siteTodos, undoEvents } from './actions';
import { STATUS, STATUS_NAMES, docsOn, isDefective, planElements, siteToday, statusAt, statusOn, type ElementIndex } from '@/grafik/elements';
import { withDraft, type NewGrafikEvent } from '@/grafik/model';
import { draftWords } from '@/grafik/draftWords';
import { catchUp } from '@/grafik/catchup';
import { buildFlows, setupOf, type Flow, type FlowSetup } from '@/grafik/flow';
import { buildSiteFrom } from '@/data/sites';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { BUILDABLE, buildableProjects } from './buildable';
import { siteSteps, siteZones } from '@/grafik/zones';
import { STEPS, STEP_WORDS, cleanSequence, sequenceOf, stepsIn, type Step } from '@/grafik/sequence';
import { drawingDiff } from './revision';
import { readSheets } from './sheet';
import { readJournal } from './journal';
import { journalInsight } from './insight';
import { startGrafik } from './api';
export { catchUp };
import { isoToday, nextColor, projectId } from '@/grafik/model';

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
  const p = s.projects.find((x) => x.id === q || x.ref === q || x.name.toLowerCase() === q) ?? s.projects.find((x) => x.name.toLowerCase().startsWith(q));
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
  const words = draftWords(store.grafik());
  return { draftOpened: note, nothingChangedYet: true, moved: movedWordsOf(store.grafik(), r.moved), whatMoves: words.changes, breaksDates: words.breaks, next: 'Tell the user each of whatMoves and breaksDates, then ask. A person confirms on screen, or says yes here and you run grafik-draft-use.' };
}

/** Which project's elements: a Buildable project in the calendar. */
function modelArg(s: GrafikState, a: string | undefined): { p: GrafikProject; idx: ElementIndex } {
  const p = a ? projectArg(s, a) : s.projects.find((x) => x.ref);
  if (!p) throw new GrafikError(400, '3D მოდელიანი პროექტი კალენდარში არ არის.');
  const idx = elementsOf(p, s);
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
        what: "The real plant's calendar, from the plant's own numbers.",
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
/** A site's flow, with every other site sharing the fleet (as the app shows it). */
function siteRun(s: GrafikState, id: string, setup: FlowSetup) {
  const p = s.projects.find((x) => x.id === id);
  if (!p || !p.ref || !BUILDABLE[p.ref]) return null;
  const sites = s.projects.filter((x) => x.ref && BUILDABLE[x.ref]).map((x) => ({ project: x.id, data: BUILDABLE[x.ref!]!, def: buildSiteFrom(x.ref!, BUILDABLE[x.ref!]!, { projectId: x.id }) }));
  const r = buildFlows(s, grafikPlan(s), setup, sites).get(p.id)!;
  return { p, site: r.site, flow: r.flow };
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
        const idx = elementsOf(p, s);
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
    usage: 'pourline grafik-site-done <project> [--missed "დასამონტაჟებელი/სვეტი:2:ქარი"] [--why "..."]',
    help: "Close the site's day: everything on its list was done (received, installed, fixed), except the --missed ones (what/type:pieces not done:reason).",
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
          return { kind, type, done: Math.max(0, planned - Number(m[3])), reason: (m[4] ?? 'სხვა').trim() };
        });
      const r = closeSiteDay(store, p.id, items, 'claude', why(i));
      return { project: p.name, closed: d(r.closed), done: r.items.reduce((a, x) => a + x.done, 0), notDone: r.items.filter((x) => x.done < x.planned).map((x) => ({ type: typeName(x.type), pieces: x.planned - x.done, reason: x.reason ?? null })), today: d(r.today) };
    },
  },

  'grafik-dates': {
    change: false,
    usage: 'pourline grafik-dates <project> --date YYYY-MM-DD (--mark P1 | --ids a,b | --type სვეტი) [--side factory|site] [--why "..."]',
    help: 'Propose a casting date (--side factory) or an assembly date (--side site) for elements, chosen by mark, ids or type (a draft). Nothing changes until a person uses it.',
    run: ({ store }, i) => {
      const s = withDraft(state(store));
      const { p, idx } = modelArg(s, i.args[0]);
      const side = sideArg(i);
      const date = dateArg(s, i.flags.date);
      const ids = i.flags.ids ? i.flags.ids.split(',').map((x) => x.trim()).filter(Boolean) : idx.list.filter((e) => (i.flags.mark ? e.mark === i.flags.mark : i.flags.type ? e.type === typeArg(i.flags.type) : false)).map((e) => e.id);
      if (!ids.length) throw new GrafikError(400, 'ელემენტი ვერ ვიპოვე: --mark, --ids ან --type');
      return draftChange(store, `${p.name}: ${ids.length} ელემენტი, ${side === 'site' ? 'მონტაჟი' : 'ჩამოსხმა'} ${formatKa(date)}`, [{ type: 'grafik.planDates', data: { project: p.id, side, groups: [{ date, ids }] } }], i);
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
          const idx = elementsOf(p, s);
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
      return draftChange(store, `${p.name}: შემდეგი ჩამოსხმა ${marks.join(', ')}`, [...new Set(list.map((e) => e.type))].map((type) => ({ type: 'grafik.next' as const, data: { project: p.id, type, marks: [...new Set(list.filter((e) => e.type === type).map((e) => e.mark))] } })), i);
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
    const base = setupOf(s.setup, s.plant.rates);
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

/** The plant with --pace "კოჭი:2,სვეტი:4" and --sundays work|off applied (nothing saved). */
function plantWith(s: GrafikState, i: DoorInput): RealPlant {
  const rates = { ...s.plant.rates };
  for (const part of (i.flags.pace ?? '').split(',').map((x) => x.trim()).filter(Boolean)) {
    const [t, n] = part.split(':');
    const v = Number(n);
    if (!Number.isFinite(v) || v < 0) throw new GrafikError(400, `ტემპი: --pace "კოჭი:2" (${part})`);
    rates[typeArg(t?.trim())] = Math.round(v * 10) / 10;
  }
  const sundays = i.flags.sundays;
  const offDays = sundays === 'work' ? s.plant.offDays.filter((x) => x !== 0) : sundays === 'off' ? [...new Set([...s.plant.offDays, 0])] : s.plant.offDays;
  return { rates, offDays };
}

GRAFIK_DOORS['grafik-try'] = {
  change: false,
  usage: 'pourline grafik-try [--pace "კოჭი:2,სვეტი:4"] [--sundays work|off] [--buildable nikora [--due YYYY-MM-DD]]',
  help: 'Try a way without changing anything: other paces (a second mold = double that pace), working Sundays; with or without a project that has not come in yet. Every project\'s finish and days late now and with the change. Changes nothing; to keep it: grafik-plant (same flags).',
  run: ({ store }, i) => {
    const s = state(store);
    const cand = i.flags.buildable || i.flags.name ? candidate(s, i) : null;
    const plant = plantWith(s, i);
    const now = grafikPlan(s, cand ? { with: [cand] } : {});
    const tried = grafikPlan(s, { ...(cand ? { with: [cand] } : {}), plant });
    const ids = [...s.projects.map((p) => p.id), ...(cand ? [cand.id] : [])];
    const name = (id: string) => s.projects.find((p) => p.id === id)?.name ?? cand?.name ?? id;
    return {
      change: { pace: i.flags.pace ?? null, sundays: i.flags.sundays ?? null },
      projects: ids.map((id) => ({
        name: name(id),
        customerDate: d(s.projects.find((p) => p.id === id)?.due ?? (cand?.id === id ? cand.due : null)),
        finishNow: d(now.projects[id]?.finish),
        lateNow: now.projects[id]?.late ?? null,
        finishWithChange: d(tried.projects[id]?.finish),
        lateWithChange: tried.projects[id]?.late ?? null,
        decidedByWithChange: decidedBy(cand && cand.id === id ? { ...s, plant, projects: [...s.projects, { ...cand, order: 999, baseline: null }] } : { ...s, plant }, tried, id),
      })),
    };
  },
};

GRAFIK_DOORS['grafik-plant'] = {
  change: false,
  usage: 'pourline grafik-plant [--pace "კოჭი:2"] [--sundays work|off] [--why "..."]',
  help: "Propose a change of the plant's paces or Sundays (e.g. after a second beam mold, or working Sundays): a draft.",
  run: ({ store }, i) => {
    const s = state(store);
    const plant = plantWith(s, i);
    const r = draftChange(store, `საწარმო: ${[i.flags.pace ? `ტემპი ${i.flags.pace}` : '', i.flags.sundays === 'work' ? 'კვირაობითაც ვმუშაობთ' : i.flags.sundays === 'off' ? 'კვირას ვისვენებთ' : ''].filter(Boolean).join(', ')}`, [{ type: 'grafik.plant', data: plant }], i);
    return { ...r, paces: Object.fromEntries(TYPE_IDS.filter((t) => typeById[t].inPlant).map((t) => [typeName(t), plant.rates[t] ?? 0])), sundaysOff: plant.offDays.includes(0) };
  },
};

GRAFIK_DOORS['grafik-zones'] = {
  change: false,
  usage: 'pourline grafik-zones [project]',
  help: "The site's plan by place and step, as its order of going up sets it (grafik-sequence): each work zone (named by grid axes) and each step in it (footings, columns, …), with its pieces and the days its first and last piece go up. Changes nothing.",
  run: ({ store }, i) => {
    const s = state(store);
    const id = i.args[0] ? projectArg(s, i.args[0]).id : s.projects.find((p) => p.ref)?.id;
    if (!id) throw new GrafikError(400, 'Buildable-ის პროექტი კალენდარში არ არის.');
    const r = siteRun(s, id, setupOf(s.setup, s.plant.rates));
    if (!r?.flow.site) throw new GrafikError(400, 'ამ პროექტს 3D ობიექტი არ აქვს.');
    const at = (k: number) => (k >= 0 ? d(r.flow.dates[k]) : null);
    return {
      project: r.p.name,
      order: sequenceWords(s, id, r.site.def),
      zones: siteZones(r.site.def, r.flow.site, sequenceOf(s, id)).map((z) => ({ axes: z.name, pieces: z.total, firstUp: at(z.first), allUp: at(z.last) })),
      steps: siteSteps(r.site.def, r.flow.site, sequenceOf(s, id)).map((z) => ({ axes: z.name, step: STEP_WORDS[z.step], pieces: z.total, firstUp: at(z.first), allUp: at(z.last) })),
    };
  },
};

GRAFIK_DOORS['grafik-review'] = {
  change: false,
  usage: 'pourline grafik-review [--days 14]',
  help: "The morning review, in facts: projects late; for each mold type the working days in the next N with nothing to cast (idle molds) and from when; the yard at its fullest and when; for each site the days its crane waits for pieces and when that starts. Changes nothing.",
  run: ({ store }, i) => {
    const s = state(store);
    const plan = grafikPlan(s);
    const span = Math.max(1, Math.min(60, Number(i.flags.days ?? 14) || 14));
    const days: string[] = [];
    for (let dd = s.today; days.length < span; dd = nextWorkday(s.plant, dd)) if (!dayOf(plan, s.plant, dd).off) days.push(dd);
    const idle = TYPE_IDS.filter((t) => typeById[t].inPlant && (s.plant.rates[t] ?? 0) > 0)
      .map((t) => {
        const empty = days.filter((dd) => !dayOf(plan, s.plant, dd).casts.some((c) => c.type === t));
        return { type: typeName(t), idleWorkdays: empty.length, firstIdle: d(empty[0]) };
      })
      .filter((x) => x.idleWorkdays > 0);
    const setup = setupOf(s.setup, s.plant.rates);
    const sites = s.projects
      .filter((p) => p.ref)
      .map((p) => {
        const r = siteRun(s, p.id, setup);
        if (!r?.flow.site) return null;
        const f = r.flow;
        const all = f.site!.plant.filter(Boolean).length;
        const waits = f.totals.flatMap((t, k) => (t.installed > 0 && t.installed < all && t.waiting === 0 && !f.site!.lifts[k]!.length && weekday(f.dates[k]!) !== 0 ? [k] : []));
        // Its own pieces in the yard (the other projects' wait for their own site's trucks).
        const own = (k: number) => f.yard[k]?.[p.id] ?? 0;
        const most = f.dates.reduce((m, _, k) => (own(k) > own(m) ? k : m), 0);
        return { project: p.name, craneWaitsDays: waits.length, craneFirstWaits: d(f.dates[waits[0] ?? -1]), yardMost: own(most), yardMostOn: d(f.dates[most]) };
      })
      .filter(Boolean);
    return {
      today: d(s.today),
      late: plan.order.flatMap((id) => {
        const o = plan.projects[id]!;
        return o.late ? [{ project: s.projects.find((p) => p.id === id)?.name ?? id, finish: d(o.finish), daysLate: o.late, decidedBy: decidedBy(s, plan, id) }] : [];
      }),
      idleMoldsNextWorkdays: { workdays: span, types: idle },
      sites,
      assumed: 'Yard size, trucks and the crane are assumptions (see grafik-site).',
    };
  },
};

GRAFIK_DOORS['grafik-reports'] = {
  change: false,
  usage: 'pourline grafik-reports',
  help: "What the managers wrote on their daily forms: each site's reports, and the yard by project and type (ready to ship, acts done, gone out, where).",
  run: ({ store }) => {
    const s = state(store);
    const name = (id: string) => s.projects.find((p) => p.id === id)?.name ?? id;
    return {
      sites: s.siteDays.map((x) => ({ ...x, project: name(x.project), date: d(x.date) })),
      yard: Object.entries(s.yard).map(([k, y]) => {
        const [id, type] = k.split('|') as [string, string];
        return { project: name(id), type, ...y };
      }),
    };
  },
};

GRAFIK_DOORS['grafik-drawing'] = {
  change: false,
  usage: 'pourline grafik-drawing <project> --other <buildable id>',
  help: "A drawing change: the project's version in the calendar against another version from Buildable (grafik-buildable lists them), mark by mark for the plant's pieces: added, removed, changed (number or size), renamed; and of the removed and changed marks, how many the plant has cast already. Changes nothing; grafik-revise takes the other version.",
  run: ({ store }, i) => {
    const s = state(store);
    const p = projectArg(s, i.args[0]);
    const now = p.ref ? BUILDABLE[p.ref] : undefined;
    const other = i.flags.other ? BUILDABLE[i.flags.other] : undefined;
    if (!now) throw new GrafikError(400, `${p.name} Buildable-დან არ არის.`);
    if (!other) throw new GrafikError(400, `--other: ${Object.keys(BUILDABLE).join(', ')}`);
    const diff = drawingDiff(now, other);
    const cast = castByMark(p);
    const castOf = (t: TypeId, mark: string) => cast.get(`${t}|${mark}`) ?? 0;
    const m = (x: { type: TypeId; mark: string; n: number; size: string }) => ({ type: typeName(x.type), mark: x.mark, pieces: x.n, size: x.size });
    return {
      project: p.name,
      from: `${now.name} rev ${now.source.revision}`,
      to: `${other.name} rev ${other.source.revision}`,
      plantPieces: { now: diff.piecesBefore, other: diff.piecesAfter },
      changed: diff.changed.map((c) => ({ type: typeName(c.type), mark: c.mark, pieces: `${c.from.n} → ${c.to.n}`, size: c.from.size === c.to.size ? c.to.size : `${c.from.size} → ${c.to.size}`, castAlready: castOf(c.type, c.mark) })),
      removed: diff.removed.map((x) => ({ ...m(x), castAlready: castOf(x.type, x.mark) })),
      added: diff.added.map(m),
      renamed: diff.renamed.map((r) => ({ type: typeName(r.type), from: r.from, to: r.to, pieces: r.n })),
    };
  },
};

/** What the plant has cast of each mark of a project (type|mark → pieces). */
function castByMark(p: GrafikState['projects'][number]) {
  const m = new Map<string, number>();
  for (const l of p.lines) if (l.total - l.left > 0) m.set(`${l.type}|${l.mark}`, (m.get(`${l.type}|${l.mark}`) ?? 0) + l.total - l.left);
  return m;
}

GRAFIK_DOORS['grafik-revise'] = {
  change: false,
  usage: 'pourline grafik-revise <project> --to <buildable id> [--why "..."]',
  help: "Take another version of a project's drawing into the calendar: its marks replace the old ones; what was cast of a mark that stays counts as cast. A draft until a person uses it.",
  run: ({ store }, i) => {
    const s = state(store);
    const p = projectArg(s, i.args[0]);
    if (!i.flags.to || !BUILDABLE[i.flags.to]) throw new GrafikError(400, `--to: ${Object.keys(BUILDABLE).join(', ')}`);
    const fresh = buildableInput(s, i.flags.to, p.due, p.id);
    const cast = castByMark(p);
    const lines = fresh.lines.map((l) => {
      const k = `${l.type}|${l.mark}`;
      const made = Math.min(l.total, cast.get(k) ?? 0);
      cast.set(k, (cast.get(k) ?? 0) - made);
      return { ...l, left: l.total - made };
    });
    const before = grafikPlan(s);
    const draft = draftChange(store, `${p.name}: ახალი ნახაზი ${i.flags.to}`, [{ type: 'grafik.project', data: { ...p, ref: i.flags.to, lines } }], i);
    const after = grafikPlan(withDraft(store.grafik()));
    return { ...draft, project: p.name, now: i.flags.to, left: lines.reduce((a, l) => a + l.left, 0), finishBefore: d(before.projects[p.id]?.finish), finishNow: d(after.projects[p.id]?.finish) };
  },
};

GRAFIK_DOORS['grafik-journal'] = {
  change: false,
  usage: 'pourline grafik-journal [--file files/ჩასხმები.xlsx]',
  help: "What the plant's own casting journal says about the plant (changes nothing): for each type the pieces a working day over the whole journal against the plant's own number (ofPlan %), the pieces on a day it was cast, the days it was cast, the most in a day; working days with nothing cast; pieces by month; each project made / left. Exact counts from the file.",
  run: async ({ store }, i) => {
    const s = state(store);
    const file = i.flags.file ?? 'files/ჩასხმები.xlsx';
    const [sheet] = await readSheets(readFileSync(resolve(process.cwd(), file)));
    if (!sheet) throw new GrafikError(400, 'ფაილში ფურცელი არ არის.');
    const j = readJournal(sheet, { file, today: s.today });
    const x = journalInsight(j, s.plant);
    if (!x) throw new GrafikError(400, 'ჟურნალში ჩასხმა ვერ ვიპოვე.');
    return {
      file,
      from: d(x.from),
      to: d(x.to),
      workdays: x.workdays,
      workdaysNothingCast: x.idleWorkdays,
      sundaysCast: x.sundaysCast,
      pieces: x.pieces,
      byType: x.types.map((t) => ({ type: t.name, plantSaysPerDay: t.planPerDay, guessedPace: isGuessed(t.type, t.planPerDay), realPerWorkday: t.perWorkday, ofPlanPercent: t.ofPlan, perDayWhenCast: t.perCastDay, daysCast: t.daysCast, mostInADay: t.mostInADay, pieces: t.pieces })),
      byMonth: x.months,
      projects: x.projects,
      unreadRows: j.info.problems.length,
      note: 'Working day = not a Sunday. A type not cast on a day may have had nothing to cast (no order): the journal does not say why.',
    };
  },
};

GRAFIK_DOORS['grafik-buildable'] = {
  change: false,
  usage: 'pourline grafik-buildable',
  help: 'The projects that can come in from Buildable (read-only exports): id, name, pieces, pieces the plant makes by type, concrete m³, and whether it is already in the calendar.',
  run: ({ store }) => {
    const s = state(store);
    return buildableProjects().map((p) => ({ id: p.id, name: p.name, buildableName: p.fullName, pieces: p.pieces, plantPieces: p.plantPieces, m3: p.m3, byType: p.byType.map((t) => ({ type: typeName(t.type), n: t.n })), inCalendar: s.projects.some((x) => x.ref === p.id) }));
  },
};

GRAFIK_DOORS['grafik-start'] = {
  change: true,
  usage: 'pourline grafik-start [--date YYYY-MM-DD]',
  help: "Start the calendar again from zero on a date (default today): every project and closed day goes; the plant's numbers stay. Asks approval.",
  run: ({ store }, i) => {
    const date = i.flags.date && /^\d{4}-\d{2}-\d{2}$/.test(i.flags.date) ? i.flags.date : isoToday();
    const s = startGrafik(store, 'zero', date, 'claude');
    return { started: d(s.today), projects: s.projects.length };
  },
};

export const GRAFIK_LABELS: Record<string, string> = {
  'grafik-try': 'ვარიანტს ვცდი',
  'grafik-drawing': 'ნახაზებს ვადარებ',
  'grafik-revise': 'ახალ ნახაზს ვიღებ',
  'grafik-review': 'დილის მიმოხილვას ვამზადებ',
  'grafik-zones': 'ობიექტს ზონებად ვუყურებ',
  'grafik-plant': 'ქარხნის ციფრებს ვცვლი',
  'grafik-journal': 'ჟურნალს ვკითხულობ',
  'grafik-buildable': 'Buildable-ს ვუყურებ',
  'grafik-start': 'თავიდან ვიწყებ',
  grafik: 'კალენდარს ვკითხულობ',
  'grafik-day': 'დღის სიას ვუყურებ',
  'grafik-whatif': 'კალენდარზე ვცდი',
  'grafik-add': 'პროექტს ვამატებ',
  'grafik-done': 'დღეს ვხურავ',
  'grafik-catchup': 'დაწევის გზებს ვეძებ',
  'grafik-extra': 'დამატებით სამუშაოს ვწერ',
  'grafik-due': 'ვადას ვწერ',
  'grafik-site': 'ობიექტს 3D-ში ვამოწმებ',
  'grafik-sequence': 'აწყობის რიგს ვწერ',
  'grafik-priority': 'ჩამოსხმის რიგს ვწერ',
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
  const what = (f: Record<string, string>) => {
    const q = args[0]?.toLowerCase();
    const p = s.projects.find((x) => x.name.toLowerCase() === q || x.id === q || x.ref === q);
    const idx = elementsOf(p, s);
    const ids = f.ids?.split(/[,\s]+/).filter(Boolean) ?? [];
    const named = ids.flatMap((id) => {
      const e = idx?.byId.get(id);
      return e ? [`${typeName(e.type)} ${e.mark}`] : [];
    });
    const list = [...new Set(named)];
    return [list.length ? `${list.slice(0, 4).join(', ')}${list.length > 4 ? '…' : ''}${ids.length > 1 ? ` (${ids.length} ცალი)` : ''}` : ids.length ? `${ids.length} ელემენტი` : '', f.type && !ids.length ? f.type : '', f.mark && !ids.length ? f.mark : '', f.n ? `${f.n} ცალი` : ''].filter(Boolean).join(' · ');
  };
  // "KMC/გრძივი:12:დენი" as people say it.
  const missedWords = (m: string) => m.split(/;+/).map((x) => /^(.+?)\s*\/\s*(.+?)\s*:\s*(\d+)\s*(?::\s*(.+))?$/.exec(x.trim())).flatMap((x) => (x ? [`${x[1]}, ${x[2]} ${x[3]} ცალი${x[4] ? ` (${x[4]})` : ''}`] : [])).join('; ') || m;
  if (door === 'grafik-done') {
    const date = flags.date && /^\d{4}-\d{2}-\d{2}$/.test(flags.date) ? flags.date : s.today;
    return { title: `დღის დახურვა: ${formatKa(date, { weekday: true })}${flags.missed ? ` (არ შესრულდა: ${missedWords(flags.missed)})` : ', ყველაფერი შესრულდა'}`, detail: reason };
  }
  if (door === 'grafik-extra') return { title: flags.remove ? `ჩვეულებრივი ტემპი: ${flags.date ? formatKa(flags.date, { weekday: true }) : ''} · ${flags.type ?? ''}` : `დამატებითი სამუშაო: ${flags.date ? formatKa(flags.date, { weekday: true }) : ''} · ${flags.type ?? ''} ${flags.n ?? ''}`, detail: reason };
  if (door === 'grafik-revise') return { title: `ახალი ნახაზი: ${args[0] ?? ''} → ${flags.to ?? ''}`, detail: reason };
  if (door === 'grafik-start') return { title: `თავიდან დაწყება${flags.date ? `: ${formatKa(flags.date, { weekday: true, year: true })}` : ''} (პროექტები წაიშლება)`, detail: reason };
  if (door === 'grafik-sequence')
    return {
      title: `აწყობის რიგი: ${args[0] ?? ''}${flags.by ? (flags.by === 'step' ? ', ეტაპ-ეტაპ' : ', ზონა-ზონა') : ''}${flags.zones ? `, ${flags.zones} ზონა` : ''}${flags.from === 'end' ? ', ბოლოდან' : ''}${flags.steps ? ` · ${flags.steps.split(',').join(' → ')}` : ''}`,
      detail: reason,
    };
  if (door === 'grafik-priority') return { title: `ჩამოსხმის რიგი: ${!args[0] || args[0] === 'none' ? 'ვადის მიხედვით' : args[0].split(',').join(' → ')}`, detail: reason };
  if (door === 'grafik-due') return { title: `ვადა: ${args[0] ?? ''} → ${args[1] === 'none' ? 'ვადის გარეშე' : args[1] ? formatKa(args[1], { year: true }) : ''}`, detail: reason };
  if (door === 'grafik-site-done') return { title: `ობიექტის დღის დახურვა: ${args[0] ?? ''}${flags.missed ? ` (არ შესრულდა: ${missedWords(flags.missed)})` : ', ყველაფერი შესრულდა'}`, detail: reason };
  if (door === 'grafik-status') return { title: `სტატუსი „${flags.status ?? ''}“: ${args[0] ?? ''} · ${what(flags)}${flags.date ? ` (${formatKa(flags.date, { weekday: true })}-ის შესწორება)` : ''}`, detail: reason };
  if (door === 'grafik-defect') return { title: `${flags.off === 'true' ? 'დეფექტის მოხსნა' : 'დეფექტურად მონიშვნა'}: ${args[0] ?? ''}, ${what(flags)}`, detail: reason ?? flags.note };
  if (door === 'grafik-doc') return { title: `ფაილის დამატება: ${(flags.file && store.file(flags.file)?.name) ?? flags.name ?? ''} → ${args[0] ?? ''}, ${what(flags)}`, detail: reason };
  if (door === 'grafik-ship') return { title: `გაგზავნა: ${args[0] ?? ''} · ${what(flags)}`, detail: reason };
  if (door === 'grafik-draft-use') return { title: `ცვლილების დადასტურება: ${s.draft?.notes.join('; ') ?? ''}`, detail: reason };
  if (door === 'grafik-draft-drop') return { title: `ცვლილების გაუქმება: ${s.draft?.notes.join('; ') ?? ''}`, detail: reason };
  if (door === 'grafik-undo') {
    const b = store.lastGrafikBatch(flags.who);
    const WORDS: Record<string, string> = { 'grafik.defect': 'დეფექტის ნიშანი', 'grafik.elements': 'სტატუსი', 'grafik.doc': 'დოკუმენტი', 'grafik.day': 'დღის დახურვა', 'grafik.siteDay': 'ობიექტის დღის დახურვა', 'grafik.draftUsed': 'დადასტურებული ცვლილება', 'grafik.yardDay': 'ეზოს ჩანაწერი' };
    const said = [...new Set(b.map((e) => WORDS[e.type]).filter(Boolean))];
    return { title: `ბოლო ცვლილების გაუქმება${said.length ? `: ${said.join(', ')}` : ''}`, detail: reason };
  }
  return null;
}

/** A site's order of going up, in words. */
function sequenceWords(s: GrafikState, id: string, def: Parameters<typeof stepsIn>[0]) {
  const q = sequenceOf(s, id);
  return { by: q.by === 'zone' ? 'ზონა-ზონა' : 'ეტაპ-ეტაპ', zones: q.zones, fromEnd: q.reverse, steps: stepsIn(def, q).map((x) => STEP_WORDS[x]) };
}

const stepArg = (a: string): Step => {
  const x = a.trim();
  const st = STEPS.find((k) => k === x || STEP_WORDS[k] === x);
  if (!st) throw new GrafikError(400, `ასეთი ეტაპი არ ვიცით: ${x} (${STEPS.map((k) => STEP_WORDS[k]).join(', ')})`);
  return st;
};

GRAFIK_DOORS['grafik-sequence'] = {
  change: false,
  usage: 'pourline grafik-sequence <project> [--by zone|step] [--zones N] [--from start|end] [--steps "საძირკველი,სვეტი,კოჭი,..."] [--why "..."]',
  help: "Set the order a site goes up in: zone by zone (each zone whole before the next) or step by step (each step across the building), how many zones along it and from which end, and the steps in order. The plant then casts in that order. A new project's first thing to set. Asks approval.",
  run: ({ store }, i) => {
    const s = state(store);
    const p = projectArg(s, i.args[0]);
    const was = sequenceOf(s, p.id);
    const seq = cleanSequence({
      by: i.flags.by ?? was.by,
      zones: i.flags.zones ?? was.zones,
      reverse: i.flags.from ? i.flags.from === 'end' : was.reverse,
      steps: i.flags.steps ? i.flags.steps.split(/[,→>]+/).filter((x) => x.trim()).map(stepArg) : was.steps,
    });
    if (!seq) throw new GrafikError(400, '--by zone|step, --zones 1-50');
    const before = grafikPlan(s);
    const draft = draftChange(store, `${p.name}: აწყობის რიგი`, [{ type: 'grafik.sequence', data: { project: p.id, seq } }], i);
    const after = withDraft(store.grafik());
    const r = p.ref && BUILDABLE[p.ref] ? siteRun(after, p.id, setupOf(after.setup, after.plant.rates)) : null;
    const at = (k: number) => (r && k >= 0 ? d(r.flow.dates[k]) : null);
    return {
      ...draft,
      project: p.name,
      order: r ? sequenceWords(after, p.id, r.site.def) : seq,
      moved: shifts(before, grafikPlan(after)).filter((x) => x.days).map((x) => ({ name: s.projects.find((q) => q.id === x.id)?.name ?? x.id, before: d(x.before), after: d(x.after), days: x.days })),
      zones: r?.flow.site ? siteZones(r.site.def, r.flow.site, seq).map((z) => ({ axes: z.name, pieces: z.total, firstUp: at(z.first), allUp: at(z.last) })) : [],
    };
  },
};

GRAFIK_DOORS['grafik-priority'] = {
  change: false,
  usage: 'pourline grafik-priority "<project>,<project>,..." | none [--why "..."]',
  help: "Set which project the plant casts first, by hand (first first; the rest after them by customer's date). none: by customer's date again. Every project's finish before and after. Asks approval.",
  run: ({ store }, i) => {
    const s = state(store);
    const order = !i.args[0] || i.args[0] === 'none' ? [] : i.args[0].split(',').filter((x) => x.trim()).map((x) => projectArg(s, x).id);
    const before = grafikPlan(s);
    const draft = draftChange(store, `ჩამოსხმის რიგი: ${order.length ? order.map((x) => s.projects.find((q) => q.id === x)?.name ?? x).join(' → ') : 'ვადის მიხედვით'}`, [{ type: 'grafik.priority', data: { order } }], i);
    const after = grafikPlan(withDraft(store.grafik()));
    return {
      ...draft,
      order: after.order.map((id) => s.projects.find((q) => q.id === id)?.name ?? id),
      moved: shifts(before, after).filter((x) => x.days).map((x) => ({ name: s.projects.find((q) => q.id === x.id)?.name ?? x.id, before: d(x.before), after: d(x.after), days: x.days })),
    };
  },
};
