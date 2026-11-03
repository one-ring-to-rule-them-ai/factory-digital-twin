/**
 * The plant calendar in the app: its state comes from the server (/api/company/grafik) and every
 * change goes there as events; nothing is kept only in the browser. While the calendar is open
 * the state is re-read every few seconds, so a change Claude makes shows up at once.
 */
import { create } from 'zustand';
import type { TypeId } from '@/data/realPlant';
import type { DayItem, DocKind, GrafikMode, GrafikState, JournalInfo, MissReason, NewGrafikEvent, ProjectInput } from './model';
import type { Side } from './elements';

const API = 'api/company/grafik';
const POLL_MS = 3000;

/** Who the app's changes are written as (the plant head's screen sets 'vakho'). */
let who = 'owner';
/** Who is writing: a named person (?factory), else the place they work from. */
const actor = (side: Side) => (who === 'owner' ? side : who);
export const setWho = (w: string) => {
  who = w;
};

export interface BuildableSummary {
  id: string;
  name: string;
  fullName: string;
  pieces: number;
  plantPieces: number;
  m3: number;
  byType: { type: TypeId; n: number }[];
  inPlan: boolean;
}

export interface JournalPreview {
  kind: 'journal';
  file: string;
  lastDate: string | null;
  rows: number;
  problems: string[];
  pace: JournalInfo['pace'];
  most: JournalInfo['most'];
  made: number;
  finished: string[];
  projects: { id: string; name: string; left: number; total: number; lastCast: string | null }[];
}

export interface QueuePreview {
  kind: 'queue';
  file: string;
  problems: string[];
  projects: { name: string; total: number; match: string | null; matchName: string | null; types: TypeId[]; newTypes: TypeId[] }[];
}

export type Preview = JournalPreview | QueuePreview;

interface GrafikStore {
  state: GrafikState | null;
  status: 'loading' | 'ready' | 'offline';
  /** What the server is doing ("ინახება…"), or null. */
  busy: string | null;
  error: string | null;
  /** The last change, for the "saved" note. */
  saved: number;
  load(): Promise<void>;
  /** With `undoText` the change shows in the toast, with a way back. */
  add(events: NewGrafikEvent[], label?: string, undoText?: string): Promise<GrafikState | null>;
  start(mode: GrafikMode): Promise<boolean>;
  read(kind: 'journal' | 'queue', file: File): Promise<{ preview: Preview; data: string } | null>;
  save(kind: 'journal' | 'queue', file: string, data: string, pick?: { name: string; into: string | null }[]): Promise<boolean>;
  buildable(): Promise<BuildableSummary[]>;
  buildableProject(id: string, due: string | null): Promise<ProjectInput | null>;
  clearError(): void;
  /** What just changed, with a way back. */
  toast: { text: string; canUndo: boolean; seq: number } | null;
  /** Changes this person can take back, newest last. */
  undoStack: { ids: number[]; text: string }[];
  say(text: string, canUndo?: boolean): void;
  dismiss(): void;
  undo(): Promise<void>;
  setElements(input: { side: Side; project: string; ids: string[]; status: number; date?: string }): Promise<{ changed: number; skipped: number; same: number } | null>;
  setDefect(input: { side: Side; project: string; ids: string[]; on: boolean; date?: string; note?: string }): Promise<{ changed: number } | null>;
  closeFactory(items: { project: string; type: TypeId; done: number; reason?: MissReason }[], added?: DayItem[]): Promise<{ closed: string; today: string; items: { done: number; planned: number }[]; moved: { id: string; before: string | null; after: string | null; days: number | null }[] } | null>;
  closeSite(project: string, items: { kind: 'receive' | 'install' | 'fix'; type: TypeId; done: number; reason?: string }[]): Promise<{ closed: string; today: string; items: { done: number; planned: number }[] } | null>;
  ship(project: string, type: TypeId, n: number): Promise<{ changed: number } | null>;
  /** Keep a file and put it on elements. */
  addDoc(input: { side: Side; project: string; ids: string[]; kind: DocKind; file: File; date: string }): Promise<boolean>;
  removeDoc(input: { side: Side; project: string; ids: string[]; file: string; name: string }): Promise<boolean>;
  /** A plan change waits for a person. */
  propose(side: Side, note: string, events: NewGrafikEvent[]): Promise<boolean>;
  decide(side: Side, use: boolean): Promise<boolean>;
}

type Added = { state: GrafikState; added: number[] };

