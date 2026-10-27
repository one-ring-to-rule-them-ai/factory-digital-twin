/**
 * The agent chat's state and its link to the agent server (server/agent.ts, /api/agent).
 * The server streams the answer as newline-delimited JSON; actions it sends (apply changes, open a
 * screen, play the plan) are carried out here, on the app's own stores.
 */
import { create } from 'zustand';
import { useTwinStore } from '@/store/useTwinStore';
import { usePlan } from '@/plan/usePlan';

export interface ChatMessage {
  id: number;
  role: 'user' | 'assistant';
  text: string;
  /** The answer ended with an error. */
  failed?: boolean;
}

interface AgentState {
  open: boolean;
  messages: ChatMessage[];
  sessionId: string | null;
  busy: boolean;
  /** What the agent is doing now ("Reading the plan"). */
  doing: string | null;
  setOpen(open: boolean): void;
  send(text: string): Promise<void>;
  /** Start a new conversation. */
  reset(): void;
}

type AgentAction =
  | { type: 'setApplied'; ids: string[] }
  | { type: 'show'; view: 'plan' | 'people' | 'map' | 'factory' | 'maxima' | 'movie-studio'; piece?: { site: string; mark: string } }
  | { type: 'watch'; way: 'plan' | 'old' | 'today' };

let seq = 0;
let abort: AbortController | null = null;

/** What is on screen, for the agent. */
function context() {
  const s = useTwinStore.getState();
  const view = s.planOpen ? 'plan' : s.mapOpen ? 'map' : s.place;
  return { applied: usePlan.getState().applied, view, live: s.live, simDay: Math.floor(s.snapshot.t / 1440) + 1 };
}

/** The best plan once it is ready (planning first if needed). */
async function readyPlan() {
  const p = usePlan.getState();
  if (p.status === 'idle') void p.make();
  if (usePlan.getState().status === 'ready') return usePlan.getState().best!;
  return new Promise<NonNullable<ReturnType<typeof usePlan.getState>['best']>>((resolve) => {
    const unsub = usePlan.subscribe((st) => {
      if (st.status === 'ready' && st.best) {
        unsub();
        resolve(st.best);
      }
    });
  });
}

export async function runAction(a: AgentAction) {
  const twin = useTwinStore.getState();
  if (a.type === 'setApplied') {
    usePlan.getState().setApplied(a.ids);
    twin.setPlanOpen(true);
  } else if (a.type === 'show') {
    if (a.view === 'plan' || a.view === 'people') {
      usePlan.getState().setTab(a.view);
      twin.setPlanOpen(true);
    }
    else if (a.view === 'map') {
      twin.setPlanOpen(false);
      twin.setMapOpen(true);
    } else {
      twin.setPlanOpen(false);
      twin.setPlace(a.view);
      if (a.piece) {
        const def = twin.factory.sites?.find((d) => d.id === a.piece!.site);
        const i = def?.pieces.findIndex((p) => p.mark.toLowerCase() === a.piece!.mark.toLowerCase()) ?? -1;
        if (i >= 0) useTwinStore.getState().select({ kind: 'sitePiece', id: `${a.piece.site}:${i}` });
      }
    }
  } else if (a.type === 'watch') {
    if (a.way === 'today') return useTwinStore.getState().setLive('today');
    const best = await readyPlan();
    const s = useTwinStore.getState();
    s.setLive(a.way, { setup: best.setup, policy: a.way === 'plan' ? best.policy : null });
    s.setPlanOpen(false);
    s.setMapOpen(true);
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
  send: async (text) => {
    const message = text.trim();
    if (!message || get().busy) return;
    const answer: ChatMessage = { id: ++seq, role: 'assistant', text: '' };
    set((s) => ({ messages: [...s.messages, { id: ++seq, role: 'user', text: message }, answer], busy: true, doing: 'Thinking' }));
    const write = (patch: Partial<ChatMessage>) =>
      set((s) => ({ messages: s.messages.map((m) => (m.id === answer.id ? { ...m, ...patch } : m)) }));
    abort = new AbortController();
    let got = '';
    try {
      const res = await fetch('/api/agent', {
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
          const e = JSON.parse(line) as { t: string; d?: string; id?: string; label?: string; action?: AgentAction; message?: string };
          if (e.t === 'session' && e.id) set({ sessionId: e.id });
          else if (e.t === 'text' && e.d) {
            got = (got + e.d).replace(/^\s+/, '');
            write({ text: got });
            set({ doing: null });
          } else if (e.t === 'tool' && e.label) set({ doing: e.label });
          else if (e.t === 'action' && e.action) void runAction(e.action);
          else if (e.t === 'error') write({ failed: true, text: got || (e.message ?? 'Something went wrong.') });
        }
      }
      if (!got.trim()) write({ failed: true, text: 'No answer came back. Please try again.' });
    } catch (err) {
      if ((err as Error).name !== 'AbortError')
        write({ failed: true, text: got || 'The assistant is not reachable right now. It runs on the test server; please try again in a moment.' });
    } finally {
      set({ busy: false, doing: null });
      abort = null;
    }
  },
}));
