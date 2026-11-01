/**
 * Claude's doors for the plant calendar: `pourline grafik ...`. Reading doors and
 * "what if" are free; the doors that change the calendar (grafik-add, grafik-done, grafik-extra,
 * grafik-due) are asked for approval in the chat first. Answers are in JSON with dates like "Fri, 30 Oct 2026".
 */
import { TYPE_IDS, isGuessed, typeById, typeFromWord, typeName, type RealPlant, type TypeId } from '@/data/realPlant';
import { dayOf, nextWorkday, shifts, weekday, whyFinish, type DailyPlan } from '@/plan/daily';
import { REASONS, grafikPlan, leftOf, totalOf, type DayItem, type GrafikState, type MissReason, type ProjectInput } from '@/grafik/model';
import { formatDate, formatN, nameKey, WEEKDAYS } from '@/grafik/words';
import type { CompanyStore } from '../company/store';
import { GrafikError, addGrafik, buildableInput, ensureStarted, rowsArg } from './api';
import { catchUp } from '@/grafik/catchup';
import { buildFlows, setupOf, type Flow, type FlowSetup } from '@/grafik/flow';
import { buildSiteFrom } from '@/data/sites';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { BUILDABLE, buildableProjects } from './buildable';
import { siteSteps, siteZones } from '@/grafik/zones';
import { STEPS, STEP_WORDS, cleanSequence, sequenceOf, stepFromWord, stepsIn, type Step } from '@/grafik/sequence';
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

const d = (iso: string | null | undefined) => (iso ? formatDate(iso, { weekday: true, year: true }) : null);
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
  throw new GrafikError(400, `Date not understood: ${a} (YYYY-MM-DD, today or tomorrow)`);
}

/** A project by id or name (or the start of its name); ფონიჭალა finds Ponichala and the other way round. */
function projectArg(s: GrafikState, a: string | undefined) {
  const q = (a ?? '').trim().toLowerCase();
  const k = nameKey(q);
  const p =
    s.projects.find((x) => x.id === q || x.ref === q || x.name.toLowerCase() === q) ??
    s.projects.find((x) => nameKey(x.name) === k) ??
    s.projects.find((x) => x.name.toLowerCase().startsWith(q) || nameKey(x.name).startsWith(k));
  if (!q || !p) throw new GrafikError(400, `No such project: ${a ?? ''} (${s.projects.map((x) => x.name).join(', ') || 'no projects yet'})`);
  return p;
}

function typeArg(a: string | undefined): TypeId {
  const t = typeFromWord(a);
  if (!t) throw new GrafikError(400, `Unknown type: ${a ?? ''} (${TYPE_IDS.map((id) => typeById[id].name).join(', ')})`);
  return t;
}

function decidedBy(s: GrafikState, plan: DailyPlan, id: string) {
  const w = whyFinish(plan, s.plant, id);
  if (!w) return null;
  const after = w.after.map((x) => s.projects.find((p) => p.id === x)?.name ?? x);
  return `${typeName(w.type)}: ${formatN(w.n)} pieces, ${w.perDay} a day${w.waitsUntil ? `; the mold is held by ${after.join(', ')} until ${formatDate(w.waitsUntil)}` : ''}`;
}

