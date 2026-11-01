/**
 * The chat with Claude and its link to the server (server/agent.ts, /api/agent). The server
 * streams the answer as newline-delimited JSON. When Claude wants to change the company (apply a
 * add a project, close a day), an approval card comes in and waits for the user's yes or no. Actions it
 * sends (open a screen, read the state again) are carried out here.
 */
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
  | { type: 'refresh' };

let seq = 0;
/** How Claude talks to itself before a tool: "Let me check", "I'll look", "Trying…". */
const SELF_TALK = /^(let me|let's|i'll|i will|i need to|i should|now i|try|trying|checking|looking)\b[^\n]*$/i;
let abort: AbortController | null = null;

/** What is on screen, for Claude. */
function context() {
  const g = useGrafikUi.getState();
  const view = g.tab === 'factory' ? `factory ${g.factoryView}` : g.tab === 'site' ? `site ${g.siteView}` : g.tab;
  return { view: `${g.dialog ? `${g.dialog.kind} dialog over ` : ''}${view}` };
}

export function runAction(a: AgentAction) {
  if (a.type === 'show') useGrafikUi.getState().setTab(a.view.replace(/^grafik-?/, '') || 'calendar');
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
          } else if (e.t === 'tool' && e.label) {
            // A short line just before a tool call that reads as a note to itself ("Let me check
            // the plan.") goes; anything else it wrote before calling a tool stays, as an answer.
            const cut = got.lastIndexOf('\n\n');
            const tail = cut < 0 ? got : got.slice(cut + 2);
            if (tail.length < 160 && SELF_TALK.test(tail)) {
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
    }
  },
}));
