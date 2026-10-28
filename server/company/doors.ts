/**
 * The doors: the commands Claude Code uses to read and change the company (`pourline <door> ...`,
 * bin/pourline, which posts to /api/company/doors/<door>). Claude may read anything; it changes
 * the company only through doors that change (`change: true`), each one asked for approval in the
 * chat first, and every change is an event with who (claude) and why.
 *
 * Doors answer in JSON, with dates as "Tue 1 Dec" and day numbers (Day 1 = the company's start).
 */
import type { MoldKind } from '@/types/factory';
import { MOLD_KINDS } from '@/types/factory';
import { makeMolds } from '@/data/samplePlant';
import { dateOfDay, dayOfDate, formatDate, worldDay } from '@/company/model';
import { castsOf, liftsOf, tripsOf } from '@/company/schedule';
import { worldFactory } from '@/company/world';
import type { StoredPlan } from '@/company/plans';
import { PLAN_KIND_LABEL } from '@/plan/planLook';
import { sitePieceLabel } from '@/data/sites';
import { formatClock } from '@/lib/time';
import { CompanyError, availableProjects, type CompanyWorld } from './companyWorld';
import type { CompanyStore } from './store';
import { planSummary } from './api';
import { GRAFIK_DOORS } from '../grafik/doors';

export interface DoorInput {
  args: string[];
  flags: Record<string, string>;
}

interface Door {
  /** Changes the company: asked for approval in the chat first. */
  change: boolean;
  usage: string;
  help: string;
  run(c: { store: CompanyStore; world: CompanyWorld }, i: DoorInput): Promise<unknown> | unknown;
}

const factory = worldFactory;
const siteName = (id: string) => factory.sites?.find((s) => s.id === id)?.name ?? id;

/** "CM-02" for "columnMold-2", and back. */
export function moldCode(id: string): string {
  const dash = id.lastIndexOf('-');
  const kind = id.slice(0, dash) as MoldKind;
  const n = Number(id.slice(dash + 1));
  return MOLD_KINDS.includes(kind) && n > 0 ? makeMolds(kind, n)[n - 1]!.name.split(' ')[0]! : id;
}
export function moldId(code: string, ids: string[]): string | null {
  const c = code.trim().toUpperCase();
  return ids.find((id) => id.toUpperCase() === c || moldCode(id).toUpperCase() === c || moldCode(id).replace('-0', '-').toUpperCase() === c) ?? null;
}

function dates(store: CompanyStore) {
  const start = store.state().started?.startDate ?? new Date().toISOString().slice(0, 10);
  const date = (day: number) => formatDate(dateOfDay(start, day));
  const at = (t: number | null | undefined) => (t == null ? null : `${date(worldDay(t))} ${formatClock(t)}`);
  return { start, date, at, day: (t: number | null | undefined) => (t == null ? null : worldDay(t)) };
}

function currentPlan(store: CompanyStore): StoredPlan {
  const ref = store.state().plan;
  const p = ref ? store.plan(ref.id) : null;
  if (!p) throw new CompanyError('No plan yet: no project has come in');
  return p;
}

/** A day number from "12", "day 12", "today", "tomorrow" or "2026-11-03". */
function dayArg(store: CompanyStore, s: string | undefined): number {
  const today = worldDay(store.state().now);
  if (!s || s === 'today') return today;
  if (s === 'tomorrow') return today + 1;
  if (s === 'yesterday') return today - 1;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return dayOfDate(dates(store).start, s);
  const n = Number(s.replace(/^day\s*/i, ''));
  if (Number.isFinite(n) && n >= 1) return Math.round(n);
  throw new CompanyError(`Not a day: ${s} (use a day number, a date YYYY-MM-DD, today or tomorrow)`);
}

const why = (i: DoorInput) => i.flags.why?.slice(0, 500) || undefined;

