/**
 * The calendar as it happens, day by day, for the 3D view: which mold each piece of the day is cast
 * in (their own hall, plus assumed molds for the types their layout does not have), the yard, the
 * trucks to the site and the crane putting the building up in a valid order. The making is exactly
 * the calendar's; what the plant has not told us (the missing molds, the trucks, the crane) comes
 * from `FlowSetup`, marked as assumptions and changed in the app.
 *
 * Day index k: date = addDays(from, k). A piece cast on day k leaves its mold for the yard the next
 * day (the 24-hour cycle), may go to the site `yardDays` days after that, and is lifted when it is
 * on site and everything it rests on is up. Trucks and the crane work the plant's working days.
 */
import { REAL_HALL, type HallObject } from '@/data/realHall';
import { TYPE_IDS, typeById, typeName, typeOfBuildable, type TypeId } from '@/data/realPlant';
import type { ProjectData } from '@/data/projectData';
import { sequenceOf, sequenceOrder } from './sequence';
import type { SiteDef } from '@/types/factory';
import { addDays, isOff, type DailyPlan } from '@/plan/daily';
import type { GrafikState, SetupChange } from './model';
import { formatKa } from './words';

export interface FlowSetup {
  /** Molds for the types their layout does not have: how many, and pieces each holds at once. */
  molds: Partial<Record<TypeId, { count: number; slots: number }>>;
  trucks: { count: number; tonnes: number; tripsPerDay: number };
  crane: { hoursPerDay: number; minutes: Partial<Record<TypeId, number>> };
  /** Days a piece waits in the yard after demolding before it may go (curing, checks). */
  yardDays: number;
  /** Pieces the site keeps waiting beside the building, at most. */
  laydown: number;
}

/** Our assumptions until the plant tells us (the crane's minutes are the sample site's). */
export const DEFAULT_SETUP: FlowSetup = {
  molds: { truss: { count: 2, slots: 1 }, gutter: { count: 2, slots: 1 }, purlin: { count: 2, slots: 6 }, tt: { count: 2, slots: 1 }, beam: { count: 1, slots: 1 }, slab: { count: 1, slots: 1 } },
  trucks: { count: 3, tonnes: 45, tripsPerDay: 2 },
  crane: { hoursPerDay: 10, minutes: { socket: 40, column: 45, fachwerk: 45, beam: 35, tt: 35, truss: 55, gutter: 40, purlin: 16, slab: 30 } },
  yardDays: 2,
  laydown: 40,
};

/**
 * The setup with what the app changed on top of the defaults. With the plant's paces, an assumed
 * mold type has enough molds for its pace (a second beam mold when beams go to 2 a day).
 */
export function setupOf(changed: SetupChange | undefined, rates?: Partial<Record<TypeId, number>>): FlowSetup {
  const c = changed ?? {};
  const molds = { ...DEFAULT_SETUP.molds, ...c.molds };
  if (rates)
    for (const [t, m] of Object.entries(molds) as [TypeId, { count: number; slots: number }][]) {
      const need = Math.ceil((rates[t] ?? 0) / Math.max(1, m.slots));
      if (need > m.count) molds[t] = { ...m, count: need };
    }
  return {
    molds,
    trucks: { ...DEFAULT_SETUP.trucks, ...c.trucks },
    crane: { hoursPerDay: c.crane?.hoursPerDay ?? DEFAULT_SETUP.crane.hoursPerDay, minutes: { ...DEFAULT_SETUP.crane.minutes, ...c.crane?.minutes } },
    yardDays: c.yardDays ?? DEFAULT_SETUP.yardDays,
    laydown: c.laydown ?? DEFAULT_SETUP.laydown,
  };
}

export interface HallMold {
  id: string;
  type: TypeId;
  name: string;
  /** Pieces it holds at once (the ფახვერკი mold has 4 grooves). */
  slots: number;
  /** Not in their layout: our assumption. */
  assumed: boolean;
  /** Column molds: the section (cm, smaller first) and the length (m) a column must fit. */
  section?: [number, number];
  length?: number;
  /** Where it is (metres, their hall's coordinates: x across, y along) and its size. */
  x: number;
  y: number;
  angle: number;
  w: number;
  l: number;
  h: number;
}

