/**
 * The chat with Claude and its link to the server (server/agent.ts, /api/agent). The server
 * streams the answer as newline-delimited JSON. When Claude wants to change the company (apply a
 * plan, run days on), an approval card comes in and waits for the user's yes or no. Actions it
 * sends (open a screen, open a draft, read the company again) are carried out here.
 */
import { create } from 'zustand';
import { useTwinStore } from '@/store/useTwinStore';
import { usePlan } from '@/plan/usePlan';
import { useCompany } from '@/company/useCompany';
import { useCompanyUi } from '@/company/useCompanyUi';
import { GRAFIK_TABS, useGrafikUi, type GrafikTab } from '@/grafik/useGrafikUi';
import { elementIndex } from '@/grafik/elements';
import { projectData, type ProjectData } from '@/data/projectData';
import { typeById, TYPE_IDS } from '@/data/realPlant';
import { useGrafik } from '@/grafik/useGrafik';

export interface ChatMessage {
  id: number;
  role: 'user' | 'assistant' | 'approval';
  text: string;
  /** The answer ended with an error. */
  failed?: boolean;
  /** Approval cards: the server's id, what Claude wants to do and why, and the answer. */
  approval?: { id: string; title: string; detail?: string; answer: 'ask' | 'yes' | 'no' | 'sending' };
}

interface AgentState {
  open: boolean;
  messages: ChatMessage[];
  sessionId: string | null;
  busy: boolean;
  /** What Claude is doing now ("Reading the plan"). */
  doing: string | null;
  setOpen(open: boolean): void;
  send(text: string): Promise<void>;
  /** Answer an approval card. */
  answer(id: string, allow: boolean): Promise<void>;
  /** Start a new conversation. */
  reset(): void;
}

type AgentAction =
  | { type: 'show'; view: string; piece?: { site: string; mark: string }; plan?: string }
  | { type: 'draft'; planId: string }
  | { type: 'refresh' }
  | { type: 'grafik'; side?: string; tab?: string; project?: string; date?: string; mark?: string; typeName?: string; ids?: string };

let seq = 0;
let abort: AbortController | null = null;

/** The plant calendar on screen, for Claude: where, which day, which elements are selected. */
function grafikContext(g: ReturnType<typeof useGrafikUi.getState>) {
  const s = useGrafik.getState().state;
  const p = s?.projects.find((x) => x.id === g.project);
  const ids = [...g.selected];
  return [
    `plant calendar (გეგმა-გრაფიკი): ${g.dialog ? `${g.dialog.kind} dialog over ` : ''}${g.side === 'site' ? 'the site' : 'the factory'}, screen ${g.tab}`,
    p ? `project ${p.name}` : '',
    g.date ? `day on screen ${g.date} (not today)` : 'day on screen: today',
    ids.length ? `selected elements (${ids.length}): ${ids.slice(0, 20).join(',')}` : '',
    s?.draft ? `a draft is open: ${s.draft.notes.join('; ')}` : '',
  ]
    .filter(Boolean)
    .join('; ');
}

/** What is on screen and who is talking, for Claude. */
function context() {
  const s = useTwinStore.getState();
  const ui = useCompanyUi.getState().open;
  const g = useGrafikUi.getState();
  const view = g.open ? grafikContext(g) : ui && typeof ui === 'object' ? `draft:${ui.draft}` : ui === 'new' ? 'new project' : s.planOpen ? 'factory plan' : s.mapOpen ? 'map' : s.place;
  return { view, who: useCompany.getState().who };
}

/** Claude opens a screen for the user, on a day, with elements highlighted. */
async function showGrafik(a: Extract<AgentAction, { type: 'grafik' }>) {
  const ui = useGrafikUi.getState();
  await useGrafik.getState().load();
  const s = useGrafik.getState().state;
  ui.setOpen(true);
  const side = a.side === 'site' ? 'site' : 'factory';
  const tab = (GRAFIK_TABS as readonly string[]).includes(a.tab ?? '') ? (a.tab as GrafikTab) : a.mark || a.typeName || a.ids ? 'project' : 'today';
  ui.go(side, tab);
  const q = a.project?.toLowerCase();
  const p = q ? s?.projects.find((x) => x.id === q || x.name.toLowerCase() === q || x.name.toLowerCase().startsWith(q)) : s?.projects.find((x) => x.id === ui.project);
  if (p) ui.setProject(p.id);
  if (a.date && /^\d{4}-\d{2}-\d{2}$/.test(a.date)) ui.setDate(a.date);
  if (!p?.ref || !(a.mark || a.typeName || a.ids)) return;
  const data = projectData[p.ref] ?? (p.ref === 'nikora' ? ((await import('@/data/projects/nikora.json')).default as unknown as ProjectData) : null);
  if (!data) return;
  const idx = elementIndex(p.ref, data);
  const want = a.ids ? new Set(a.ids.split(/[,\s]+/)) : null;
  const type = TYPE_IDS.find((t) => t === a.typeName || typeById[t].name === a.typeName);
  const mark = a.mark?.toLowerCase();
  ui.select(idx.list.filter((e) => (!want || want.has(e.id)) && (!mark || e.mark.toLowerCase() === mark) && (!type || e.type === type)).map((e) => e.id), { fly: true });
}