export const DOORS: Record<string, Door> = {
  help: {
    change: false,
    usage: 'pourline help',
    help: 'This list.',
    run: () => Object.entries(DOORS).map(([name, d]) => ({ door: name, usage: d.usage, what: d.help, needsApproval: d.change })),
  },

  state: {
    change: false,
    usage: 'pourline state',
    help: "Today, every project (customer's date, planned finish, pieces cast and installed), the plan in use, drafts waiting, broken molds.",
    run: ({ store }) => {
      const s = store.state();
      const { date, day } = dates(store);
      const plan = s.plan ? store.plan(s.plan.id) : null;
      return {
        mode: 'test: the simulator plays the real world (no real reports yet); the factory is a sample',
        startedOn: s.started ? formatDate(s.started.startDate, { year: true }) : null,
        today: { day: worldDay(s.now), date: date(worldDay(s.now)) },
        projects: s.projects.map((p) => {
          const def = factory.sites?.find((x) => x.id === p.id);
          const out = plan?.outcome.sites.find((x) => x.id === p.id);
          const old = plan?.old.sites.find((x) => x.id === p.id);
          const finishDay = day(out?.finishAt);
          const due = p.customerDate ? dayOfDate(dates(store).start, p.customerDate) : null;
          return {
            id: p.id,
            name: p.name,
            cameInOn: date(worldDay(p.addedAt)),
            customerDate: p.customerDate ? formatDate(p.customerDate) : null,
            plannedFinish: finishDay ? date(finishDay) : null,
            daysLate: due !== null && finishDay !== null ? Math.max(0, finishDay - due) : null,
            oldWayFinish: old?.finishAt != null ? date(worldDay(old.finishAt)) : null,
            piecesFromThePlant: def?.pieces.filter((x) => x.source === 'factory').length,
            cast: p.cast,
            installed: p.installed,
            allPieces: def?.pieces.length,
            finished: p.finishedAt !== null,
          };
        }),
        planInUse: plan ? { ...planSummary(plan), madeOn: date(worldDay(plan.madeAt)) } : null,
        drafts: s.drafts.map((d) => ({ planId: d.planId, label: d.label, why: d.why, projects: d.projects.map((p) => ({ ...p, before: p.before ? date(p.before) : null, after: p.after ? date(p.after) : null })) })),
        brokenMolds: s.broken.map((m) => moldCode(m)),
      };
    },
  },

  projects: {
    change: false,
    usage: 'pourline projects',
    help: 'The projects that can come in from Buildable (only the two real ones), with sample customer dates.',
    run: ({ store }) => availableProjects(store.state()),
  },

  plan: {
    change: false,
    usage: 'pourline plan [planId]',
    help: 'A plan (the one in use by default, or a draft): each project vs the old way, how busy each kind of mold is, truck trips, crane waiting, stock.',
    run: ({ store }, i) => {
      const p = i.args[0] ? store.plan(i.args[0]) : currentPlan(store);
      if (!p) throw new CompanyError(`No plan ${i.args[0]}`);
      const { date, day } = dates(store);
      const trips = tripsOf(p.outcome, factory);
      const oldTrips = tripsOf(p.old, factory);
      return {
        id: p.id,
        label: p.label,
        madeOn: date(worldDay(p.madeAt)),
        madeBy: p.who,
        plansTried: p.tried,
        everyProjectDone: p.outcome.doneAt ? date(worldDay(p.outcome.doneAt)) : null,
        oldWayDone: p.old.doneAt ? date(worldDay(p.old.doneAt)) : null,
        projects: p.outcome.sites.map((s) => {
          const o = p.old.sites.find((x) => x.id === s.id);
          return {
            name: s.name,
            finish: s.finishAt ? date(day(s.finishAt)!) : null,
            oldWayFinish: o?.finishAt ? date(day(o.finishAt)!) : null,
            craneWaitingHours: Math.round(s.waitedHours),
            oldWayCraneWaitingHours: o ? Math.round(o.waitedHours) : null,
          };
        }),
        moldsBusy: Object.entries(p.outcome.moldUse).map(([k, v]) => ({
          kind: PLAN_KIND_LABEL[k as MoldKind] ?? k,
          count: p.outcome.moldCount[k as MoldKind],
          busyPercent: Math.round((v ?? 0) * 100),
          oldWayBusyPercent: Math.round((p.old.moldUse[k as MoldKind] ?? 0) * 100),
        })),
        trucks: {
          trips: trips.length,
          tonnesPerTrip: trips.length ? Math.round((trips.reduce((a, t) => a + t.tonnes, 0) / trips.length) * 10) / 10 : 0,
          oldWayTrips: oldTrips.length,
        },
        piecesWaitDays: { plan: Math.round(p.outcome.stockDays * 10) / 10, oldWay: Math.round(p.old.stockDays * 10) / 10 },
        note: 'Plant numbers (molds, curing, shifts, trucks) are sample data.',
      };
    },
  },

  day: {
    change: false,
    usage: 'pourline day [N | YYYY-MM-DD | today | tomorrow]',
    help: "One day of the plan in use: what the plant casts (piece, mold, time), each truck's trips, what each site installs. Past days: what happened.",
    run: ({ store }, i) => {
      const p = currentPlan(store);
      const d = dayArg(store, i.args[0]);
      const { date } = dates(store);
      const inDay = (t: number) => worldDay(t) === d;
      const casts = castsOf(p.outcome, factory).filter((c) => inDay(c.from));
      const trips = tripsOf(p.outcome, factory).filter((t) => inDay(t.leave));
      const lifts = liftsOf(p.outcome, factory).filter((l) => inDay(l.at));
      const max = 40;
      return {
        day: d,
        date: date(d),
        is: d < worldDay(store.state().now) ? 'past: what happened' : d === worldDay(store.state().now) ? 'today' : 'planned',
        plant: { cast: casts.length, list: casts.slice(0, max).map((c) => `${formatClock(c.from)} ${c.mark} (${c.kind}, ${siteName(c.site)}) in ${moldCode(c.mold)}`) },
        trucks: { trips: trips.length, list: trips.slice(0, max).map((t) => `${formatClock(t.leave)} ${t.truck}: ${t.pieces.length} pieces (${t.tonnes.toFixed(1)} t) to ${siteName(t.site)}`) },
        sites: p.outcome.sites.map((s) => {
          const l = lifts.filter((x) => x.site === s.id);
          return { name: s.name, installed: l.length, list: l.slice(0, max).map((x) => `${formatClock(x.at)} ${x.mark} (${x.kind})`) };
        }),
      };
    },
  },

  find: {
    change: false,
    usage: 'pourline find <mark> [--site maxima|movie-studio] [--type column]',
    help: 'Pieces by mark or type, with when each is (or was) cast, in which mold, delivered by which truck, and installed.',
    run: ({ store }, i) => {
      const p = currentPlan(store);
      const { at } = dates(store);
      const mark = i.args[0]?.toLowerCase();
      const type = i.flags.type?.toLowerCase();
      const now = store.state().now;
      const out: object[] = [];
      let matching = 0;
      for (const s of p.outcome.sites) {
        if (i.flags.site && s.id !== i.flags.site && !s.name.toLowerCase().includes(i.flags.site.toLowerCase())) continue;
        const def = factory.sites?.find((x) => x.id === s.id);
        def?.pieces.forEach((pc, k) => {
          if (mark && pc.mark.toLowerCase() !== mark) return;
          if (type && !sitePieceLabel[pc.kind].toLowerCase().includes(type)) return;
          matching++;
          if (out.length >= 30) return;
          const inst = s.installedAt[k];
          out.push({
            site: s.name,
            mark: pc.mark,
            type: sitePieceLabel[pc.kind],
            from: pc.source === 'factory' ? 'the plant' : pc.source === 'supplier' ? 'the steel supplier' : 'cast on site',
            weightT: Math.round(pc.weightT * 10) / 10,
            mold: s.mold[k] ? moldCode(s.mold[k]!) : null,
            cast: at(s.castAt[k]),
            delivered: at(s.deliveredAt[k]),
            truck: s.truck?.[k] ?? null,
            installed: at(inst),
            status: inst != null && inst <= now ? 'installed' : s.castAt[k] != null && s.castAt[k]! <= now ? 'made, not installed yet' : 'planned',
          });
        });
      }
      return { matching, shown: out.length, pieces: out };
    },
  },

  molds: {
    change: false,
    usage: 'pourline molds',
    help: 'Every mold: code, kind, in service or broken, pieces it cast so far.',
    run: ({ store, world }) => {
      const w = world.world();
      const s = store.state();
      const cast = new Map<string, number>();
      for (const site of w.openSites()) site.mold.forEach((m) => m && cast.set(m, (cast.get(m) ?? 0) + 1));
      return w.sim.molds
        .filter((m) => PLAN_KIND_LABEL[m.def.kind])
        .map((m) => ({ code: moldCode(m.def.id), kind: PLAN_KIND_LABEL[m.def.kind], status: s.broken.includes(m.def.id) ? 'broken (out of service)' : 'in service', piecesCast: cast.get(m.def.id) ?? 0 }));
    },
  },

  events: {
    change: false,
    usage: 'pourline events [--days 1]',
    help: 'What happened lately (default: since yesterday): decisions with who and why, and what the plant and sites did, per day.',
    run: ({ store }, i) => {
      const days = Math.max(1, Math.min(30, Number(i.flags.days ?? 1) || 1));
      const { date } = dates(store);
      const f = feed(store, worldDay(store.state().now), days);
      return {
        decisions: f.filter((x) => x.kind === 'decision').map((x) => ({ on: date(x.day), what: x.text, who: x.who, why: x.why ?? null })),
        whatHappened: f.filter((x) => x.kind === 'fact').map((x) => `${date(x.day)} · ${x.text}`),
      };
    },
  },

  'add-project': {
    change: false,
    usage: 'pourline add-project <maxima|movie-studio> [--date YYYY-MM-DD] [--why "..."]',
    help: '"What if we take it": a draft plan from today with the project in (not real until applied). Shows each project\'s date before and after.',
    run: async ({ world }, i) => {
      const id = i.args[0] ?? '';
      const date = i.flags.date && /^\d{4}-\d{2}-\d{2}$/.test(i.flags.date) ? i.flags.date : null;
      const sample = availableProjects(world.store.state()).find((p) => p.id === id);
      if (!sample) throw new CompanyError(`Unknown project ${id}: use maxima or movie-studio`);
      const { draft } = await world.makeDraft('project', { who: 'claude', why: why(i), project: { id, customerDate: date ?? sample.customerDate } });
      return { draft: draftOut(world.store, draft), next: 'Show it to the user; apply it only when they say yes (pourline apply <planId>).' };
    },
  },

  replan: {
    change: false,
    usage: 'pourline replan [--first maxima|movie-studio] [--why "..."]',
    help: 'Plan again from today (a draft): the calculator tries its plans from where the factory is now. --first: finish that project as soon as it can, even if others move later.',
    run: async ({ world }, i) => {
      const { draft } = await world.makeDraft('replan', { who: 'claude', why: why(i), ...(i.flags.first ? { first: i.flags.first } : {}) });
      return { draft: draftOut(world.store, draft) };
    },
  },

  'break-mold': {
    change: false,
    usage: 'pourline break-mold <mold code, e.g. CM-02> [--why "..."]',
    help: 'A mold broke: a draft plan from today with that mold out of service. Not real until applied.',
    run: async ({ world }, i) => {
      const id = moldId(i.args[0] ?? '', world.world().sim.molds.map((m) => m.def.id));
      if (!id) throw new CompanyError(`Unknown mold ${i.args[0]}: see pourline molds`);
      const { draft } = await world.makeDraft('mold', { who: 'claude', why: why(i), mold: id });
      return { draft: draftOut(world.store, draft), next: 'Show it to the user; apply it only when they say yes.' };
    },
  },

  'fix-mold': {
    change: false,
    usage: 'pourline fix-mold <mold code> [--why "..."]',
    help: 'A broken mold is repaired: a draft plan from today with it back in service. Not real until applied.',
    run: async ({ world }, i) => {
      const id = moldId(i.args[0] ?? '', world.world().sim.molds.map((m) => m.def.id));
      if (!id) throw new CompanyError(`Unknown mold ${i.args[0]}: see pourline molds`);
      const { draft } = await world.makeDraft('mold', { who: 'claude', why: why(i), mold: id, fixed: true });
      return { draft: draftOut(world.store, draft), next: 'Show it to the user; apply it only when they say yes.' };
    },
  },

  apply: {
    change: true,
    usage: 'pourline apply <planId> [--why "..."]',
    help: 'Put a draft plan in use from today (with what it comes with: the project it takes, the broken mold).',
    run: async ({ world }, i) => {
      const id = i.args[0] ?? '';
      const label = world.store.state().drafts.find((d) => d.planId === id)?.label ?? world.store.plan(id)?.label;
      await world.applyPlan(id, 'claude', why(i));
      return { applied: label ?? id, planInUse: world.store.state().plan };
    },
  },

  discard: {
    change: true,
    usage: 'pourline discard <planId> [--why "..."]',
    help: 'Drop a draft (Not now).',
    run: async ({ world }, i) => {
      await world.discardDraft(i.args[0] ?? '', 'claude', why(i));
      return { discarded: i.args[0] };
    },
  },

  simulate: {
    change: true,
    usage: 'pourline simulate <days> [--why "..."]',
    help: 'Test mode: the simulator runs the factory and the sites on by whole days (the plan in use is followed). Writes what happened.',
    run: async ({ world, store }, i) => {
      const n = Number(i.args[0] ?? 1);
      if (!Number.isFinite(n) || n < 1 || n > 60) throw new CompanyError('Days must be 1 to 60');
      const before = store.state().projects.map((p) => ({ ...p }));
      await world.advance(n, 'claude', why(i));
      const s = store.state();
      const { date } = dates(store);
      return {
        today: date(worldDay(s.now)),
        progress: s.projects.map((p) => {
          const b = before.find((x) => x.id === p.id);
          return { name: p.name, castNow: p.cast - (b?.cast ?? 0), installedNow: p.installed - (b?.installed ?? 0), installedSoFar: p.installed, finished: p.finishedAt !== null };
        }),
      };
    },
  },

  show: {
    change: false,
    usage: 'pourline show <plan|people|map|factory|maxima|movie-studio|draft|grafik|grafik-today|grafik-3d|grafik-projects|grafik-plant> [--mark C1] [--plan planId]',
    help: 'Bring a screen up in the app for the user (the factory plan, people & cost, the map, the plant or a site in 3D, a piece, a draft; the real plant calendar: grafik, its day list, the whole process in 3D, projects, plant).',
    run: (_c, i) => ({ shown: i.args[0] ?? 'map' }),
  },
  ...GRAFIK_DOORS,
};

