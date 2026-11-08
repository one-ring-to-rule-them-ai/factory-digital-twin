/**
 * The company's events in SQLite (one file), and the plant's state built from them.
 * The state is built once when the store opens, then kept up to date as events are added.
 * Rows from before (other event types) stay in the file and are not read.
 */
import Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { personNow } from './person';
import { GRAFIK_EVENTS, applyGrafik, buildGrafik, type GrafikEvent, type GrafikState, type NewGrafikEvent } from '@/grafik/model';

interface Row {
  id: number;
  at: string;
  t: number;
  type: string;
  data: string;
  who: string;
  why: string | null;
  by: string | null;
}

const grafikRow = (r: Row): GrafikEvent => ({ id: r.id, at: r.at, type: r.type, data: JSON.parse(r.data), who: r.who, ...(r.why ? { why: r.why } : {}), ...(r.by ? { by: r.by } : {}) }) as GrafikEvent;

export type Role = 'factory' | 'site' | 'ceo';

/** A person who can sign in. Their role decides what they see and may change. */
export interface User {
  id: string;
  name: string;
  role: Role;
  /** Their job in their own company's words (Founder, Project Manager); free text. */
  title: string;
  /** A site manager's projects; empty means all. */
  projects: string[];
  /** The secret in their sign-in link. */
  token: string;
  active: boolean;
  at: string;
}

interface UserRow { id: string; name: string; role: Role; title: string | null; projects: string; token: string; active: number; at: string }
const userRow = (r: UserRow): User => ({ ...r, title: r.title ?? '', projects: JSON.parse(r.projects), active: !!r.active });

export type InterviewStatus = 'going' | 'done';

/** What one person's interview found, kept as Claude fills it in. */
export interface InterviewResult {
  /** Their job, in their words. */
  role?: string;
  team?: { name: string; title: string }[];
  /** Their daily report: each field and where it stands. */
  report?: { field: string; state: 'confirmed' | 'new' | 'unused' | 'open'; note?: string }[];
  /** The schedules and Excel files they keep. */
  sheets?: string[];
  /** Who asks whom for what, and where it waits. */
  handoffs?: string[];
  /** Acts, photos, sign-offs each step needs. */
  documents?: string[];
  /** Where they wait or lose days. */
  problems?: string[];
  /** One or two lines for the owner. */
  summary?: string;
}

export interface Interview {
  user: string;
  /** Claude's conversation, to continue it. */
  session: string | null;
  status: InterviewStatus;
  result: InterviewResult;
  /** The chat as the person saw it. */
  messages: { role: 'claude' | 'person'; text: string; choices?: string[] }[];
  at: string;
}

export interface Suggestion {
  id: string;
  /** The person whose interview named them. */
  by: string;
  name: string;
  title: string;
  role: Role;
  note: string;
  status: 'ask' | 'added' | 'skipped';
  at: string;
}

