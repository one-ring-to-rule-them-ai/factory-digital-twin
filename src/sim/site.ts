/**
 * A building site erecting a real project (SiteDef) from the plant's pieces.
 *
 * Each piece goes: planned -> ordered (called off from the plant or the steel supplier) ->
 * inFactory (released to the floor, then made and stacked in the yard) -> onTruck -> laydown ->
 * lifting (the site crane: hook, hoist, slew, lower, fix) -> installed. Walls and slabs too big to
 * be precast are cast in place by the in-situ crew instead.
 *
 * The crane only lifts a piece once everything it rests on is installed, and it keeps to the
 * erection order: it picks from a short window of the next pieces in that order. When nothing in the
 * window is on site, the site waits, and says what for ("Waiting for 6 beams from the factory").
 * The site calls pieces off ahead, keeping a pipeline of a few days' work ordered.
 */
import type {
  SimEvent,
  SiteDef,
  SiteLiftPhase,
  SitePieceKind,
  SitePieceStage,
  SiteState,
  EventLevel,
} from '@/types/factory';
import { createRng, type Rng } from '@/lib/rng';
import { MIN_PER_DAY, minuteOfDay } from '@/lib/time';
import { KIND_RANK, sitePiecePlural } from '@/data/sites';
import { ewma } from './stats';

/** How many of the next pieces in the erection order the crane may choose from. */
export const SITE_WINDOW = 60;
/** Steel supplier deliveries: hours of day; a piece ships once it was ordered at least this long ago. */
const SUPPLIER_HOURS = [10, 14];
const SUPPLIER_LEAD_MIN = 3 * 60;
const SUPPLIER_UNLOAD_MIN = 45;
/** Cast in place: fixed set-up plus minutes per m³ of concrete, on shift. */
const CAST_FIXED_MIN = 240;
const CAST_PER_M3 = 6;
/** Phase boundaries of one crane lift, as shares of its duration. */
const LIFT_PHASES: [SiteLiftPhase, number][] = [
  ['hook', 0.12],
  ['hoist', 0.3],
  ['slew', 0.62],
  ['lower', 0.78],
  ['fix', 1],
];

const STAGES: SitePieceStage[] = ['planned', 'ordered', 'inFactory', 'onTruck', 'laydown', 'lifting', 'installed'];
const ON_SITE = new Set<SitePieceStage>(['laydown', 'lifting', 'installed']);

export interface SiteHost {
  t: number;
  pushEvent(level: EventLevel, text: string, kind?: 'sitePiece' | 'siteCrane', id?: string): void;
}

export class SiteRt {
  readonly def: SiteDef;
  readonly n: number;
  readonly stage: SitePieceStage[];
  readonly orderedAt: (number | null)[];
  readonly castAt: (number | null)[];
  readonly stackedAt: (number | null)[];
  readonly deliveredAt: (number | null)[];
  readonly installedAt: (number | null)[];
  /** When the lift / cast that installed it started. */
  readonly startedAt: (number | null)[];
  readonly mold: (string | null)[];
  /** The truck that brought each plant piece, and when it was loaded onto it. */
  readonly truck: (string | null)[];
  readonly shippedAt: (number | null)[];
  readonly factoryId: (string | null)[];
  readonly before: boolean[];
  /** How many times each piece was made, delivered and installed (for the conservation test). */
  readonly made: number[];
  readonly delivered: number[];
  readonly installed: number[];
  readonly laydown: number[] = [];
  readonly posInOrder: number[];
  private readonly rng: Rng;
  private head = 0;
  lift?: { index: number; dur: number; done: number };
  cast?: { index: number; dur: number; done: number };
  supplierTruck?: { pieces: number; from: number; to: number };
  liftsToday = 0;
  util = 0;
  installedToday = 0;
  installedYesterday = 0;
  waitedTodayMin = 0;
  /** Minutes the crane stood idle waiting for the plant, since the start. */
  waitedTotalMin = 0;
  readonly perDay: number[] = [];
  version = 0;
  events: SimEvent[] = [];
  private eventSeq = 0;
  private wasWaiting = false;
  private waitingOnPlant = false;
  private reasonAt = -Infinity;
  private zoneDone: boolean[];
  finishedAt: number | null = null;
  readonly totalWeight: number;
  installedWeight = 0;