export interface FeedItem {
  /** Newest first: day, then the order it happened. */
  day: number;
  t: number;
  kind: 'decision' | 'fact';
  /** Plain words: "Movie Studio came in", "Maxima: 14 pieces installed". */
  text: string;
  who?: string;
  why?: string;
  project?: string;
}

const PIECE_WORD: Record<string, string> = { 'piece.cast': 'cast', 'piece.made': 'made', 'piece.delivered': 'delivered', 'piece.installed': 'installed' };

/** What happened on the `days` days up to `toDay` (inclusive), in plain words, newest first. */
export function feed(store: CompanyStore, toDay: number, days = 1): FeedItem[] {
  const from = toDay - days + 1;
  const out: FeedItem[] = [];
  const facts = new Map<string, FeedItem & { n: number }>();
  const moldName = (id: string) => moldCode(id);
  for (const e of store.events()) {
    const day = worldDay(e.t);
    if (day < from || day > toDay) continue;
    const base = { day, t: e.t, who: e.who, ...(e.why ? { why: e.why } : {}) };
    const d = e.data as Record<string, unknown>;
    if (e.type in PIECE_WORD) {
      const site = String(d.site);
      const k = `${day}|${site}|${e.type}`;
      const f = facts.get(k) ?? { ...base, kind: 'fact' as const, text: '', project: site, n: 0 };
      f.n++;
      f.t = Math.max(f.t, e.t);
      f.text = `${siteName(site)}: ${f.n} ${f.n === 1 ? 'piece' : 'pieces'} ${PIECE_WORD[e.type]}`;
      facts.set(k, f);
    } else if (e.type === 'project.added') out.push({ ...base, kind: 'decision', text: `${String(d.name)} came in`, project: String(d.project) });
    else if (e.type === 'project.finished') out.push({ ...base, kind: 'fact', text: `${siteName(String(d.project))}: every piece installed`, project: String(d.project) });
    else if (e.type === 'plan.applied') out.push({ ...base, kind: 'decision', text: `Plan in use: ${String(d.label)}` });
    else if (e.type === 'draft.made') out.push({ ...base, kind: 'decision', text: `Draft made: ${String(d.label)}` });
    else if (e.type === 'draft.discarded') out.push({ ...base, kind: 'decision', text: 'A draft was dropped' });
    else if (e.type === 'mold.broken') out.push({ ...base, kind: 'decision', text: `${moldName(String(d.mold))} broke: out of service` });
    else if (e.type === 'mold.fixed') out.push({ ...base, kind: 'decision', text: `${moldName(String(d.mold))} back in service` });
  }
  return [...out, ...[...facts.values()].map(({ n: _n, ...f }) => f)].sort((a, b) => b.t - a.t);
}

