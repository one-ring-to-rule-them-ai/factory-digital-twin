/**
 * The company's events in SQLite (one file), and the plant's state built from them.
 * The state is built once when the store opens, then kept up to date as events are added.
 * Rows from before (other event types) stay in the file and are not read.
 */
import Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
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

const grafikRow = (r: Row): GrafikEvent => ({ id: r.id, at: r.at, type: r.type, data: JSON.parse(r.data), who: r.who, ...(r.why ? { why: r.why } : {}) }) as GrafikEvent;

export class CompanyStore {
  private readonly db: Database.Database;
  private grafikCurrent: GrafikState;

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
    `);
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
        const r = ins.run(at, 0, e.type, JSON.stringify(e.data), who, e.why ?? null);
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
  close() {
    this.db.close();
  }
}
