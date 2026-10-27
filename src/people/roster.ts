/**
 * The people, one by one (sample people with made-up Georgian names): who they are (role, crew,
 * shift, rate) and what each is doing right now, read from the live simulation.
 *
 * The roster follows the People & cost tables (src/people/labour.ts, with the user's edits): plant
 * roles per shift (shift A 06-14, B 14-22, C 22-06, as many as the plant runs) or as day jobs,
 * and each site's crew. Step crews are split into the plant's crews (crew A, B... of each step);
 * crane operators and truck drivers each have their own crane or truck.
 *
 * In a real plant this would come from people checking in to a task (a badge or QR code scan),
 * not from tracking where they are.
 */
import type { FactoryDef, Piece, Selection, SimSnapshot, SiteDef } from '@/types/factory';
import { MIN_PER_DAY, minuteOfDay } from '@/lib/time';
import { plantRoles, siteRoles, withEdits, DAY_JOB_HOURS, type Edits, type RoleDef } from './labour';

export type Shift = 'A' | 'B' | 'C' | 'day';

export interface Person {
  /** `p:<place>:<role id>:<shift>:<n>`. */
  id: string;
  name: string;
  /** 'plant' or a site id. */
  place: string;
  roleId: string;
  role: string;
  group: string;
  shift: Shift;
  rate: number;
  /** Step crew (CrewState id) the person works in. */
  crewId?: string;
  /** The crane, truck or site crane they run. */
  craneId?: string;
  truckId?: string;
  /** Their place in their crew or role (0-based). */
  n: number;
}

const FIRST = [
  'Giorgi', 'Nika', 'Levan', 'Davit', 'Irakli', 'Luka', 'Sandro', 'Zura', 'Lasha', 'Beka', 'Tornike', 'Otar', 'Vakhtang', 'Gela',
  'Mamuka', 'Shota', 'Revaz', 'Temur', 'Archil', 'Paata', 'Koba', 'Dato', 'Gocha', 'Badri', 'Nodar', 'Ilia', 'Saba', 'Tengo',
  'Mikheil', 'Zviad', 'Nino', 'Tamar', 'Mariam', 'Ana', 'Salome', 'Ketevan',
];
const LAST = [
  'Beridze', 'Kapanadze', 'Gelashvili', 'Maisuradze', 'Giorgadze', 'Lomidze', 'Tsiklauri', 'Bolkvadze', 'Nozadze', 'Kvaratskhelia',
  'Abashidze', 'Mikadze', 'Chikhladze', 'Khutsishvili', 'Tsereteli', 'Jorbenadze', 'Gogoladze', 'Mchedlishvili', 'Japaridze', 'Kiknadze',
  'Lortkipanidze', 'Dolidze', 'Shengelia', 'Kobakhidze', 'Gvaramia', 'Natsvlishvili', 'Meladze', 'Sulaberidze', 'Tabatadze',
];

/** A name for the k-th person: walks the two lists at different steps, so names rarely repeat. */
const nameFor = (k: number) => `${FIRST[(k * 7) % FIRST.length]} ${LAST[(k * 11 + Math.floor(k / LAST.length)) % LAST.length]}`;

const SHIFTS: Shift[] = ['A', 'B', 'C'];

/** Plant shift windows for a day: [start minute, end minute) from the day's 00:00. */
export function shiftWindow(f: FactoryDef, shift: Shift): [number, number] {
  if (shift === 'day') return [7 * 60, 7 * 60 + DAY_JOB_HOURS * 60];
  const k = SHIFTS.indexOf(shift);
  const start = f.shifts.dayStartHour * 60 + k * f.shifts.shiftHours * 60;
  return [start, start + f.shifts.shiftHours * 60];
}