/** Big photos from a phone go in at a sensible size. */
async function shrink(file: File): Promise<{ name: string; type: string; data: string }> {
  const raw = { name: file.name, type: file.type || 'application/octet-stream' };
  if (/^image\/(jpeg|png|webp)$/.test(file.type) && file.size > 1_500_000) {
    try {
      const bitmap = await createImageBitmap(file);
      const k = Math.min(1, 2200 / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(bitmap.width * k);
      canvas.height = Math.round(bitmap.height * k);
      canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.85));
      if (blob) return { name: file.name.replace(/\.\w+$/, '.jpg'), type: 'image/jpeg', data: await base64(new File([blob], file.name)) };
    } catch {
      // Keep the original if the browser cannot read it.
    }
  }
  return { ...raw, data: await base64(file) };
}

/** Keep a file on the server; its id goes on elements, or in a message to Claude. */
export async function uploadFile(file: File): Promise<{ file: string; name: string; type: string; size: number }> {
  if (file.size > 40 * 1024 * 1024) throw new Error('ფაილი ძალიან დიდია.');
  const body = await shrink(file);
  const r = await post<{ file: { file: string; name: string; type: string; size: number } }>('/files', body);
  return r.file;
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const r = await fetch(`${API}${path}`, { ...init, headers: { 'content-type': 'application/json', ...init?.headers } });
  if (!r.ok) {
    let msg = `${r.status}`;
    try {
      msg = ((await r.json()) as { error?: string }).error ?? msg;
    } catch {
      // not JSON
    }
    throw new Error(msg);
  }
  return (await r.json()) as T;
}
const post = <T,>(path: string, body: unknown) => call<T>(path, { method: 'POST', body: JSON.stringify(body) });

function base64(file: File): Promise<string> {
  return new Promise((done, fail) => {
    const r = new FileReader();
    r.onload = () => done(String(r.result).split(',')[1] ?? '');
    r.onerror = () => fail(new Error('ფაილი ვერ წავიკითხე'));
    r.readAsDataURL(file);
  });
}