const HALL_TYPE: Partial<Record<HallObject['type'], TypeId>> = { frame: 'column', fachwerk: 'fachwerk', socket: 'socket' };

/** Sizes of the assumed molds (metres): width across, length, height. */
const ASSUMED_SIZE: Partial<Record<TypeId, [number, number, number]>> = {
  truss: [1.4, 24, 1.5],
  gutter: [1.1, 12.5, 0.9],
  purlin: [3.2, 12.5, 0.6],
  tt: [2.6, 15, 0.9],
  beam: [1.0, 12.5, 1.0],
  slab: [3.2, 7, 0.4],
};

/** Their molds as they laid them out, then the assumed ones in a row beside the hall. */
export function hallMolds(setup: FlowSetup): HallMold[] {
  const out: HallMold[] = [];
  for (const o of REAL_HALL.objects) {
    const type = HALL_TYPE[o.type];
    if (!type) continue;
    const p = o.params;
    const section = p ? ([Math.round(p.core_width / 10), Math.round(p.core_height / 10)].sort((a, b) => a - b) as [number, number]) : undefined;
    out.push({
      id: o.id,
      type,
      name: o.name,
      slots: o.type === 'fachwerk' ? 4 : 1,
      assumed: false,
      ...(section ? { section, length: p!.length / 1000 } : {}),
      x: o.x / 1000,
      y: o.y / 1000,
      angle: o.angle,
      w: (p ? p.frame_width : (o.width ?? 1000)) / 1000,
      l: (p ? p.length : (o.length ?? 1000)) / 1000,
      h: (p ? p.frame_height : (o.height ?? 600)) / 1000,
    });
  }
  // Assumed molds: in a second bay beside the hall's long side, one row per type.
  let y = 4;
  const x0 = REAL_HALL.building.width / 1000 + 6;
  for (const t of TYPE_IDS) {
    const m = setup.molds[t];
    const size = ASSUMED_SIZE[t];
    if (!m || !size || !typeById[t].inPlant || out.some((x) => x.type === t && !x.assumed)) continue;
    for (let k = 0; k < Math.max(0, Math.round(m.count)); k++) {
      out.push({ id: `${t}-${k + 1}`, type: t, name: `${typeName(t)} · №${k + 1}`, slots: Math.max(1, Math.round(m.slots)), assumed: true, x: x0 + (k % 3) * (size[0] + 1.6) + size[0] / 2, y: y + Math.floor(k / 3) * (size[1] + 2) + size[1] / 2, angle: 0, w: size[0], l: size[1], h: size[2] });
    }
    y += Math.ceil(Math.max(1, m.count) / 3) * (size[1] + 2) + 1;
  }
  return out;
}

export interface MoldCast {
  mold: string;
  slot: number;
  project: string;
  type: TypeId;
  mark: string;
  /** The site's piece index, for the project on site. */
  piece: number | null;
}

export interface Trip {
  truck: number;
  /** 0 = the first trip of the day. */
  trip: number;
  pieces: number[];
  tonnes: number;
}

export interface SiteFlow {
  project: string;
  /** Per site piece (index into def.pieces): */
  plant: boolean[];
  type: (TypeId | null)[];
  /** Day cast (-1: not in the plan; -2: before today). */
  cast: Int32Array;
  mold: (string | null)[];
  /** Day it reaches the yard (-1: in the yard already). */
  ready: Int32Array;
  shipped: Int32Array;
  installed: Int32Array;
  /** Up before today, as the site reported (1). */
  before: Uint8Array;
  /** Held up on site at the last report, still to go up (1): shown red until they are up. */
  delayed: Uint8Array;
  /** Per day. */
  trips: Trip[][];
  lifts: number[][];
  /** Plant pieces in the plan (all of them, if every type has a pace). */
  planned: number;
}

export interface DayTotals {
  cast: number;
  /** In the yard at the end of the day (every project). */
  yard: number;
  shipped: number;
  /** On site, waiting to be lifted. */
  waiting: number;
  installed: number;
}