  constructor(def: SiteDef, seed: number) {
    this.def = def;
    this.n = def.pieces.length;
    const fill = <T,>(v: T) => Array.from({ length: this.n }, () => v);
    this.stage = fill<SitePieceStage>('planned');
    this.orderedAt = fill<number | null>(null);
    this.castAt = fill<number | null>(null);
    this.stackedAt = fill<number | null>(null);
    this.deliveredAt = fill<number | null>(null);
    this.installedAt = fill<number | null>(null);
    this.startedAt = fill<number | null>(null);
    this.mold = fill<string | null>(null);
    this.truck = fill<string | null>(null);
    this.shippedAt = fill<number | null>(null);
    this.factoryId = fill<string | null>(null);
    this.before = fill(false);
    this.made = fill(0);
    this.delivered = fill(0);
    this.installed = fill(0);
    this.posInOrder = fill(0);
    def.order.forEach((i, k) => (this.posInOrder[i] = k));
    this.rng = createRng((seed >>> 0) * 31 + def.id.length * 977 + 13);
    this.opened = !def.closed;
    this.plan = def.plan;
    this.zoneDone = def.zones.map(() => false);
    this.totalWeight = def.pieces.reduce((a, p) => a + p.weightT, 0);

    // Work done before the twin started.
    const b = def.before;
    if (b) {
      const inst = Math.min(b.installed, this.n);
      for (let k = 0; k < inst; k++) {
        const i = def.order[k]!;
        this.stage[i] = 'installed';
        this.before[i] = true;
        this.installedWeight += def.pieces[i]!.weightT;
      }
      let put = 0;
      for (let k = inst; k < this.n && put < b.delivered; k++) {
        const i = def.order[k]!;
        if (def.pieces[i]!.source === 'site') continue;
        this.stage[i] = 'laydown';
        this.before[i] = true;
        this.laydown.push(i);
        if (def.pieces[i]!.source === 'factory') this.inbound++;
        put++;
      }
      this.advanceHead();
      def.zones.forEach((_, z) => (this.zoneDone[z] = this.zoneComplete(z)));
    }
  }

  get id() {
    return this.def.id;
  }

  /** False until the project comes in (a closed site calls nothing off and its crane does not work). */
  opened: boolean;
  openedAt: number | null = null;
  /** The plan in use (the site's own, or one the company's world put in use later). */
  plan: SiteDef['plan'];

  open(host: SiteHost) {
    this.opened = true;
    this.openedAt = host.t;
    this.version++;
  }

  private set(i: number, s: SitePieceStage) {
    this.stage[i] = s;
    this.version++;
  }

  private event(host: SiteHost, level: EventLevel, text: string, index?: number) {
    this.events.unshift({
      id: `${this.def.id}-ev-${++this.eventSeq}`,
      t: host.t,
      level,
      text,
      ref: index === undefined ? { kind: 'siteCrane', id: this.def.id } : { kind: 'sitePiece', id: `${this.def.id}:${index}` },
    });
    if (this.events.length > 40) this.events.length = 40;
  }

  onShift(t: number): boolean {
    const m = minuteOfDay(t);
    return m >= this.def.shift.startHour * 60 && m < this.def.shift.endHour * 60;
  }

  private advanceHead() {
    const o = this.def.order;
    while (this.head < o.length && this.stage[o[this.head]!] === 'installed') this.head++;
  }

  /** The next pieces in the erection order that are not installed yet. */
  private window(): number[] {
    const o = this.def.order;
    const out: number[] = [];
    for (let k = this.head; k < o.length && out.length < SITE_WINDOW; k++) {
      const i = o[k]!;
      if (this.stage[i] !== 'installed') out.push(i);
    }
    return out;
  }

  /**
   * The piece the crane lifts next: the first ready one (on the laydown, everything it rests on
   * installed) in the erection order. It keeps to the next stretch of the order; when nothing there
   * is ready it works ahead on any ready piece rather than stand idle.
   */
  nextLift(): number | undefined {
    const inWindow = this.window().find((i) => this.stage[i] === 'laydown' && this.supportsIn(i));
    if (inWindow !== undefined) return inWindow;
    let best: number | undefined;
    for (const i of this.laydown) {
      if (this.stage[i] !== 'laydown' || !this.supportsIn(i)) continue;
      if (best === undefined || this.posInOrder[i]! < this.posInOrder[best]!) best = i;
    }
    return best;
  }