/** A Buildable share link, read and checked when it was given. */
export interface BuildableLink {
  ref: string;
  /** https://app.buildable.to */
  base: string;
  token: string;
  /** The project's id in Buildable. */
  sess: string;
  name: string;
  rev: number;
  at: string;
  who: string;
}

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
      CREATE TABLE IF NOT EXISTS buildable_links (
        ref   TEXT PRIMARY KEY,
        base  TEXT NOT NULL,
        token TEXT NOT NULL,
        sess  TEXT NOT NULL,
        name  TEXT NOT NULL,
        rev   INTEGER NOT NULL,
        at    TEXT NOT NULL,
        who   TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS users (
        id       TEXT PRIMARY KEY,
        name     TEXT NOT NULL,
        role     TEXT NOT NULL,
        projects TEXT NOT NULL,
        token    TEXT NOT NULL UNIQUE,
        active   INTEGER NOT NULL,
        at       TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS sessions (
        token TEXT PRIMARY KEY,
        user  TEXT NOT NULL,
        at    TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS interviews (
        user     TEXT PRIMARY KEY,
        session  TEXT,
        status   TEXT NOT NULL,
        result   TEXT NOT NULL,
        messages TEXT NOT NULL,
        at       TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS suggestions (
        id     TEXT PRIMARY KEY,
        by     TEXT NOT NULL,
        name   TEXT NOT NULL,
        title  TEXT NOT NULL,
        role   TEXT NOT NULL,
        note   TEXT NOT NULL,
        status TEXT NOT NULL,
        at     TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS buildable_sheets (
        ref  TEXT NOT NULL,
        rev  INTEGER NOT NULL,
        occ  TEXT NOT NULL,
        at   TEXT NOT NULL,
        svg  BLOB NOT NULL,
        PRIMARY KEY (ref, rev, occ)
      );
    `);
    // The person behind each change, added after the first files were made.
    if (!(this.db.prepare(`PRAGMA table_info(events)`).all() as { name: string }[]).some((c) => c.name === 'by')) this.db.exec(`ALTER TABLE events ADD COLUMN by TEXT`);
    // Job titles, added after the first people were made.
    if (!(this.db.prepare(`PRAGMA table_info(users)`).all() as { name: string }[]).some((c) => c.name === 'title')) this.db.exec(`ALTER TABLE users ADD COLUMN title TEXT`);
    this.grafikCurrent = buildGrafik(this.grafikEvents());
  }

  users(): User[] {
    return (this.db.prepare(`SELECT * FROM users ORDER BY at`).all() as UserRow[]).map(userRow);
  }

  hasUsers(): boolean {
    return !!this.db.prepare(`SELECT 1 FROM users LIMIT 1`).get();
  }

  user(id: string): User | null {
    const r = this.db.prepare(`SELECT * FROM users WHERE id = ?`).get(id) as UserRow | undefined;
    return r ? userRow(r) : null;
  }

  userByToken(token: string): User | null {
    const r = this.db.prepare(`SELECT * FROM users WHERE token = ? AND active = 1`).get(token) as UserRow | undefined;
    return r ? userRow(r) : null;
  }

  saveUser(u: User) {
    this.db.prepare(`INSERT OR REPLACE INTO users (id, name, role, title, projects, token, active, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(u.id, u.name, u.role, u.title, JSON.stringify(u.projects), u.token, u.active ? 1 : 0, u.at);
    // A new link, or a person turned off, signs them out everywhere.
    this.db.prepare(`DELETE FROM sessions WHERE user = ? AND ? = 0`).run(u.id, u.active ? 1 : 0);
  }

  dropSessions(user: string) {
    this.db.prepare(`DELETE FROM sessions WHERE user = ?`).run(user);
  }

  addSession(token: string, user: string) {
    this.db.prepare(`INSERT INTO sessions (token, user, at) VALUES (?, ?, ?)`).run(token, user, new Date().toISOString());
  }

  sessionUser(token: string): User | null {
    const r = this.db.prepare(`SELECT u.* FROM sessions s JOIN users u ON u.id = s.user WHERE s.token = ? AND u.active = 1`).get(token) as UserRow | undefined;
    return r ? userRow(r) : null;
  }

  dropSession(token: string) {
    this.db.prepare(`DELETE FROM sessions WHERE token = ?`).run(token);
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
    const ins = this.db.prepare(`INSERT INTO events (at, t, type, data, who, why, by) VALUES (?, ?, ?, ?, ?, ?, ?)`);
    const at = new Date().toISOString();
    const by = personNow();
    const out: GrafikEvent[] = [];
    this.db.transaction(() => {
      for (const e of events) {
        if (!(GRAFIK_EVENTS as readonly string[]).includes(e.type)) throw new Error(`Not a calendar event: ${e.type}`);
        const r = ins.run(at, 0, e.type, JSON.stringify(e.data), who, e.why ?? null, by);
        const ev = { id: Number(r.lastInsertRowid), at, type: e.type, data: e.data, who, ...(e.why ? { why: e.why } : {}), ...(by ? { by } : {}) } as GrafikEvent;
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
  /** The Buildable share link of a Buildable project (by its id in the twin, e.g. ponichala). */
  link(ref: string): BuildableLink | null {
    return (this.db.prepare(`SELECT ref, base, token, sess, name, rev, at, who FROM buildable_links WHERE ref = ?`).get(ref) as BuildableLink | undefined) ?? null;
  }

  links(): BuildableLink[] {
    return this.db.prepare(`SELECT ref, base, token, sess, name, rev, at, who FROM buildable_links ORDER BY ref`).all() as BuildableLink[];
  }

  setLink(l: BuildableLink) {
    this.db.prepare(`INSERT OR REPLACE INTO buildable_links (ref, base, token, sess, name, rev, at, who) VALUES (@ref, @base, @token, @sess, @name, @rev, @at, @who)`).run(l);
  }

  /** A drawing Buildable drew for a piece, kept by the project's revision. */
  sheet(ref: string, rev: number, occ: string): Buffer | null {
    return ((this.db.prepare(`SELECT svg FROM buildable_sheets WHERE ref = ? AND rev = ? AND occ = ?`).get(ref, rev, occ) as { svg: Buffer } | undefined)?.svg) ?? null;
  }

  keepSheet(ref: string, rev: number, occ: string, svg: Buffer) {
    this.db.prepare(`INSERT OR REPLACE INTO buildable_sheets (ref, rev, occ, at, svg) VALUES (?, ?, ?, ?, ?)`).run(ref, rev, occ, new Date().toISOString(), svg);
  }

  /** A person's interview (server/interview), or null before it starts. */
  interview(user: string): Interview | null {
    const r = this.db.prepare(`SELECT * FROM interviews WHERE user = ?`).get(user) as { user: string; session: string | null; status: InterviewStatus; result: string; messages: string; at: string } | undefined;
    return r ? { user: r.user, session: r.session, status: r.status, result: JSON.parse(r.result), messages: JSON.parse(r.messages), at: r.at } : null;
  }

  interviews(): Interview[] {
    return (this.db.prepare(`SELECT user FROM interviews`).all() as { user: string }[]).map((r) => this.interview(r.user)!);
  }

  saveInterview(i: Interview) {
    this.db.prepare(`INSERT OR REPLACE INTO interviews (user, session, status, result, messages, at) VALUES (?, ?, ?, ?, ?, ?)`).run(i.user, i.session, i.status, JSON.stringify(i.result), JSON.stringify(i.messages), new Date().toISOString());
  }

  /** People an interview named, waiting for the owner's yes. */
  suggestions(): Suggestion[] {
    return this.db.prepare(`SELECT * FROM suggestions ORDER BY at`).all() as Suggestion[];
  }

  saveSuggestion(s: Suggestion) {
    this.db.prepare(`INSERT OR REPLACE INTO suggestions (id, by, name, title, role, note, status, at) VALUES (@id, @by, @name, @title, @role, @note, @status, @at)`).run(s);
  }

  close() {
    this.db.close();
  }
}