/** "06:00–14:00". */
export function shiftWords(f: FactoryDef, p: Person, site?: SiteDef): string {
  const [a, b] = site ? [site.shift.startHour * 60, site.shift.endHour * 60] : shiftWindow(f, p.shift);
  const hm = (m: number) => `${String(Math.floor((m % MIN_PER_DAY) / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  const label = p.shift === 'day' ? (site ? 'Site day' : 'Day job') : `Shift ${p.shift}`;
  return `${label}, ${hm(a)}–${hm(b)}`;
}

/** Everyone, given the plant, its shifts per day and the user's edits to people and rates. */
export function buildRoster(f: FactoryDef, shiftsPerDay: number, edits: Edits): Person[] {
  const out: Person[] = [];
  let k = 0;
  const add = (p: Omit<Person, 'id' | 'name'>) => {
    out.push({ ...p, id: `p:${p.place}:${p.roleId}:${p.shift}:${p.n}`, name: nameFor(k++) });
  };
  const shifts = SHIFTS.slice(0, Math.max(1, Math.min(3, shiftsPerDay)));
  for (const r of withEdits('plant', plantRoles(f), edits)) {
    const st = f.stations.find((s) => s.id === r.id && s.crews > 0);
    for (const shift of r.perShift ? shifts : (['day'] as Shift[])) {
      for (let n = 0; n < r.people; n++) {
        const base = { place: 'plant', roleId: r.id, role: single(r), group: r.group, shift, rate: r.rate, n };
        if (st) {
          // Step crews: people fill crew A, then B...; extra people are relief workers.
          const c = Math.floor(n / Math.max(1, st.workersPerCrew));
          add({ ...base, crewId: c < st.crews ? `crew-${st.id}-${c + 1}` : undefined });
        } else if (r.id === 'cranes') add({ ...base, craneId: f.cranes[n]?.id });
        else if (r.id === 'drivers') add({ ...base, truckId: f.trucks[n]?.id });
        else add(base);
      }
    }
  }
  for (const site of f.sites ?? []) {
    for (const r of withEdits(site.id, siteRoles(site), edits)) {
      for (let n = 0; n < r.people; n++) {
        add({ place: site.id, roleId: r.id, role: single(r), group: r.group, shift: 'day', rate: r.rate, n, craneId: r.id === 'craneOp' ? site.id : undefined });
      }
    }
  }
  return out;
}

/** "Rebar fixers" -> "Rebar fixer". */
function single(r: RoleDef): string {
  const words: Record<string, string> = {
    'Rebar handlers': 'Rebar handler',
    'Bending machine operators': 'Bending machine operator',
    'Rebar fixers': 'Rebar fixer',
    'Mold setters': 'Mold setter',
    'Concrete workers': 'Concrete worker',
    'Demolding crew': 'Demolder',
    'Crane operators': 'Crane operator',
    'Yard riggers': 'Yard rigger',
    'Truck drivers': 'Truck driver',
    'Shift foremen': 'Shift foreman',
    'Quality inspectors': 'Quality inspector',
    Erectors: 'Erector',
    'Concrete crew': 'Site concrete worker',
  };
  return words[r.role] ?? r.role;
}

export interface Now {
  state: 'working' | 'idle' | 'off';
  /** What they are doing, in plain words. */
  text: string;
  /** The piece in their hands, if any (plant piece id, or site piece selection). */
  piece?: Selection;
  /** Where they are (station, crane, truck, site crane). */
  at?: Selection;
}

/** When their working day (or shift) starts, minute of day. */
function startOf(f: FactoryDef, p: Person): number {
  const site = p.place !== 'plant' ? f.sites?.find((s) => s.id === p.place) : undefined;
  return site ? site.shift.startHour * 60 : shiftWindow(f, p.shift)[0] % MIN_PER_DAY;
}

const hhmm = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

/** Before or after their shift today, when they are not at work. */
export function shiftState(f: FactoryDef, p: Person, t: number): 'before' | 'on' | 'after' {
  if (onShift(f, p, t)) return 'on';
  return minuteOfDay(t) < startOf(f, p) ? 'before' : 'after';
}

/** Is the person at work at sim minute t? */
export function onShift(f: FactoryDef, p: Person, t: number): boolean {
  const site = p.place !== 'plant' ? f.sites?.find((s) => s.id === p.place) : undefined;
  const m = minuteOfDay(t);
  if (site) return m >= site.shift.startHour * 60 && m < site.shift.endHour * 60;
  const [a, b] = shiftWindow(f, p.shift);
  return b <= MIN_PER_DAY ? m >= a && m < b : m >= a || m < b - MIN_PER_DAY;
}

/** Hours worked so far today (their shift's time up to now; a night shift counts from its start). */
export function hoursToday(f: FactoryDef, p: Person, t: number): number {
  const site = p.place !== 'plant' ? f.sites?.find((s) => s.id === p.place) : undefined;
  const m = minuteOfDay(t);
  const [a, b] = site ? [site.shift.startHour * 60, site.shift.endHour * 60] : shiftWindow(f, p.shift);
  if (b > MIN_PER_DAY && m < b - MIN_PER_DAY) return (m + MIN_PER_DAY - a) / 60;
  return Math.max(0, Math.min(m, b) - a) / 60;
}

const markOf = (snap: SimSnapshot, id?: string) => (id ? snap.pieces.find((x) => x.id === id)?.mark : undefined);

/** What a person is doing right now. */
export function personNow(f: FactoryDef, snap: SimSnapshot, p: Person): Now {
  if (!onShift(f, p, snap.t)) return { state: 'off', text: `Off shift · back at ${hhmm(startOf(f, p))}` };
  const station = (id: string) => f.stations.find((s) => s.id === id)?.name ?? id;
  if (p.place === 'plant') {
    if (p.crewId) {
      const c = snap.crews[p.crewId];
      const stId = p.crewId.replace(/^crew-/, '').replace(/-\d+$/, '');
      const at: Selection = { kind: 'station', id: stId };
      if (c?.busy && c.pieceId) return { state: 'working', text: `Working on ${markOf(snap, c.pieceId) ?? 'a piece'} at ${station(stId)}`, piece: { kind: 'piece', id: c.pieceId }, at };
      if (c?.busy) return { state: 'working', text: `Unloading the rebar truck`, at };
      return { state: 'idle', text: `Waiting for work at ${station(stId)}`, at };
    }
    if (p.roleId === 'intoMold' || p.roleId === 'pouring' || p.roleId === 'stacking' || p.roleId === 'receiving' || p.roleId === 'cutting' || p.roleId === 'cage')
      return { state: 'idle', text: `Relief worker at ${station(p.roleId)}, covering breaks`, at: { kind: 'station', id: p.roleId } };
    if (p.craneId) {
      const c = snap.cranes[p.craneId];
      const at: Selection = { kind: 'crane', id: p.craneId };
      const name = f.cranes.find((x) => x.id === p.craneId)?.name.split(' ')[0] ?? p.craneId;
      if (!c) return { state: 'idle', text: 'No crane today', at };
      if (c.status === 'down') return { state: 'idle', text: `${name} is broken down: waiting for maintenance`, at };
      const what = c.task?.pieceId ? markOf(snap, c.task.pieceId) : undefined;
      if (c.task) {
        const verb = { demold: 'Lifting out', move: 'Moving', load: 'Loading', unload: 'Setting down' }[c.task.kind];
        const piece: Selection | undefined = c.task.pieceId ? { kind: 'piece', id: c.task.pieceId } : undefined;
        return { state: 'working', text: `${verb} ${what ?? (c.task.cargo === 'bucket' ? 'the concrete bucket' : 'a load')} with ${name}`, piece, at };
      }
      return { state: 'idle', text: `In the cab of ${name}, waiting for a lift`, at };
    }
    if (p.truckId) {
      const tr = snap.trucks[p.truckId];
      const at: Selection = { kind: 'truck', id: p.truckId };
      const truck = f.trucks.find((x) => x.id === p.truckId)?.name ?? p.truckId;
      const to = f.projects.find((x) => x.id === tr?.projectId)?.name;
      const n = tr?.pieceIds.length ?? 0;
      switch (tr?.status) {
        case 'loading':
          return { state: 'working', text: `Loading ${truck}${to ? ` for ${to}` : ''}`, at };
        case 'enRoute':
          return { state: 'working', text: `Driving ${truck} to ${to ?? 'a site'} with ${n} ${n === 1 ? 'piece' : 'pieces'}`, at };
        case 'atSite':
          return { state: 'working', text: `Unloading ${truck} at ${to ?? 'the site'}`, at };
        case 'returning':
          return { state: 'working', text: `Driving ${truck} back to the plant`, at };
        default:
          return { state: 'idle', text: `${truck} parked, waiting for a load`, at };
      }
    }
    if (p.roleId === 'batching') {
      const b = snap.batching;
      const at: Selection = { kind: 'batchingPlant', id: b.id };
      if (b.status === 'mixing' || b.status === 'delivering') return { state: 'working', text: b.status === 'mixing' ? 'Mixing a batch of concrete' : 'Sending concrete to pouring', at };
      return { state: 'idle', text: b.status === 'down' ? 'Batching plant down: fixing it' : 'Batching plant ready', at };
    }
    if (p.roleId === 'riggers') {
      const loading = Object.values(snap.trucks).find((t) => t.status === 'loading');
      if (loading) return { state: 'working', text: `Strapping the load on ${f.trucks.find((x) => x.id === loading.id)?.name ?? 'a truck'}`, at: { kind: 'truck', id: loading.id } };
      return { state: 'idle', text: 'In the yard, waiting for the next truck' };
    }
    const roles: Record<string, string> = {
      foreman: 'Running the shift on the floor',
      quality: 'Checking cages before they go into molds',
      maintenance: 'Checking molds and cranes',
      planner: 'Planning casting and deliveries',
    };
    return { state: 'working', text: roles[p.roleId] ?? 'At work' };
  }

  // Building sites.
  const site = snap.sites?.[p.place];
  const def = f.sites?.find((s) => s.id === p.place);
  if (!site || !def) return { state: 'idle', text: 'At the site' };
  const crane: Selection = { kind: 'siteCrane', id: p.place };
  const lifted = site.lift ? { kind: 'sitePiece' as const, id: `${p.place}:${site.lift.index}` } : undefined;
  const mark = site.lift ? def.pieces[site.lift.index]?.mark : undefined;
  switch (p.roleId) {
    case 'craneOp':
      if (site.lift) return { state: 'working', text: `Lifting ${mark} into place`, piece: lifted, at: crane };
      return { state: 'idle', text: site.waiting ? `Crane waiting: ${site.waiting.text.toLowerCase()}` : 'In the crane, waiting for the next piece', at: crane };
    case 'signaller':
      return site.lift ? { state: 'working', text: `Signalling the lift of ${mark}`, piece: lifted, at: crane } : { state: 'idle', text: 'Waiting for the next lift', at: crane };
    case 'erectors':
      if (site.lift && p.n < 3) return { state: 'working', text: `${site.lift.phase === 'fix' ? 'Fixing' : 'Guiding'} ${mark}`, piece: lifted, at: crane };
      if (site.deliveries.length && p.n >= 3) return { state: 'working', text: 'Unloading a truck onto the laydown', at: crane };
      return { state: 'idle', text: 'Getting the next piece ready on the laydown', at: crane };
    case 'insitu':
      if (site.casting) return { state: 'working', text: `Casting ${def.pieces[site.casting.index]?.mark} on site`, piece: { kind: 'sitePiece', id: `${p.place}:${site.casting.index}` } };
      return { state: 'idle', text: 'Waiting for the next wall or slab to cast' };
    default:
      return { state: 'working', text: 'Running the site', at: crane };
  }
}

/** Plant pieces a person worked on today (their crew's work during their shift). */
export function piecesToday(f: FactoryDef, snap: SimSnapshot, p: Person): Piece[] {
  if (!p.crewId) return [];
  const day = Math.floor(snap.t / MIN_PER_DAY);
  return snap.pieces.filter((pc) =>
    pc.history.some((h) => h.crewId === p.crewId && h.startedAt !== undefined && Math.floor(h.startedAt / MIN_PER_DAY) === day && onShift(f, p, h.startedAt)),
  );
}

/** The people who worked a stage of a piece: its crew's members on the shift it started in. */
export function whoDid(f: FactoryDef, roster: Person[], crewId: string, at: number): Person[] {
  return roster.filter((p) => p.crewId === crewId && onShift(f, p, at));
}