export interface Flow {
  from: string;
  dates: string[];
  molds: HallMold[];
  /** Per day: what each mold slot holds. */
  casts: MoldCast[][];
  site: SiteFlow | null;
  /** Per day: pieces in the yard per project (end of the day). */
  yard: Record<string, number>[];
  totals: DayTotals[];
  warnings: { day: number; text: string }[];
}

export interface SiteInput {
  project: string;
  def: SiteDef;
  data: ProjectData;
}

const sectionOf = (s: string): [number, number] | null => {
  const m = /(\d{2,3})\s*[xX×хХ]\s*(\d{2,3})/.exec(s);
  return m ? ([Number(m[1]), Number(m[2])].sort((a, b) => a - b) as [number, number]) : null;
};

/**
 * `taken`: truck trips other sites already have, per day (the fleet is shared): this site gets
 * what is left (at most `limit` a day), and the trips it uses are added in.
 */
export function buildFlow(s: GrafikState, plan: DailyPlan, setup: FlowSetup, site: SiteInput | null, taken?: number[], limit?: number): Flow {
  const molds = hallMolds(setup);
  const byType = new Map<TypeId, HallMold[]>();
  for (const m of molds) byType.set(m.type, [...(byType.get(m.type) ?? []), m]);
  const warnings: Flow['warnings'] = [];
  const warned = new Set<string>();
  const warn = (day: number, key: string, text: string) => {
    if (warned.has(key)) return;
    warned.add(key);
    warnings.push({ day, text });
  };

  // The site's pieces: which the plant makes, their type, and the order the site needs them in.
  let sf: SiteFlow | null = null;
  const queue = new Map<string, number[]>();
  /** The order the site goes up in (sequence.ts); each piece's place in it. */
  let order: number[] = [];
  const pos = new Int32Array(site?.def.pieces.length ?? 0);
  let pieceSection: (i: number) => { section: [number, number] | null; length: number } = () => ({ section: null, length: 0 });
  if (site) {
    const n = site.def.pieces.length;
    order = sequenceOrder(site.def, sequenceOf(s, site.project));
    order.forEach((i, k) => (pos[i] = k));
    const shapes = new Map(site.data.shapes.map((x) => [x.id, x]));
    const type = site.data.pieces.map((p) => {
      const t = p.material === 'concrete' && !p.castInPlace ? typeOfBuildable(p.kind, p.mark) : null;
      return t && typeById[t].inPlant ? t : null;
    });
    pieceSection = (i) => {
      const sz = shapes.get(site.data.pieces[i]!.shape)?.size ?? [0, 0, 0];
      const sec = [Math.round((sz[1] * 100) / 5) * 5, Math.round((sz[2] * 100) / 5) * 5].sort((a, b) => a - b) as [number, number];
      return { section: sec[0] > 0 ? sec : null, length: sz[0] };
    };
    sf = {
      project: site.project,
      plant: type.map((t) => t !== null),
      type,
      cast: new Int32Array(n).fill(-1),
      mold: new Array(n).fill(null),
      ready: new Int32Array(n).fill(-1),
      shipped: new Int32Array(n).fill(-1),
      installed: new Int32Array(n).fill(-1),
      before: new Uint8Array(n),
      delayed: new Uint8Array(n),
      trips: [],
      lifts: [],
      planned: 0,
    };
    for (const i of order) {
      const t = type[i];
      if (!t) continue;
      const k = `${t}|${site.data.pieces[i]!.mark}`;
      queue.set(k, [...(queue.get(k) ?? []), i]);
    }
    // What was cast before today: the first of each mark, in the yard now.
    const p = s.projects.find((x) => x.id === site.project);
    for (const l of p?.lines ?? []) {
      const q = queue.get(`${l.type}|${l.mark}`) ?? [];
      for (let k = 0; k < l.total - l.left && q.length; k++) {
        const i = q.shift()!;
        sf.cast[i] = -2;
        sf.ready[i] = -1;
      }
    }
    // What the site reported: the erection order's first pieces are up (with what they rest on),
    // and the next ones it held up are on site, waiting for the crane.
    const prog = s.sites?.[site.project];
    if (prog) {
      const made = (i: number) => {
        if (sf!.cast[i] !== -1) return;
        sf!.cast[i] = -2;
        sf!.ready[i] = -1;
        for (const q of queue.values()) {
          // Its place stays: the calendar still casts that many, so the rest keep their days.
          const j = q.indexOf(i);
          if (j >= 0) q[j] = -1;
        }
      };
      let up = prog.up;
      for (const i of order) {
        if (up <= 0) break;
        sf.before[i] = 1;
        sf.installed[i] = 0;
        sf.shipped[i] = 0;
        if (sf.plant[i]) {
          made(i);
          up--;
        }
      }
      let late = prog.delayed;
      for (const i of order) {
        if (late <= 0) break;
        if (sf.before[i] || !sf.plant[i]) continue;
        made(i);
        sf.delayed[i] = 1;
        sf.shipped[i] = 0;
        late--;
      }
    }
  }

  const planDay = new Map(plan.days.map((d) => [d.date, d]));
  const lastPlan = plan.days.length ? plan.days.length - 1 : 0;
  const dates: string[] = [];
  const casts: MoldCast[][] = [];
  const yard: Record<string, number>[] = [];
  const totals: DayTotals[] = [];
  // Other projects: pieces reaching the yard per day, and leaving it after yardDays.
  const inYard = new Map<string, number>();
  const arrive = new Map<number, { project: string; n: number }[]>();
  const leave = new Map<number, { project: string; n: number }[]>();
  // What the closed days cast for the other projects is in the yard until it goes (yardDays).
  for (const d of s.days) {
    const ready = Math.round((Date.parse(`${addDays(d.date, 1)}T00:00:00Z`) - Date.parse(`${s.today}T00:00:00Z`)) / 86_400_000);
    const goes = ready + setup.yardDays;
    if (goes <= 0) continue;
    for (const it of d.items) {
      if (!(it.done > 0) || (sf && it.project === sf.project)) continue;
      const at = Math.max(0, ready);
      arrive.set(at, [...(arrive.get(at) ?? []), { project: it.project, n: it.done }]);
      leave.set(goes, [...(leave.get(goes) ?? []), { project: it.project, n: it.done }]);
    }
  }
  let installedAll = sf ? sf.plant.filter((x, i) => x && sf!.before[i]).length : 0;
  let shippedAll = sf ? installedAll + sf.delayed.reduce((a, x) => a + x, 0) : 0;
  let quiet = 0;
  // On site and waiting for the crane (the ones held up first); built on site and not up yet.
  const waitingList: number[] = sf ? sf.plant.flatMap((x, i) => (x && sf!.delayed[i] ? [i] : [])) : [];
  const siteList: number[] = sf ? sf.plant.flatMap((x, i) => (x || sf!.before[i] ? [] : [i])) : [];
  const maxDays = plan.days.length + 500;

  for (let k = 0; k < maxDays; k++) {
    const date = addDays(s.today, k);
    const off = isOff(s.plant, date);
    dates.push(date);
    // 1. Yesterday's casts leave their molds for the yard; older ones go to their sites.
    for (const a of arrive.get(k) ?? []) inYard.set(a.project, (inYard.get(a.project) ?? 0) + a.n);
    for (const a of leave.get(k) ?? []) inYard.set(a.project, Math.max(0, (inYard.get(a.project) ?? 0) - a.n));
    // 2. Today's casts, each in a mold.
    const today: MoldCast[] = [];
    const used = new Map<string, number>();
    const day = planDay.get(date);
    for (const c of day?.casts ?? []) {
      const list = byType.get(c.type) ?? [];
      for (const m of c.marks) {
        for (let n = 0; n < m.n; n++) {
          let piece: number | null = null;
          if (sf && c.project === sf.project) {
            piece = queue.get(`${c.type}|${m.mark}`)?.shift() ?? null;
            if (piece === -1) piece = null;
          }
          const want = piece !== null ? pieceSection(piece) : { section: sectionOf(m.mark), length: 0 };
          let best: HallMold | null = null;
          let bestScore = Infinity;
          for (const mold of list) {
            if ((used.get(mold.id) ?? 0) >= mold.slots) continue;
            const fits = !want.section || !mold.section ? 1 : want.section[0] === mold.section[0] && want.section[1] === mold.section[1] ? 0 : 2;
            const long = mold.length && want.length > mold.length + 0.05 ? 4 : 0;
            const score = fits + long;
            if (score < bestScore) {
              best = mold;
              bestScore = score;
            }
          }
          const moldId = best?.id ?? `?${c.type}`;
          if (!best) warn(k, `full|${c.type}|${k}`, `${formatKa(date, { weekday: true })}: ${typeName(c.type)} — ${list.length ? 'ყალიბი არ ჰყოფნის' : 'ყალიბი არ არის'} (კალენდარში ${c.n}, ყალიბებში ${list.reduce((a, x) => a + x.slots, 0)} ადგილი)`);
          const slot = used.get(moldId) ?? 0;
          used.set(moldId, slot + 1);
          today.push({ mold: moldId, slot, project: c.project, type: c.type, mark: m.mark, piece });
          if (piece !== null && sf) {
            sf.cast[piece] = k;
            sf.mold[piece] = moldId;
            sf.ready[piece] = k + 1;
          } else {
            const a = arrive.get(k + 1) ?? [];
            a.push({ project: c.project, n: 1 });
            arrive.set(k + 1, a);
            const l = leave.get(k + 1 + setup.yardDays) ?? [];
            l.push({ project: c.project, n: 1 });
            leave.set(k + 1 + setup.yardDays, l);
          }
        }
      }
    }
    casts.push(today);

    // 3. Trucks and 4. the crane, on working days.
    const trips: Trip[] = [];
    const lifts: number[] = [];
    if (sf && site) {
      const pcs = site.def.pieces;
      if (!off) {
        const waiting = shippedAll - installedAll;
        let room = Math.max(0, setup.laydown - waiting);
        // Every piece not sent yet, in the order the site needs them.
        const window: number[] = [];
        for (const i of order) if (sf.plant[i] && sf.shipped[i] < 0) window.push(i);
        // A piece goes only when what it rests on is on site already (or goes before it today).
        const onSite = (j: number) => sf!.installed[j] >= 0 || (sf!.plant[j] && sf!.shipped[j] >= 0);
        let r = 0;
        const ready = window.filter((i) => sf!.cast[i] !== -1 && (sf!.ready[i] === -1 || k >= sf!.ready[i] + setup.yardDays));
        const free = Math.min(limit ?? Infinity, setup.trucks.count * setup.trucks.tripsPerDay - (taken?.[k] ?? 0));
        for (let t = 0; t < free && room > 0; t++) {
          const n = t + (taken?.[k] ?? 0);
          const trip: Trip = { truck: n % setup.trucks.count, trip: Math.floor(n / setup.trucks.count), pieces: [], tonnes: 0 };
          for (; r < ready.length && room > 0; r++) {
            const i = ready[r]!;
            if (sf.shipped[i] >= 0 || !pcs[i]!.restsOn.every(onSite)) continue;
            const w = pcs[i]!.weightT;
            if (trip.pieces.length && trip.tonnes + w > setup.trucks.tonnes) break;
            if (!trip.pieces.length && w > setup.trucks.tonnes) warn(k, `heavy|${pcs[i]!.mark}`, `${pcs[i]!.mark} (${w.toFixed(1)} ტ) მანქანის ტვირთამწეობაზე (${setup.trucks.tonnes} ტ) მძიმეა: მარტო მიდის`);
            trip.pieces.push(i);
            trip.tonnes += w;
            sf.shipped[i] = k;
            waitingList.push(i);
            room--;
          }
          trip.tonnes = Math.round(trip.tonnes * 10) / 10;
          if (!trip.pieces.length) break;
          trips.push(trip);
        }
        shippedAll += trips.reduce((a, t) => a + t.pieces.length, 0);
        if (taken) taken[k] = (taken[k] ?? 0) + trips.length;

        // The crane: what is on site (and what is built on site), first in the erection order first,
        // once everything it rests on is up.
        let budget = setup.crane.hoursPerDay * 60;
        const isUp = (j: number) => sf!.installed[j] >= 0;
        let progress = true;
        while (progress && budget > 0) {
          progress = false;
          const cands = [...waitingList, ...siteList].sort((a, b) => pos[a]! - pos[b]!);
          for (const i of cands) {
            if (isUp(i) || !pcs[i]!.restsOn.every(isUp)) continue;
            const cost = sf.plant[i] ? (setup.crane.minutes[sf.type[i]!] ?? 30) : 0;
            if (cost > budget) continue;
            sf.installed[i] = k;
            budget -= cost;
            lifts.push(i);
            if (sf.plant[i]) installedAll++;
            progress = true;
          }
          for (let q = waitingList.length - 1; q >= 0; q--) if (isUp(waitingList[q]!)) waitingList.splice(q, 1);
          for (let q = siteList.length - 1; q >= 0; q--) if (isUp(siteList[q]!)) siteList.splice(q, 1);
        }
      }
      sf.trips.push(trips);
      sf.lifts.push(lifts);
    }

    const y: Record<string, number> = Object.fromEntries([...inYard].filter(([, n]) => n > 0));
    if (sf) {
      let n = 0;
      for (let i = 0; i < sf.cast.length; i++) if (sf.plant[i] && sf.cast[i] !== -1 && (sf.ready[i] <= k || sf.ready[i] === -1) && (sf.shipped[i] < 0 || sf.shipped[i] > k)) n++;
      if (n) y[sf.project] = n;
    }
    yard.push(y);
    totals.push({
      cast: today.length,
      yard: Object.values(y).reduce((a, b) => a + b, 0),
      shipped: trips.reduce((a, t) => a + t.pieces.length, 0),
      waiting: shippedAll - installedAll,
      installed: installedAll,
    });

    // Stop when the plan is over and nothing moves any more.
    const moving = today.length || trips.length || lifts.length || (arrive.get(k + 1)?.length ?? 0) || (leave.get(k + 1)?.length ?? 0);
    quiet = moving ? 0 : quiet + 1;
    if (k >= lastPlan && quiet >= 8) break;
  }
  if (sf) {
    sf.planned = sf.plant.filter((x, i) => x && sf!.cast[i] !== -1).length;
    const never = sf.plant.filter((x, i) => x && sf!.cast[i] === -1).length;
    if (never) warn(0, 'never', `${never} ელემენტი კალენდარში არ არის (ტემპი აკლია), ამიტომ შენობა ბოლომდე ვერ აიწყობა`);
  }
  // Keep the days up to the last one that matters.
  return { from: s.today, dates, molds, casts, site: sf, yard, totals, warnings };
}

/**
 * Every site's flow with one shared fleet: the project the plant casts first takes its trucks first, each up to its share of the day's trips, so every site gets trucks. By project
 * id, in that order.
 */
export function buildFlows(s: GrafikState, plan: DailyPlan, setup: FlowSetup, sites: readonly SiteInput[]): Map<string, { site: SiteInput; flow: Flow }> {
  const first = plan.order;
  const at = (id: string) => (first.includes(id) ? first.indexOf(id) : first.length);
  const taken: number[] = [];
  const ordered = [...sites].sort((a, b) => at(a.project) - at(b.project));
  // Each site but the last may take its share of the day's trips (rounded up); the last takes what is left.
  const share = Math.ceil((setup.trucks.count * setup.trucks.tripsPerDay) / Math.max(1, ordered.length));
  return new Map(ordered.map((site, i) => [site.project, { site, flow: buildFlow(s, plan, setup, site, taken, i < ordered.length - 1 ? share : undefined) }]));
}

/** The day index of an ISO date in a flow (clamped). */
export const dayIndex = (f: Flow, iso: string) => Math.max(0, Math.min(f.dates.length - 1, f.dates.indexOf(iso) >= 0 ? f.dates.indexOf(iso) : 0));