/** The candidate project of grafik-whatif / grafik-add. */
function candidate(s: GrafikState, i: DoorInput): ProjectInput {
  const due = i.flags.due && /^\d{4}-\d{2}-\d{2}$/.test(i.flags.due) ? i.flags.due : null;
  if (i.flags.buildable) return buildableInput(s, i.flags.buildable, due);
  const name = (i.flags.name ?? i.args[0] ?? '').trim();
  if (!name) throw new GrafikError(400, 'Name: --name "project"');
  const lines = rowsArg(i.flags.rows ?? '');
  if (!lines.length) throw new GrafikError(400, 'Quantities: --rows "Column:24,Truss:29"');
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

/** Reasons for --missed: the ids and English words (any case), and the old Georgian words. */
const MISS_WORDS: Record<string, MissReason> = { drawing: 'drawing', power: 'power', material: 'material', other: 'other', ნახაზი: 'drawing', დენი: 'power', მასალა: 'material', სხვა: 'other' };

export const GRAFIK_DOORS: Record<string, Door> = {
  grafik: {
    change: false,
    usage: 'pourline grafik',
    help: 'The real plant calendar: today, the paces, each project (left, customer date, planned finish, late, the first plan, what decides its date), extra work.',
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
      if (date < s.today) return { date: d(date), closed: false, note: 'This day was not closed and the plan starts today.' };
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
    usage: 'pourline grafik-whatif (--buildable nikora | --name "KMC" --rows "Column 60x60:24,Truss:29,Purlin:288") [--due YYYY-MM-DD]',
    help: '"What if we take it": the new project\'s finish and how every other project moves. Changes nothing.',
    run: ({ store }, i) => {
      const s = state(store);
      return { ...whatIf(s, candidate(s, i)), next: 'Tell the user; add it with grafik-add (same arguments) only when they say yes.' };
    },
  },

  'grafik-add': {
    change: true,
    usage: 'pourline grafik-add (--buildable nikora | --name "KMC" --rows "Column:24,Truss:29") [--due YYYY-MM-DD] [--why "..."]',
    help: 'Take the project: it comes into the calendar (its first plan is kept).',
    run: ({ store }, i) => {
      const s = state(store);
      const p = candidate(s, i);
      if (s.projects.some((x) => x.id === p.id)) throw new GrafikError(409, `${p.name} is already in the plan`);
      const effect = whatIf(s, p);
      addGrafik(store, [{ type: 'grafik.project', data: p, ...(why(i) ? { why: why(i) } : {}) }], 'claude');
      return { added: p.name, ...effect };
    },
  },

  'grafik-done': {
    change: true,
    usage: 'pourline grafik-done [--date today] [--missed "KMC/Purlin:12:Power;Nikora/Truss:1:Drawing"] [--why "..."]',
    help: "Close the day: everything planned was cast except the --missed ones (project/type:pieces not cast:reason Drawing|Power|Material|Other). The plan starts again from the next working day.",
    run: ({ store }, i) => {
      const s = state(store);
      const date = dateArg(s, i.flags.date);
      if (date !== s.today) throw new GrafikError(400, `The day to close is ${d(s.today)}; another day cannot be closed yet.`);
      const before = grafikPlan(s);
      const day = dayOf(before, s.plant, date);
      const missed = (i.flags.missed ?? '')
        .split(/;+/)
        .map((x) => x.trim())
        .filter(Boolean)
        .map((x) => {
          const m = /^(.+?)\s*\/\s*(.+?)\s*:\s*(\d+)\s*(?::\s*(.+))?$/.exec(x);
          if (!m) throw new GrafikError(400, `Not understood: "${x}" (like this: KMC/Purlin:12:Power)`);
          return { project: projectArg(s, m[1]).id, type: typeArg(m[2]), n: Number(m[3]), reason: MISS_WORDS[(m[4] ?? 'other').trim().toLowerCase()] ?? 'other' };
        });
      const items: DayItem[] = day.casts.map((c) => {
        const miss = missed.find((x) => x.project === c.project && x.type === c.type);
        const notDone = Math.min(c.n, miss?.n ?? 0);
        return { project: c.project, type: c.type, marks: c.marks.map((m) => m.mark), planned: c.n, done: c.n - notDone, ...(notDone ? { reason: miss!.reason } : {}) };
      });
      addGrafik(store, [{ type: 'grafik.day', data: { date, items }, ...(why(i) ? { why: why(i) } : {}) }], 'claude');
      const after = grafikPlan(store.grafik());
      return {
        closed: d(date),
        cast: items.reduce((a, x) => a + x.done, 0),
        notCast: items.filter((x) => x.done < x.planned).map((x) => ({ project: s.projects.find((p) => p.id === x.project)?.name, type: typeName(x.type), pieces: x.planned - x.done, reason: x.reason ? REASONS[x.reason] : null })),
        moved: shifts(before, after)
          .filter((x) => x.days)
          .map((x) => ({ name: s.projects.find((p) => p.id === x.id)?.name ?? x.id, before: d(x.before), after: d(x.after), days: x.days })),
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
      return { options: catchUp(s).map((o) => ({ ...o, date: d(o.date), type: typeName(o.type), effect: o.effect.map((e) => ({ ...e, before: d(e.before), after: d(e.after) })) })), next: 'Offer the best one; set it with grafik-extra only when the user says yes.' };
    },
  },

  'grafik-extra': {
    change: true,
    usage: 'pourline grafik-extra --date YYYY-MM-DD --type Purlin (--n 24 | --remove) [--why "..."]',
    help: 'Extra work: a different number of pieces of one type on one day (overtime, a Sunday; 0 = none that day). --remove goes back to the usual pace.',
    run: ({ store }, i) => {
      const s = state(store);
      const date = dateArg(s, i.flags.date);
      const type = typeArg(i.flags.type);
      const remove = i.flags.remove === 'true';
      const n = Number(i.flags.n);
      if (!remove && (!Number.isInteger(n) || n < 0 || n > 1000)) throw new GrafikError(400, '--n: 0 to 1000 (or --remove)');
      const before = grafikPlan(s);
      addGrafik(store, [remove ? { type: 'grafik.extraRemoved', data: { date, type } } : { type: 'grafik.extra', data: { date, type, n, ...(why(i) ? { why: why(i) } : {}) } }], 'claude');
      const after = grafikPlan(store.grafik());
      return { set: { date: d(date), type: typeName(type), pieces: remove ? (s.plant.rates[type] ?? 0) : n }, moved: shifts(before, after).filter((x) => x.days).map((x) => ({ name: s.projects.find((p) => p.id === x.id)?.name ?? x.id, before: d(x.before), after: d(x.after), days: x.days })) };
    },
  },

  'grafik-due': {
    change: true,
    usage: 'pourline grafik-due <project> <YYYY-MM-DD|none> [--why "..."]',
    help: "Set a project's customer's date (the calendar puts the nearest date first).",
    run: ({ store }, i) => {
      const s = state(store);
      const p = projectArg(s, i.args[0]);
      const due = i.args[1] === 'none' ? null : i.args[1] && /^\d{4}-\d{2}-\d{2}$/.test(i.args[1]) ? i.args[1] : undefined;
      if (due === undefined) throw new GrafikError(400, 'Date: YYYY-MM-DD or none');
      const before = grafikPlan(s);
      addGrafik(store, [{ type: 'grafik.due', data: { id: p.id, due }, ...(why(i) ? { why: why(i) } : {}) }], 'claude');
      const after = grafikPlan(store.grafik());
      return { project: p.name, customerDate: d(due), moved: shifts(before, after).filter((x) => x.days).map((x) => ({ name: s.projects.find((q) => q.id === x.id)?.name ?? x.id, before: d(x.before), after: d(x.after), days: x.days })) };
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

GRAFIK_DOORS['grafik-site'] = {
  change: false,
  usage: 'pourline grafik-site [project] [--trucks N] [--crane-hours H] [--yard-days D]',
  help: "The whole process for a Buildable project, as the 3D view shows it: when its first piece, half and all are up on site; how busy the crane and the trucks are; how long the crane waits for pieces; the yard at its fullest. With --trucks / --crane-hours / --yard-days: the same with that assumption changed (nothing is saved). Lists what is assumed.",
  run: ({ store }, i) => {
    const s = state(store);
    const id = i.args[0] ? projectArg(s, i.args[0]).id : s.projects.find((p) => p.ref)?.id;
    if (!id) throw new GrafikError(400, 'No Buildable project in the calendar (e.g. Nikora): the 3D needs a site.');
    const base = setupOf(s.setup, s.plant.rates);
    const changed: FlowSetup = {
      ...base,
      trucks: { ...base.trucks, ...(i.flags.trucks ? { count: Math.max(0, Math.round(Number(i.flags.trucks))) } : {}) },
      crane: { ...base.crane, ...(i.flags['crane-hours'] ? { hoursPerDay: Math.max(1, Math.min(24, Number(i.flags['crane-hours']))) } : {}) },
      ...(i.flags['yard-days'] ? { yardDays: Math.max(0, Math.round(Number(i.flags['yard-days']))) } : {}),
    };
    const r = siteRun(s, id, base);
    if (!r) throw new GrafikError(400, 'This project is not from Buildable: it has no 3D site.');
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
        note: 'Assumptions until the plant tells us (changed in the app: Plant). The molds in their layout file are real: 12 for columns, 1 for Fachwerk (4 grooves), 4 for sockets.',
      },
      warnings: r.flow.warnings.slice(0, 6).map((w) => w.text),
    };
  },
};

/** The plant with --pace "Beam:2,Column:4" and --sundays work|off applied (nothing saved). */
function plantWith(s: GrafikState, i: DoorInput): RealPlant {
  const rates = { ...s.plant.rates };
  for (const part of (i.flags.pace ?? '').split(',').map((x) => x.trim()).filter(Boolean)) {
    const [t, n] = part.split(':');
    const v = Number(n);
    if (!Number.isFinite(v) || v < 0) throw new GrafikError(400, `Pace: --pace "Beam:2" (${part})`);
    rates[typeArg(t?.trim())] = Math.round(v * 10) / 10;
  }
  const sundays = i.flags.sundays;
  const offDays = sundays === 'work' ? s.plant.offDays.filter((x) => x !== 0) : sundays === 'off' ? [...new Set([...s.plant.offDays, 0])] : s.plant.offDays;
  return { rates, offDays };
}

GRAFIK_DOORS['grafik-try'] = {
  change: false,
  usage: 'pourline grafik-try [--pace "Beam:2,Column:4"] [--sundays work|off] [--buildable nikora [--due YYYY-MM-DD]]',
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
  change: true,
  usage: 'pourline grafik-plant [--pace "Beam:2"] [--sundays work|off] [--why "..."]',
  help: "Keep a change of the plant's paces or Sundays (e.g. after a second beam mold, or working Sundays). Asks approval.",
  run: ({ store }, i) => {
    const s = state(store);
    const plant = plantWith(s, i);
    addGrafik(store, [{ type: 'grafik.plant', data: plant, why: why(i) }], 'claude');
    return { paces: Object.fromEntries(TYPE_IDS.filter((t) => typeById[t].inPlant).map((t) => [typeName(t), plant.rates[t] ?? 0])), sundaysOff: plant.offDays.includes(0) };
  },
};

GRAFIK_DOORS['grafik-zones'] = {
  change: false,
  usage: 'pourline grafik-zones [project]',
  help: "The site's plan by place and step, as its order of going up sets it (grafik-sequence): each work zone (named by grid axes) and each step in it (footings, columns, …), with its pieces and the days its first and last piece go up. Changes nothing.",
  run: ({ store }, i) => {
    const s = state(store);
    const id = i.args[0] ? projectArg(s, i.args[0]).id : s.projects.find((p) => p.ref)?.id;
    if (!id) throw new GrafikError(400, 'No Buildable project in the calendar.');
    const r = siteRun(s, id, setupOf(s.setup, s.plant.rates));
    if (!r?.flow.site) throw new GrafikError(400, 'This project has no 3D site.');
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

GRAFIK_DOORS['grafik-site-done'] = {
  change: true,
  usage: 'pourline grafik-site-done <project> --up N [--missed M] [--reason "Wind"] [--date YYYY-MM-DD] [--why "..."]',
  help: "The site's evening: how many pieces went up today, and how many planned ones did not (and why). The 3D shows those up, the held ones red; the site's plan goes on from there. Asks approval.",
  run: ({ store }, i) => {
    const s = state(store);
    const p = projectArg(s, i.args[0]);
    if (!p.ref) throw new GrafikError(400, `${p.name} has no site (Buildable).`);
    const num = (v: string | undefined) => Math.max(0, Math.round(Number(v ?? 0) || 0));
    const date = i.flags.date && /^\d{4}-\d{2}-\d{2}$/.test(i.flags.date) ? i.flags.date : s.today;
    addGrafik(store, [{ type: 'grafik.siteDay', data: { project: p.id, date, up: num(i.flags.up), missed: num(i.flags.missed), ...(i.flags.reason ? { reason: i.flags.reason.slice(0, 200) } : {}) }, why: why(i) }], 'claude');
    const g = store.grafik().sites[p.id]!;
    return { project: p.name, date: d(date), upSoFar: g.up, heldUp: g.delayed, reason: g.reason ?? null };
  },
};

/** What the plant has cast of each mark of a project (type|mark → pieces). */
function castByMark(p: GrafikState['projects'][number]) {
  const m = new Map<string, number>();
  for (const l of p.lines) if (l.total - l.left > 0) m.set(`${l.type}|${l.mark}`, (m.get(`${l.type}|${l.mark}`) ?? 0) + l.total - l.left);
  return m;
}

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
    if (!now) throw new GrafikError(400, `${p.name} is not from Buildable.`);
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

GRAFIK_DOORS['grafik-revise'] = {
  change: true,
  usage: 'pourline grafik-revise <project> --to <buildable id> [--why "..."]',
  help: "Take another version of a project's drawing into the calendar: its marks replace the old ones; what was cast of a mark that stays counts as cast. Asks approval.",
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
    addGrafik(store, [{ type: 'grafik.project', data: { ...p, ref: i.flags.to, lines }, why: why(i) }], 'claude');
    const after = grafikPlan(store.grafik());
    return { project: p.name, now: i.flags.to, left: lines.reduce((a, l) => a + l.left, 0), finishBefore: d(before.projects[p.id]?.finish), finishNow: d(after.projects[p.id]?.finish) };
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
    if (!sheet) throw new GrafikError(400, 'The file has no sheet.');
    const j = readJournal(sheet, { file, today: s.today });
    const x = journalInsight(j, s.plant);
    if (!x) throw new GrafikError(400, 'No casts found in the journal.');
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
  'grafik-try': 'Trying an option',
  'grafik-drawing': 'Comparing drawings',
  'grafik-revise': 'Taking the new drawing',
  'grafik-site-done': 'Writing the site day',
  'grafik-review': 'Preparing the morning review',
  'grafik-zones': 'Looking at the site by zones',
  'grafik-plant': 'Changing the plant numbers',
  'grafik-journal': 'Reading the journal',
  'grafik-buildable': 'Looking at Buildable',
  'grafik-start': 'Starting over',
  grafik: 'Reading the calendar',
  'grafik-day': 'Looking at the day list',
  'grafik-whatif': 'Trying it on the calendar',
  'grafik-add': 'Adding the project',
  'grafik-done': 'Closing the day',
  'grafik-catchup': 'Looking for ways to catch up',
  'grafik-extra': 'Writing extra work',
  'grafik-due': 'Writing the due date',
  'grafik-site': 'Checking the site in 3D',
  'grafik-sequence': 'Writing the erection order',
  'grafik-priority': 'Writing the casting order',
};

/** What the user approves for a calendar door. */
export function grafikApproval(store: CompanyStore, door: string, args: string[], flags: Record<string, string>): { title: string; detail?: string } | null {
  const s = store.grafik();
  const reason = flags.why;
  if (door === 'grafik-add') {
    const name = flags.buildable ? buildableInput(s, flags.buildable, null).name : flags.name ?? args[0] ?? '';
    return { title: `Take project: ${name}${flags.due ? `, due ${formatDate(flags.due, { year: true })}` : ''}`, detail: reason };
  }
  if (door === 'grafik-done') {
    const date = flags.date && /^\d{4}-\d{2}-\d{2}$/.test(flags.date) ? flags.date : s.today;
    return { title: `Close the day: ${formatDate(date, { weekday: true })}${flags.missed ? ` (not done: ${flags.missed})` : ', all done'}`, detail: reason };
  }
  if (door === 'grafik-extra') return { title: flags.remove ? `Usual pace: ${flags.date ? formatDate(flags.date, { weekday: true }) : ''} · ${flags.type ?? ''}` : `Extra work: ${flags.date ? formatDate(flags.date, { weekday: true }) : ''} · ${flags.type ?? ''} ${flags.n ?? ''}`, detail: reason };
  if (door === 'grafik-plant') return { title: `Plant: ${[flags.pace ? `pace ${flags.pace}` : '', flags.sundays === 'work' ? 'working Sundays' : flags.sundays === 'off' ? 'Sunday off' : ''].filter(Boolean).join(', ')}`, detail: reason };
  if (door === 'grafik-site-done') return { title: `Site ${args[0] ?? ''}: ${flags.up ?? 0} up today${Number(flags.missed) > 0 ? `, ${flags.missed} not${flags.reason ? ` (${flags.reason})` : ''}` : ''}`, detail: reason };
  if (door === 'grafik-revise') return { title: `New drawing: ${args[0] ?? ''} → ${flags.to ?? ''}`, detail: reason };
  if (door === 'grafik-start') return { title: `Start over${flags.date ? `: ${formatDate(flags.date, { weekday: true, year: true })}` : ''} (the projects go)`, detail: reason };
  if (door === 'grafik-sequence')
    return {
      title: `Erection order: ${args[0] ?? ''}${flags.by ? (flags.by === 'step' ? ', step by step' : ', zone by zone') : ''}${flags.zones ? `, ${flags.zones} zones` : ''}${flags.from === 'end' ? ', from the end' : ''}${flags.steps ? ` · ${flags.steps.split(',').join(' → ')}` : ''}`,
      detail: reason,
    };
  if (door === 'grafik-priority') return { title: `Casting order: ${!args[0] || args[0] === 'none' ? 'by due date' : args[0].split(',').join(' → ')}`, detail: reason };
  if (door === 'grafik-due') return { title: `Due: ${args[0] ?? ''} → ${args[1] === 'none' ? 'no due date' : args[1] ? formatDate(args[1], { year: true }) : ''}`, detail: reason };
  return null;
}

/** A site's order of going up, in words. */
function sequenceWords(s: GrafikState, id: string, def: Parameters<typeof stepsIn>[0]) {
  const q = sequenceOf(s, id);
  return { by: q.by === 'zone' ? 'zone by zone' : 'step by step', zones: q.zones, fromEnd: q.reverse, steps: stepsIn(def, q).map((x) => STEP_WORDS[x]) };
}

const stepArg = (a: string): Step => {
  const x = a.trim();
  const st = stepFromWord(x);
  if (!st) throw new GrafikError(400, `Unknown step: ${x} (${STEPS.map((k) => STEP_WORDS[k]).join(', ')})`);
  return st;
};

GRAFIK_DOORS['grafik-sequence'] = {
  change: true,
  usage: 'pourline grafik-sequence <project> [--by zone|step] [--zones N] [--from start|end] [--steps "Footing,Column,Beam,..."] [--why "..."]',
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
    addGrafik(store, [{ type: 'grafik.sequence', data: { project: p.id, seq }, ...(why(i) ? { why: why(i) } : {}) }], 'claude');
    const after = store.grafik();
    const r = p.ref && BUILDABLE[p.ref] ? siteRun(after, p.id, setupOf(after.setup, after.plant.rates)) : null;
    const at = (k: number) => (r && k >= 0 ? d(r.flow.dates[k]) : null);
    return {
      project: p.name,
      order: r ? sequenceWords(after, p.id, r.site.def) : seq,
      moved: shifts(before, grafikPlan(after)).filter((x) => x.days).map((x) => ({ name: s.projects.find((q) => q.id === x.id)?.name ?? x.id, before: d(x.before), after: d(x.after), days: x.days })),
      zones: r?.flow.site ? siteZones(r.site.def, r.flow.site, seq).map((z) => ({ axes: z.name, pieces: z.total, firstUp: at(z.first), allUp: at(z.last) })) : [],
    };
  },
};

GRAFIK_DOORS['grafik-priority'] = {
  change: true,
  usage: 'pourline grafik-priority "<project>,<project>,..." | none [--why "..."]',
  help: "Set which project the plant casts first, by hand (first first; the rest after them by customer's date). none: by customer's date again. Every project's finish before and after. Asks approval.",
  run: ({ store }, i) => {
    const s = state(store);
    const order = !i.args[0] || i.args[0] === 'none' ? [] : i.args[0].split(',').filter((x) => x.trim()).map((x) => projectArg(s, x).id);
    const before = grafikPlan(s);
    addGrafik(store, [{ type: 'grafik.priority', data: { order }, ...(why(i) ? { why: why(i) } : {}) }], 'claude');
    const after = grafikPlan(store.grafik());
    return {
      order: after.order.map((id) => s.projects.find((q) => q.id === id)?.name ?? id),
      moved: shifts(before, after).filter((x) => x.days).map((x) => ({ name: s.projects.find((q) => q.id === x.id)?.name ?? x.id, before: d(x.before), after: d(x.after), days: x.days })),
    };
  },
};