function draftOut(store: CompanyStore, d: { planId: string; label: string; why: string; reason?: { text: string }; projects: { name: string; before: number | null; after: number | null; customerDate: string | null }[] }) {
  const { date, start } = dates(store);
  return {
    planId: d.planId,
    label: d.label,
    projects: d.projects.map((p) => ({
      name: p.name,
      now: p.before ? date(p.before) : null,
      withThisDraft: p.after ? date(p.after) : null,
      customerDate: p.customerDate ? formatDate(p.customerDate) : null,
      daysLate: p.customerDate && p.after ? Math.max(0, p.after - dayOfDate(start, p.customerDate)) : null,
    })),
    calculatorSays: d.why,
  };
}

/** Run a door. */
export async function runDoor(c: { store: CompanyStore; world: CompanyWorld }, name: string, input: DoorInput) {
  const door = DOORS[name];
  if (!door) throw new CompanyError(`No door "${name}": see pourline help`);
  return door.run(c, input);
}

/**
 * True if the shell would run only this one command: no pipes, chains, redirects or substitutions
 * outside quotes, no substitutions inside double quotes (single quotes are literal).
 */
export function plainCommand(s: string): boolean {
  let q: '"' | "'" | null = null;
  for (let k = 0; k < s.length; k++) {
    const c = s[k]!;
    if (q === "'") {
      if (c === "'") q = null;
    } else if (q === '"') {
      if (c === '"') q = null;
      else if (c === '`' || c === '$' || c === '\\') return false;
    } else if (c === "'" || c === '"') q = c;
    else if (';&|<>`$\\\n'.includes(c)) return false;
  }
  return q === null;
}