  supportsIn(i: number): boolean {
    return this.def.pieces[i]!.restsOn.every((s) => this.stage[s] === 'installed');
  }

  /**
   * The day's call-offs: walk the erection order and order what is not ordered yet, keeping a
   * pipeline of `def.pipeline` pieces per source ordered but not installed. Returns the factory
   * pieces to put in the production plan; supplier pieces are ordered here.
   */
  callOff(host: SiteHost): number[] {
    if (!this.opened) return [];
    const plan = this.plan;
    const open = { factory: 0, supplier: 0 };
    for (let i = 0; i < this.n; i++) {
      const s = this.stage[i]!;
      const src = this.def.pieces[i]!.source;
      if (src === 'site' || s === 'planned' || s === 'installed') continue;
      open[src]++;
    }
    const out: number[] = [];
    let supplier = 0;
    const closed = { factory: false, supplier: false };
    for (let k = this.head; k < this.n && !(closed.factory && closed.supplier); k++) {
      const i = this.def.order[k]!;
      const p = this.def.pieces[i]!;
      if (p.source === 'site' || this.stage[i] !== 'planned') continue;
      // Planned plant pieces are called off by the plan, below.
      if (plan && p.source === 'factory') continue;
      if (closed[p.source]) continue;
      if (open[p.source] >= this.def.pipeline[p.source]) {
        closed[p.source] = true;
        continue;
      }
      open[p.source]++;
      this.orderedAt[i] = host.t;
      this.set(i, 'ordered');
      if (p.source === 'factory') out.push(i);
      else supplier++;
    }
    if (plan) {
      for (let i = 0; i < this.n; i++) {
        const at = plan.callOffAt[i];
        if (this.def.pieces[i]!.source !== 'factory' || this.stage[i] !== 'planned' || at == null || at > host.t) continue;
        this.orderedAt[i] = host.t;
        this.set(i, 'ordered');
        out.push(i);
      }
      out.sort((a, b) => (plan.needAt[a] ?? Infinity) - (plan.needAt[b] ?? Infinity));
    }
    if (out.length || supplier) {
      const parts = [out.length ? `${out.length} from the plant` : '', supplier ? `${supplier} steel items from the supplier` : ''].filter(Boolean);
      this.event(host, 'info', `Called off ${parts.join(' and ')}`);
    }
    return out;
  }

  // --- hooks from the factory ------------------------------------------------

  onReleased(i: number, factoryId: string) {
    this.factoryId[i] = factoryId;
    this.set(i, 'inFactory');
  }

  onCast(i: number, t: number, moldId?: string) {
    this.castAt[i] = t;
    if (moldId) this.mold[i] = moldId;
  }

  onStacked(i: number, t: number) {
    this.stackedAt[i] = t;
    this.made[i]!++;
    this.version++;
  }

  /** Plant pieces on the laydown or on their way to it. */
  private inbound = 0;

  /** Room on the laydown for more plant pieces (counting those already on their way). */
  room(): number {
    return this.def.laydownCap - this.inbound;
  }

  /**
   * Whether the site takes this piece now: while the laydown has room, or always when the crane
   * needs it soon (in the next stretch of the erection order) — a laydown full of pieces that wait
   * for it must never keep it away.
   */
  takes(i: number): boolean {
    return this.room() > 0 || this.posInOrder[i]! < this.head + SITE_WINDOW + 20;
  }

  onLoaded(i: number, t?: number) {
    if (t !== undefined) this.shippedAt[i] = t;
    this.inbound++;
    this.set(i, 'onTruck');
  }

  receive(i: number, t: number, truckId?: string) {
    this.deliveredAt[i] = t;
    if (truckId) this.truck[i] = truckId;
    this.delivered[i]!++;
    this.laydown.push(i);
    if (this.def.pieces[i]!.source === 'factory' && this.stage[i] !== 'onTruck') this.inbound++;
    this.set(i, 'laydown');
  }

  // --- the site's own work ----------------------------------------------------

  private liftMinutes(kind: SitePieceKind): number {
    const m = this.def.crane.liftMinutes[kind] ?? this.def.crane.liftMinutes.default;
    return Math.max(3, this.rng.around(m, 0.15));
  }

