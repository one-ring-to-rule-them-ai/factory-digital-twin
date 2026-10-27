/**
 * Who works where: the people of the plant and of each building site, their roles, how many, their
 * hourly rate (₾, sample numbers for Georgia), and what that costs per day and for the buildings.
 *
 * Plant step crews come from the factory definition (crews x workers per crew, per shift); people
 * working "per shift" are there on every shift, so a third shift adds them again. Everything here is
 * sample data and editable (src/people/usePeople.ts keeps the edits).
 */
import type { FactoryDef, SiteDef } from '@/types/factory';
import { MIN_PER_DAY } from '@/lib/time';
import type { PlanOutcome } from '@/plan/planner';

export interface RoleDef {
  /** Unique within its place. */
  id: string;
  /** Group heading ("Rebar", "Molds & concrete"...). */
  group: string;
  role: string;
  /** What they do, in a few words. */
  does: string;
  /** People per shift (plant shift roles) or per day. */
  people: number;
  /** ₾ per hour, before employer costs. */
  rate: number;
  /** On every shift (plant) or a day job. */
  perShift: boolean;
}

/** Hours of a plant day job and of a site working day. */
export const DAY_JOB_HOURS = 9;

/** Plant roles; step crews from the factory's stations. */
export function plantRoles(f: FactoryDef): RoleDef[] {
  const crew = (id: string) => {
    const s = f.stations.find((x) => x.id === id);
    return s ? s.crews * s.workersPerCrew : 0;
  };
  return [
    { id: 'receiving', group: 'Rebar', role: 'Rebar handlers', does: 'Unload and sort bars (step 1)', people: crew('receiving'), rate: 9, perShift: true },
    { id: 'cutting', group: 'Rebar', role: 'Bending machine operators', does: 'Cut and bend bars (step 2)', people: crew('cutting'), rate: 11, perShift: true },
    { id: 'cage', group: 'Rebar', role: 'Rebar fixers', does: 'Tie the cages (step 3)', people: crew('cage'), rate: 11, perShift: true },
    { id: 'intoMold', group: 'Molds & concrete', role: 'Mold setters', does: 'Set up molds, place cages (step 4)', people: crew('intoMold'), rate: 12, perShift: true },
    { id: 'pouring', group: 'Molds & concrete', role: 'Concrete workers', does: 'Pour and vibrate (step 5)', people: crew('pouring'), rate: 10, perShift: true },
    { id: 'stacking', group: 'Molds & concrete', role: 'Demolding crew', does: 'Strip molds, stack pieces (step 7)', people: crew('stacking'), rate: 10, perShift: true },
    { id: 'batching', group: 'Molds & concrete', role: 'Batching plant operator', does: 'Mix the concrete', people: 1, rate: 13, perShift: true },
    { id: 'cranes', group: 'Cranes, yard & trucks', role: 'Crane operators', does: 'Two hall cranes and the yard gantry', people: f.cranes.length, rate: 15, perShift: true },
    { id: 'riggers', group: 'Cranes, yard & trucks', role: 'Yard riggers', does: 'Sling and strap loads', people: 2, rate: 10, perShift: true },
    { id: 'drivers', group: 'Cranes, yard & trucks', role: 'Truck drivers', does: 'Deliver to the sites', people: f.trucks.length, rate: 13, perShift: false },
    { id: 'foreman', group: 'Supervision & support', role: 'Shift foremen', does: 'Run the shift', people: 1, rate: 20, perShift: true },
    { id: 'quality', group: 'Supervision & support', role: 'Quality inspectors', does: 'Check cages and pieces', people: 1, rate: 16, perShift: true },
    { id: 'maintenance', group: 'Supervision & support', role: 'Maintenance', does: 'Keep molds and cranes running', people: 1, rate: 14, perShift: true },
    { id: 'planner', group: 'Supervision & support', role: 'Production planner', does: 'Plan casting and deliveries', people: 1, rate: 22, perShift: false },
  ];
}

