/**
 * The company's events in SQLite (one file), and the current state built from them.
 * The state is built once when the store opens, then kept up to date as events are added.
 */
import Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import type { CompanyEvent, CompanyState, NewEvent } from '@/company/types';
import type { StoredPlan } from '@/company/plans';
import { apply, buildState } from '@/company/model';
import { GRAFIK_EVENTS, applyGrafik, buildGrafik, type GrafikEvent, type GrafikState, type NewGrafikEvent } from '@/grafik/model';

interface Row {
  id: number;
  at: string;
  t: number;
  type: string;
  data: string;
  who: string;
  why: string | null;
}

const fromRow = (r: Row): CompanyEvent =>
  ({ id: r.id, at: r.at, t: r.t, type: r.type, data: JSON.parse(r.data), who: r.who, ...(r.why ? { why: r.why } : {}) }) as CompanyEvent;

/** The plant calendar's events (გეგმა-გრაფიკი) live in the same table, folded on their own. */
const NOT_GRAFIK = `type NOT LIKE 'grafik.%'`;
const grafikRow = (r: Row): GrafikEvent => ({ id: r.id, at: r.at, type: r.type, data: JSON.parse(r.data), who: r.who, ...(r.why ? { why: r.why } : {}) }) as GrafikEvent;

export class CompanyStore {
  private readonly db: Database.Database;
  private current: CompanyState;
  private grafikCurrent: GrafikState;
  private readonly listeners = new Set<(e: CompanyEvent[]) => void>();