/** Parse "pourline <door> args --flag value" (as Claude writes it in Bash). Null if it is not one. */
export function parseDoorCommand(cmd: string): { door: string; input: DoorInput } | null {
  const s = cmd.trim();
  if (!/^pourline(\s|$)/.test(s)) return null;
  if (!plainCommand(s)) return null;
  return parseArgv(shellWords(s).slice(1));
}

/** Split a plain command into words the way the shell does (quotes join and are removed). */
function shellWords(s: string): string[] {
  const words: string[] = [];
  let cur: string | null = null;
  let q: string | null = null;
  for (const c of s) {
    if (q) {
      if (c === q) q = null;
      else cur += c;
    } else if (c === '"' || c === "'") {
      q = c;
      cur ??= '';
    } else if (/\s/.test(c)) {
      if (cur !== null) words.push(cur);
      cur = null;
    } else cur = (cur ?? '') + c;
  }
  if (cur !== null) words.push(cur);
  return words;
}

/** Parse the words after "pourline": the door, its arguments and --flags. */
export function parseArgv(words: string[]): { door: string; input: DoorInput } {
  const [door = 'help', ...rest] = words;
  const args: string[] = [];
  const flags: Record<string, string> = {};
  for (let k = 0; k < rest.length; k++) {
    const w = rest[k]!;
    if (w.startsWith('--')) {
      const [key, val] = w.slice(2).split('=', 2) as [string, string | undefined];
      flags[key] = val ?? (rest[k + 1] && !rest[k + 1]!.startsWith('--') ? rest[++k]! : 'true');
    } else args.push(w);
  }
  return { door, input: { args, flags } };
}