  private install(host: SiteHost, i: number) {
    this.installedAt[i] = host.t;
    this.installed[i]!++;
    this.installedToday++;
    this.installedWeight += this.def.pieces[i]!.weightT;
    const at = this.laydown.indexOf(i);
    if (at >= 0) {
      this.laydown.splice(at, 1);
      if (this.def.pieces[i]!.source === 'factory') this.inbound--;
    }
    this.set(i, 'installed');
    this.advanceHead();
    const z = this.def.pieces[i]!.zone;
    if (!this.zoneDone[z] && this.zoneComplete(z)) {
      this.zoneDone[z] = true;
      this.event(host, 'info', `Bay ${this.def.zones[z]!.name} finished`, i);
    }
    if (this.head >= this.n && this.finishedAt === null) {
      this.finishedAt = host.t;
      this.event(host, 'info', `${this.def.name}: every piece installed`);
    }
  }

  private zoneComplete(z: number): boolean {
    return this.def.pieces.every((p, i) => p.zone !== z || this.stage[i] === 'installed');
  }

  tick(host: SiteHost, dt: number, prev: number) {
    if (!this.opened) return;
    const t = host.t;
    const on = this.onShift(t);
    if (Math.floor(t / MIN_PER_DAY) !== Math.floor(prev / MIN_PER_DAY)) {
      this.perDay.push(this.installedToday);
      this.installedYesterday = this.installedToday;
      this.installedToday = 0;
      this.liftsToday = 0;
      this.waitedTodayMin = 0;
    }

    // Steel supplier: one delivery a day of what was ordered long enough ago.
    for (const h of SUPPLIER_HOURS) {
      const at = h * 60;
      if (Math.floor((t - at) / MIN_PER_DAY) === Math.floor((prev - at) / MIN_PER_DAY)) continue;
      const due: number[] = [];
      for (let i = 0; i < this.n; i++) {
        if (this.stage[i] === 'ordered' && this.def.pieces[i]!.source === 'supplier' && t - (this.orderedAt[i] ?? t) >= SUPPLIER_LEAD_MIN) due.push(i);
      }
      if (due.length) {
        for (const i of due) this.receive(i, t);
        this.supplierTruck = { pieces: due.length, from: t, to: t + SUPPLIER_UNLOAD_MIN };
        this.event(host, 'info', `Steel supplier delivered ${due.length} steel items`, due[0]);
      }
    }
    if (this.supplierTruck && t >= this.supplierTruck.to) this.supplierTruck = undefined;

    // Crane: a lift in hand is always finished; a new one starts only on shift.
    if (this.lift) {
      this.lift.done += dt;
      if (this.lift.done >= this.lift.dur) {
        const i = this.lift.index;
        this.lift = undefined;
        this.install(host, i);
      }
    }
    if (!this.lift && on) {
      const next = this.nextLift();
      if (next !== undefined) {
        this.lift = { index: next, dur: this.liftMinutes(this.def.pieces[next]!.kind), done: 0 };
        this.startedAt[next] = t;
        this.liftsToday++;
        this.set(next, 'lifting');
        if (this.wasWaiting) {
          this.wasWaiting = false;
          this.event(host, 'info', `Crane back at work: lifting ${this.def.pieces[next]!.mark}`, next);
        }
      } else if (this.head < this.n) {
        // Count idle time against the plant only when what the crane needs is still there.
        if (!this.wasWaiting || t - this.reasonAt >= 10) {
          this.reasonAt = t;
          this.waitingOnPlant = (this.waitingFor()?.factory ?? 0) > 0;
        }
        if (this.waitingOnPlant) {
          this.waitedTodayMin += dt;
          this.waitedTotalMin += dt;
        }
        if (!this.wasWaiting) {
          this.wasWaiting = true;
          const w = this.waitingFor();
          if (w) {
            this.event(host, w.factory > 0 ? 'warn' : 'info', w.text);
            // The plant hears about it too: its log carries the link between the two.
            if (w.factory > 0) host.pushEvent('warn', `${this.def.name} site: ${w.text.charAt(0).toLowerCase()}${w.text.slice(1)}`, 'siteCrane', this.def.id);
          }
        }
      }
    }
    this.util = on ? ewma(this.util, this.lift ? 1 : 0, dt, 480) : this.util;

    // In-situ crew: cast walls and slabs once what they rest on is in.
    if (this.cast) {
      if (on) this.cast.done += dt;
      if (this.cast.done >= this.cast.dur) {
        const i = this.cast.index;
        this.cast = undefined;
        this.install(host, i);
      }
    }
    if (!this.cast && on) {
      for (let k = this.head; k < this.n; k++) {
        const i = this.def.order[k]!;
        const p = this.def.pieces[i]!;
        if (p.source !== 'site' || this.stage[i] !== 'planned' || !this.supportsIn(i)) continue;
        this.cast = { index: i, dur: CAST_FIXED_MIN + CAST_PER_M3 * p.concreteM3, done: 0 };
        this.startedAt[i] = t;
        this.set(i, 'lifting');
        this.event(host, 'info', `In-situ crew started casting ${p.mark}`, i);
        break;
      }
    }
  }