export const useGrafik = create<GrafikStore>()((set, get) => {
  async function change<T>(label: string, fn: () => Promise<T>): Promise<T | null> {
    set({ busy: label, error: null });
    try {
      const r = await fn();
      set({ busy: null });
      return r;
    } catch (err) {
      set({ busy: null, error: (err as Error).message || 'რაღაც არ გამოვიდა' });
      return null;
    }
  }
  const put = (state: GrafikState) => set({ state, status: 'ready', saved: Date.now() });

  let toastSeq = 0;
  /** A change that can be taken back: keep its events, show what happened. */
  const done = (r: Added, text: string) => {
    put(r.state);
    if (r.added.length) set((x) => ({ undoStack: [...x.undoStack, { ids: r.added, text }].slice(-30) }));
    set({ toast: { text, canUndo: r.added.length > 0, seq: ++toastSeq } });
  };

  return {
    state: null,
    status: 'loading',
    busy: null,
    error: null,
    saved: 0,
    toast: null,
    undoStack: [],
    clearError: () => set({ error: null }),
    say: (text, canUndo = false) => set({ toast: { text, canUndo, seq: ++toastSeq } }),
    dismiss: () => set({ toast: null }),
    undo: async () => {
      // Your own change, or the one Claude just made.
      const b = get().state?.lastBatch;
      const last = get().undoStack.at(-1) ?? (b?.who === 'claude' ? { ids: b.ids, text: 'Claude-ის ცვლილება' } : undefined);
      if (!last) return;
      const r = await change('უქმდება', () => post<Added>('/undo', { ids: last.ids, who: 'owner' }));
      if (!r) return;
      put(r.state);
      set((x) => ({ undoStack: x.undoStack.filter((u) => u.ids !== last.ids), toast: { text: `გაუქმდა: ${last.text}`, canUndo: false, seq: ++toastSeq } }));
    },
    setElements: async (input) => {
      const r = await change('ინახება', () => post<Added & { changed: number; skipped: number; same: number }>('/elements', { ...input, who: actor(input.side) }));
      if (r) done(r, `${r.changed} ელემენტი შეიცვალა${r.skipped ? `, ${r.skipped} უცვლელი დარჩა` : ''}`);
      return r;
    },
    setDefect: async ({ side, ...input }) => {
      const r = await change('ინახება', () => post<Added & { changed: number }>('/defect', { ...input, who: actor(side) }));
      if (r) done(r, `${input.on ? 'დეფექტურად მონიშვნა' : 'დეფექტის მოხსნა'} (${r.changed} ელემენტი)`);
      return r;
    },
    closeFactory: async (items, added) => {
      const r = await change('დღე იხურება', () => post<Added & { closed: string; today: string; items: { done: number; planned: number }[]; moved: { id: string; before: string | null; after: string | null; days: number | null }[] }>('/close', { side: 'factory', items, ...(added?.length ? { added } : {}), who: actor('factory') }));
      if (r) done(r, 'დღე დაიხურა');
      return r;
    },
    closeSite: async (project, items) => {
      const r = await change('დღე იხურება', () => post<Added & { closed: string; today: string; items: { done: number; planned: number }[] }>('/close', { side: 'site', project, items, who: actor('site') }));
      if (r) {
        const all = r.items.reduce((a, x) => a + x.planned, 0);
        const did = r.items.reduce((a, x) => a + x.done, 0);
        done(r, `ობიექტის დღე დაიხურა: ${did}/${all} შესრულდა${did < all ? '; დარჩენილი გეგმაში დაბრუნდა' : ''}`);
      }
      return r;
    },
    ship: async (project, type, n) => {
      const r = await change('ინახება', () => post<Added & { changed: number }>('/ship', { project, type, n, who: actor('factory') }));
      if (r) done(r, `გაგზავნა (${r.changed} ელემენტი)`);
      return r;
    },
    addDoc: async ({ side, project, ids, kind, file, date }) => {
      const r = await change('ფაილი იტვირთება', async () => {
        const f = await uploadFile(file);
        return post<Added>('/events', { who: actor(side), events: [{ type: 'grafik.doc', data: { project, ids, doc: { ...f, kind, date } } }] });
      });
      if (r) done(r, `ფაილი დაემატა: ${file.name}${ids.length > 1 ? ` (${ids.length} ელემენტი)` : ''}`);
      return !!r;
    },
    removeDoc: async ({ side, project, ids, file, name }) => {
      const r = await change('ინახება', () => post<Added>('/events', { who: actor(side), events: [{ type: 'grafik.docRemoved', data: { project, ids, file } }] }));
      if (r) done(r, `ფაილი მოიხსნა: ${name}`);
      return !!r;
    },
    propose: async (side, note, events) => {
      const r = await change('მზადდება', () => post<Added>('/draft', { note, events, who: actor(side) }));
      if (r) put(r.state);
      return !!r;
    },
    decide: async (side, use) => {
      const r = await change(use ? 'გეგმა იცვლება' : 'უქმდება', () => post<Added>('/events', { who: actor(side), events: [{ type: use ? 'grafik.draftUsed' : 'grafik.draftDropped', data: {} }] }));
      if (!r) return false;
      if (use) done(r, 'ცვლილება დადასტურდა');
      else {
        put(r.state);
        set({ toast: { text: 'ცვლილება გაუქმდა. გეგმა არ შეცვლილა.', canUndo: false, seq: ++toastSeq } });
      }
      return true;
    },
    load: async () => {
      try {
        const have = get().state?.lastEventId;
        const r = await call<{ state?: GrafikState; same?: boolean }>(have ? `?have=${have}` : '');
        if (r.state) set({ state: r.state });
        if (get().status !== 'ready') set({ status: 'ready' });
      } catch {
        set({ status: 'offline' });
      }
    },
    add: async (events, label = 'ინახება', undoText) => {
      const r = await change(label, () => post<Added>('/events', { who, events }));
      if (r && undoText) done(r, undoText);
      else if (r) put(r.state);
      return r?.state ?? null;
    },
    start: async (mode) => {
      const r = await change('თავიდან ვიწყებთ', () => post<{ state: GrafikState }>('/start', { mode, who }));
      if (r) put(r.state);
      return !!r;
    },
    read: async (kind, file) => {
      if (!/\.xlsx$/i.test(file.name)) {
        set({ error: 'საჭიროა Excel-ის ფაილი (.xlsx)' });
        return null;
      }
      const r = await change('ფაილს ვკითხულობ', async () => {
        const data = await base64(file);
        const { preview } = await post<{ preview: Preview }>('/import', { kind, file: file.name, data, save: false });
        return { preview, data };
      });
      return r;
    },
    save: async (kind, file, data, pick) => {
      const r = await change('ინახება', () => post<{ state: GrafikState }>('/import', { kind, file, data, save: true, ...(pick ? { pick } : {}), who }));
      if (r) put(r.state);
      return !!r;
    },
    buildable: () => call<BuildableSummary[]>('/buildable'),
    buildableProject: async (id, due) => {
      try {
        return await call<ProjectInput>(`/buildable/${id}${due ? `?due=${due}` : ''}`);
      } catch (err) {
        set({ error: (err as Error).message });
        return null;
      }
    },
  };
});

/** Re-read the state while the calendar is open. Returns a stop function. */
export function pollGrafik(): () => void {
  void useGrafik.getState().load();
  const timer = setInterval(() => !document.hidden && void useGrafik.getState().load(), POLL_MS);
  return () => clearInterval(timer);
}