export function runAction(a: AgentAction) {
  const twin = useTwinStore.getState();
  if (a.type === 'refresh') {
    void useGrafik.getState().load();
    return void useCompany.getState().load();
  }
  if (a.type === 'grafik') {
    void showGrafik(a);
    return;
  }
  if (a.type === 'show' && a.view.startsWith('grafik')) {
    const tab = a.view.split('-')[1] as string | undefined;
    const known = (GRAFIK_TABS as readonly string[]).includes(tab ?? '') ? (tab as GrafikTab) : 'all';
    useGrafikUi.getState().setOpen(true, known);
    void useGrafik.getState().load();
    return;
  }
  useGrafikUi.getState().setOpen(false);
  if (a.type === 'draft') {
    void useCompany.getState().load().then(() => useCompanyUi.getState().setOpen({ draft: a.planId }));
    return;
  }
  if (a.view === 'draft') {
    const id = a.plan ?? useCompany.getState().state?.drafts.at(-1)?.planId;
    if (id) useCompanyUi.getState().setOpen({ draft: id });
    return;
  }
  useCompanyUi.getState().setOpen(null);
  if (a.view === 'plan' || a.view === 'people') {
    usePlan.getState().setTab(a.view);
    twin.setPlanOpen(true);
  } else if (a.view === 'map') {
    twin.setPlanOpen(false);
    twin.setMapOpen(true);
  } else {
    twin.setPlanOpen(false);
    twin.setPlace(a.view === 'factory' ? 'factory' : a.view);
    if (a.piece) {
      const def = twin.factory.sites?.find((d) => d.id === a.piece!.site);
      const i = def?.pieces.findIndex((p) => p.mark.toLowerCase() === a.piece!.mark.toLowerCase()) ?? -1;
      if (i >= 0) useTwinStore.getState().select({ kind: 'sitePiece', id: `${a.piece.site}:${i}` });
    }
  }
}

export const useAgent = create<AgentState>()((set, get) => ({
  open: false,
  messages: [],
  sessionId: null,
  busy: false,
  doing: null,
  setOpen: (open) => set({ open }),
  reset: () => {
    abort?.abort();
    set({ messages: [], sessionId: null, busy: false, doing: null });
  },
  answer: async (id, allow) => {
    const mark = (answer: NonNullable<ChatMessage['approval']>['answer']) =>
      set((s) => ({ messages: s.messages.map((m): ChatMessage => (m.approval && m.approval.id === id ? { ...m, approval: { ...m.approval, answer } } : m)) }));
    mark('sending');
    try {
      const r = await fetch('api/agent/answer', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id, allow }) });
      if (!r.ok) throw new Error(String(r.status));
      mark(allow ? 'yes' : 'no');
    } catch {
      mark('ask');
    }
  },
  send: async (text) => {
    const message = text.trim();
    if (!message || get().busy) return;
    let answer: ChatMessage = { id: ++seq, role: 'assistant', text: '' };
    set((s) => ({ messages: [...s.messages, { id: ++seq, role: 'user', text: message }, answer], busy: true, doing: 'Thinking' }));
    const write = (patch: Partial<ChatMessage>) =>
      set((s) => ({ messages: s.messages.map((m) => (m.id === answer.id ? { ...m, ...patch } : m)) }));
    abort = new AbortController();
    let got = '';
    let any = false;
    try {
      const res = await fetch('api/agent', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ message, sessionId: get().sessionId ?? undefined, context: context() }),
        signal: abort.signal,
      });
      if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = '';
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let nl: number;
        while ((nl = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (!line) continue;
          const e = JSON.parse(line) as {
            t: string;
            d?: string;
            id?: string;
            label?: string;
            title?: string;
            detail?: string;
            allow?: boolean;
            action?: AgentAction;
            message?: string;
          };
          if (e.t === 'session' && e.id) set({ sessionId: e.id });
          else if (e.t === 'text' && e.d) {
            got = (got + e.d).replace(/^\s+/, '');
            if (got) any = true;
            write({ text: got });
            set({ doing: null });
          } else if (e.t === 'tool' && e.label) set({ doing: e.label });
          else if (e.t === 'approve' && e.id) {
            // The card goes after what Claude said so far; what it says next goes after the card.
            const card: ChatMessage = { id: ++seq, role: 'approval', text: '', approval: { id: e.id, title: e.title ?? 'Change the company', detail: e.detail, answer: 'ask' } };
            answer = { id: ++seq, role: 'assistant', text: '' };
            got = '';
            set((s) => ({ messages: [...s.messages, card, answer], doing: 'Waiting for your answer', open: true }));
          } else if (e.t === 'approved' && e.id) {
            set((s) => ({
              doing: e.allow ? 'Working' : 'Thinking',
              messages: s.messages.map((m): ChatMessage => (m.approval && m.approval.id === e.id ? { ...m, approval: { ...m.approval, answer: e.allow ? 'yes' : 'no' } } : m)),
            }));
          } else if (e.t === 'action' && e.action) runAction(e.action);
          else if (e.t === 'error') {
            any = true;
            write({ failed: true, text: got || (e.message ?? 'Something went wrong.') });
          }
        }
      }
      if (!any) write({ failed: true, text: 'No answer came back. Please try again.' });
    } catch (err) {
      if ((err as Error).name !== 'AbortError')
        write({ failed: true, text: got || 'Claude is not reachable right now. It runs on the test server; please try again in a moment.' });
    } finally {
      // Cards nobody answered are no longer waited for.
      set((s) => ({
        busy: false,
        doing: null,
        messages: s.messages.map((m): ChatMessage => (m.approval && (m.approval.answer === 'ask' || m.approval.answer === 'sending') ? { ...m, approval: { ...m.approval, answer: 'no' } } : m)),
      }));
      abort = null;
      void useCompany.getState().load();
    }
  },
}));