  /** What the crane would lift next if it were on site: grouped by kind and where it comes from. */
  waitingFor(): SiteState['waiting'] {
    if (this.nextLift() !== undefined) return null;
    const win = this.window();
    const offSite = win.filter((i) => !ON_SITE.has(this.stage[i]!) && this.def.pieces[i]!.source !== 'site');
    let need = offSite.filter((i) => this.def.pieces[i]!.restsOn.every((s) => ON_SITE.has(this.stage[s]!)));
    if (!need.length) need = offSite;
    if (!need.length) return null;
    const groups = new Map<string, { kind: SitePieceKind; n: number; from: 'factory' | 'supplier' }>();
    for (const i of need) {
      const p = this.def.pieces[i]!;
      const from = p.source === 'supplier' ? 'supplier' : 'factory';
      const g = groups.get(`${from}:${p.kind}`) ?? { kind: p.kind, n: 0, from };
      g.n++;
      groups.set(`${from}:${p.kind}`, g);
    }
    const kinds = [...groups.values()].sort((a, b) =>
      a.from === b.from ? KIND_RANK[a.kind] - KIND_RANK[b.kind] || b.n - a.n : a.from === 'factory' ? -1 : 1,
    );
    const factory = kinds.filter((k) => k.from === 'factory').reduce((a, k) => a + k.n, 0);
    const supplier = kinds.filter((k) => k.from === 'supplier').reduce((a, k) => a + k.n, 0);
    const list = (from: 'factory' | 'supplier') => {
      const ks = kinds.filter((k) => k.from === from).slice(0, 2);
      const words = ks.map((k) => `${k.n} ${k.n === 1 ? sitePiecePlural[k.kind].replace(/s$/, '') : sitePiecePlural[k.kind]}`);
      return words.join(' and ');
    };
    const text =
      factory > 0
        ? `Waiting for ${list('factory')} from the factory`
        : `Waiting for ${list('supplier')} from the steel supplier`;
    return { text, factory, supplier, kinds };
  }

  /** Pieces the next stretch of erection needs that are still at the plant (ordered, in production, in the yard). */
  waitingOnFactory(): number {
    let n = 0;
    for (const i of this.window()) {
      const s = this.stage[i]!;
      if (this.def.pieces[i]!.source === 'factory' && (s === 'ordered' || s === 'inFactory')) n++;
    }
    return n;
  }

  liftState(): SiteState['lift'] {
    const l = this.lift;
    if (!l) return undefined;
    const p = Math.min(1, l.done / l.dur);
    let a = 0;
    for (const [phase, b] of LIFT_PHASES) {
      if (p <= b) return { index: l.index, phase, progress: p, phaseProgress: (p - a) / (b - a) };
      a = b;
    }
    return { index: l.index, phase: 'fix', progress: 1, phaseProgress: 1 };
  }

  /** Forecast finish at the recent pace (pieces per day over the last few days). */
  forecast(t: number): number | null {
    const remaining = this.n - this.countInstalled();
    if (remaining <= 0) return this.finishedAt;
    const recent = this.perDay.slice(-3);
    const days = recent.length + (minuteOfDay(t) - this.def.shift.startHour * 60) / ((this.def.shift.endHour - this.def.shift.startHour) * 60);
    const done = recent.reduce((a, b) => a + b, 0) + this.installedToday;
    if (days < 0.5 || done <= 0) return null;
    const rate = done / Math.max(0.5, Math.min(recent.length + 1, days));
    return t + (remaining / rate) * MIN_PER_DAY;
  }