  /** `file` is a path, or ':memory:' (tests). */
  constructor(file: string) {
    if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
    this.db = new Database(file);
    this.db.pragma('journal_mode = WAL');
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS events (
        id   INTEGER PRIMARY KEY AUTOINCREMENT,
        at   TEXT    NOT NULL,
        t    INTEGER NOT NULL,
        type TEXT    NOT NULL,
        data TEXT    NOT NULL,
        who  TEXT    NOT NULL,
        why  TEXT
      );
      CREATE INDEX IF NOT EXISTS events_type ON events(type);
      CREATE TABLE IF NOT EXISTS grafik_files (
        id   TEXT PRIMARY KEY,
        at   TEXT NOT NULL,
        name TEXT NOT NULL,
        type TEXT NOT NULL,
        size INTEGER NOT NULL,
        data BLOB NOT NULL
      );
      CREATE TABLE IF NOT EXISTS plans (
        id   TEXT PRIMARY KEY,
        at   TEXT NOT NULL,
        data TEXT NOT NULL
      );
    `);
    this.current = buildState(this.since(this.lastStartId()));
    this.grafikCurrent = buildGrafik(this.grafikEvents());
  }

  /** The plant calendar's events since its newest start, oldest first. */
  grafikEvents(): GrafikEvent[] {
    const start = this.db.prepare(`SELECT max(id) AS id FROM events WHERE type = 'grafik.started'`).get() as { id: number | null };
    return (this.db.prepare(`SELECT * FROM events WHERE id >= ? AND type LIKE 'grafik.%' ORDER BY id`).all(start.id ?? 0) as Row[]).map(grafikRow);
  }

  grafik(): GrafikState {
    return this.grafikCurrent;
  }

  /** Add plant calendar events (in one transaction). */
  addGrafik(events: NewGrafikEvent[], who: string): GrafikEvent[] {
    const ins = this.db.prepare(`INSERT INTO events (at, t, type, data, who, why) VALUES (?, ?, ?, ?, ?, ?)`);
    const at = new Date().toISOString();
    const out: GrafikEvent[] = [];
    this.db.transaction(() => {
      for (const e of events) {
        if (!(GRAFIK_EVENTS as readonly string[]).includes(e.type)) throw new Error(`Not a calendar event: ${e.type}`);
        const r = ins.run(at, Math.round(this.current.now), e.type, JSON.stringify(e.data), who, e.why ?? null);
        const ev = { id: Number(r.lastInsertRowid), at, type: e.type, data: e.data, who, ...(e.why ? { why: e.why } : {}) } as GrafikEvent;
        this.grafikCurrent = e.type === 'grafik.started' ? applyGrafik(buildGrafik([]), ev) : applyGrafik(this.grafikCurrent, ev);
        out.push(ev);
      }
      // An undo changes the past: the state is built again without those events.
      if (out.some((e) => e.type === 'grafik.undo')) this.grafikCurrent = buildGrafik(this.grafikEvents());
    })();
    return out;
  }

  /** The newest batch of calendar changes still in force (added together), oldest first. */
  lastGrafikBatch(who?: string): GrafikEvent[] {
    const events = this.grafikEvents();
    const undone = new Set(events.flatMap((e) => (e.type === 'grafik.undo' ? (e.data as { ids: number[] }).ids : [])));
    const live = events.filter((e) => e.type !== 'grafik.undo' && e.type !== 'grafik.started' && !undone.has(e.id) && (!who || e.who === who));
    const last = live[live.length - 1];
    return last ? live.filter((e) => e.at === last.at && e.who === last.who) : [];
  }

  /** Keep a file (a photo or a passport on an element). */
  addFile(f: { id: string; name: string; type: string; data: Buffer }) {
    this.db.prepare(`INSERT INTO grafik_files (id, at, name, type, size, data) VALUES (?, ?, ?, ?, ?, ?)`).run(f.id, new Date().toISOString(), f.name, f.type, f.data.length, f.data);
  }

  file(id: string): { name: string; type: string; size: number; data: Buffer } | null {
    return (this.db.prepare(`SELECT name, type, size, data FROM grafik_files WHERE id = ?`).get(id) as { name: string; type: string; size: number; data: Buffer } | undefined) ?? null;
  }

  /** Id of the newest company.started event (0 if none): the state is built from there. */
  private lastStartId(): number {
    const r = this.db.prepare(`SELECT max(id) AS id FROM events WHERE type = 'company.started'`).get() as { id: number | null };
    return r.id ?? 0;
  }

  /** Events from id `from` on (inclusive), oldest first. */
  private since(from: number): CompanyEvent[] {
    return (this.db.prepare(`SELECT * FROM events WHERE id >= ? AND ${NOT_GRAFIK} ORDER BY id`).all(from) as Row[]).map(fromRow);
  }

  state(): CompanyState {
    return this.current;
  }

  /** Add events (in one transaction) and return them with their ids. */
  add(events: NewEvent[]): CompanyEvent[] {
    const ins = this.db.prepare(`INSERT INTO events (at, t, type, data, who, why) VALUES (?, ?, ?, ?, ?, ?)`);
    const out: CompanyEvent[] = [];
    const at = new Date().toISOString();
    this.db.transaction(() => {
      for (const e of events) {
        const t = Math.round(e.t ?? this.current.now);
        const r = ins.run(at, t, e.type, JSON.stringify(e.data), e.who, e.why ?? null);
        const ev = { id: Number(r.lastInsertRowid), at, t, type: e.type, data: e.data, who: e.who, ...(e.why ? { why: e.why } : {}) } as CompanyEvent;
        this.current = apply(this.current, ev);
        out.push(ev);
      }
    })();
    for (const l of this.listeners) l(out);
    return out;
  }

  /** Events of the current company (since its last start), after id `after`, oldest first. */
  events(opts: { after?: number; limit?: number; types?: string[] } = {}): CompanyEvent[] {
    const from = Math.max(this.current.started?.eventId ?? 0, (opts.after ?? -1) + 1);
    const types = opts.types?.length ? `AND type IN (${opts.types.map(() => '?').join(',')})` : '';
    const limit = Math.max(1, Math.min(10_000, opts.limit ?? 10_000));
    const rows = this.db
      .prepare(`SELECT * FROM events WHERE id >= ? AND ${NOT_GRAFIK} ${types} ORDER BY id LIMIT ?`)
      .all(from, ...(opts.types ?? []), limit) as Row[];
    return rows.map(fromRow);
  }

  /** Keep a plan (made by the calculator; events refer to it by id). */
  savePlan(p: StoredPlan) {
    this.db.prepare(`INSERT OR REPLACE INTO plans (id, at, data) VALUES (?, ?, ?)`).run(p.id, new Date().toISOString(), JSON.stringify(p));
  }

  plan(id: string): StoredPlan | null {
    const r = this.db.prepare(`SELECT data FROM plans WHERE id = ?`).get(id) as { data: string } | undefined;
    return r ? (JSON.parse(r.data) as StoredPlan) : null;
  }

  /**
   * Replace the current company's events of these types with `events` (the simulator's facts, when
   * a new version of the simulator plays the same decisions differently). Rebuilds the state.
   */
  replace(types: readonly string[], events: NewEvent[]) {
    const from = this.current.started?.eventId ?? 0;
    this.db.transaction(() => {
      this.db.prepare(`DELETE FROM events WHERE id >= ? AND type IN (${types.map(() => '?').join(',')})`).run(from, ...types);
    })();
    this.current = buildState(this.since(this.lastStartId()));
    if (events.length) this.add(events);
  }

  /** Called with each batch of new events. Returns an unsubscribe function. */
  onAdd(fn: (e: CompanyEvent[]) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  close() {
    this.db.close();
  }
}
