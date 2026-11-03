/**
 * The chat with Claude and its link to the server (server/agent.ts, /api/agent). The server
 * streams the answer as newline-delimited JSON. When Claude wants to change the company (apply a
 * add a project, close a day), an approval card comes in and waits for the user's yes or no. Actions it
 * sends (open a screen, read the state again) are carried out here.
 */
import { elementIndex } from '@/grafik/elements';
import { sequenceOf } from '@/grafik/sequence';
import { loadDesign } from '@/grafik/useFlows';
import { TYPE_IDS, typeById } from '@/data/realPlant';
import { create } from 'zustand';
import { useGrafikUi } from '@/grafik/useGrafikUi';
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
  | { type: 'show'; view: string }
  | { type: 'grafik'; side?: string; tab?: string; project?: string; date?: string; mark?: string; typeName?: string; ids?: string }
  | { type: 'refresh' };

let seq = 0;
let abort: AbortController | null = null;

/** What is on screen, for Claude. */
function context() {
  const g = useGrafikUi.getState();
  const view = g.tab === 'factory' ? `factory ${g.factoryView}` : g.tab === 'site' ? `site ${g.siteView}` : g.tab;
  const s = useGrafik.getState().state;
  const p = s?.projects.find((x) => x.id === (g.tab === 'site' ? g.focus : g.project));
  const ids = [...g.selected];
  return {
    view: [
      `${g.dialog ? `${g.dialog.kind} dialog over ` : ''}${view}`,
      p ? `project ${p.name}` : '',
      g.date ? `day on screen ${g.date} (not today)` : 'day on screen: today',
      ids.length ? `selected elements (${ids.length}): ${ids.slice(0, 20).join(',')}` : '',
      s?.draft ? `a draft is open: ${s.draft.notes.join('; ')}` : '',
    ]
      .filter(Boolean)
      .join('; '),
  };
}

/** Claude opens a screen for the user, on a day, with elements highlighted. */
async function showGrafik(a: Extract<AgentAction, { type: 'grafik' }>) {
  const ui = useGrafikUi.getState();
  await useGrafik.getState().load();
  const s = useGrafik.getState().state;
  const q = a.project?.toLowerCase();
  const p = q ? s?.projects.find((x) => x.id === q || x.ref === q || x.name.toLowerCase() === q || x.name.toLowerCase().startsWith(q)) : s?.projects.find((x) => x.id === (ui.tab === 'site' ? ui.focus : ui.project));
  const picks = !!(a.mark || a.typeName || a.ids);
  // Going to a day on the same screen keeps what is selected.
  const stays = !picks && !a.tab && !a.project && (a.side === 'site') === (ui.tab === 'site') && (ui.tab === 'site' || ui.tab === 'factory');
  if (stays) {
    // Nothing to move.
  } else if (a.side === 'site') {
    ui.setTab('site');
    if (p) ui.setFocus(p.id);
    ui.setSiteView(a.tab === 'plan' || a.tab === 'order' || a.tab === '3d' ? a.tab : picks ? 'plan' : 'today');
  } else {
    ui.setTab('factory');
    ui.setFactoryView(a.tab === 'all' || a.tab === 'project' || a.tab === 'yard' || a.tab === '3d' ? a.tab : picks ? 'project' : 'today');
    if (p) ui.setProject(p.id);
  }
  if (a.date && /^\d{4}-\d{2}-\d{2}$/.test(a.date)) ui.setDate(a.date);
  if (!p?.ref || !picks) return;
  const idx = elementIndex(p.ref, await loadDesign(p.ref), s ? sequenceOf(s, p.id) : undefined);
  const want = a.ids ? new Set(a.ids.split(/[,\s]+/)) : null;
  const type = TYPE_IDS.find((t) => t === a.typeName || typeById[t].name === a.typeName);
  const mark = a.mark?.toLowerCase();
  ui.select(idx.list.filter((e) => (!want || want.has(e.id)) && (!mark || e.mark.toLowerCase() === mark) && (!type || e.type === type)).map((e) => e.id), { fly: true });
}

export function runAction(a: AgentAction) {
  if (a.type === 'grafik') return void showGrafik(a);
  if (a.type === 'show') useGrafikUi.getState().setTab(a.view.replace(/^grafik-?/, '') || 'all');
  void useGrafik.getState().load();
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
    set((s) => ({ messages: [...s.messages, { id: ++seq, role: 'user', text: message }, answer], busy: true, doing: 'ფიქრობს' }));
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
          } else if (e.t === 'tool' && e.label) {
            // A short line just before a tool call is Claude talking to itself ("Try options in
            // parallel."): it goes; an answer it wrote before calling a tool stays.
            const cut = got.lastIndexOf('\n\n');
            const tail = cut < 0 ? got : got.slice(cut + 2);
            const latin = (tail.match(/[a-zA-Z]/g) ?? []).length;
            const ka = (tail.match(/[ა-ჰ]/g) ?? []).length;
            if (tail && tail.length < 160 && latin > ka * 2) {
              got = cut < 0 ? '' : got.slice(0, cut);
              write({ text: got });
            }
            set({ doing: e.label });
          }
          else if (e.t === 'approve' && e.id) {
            // The card goes after what Claude said so far; what it says next goes after the card.
            const card: ChatMessage = { id: ++seq, role: 'approval', text: '', approval: { id: e.id, title: e.title ?? 'Change the company', detail: e.detail, answer: 'ask' } };
            answer = { id: ++seq, role: 'assistant', text: '' };
            got = '';
            set((s) => ({ messages: [...s.messages, card, answer], doing: 'პასუხს გელოდებით', open: true }));
          } else if (e.t === 'approved' && e.id) {
            set((s) => ({
              doing: e.allow ? 'მუშაობს' : 'ფიქრობს',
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
    }
  },
}));