/** Site roles (one set per building site). */
export function siteRoles(site: SiteDef): RoleDef[] {
  return [
    { id: 'craneOp', group: 'Erection', role: 'Tower crane operator', does: 'Lifts every piece into place', people: 1, rate: 17, perShift: false },
    { id: 'erectors', group: 'Erection', role: 'Erectors', does: 'Guide, set and fix pieces', people: site.crewWorkers, rate: 13, perShift: false },
    { id: 'signaller', group: 'Erection', role: 'Signaller', does: 'Talks the crane through each lift', people: 1, rate: 11, perShift: false },
    { id: 'insitu', group: 'Cast on site', role: 'Concrete crew', does: 'Cast the walls and slabs on site', people: 3, rate: 10, perShift: false },
    { id: 'foreman', group: 'Supervision', role: 'Site foreman', does: 'Runs the site', people: 1, rate: 22, perShift: false },
  ];
}

export interface Edits {
  /** "plant:<role id>" or "<site id>:<role id>" -> changed people / rate. */
  [key: string]: { people?: number; rate?: number };
}

export const roleKey = (place: string, id: string) => `${place}:${id}`;

export function withEdits(place: string, roles: RoleDef[], edits: Edits): RoleDef[] {
  return roles.map((r) => {
    const e = edits[roleKey(place, r.id)];
    return e ? { ...r, people: e.people ?? r.people, rate: e.rate ?? r.rate } : r;
  });
}

export interface Hours {
  shifts: number;
  shiftHours: number;
}

/** Paid hours a day for a role. */
export const hoursPerDay = (r: RoleDef, h: Hours) => r.people * (r.perShift ? h.shifts * h.shiftHours : DAY_JOB_HOURS);
/** People at work in a day (every shift counted). */
export const headsPerDay = (r: RoleDef, h: Hours) => r.people * (r.perShift ? h.shifts : 1);
export const costPerDay = (r: RoleDef, h: Hours) => hoursPerDay(r, h) * r.rate;
export const sum = <T,>(xs: T[], f: (x: T) => number) => xs.reduce((n, x) => n + f(x), 0);

/** Working days a site is busy in an outcome: first delivery or installation to the last installation. */
export function siteDays(o: PlanOutcome, siteId: string): number {
  const s = o.sites.find((x) => x.id === siteId);
  if (!s) return 0;
  const ts = [...s.deliveredAt, ...s.installedAt].filter((t): t is number => t !== null);
  if (!ts.length) return 0;
  const first = Math.floor(Math.min(...ts) / MIN_PER_DAY);
  const last = Math.floor((s.finishAt ?? Math.max(...ts)) / MIN_PER_DAY);
  return last - first + 1;
}

export interface Bill {
  plantDays: number;
  plant: number;
  sites: { id: string; name: string; days: number; site: number; plantShare: number; total: number; pieces: number; concreteM3: number }[];
  total: number;
}

/**
 * Labour for both buildings in an outcome: the plant for every day until both are done, each site
 * for the days it works. The plant's cost is shared between the buildings by their concrete.
 */
export function labourBill(o: PlanOutcome, f: FactoryDef, plant: RoleDef[], sites: Record<string, RoleDef[]>, h: Hours): Bill {
  const plantDays = Math.ceil(o.days);
  const plantCost = plantDays * sum(plant, (r) => costPerDay(r, h));
  // Only the projects in this outcome share the plant (a project not in yet costs nothing).
  const defs = (f.sites ?? []).filter((d) => o.sites.some((s) => s.id === d.id));
  const concrete = Object.fromEntries(defs.map((d) => [d.id, sum(d.pieces.filter((p) => p.source === 'factory'), (p) => p.concreteM3)]));
  const allConcrete = sum(defs, (d) => concrete[d.id]!) || 1;
  const siteH: Hours = { shifts: 1, shiftHours: DAY_JOB_HOURS };
  const rows = defs.map((d) => {
    const days = siteDays(o, d.id);
    const site = days * sum(sites[d.id] ?? [], (r) => costPerDay(r, siteH));
    const plantShare = (plantCost * concrete[d.id]!) / allConcrete;
    return { id: d.id, name: d.name, days, site, plantShare, total: site + plantShare, pieces: d.pieces.length, concreteM3: concrete[d.id]! };
  });
  return { plantDays, plant: plantCost, sites: rows, total: plantCost + sum(rows, (r) => r.site) };
}

/** "₾12,340". */
export const gel = (n: number) => `₾${Math.round(n).toLocaleString('en-US')}`;