  countInstalled(): number {
    let n = 0;
    for (let i = 0; i < this.n; i++) if (this.stage[i] === 'installed') n++;
    return n;
  }

  private cache?: {
    version: number;
    arrays: Pick<SiteState, 'stage' | 'castAt' | 'stackedAt' | 'deliveredAt' | 'installedAt' | 'mold' | 'truck' | 'shippedAt' | 'factoryId' | 'before' | 'laydown'>;
    counts: Record<SitePieceStage, number>;
    zones: SiteState['zones'];
    byKind: SiteState['byKind'];
    waitingOnFactory: number;
    installed: number;
  };

  /** Public state. Per-piece arrays are copied only when something changed. */
  snapshot(t: number, trucks: { id: string; name: string; atSite: boolean; projectId?: string; pieces: number; progress: number }[]): SiteState {
    let c = this.cache;
    if (!c || c.version !== this.version) {
      const zones = this.def.zones.map((z) => ({ name: z.name, installed: 0, total: 0 }));
      const kinds = new Map<SitePieceKind, { kind: SitePieceKind; installed: number; total: number }>();
      let installed = 0;
      this.def.pieces.forEach((p, i) => {
        const done = this.stage[i] === 'installed';
        const z = zones[p.zone]!;
        z.total++;
        const k = kinds.get(p.kind) ?? { kind: p.kind, installed: 0, total: 0 };
        k.total++;
        if (done) {
          z.installed++;
          k.installed++;
          installed++;
        }
        kinds.set(p.kind, k);
      });
      c = this.cache = {
        version: this.version,
        arrays: {
          stage: this.stage.slice(),
          castAt: this.castAt.slice(),
          stackedAt: this.stackedAt.slice(),
          deliveredAt: this.deliveredAt.slice(),
          installedAt: this.installedAt.slice(),
          mold: this.mold.slice(),
          truck: this.truck.slice(),
          shippedAt: this.shippedAt.slice(),
          factoryId: this.factoryId.slice(),
          before: this.before.slice(),
          laydown: this.laydown.slice(),
        },
        counts: this.counts(),
        zones,
        byKind: [...kinds.values()],
        waitingOnFactory: this.waitingOnFactory(),
        installed,
      };
    }
    const on = this.onShift(t);
    const deliveries: SiteState['deliveries'] = trucks
      .filter((tr) => tr.atSite && tr.projectId === this.def.projectId)
      .map((tr) => ({ id: tr.id, name: tr.name, source: 'factory' as const, pieces: tr.pieces, progress: tr.progress }));
    if (this.supplierTruck) {
      const s = this.supplierTruck;
      deliveries.push({ id: `${this.def.id}-steel`, name: 'Steel supplier', source: 'supplier', pieces: s.pieces, progress: Math.min(1, (t - s.from) / (s.to - s.from)) });
    }
    const waiting = !this.lift && on && this.head < this.n ? this.waitingFor() : null;
    return {
      id: this.def.id,
      opened: this.opened,
      openedAt: this.openedAt,
      ...c.arrays,
      lift: this.liftState(),
      crane: {
        status: this.lift ? 'lifting' : !on ? 'offShift' : waiting ? 'waiting' : 'idle',
        liftsToday: this.liftsToday,
        utilization: this.util,
      },
      casting: this.cast ? { index: this.cast.index, progress: Math.min(1, this.cast.done / this.cast.dur) } : undefined,
      onShift: on,
      deliveries,
      counts: c.counts,
      installedToday: this.installedToday,
      installedYesterday: this.installedYesterday,
      complete: c.installed / this.n,
      completeWeight: this.totalWeight > 0 ? this.installedWeight / this.totalWeight : 0,
      forecastAt: this.forecast(t),
      waiting,
      waitingOnFactory: c.waitingOnFactory,
      waitedTodayMin: this.waitedTodayMin,
      waitedTotalMin: this.waitedTotalMin,
      finishedAt: this.finishedAt,
      zones: c.zones,
      byKind: c.byKind,
      events: this.events.slice(),
      version: this.version,
    };
  }

  counts(): Record<SitePieceStage, number> {
    const c = Object.fromEntries(STAGES.map((s) => [s, 0])) as Record<SitePieceStage, number>;
    for (const s of this.stage) c[s]++;
    return c;
  }
}
