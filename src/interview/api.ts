/**
 * The interviews (server/interview). A turn streams back as newline-delimited JSON.
 */
import type { Person, Role } from '@/auth/useMe';

export type FieldState = 'confirmed' | 'new' | 'unused' | 'open';
export interface InterviewResult {
  role?: string;
  team?: { name: string; title: string }[];
  report?: { field: string; state: FieldState; note?: string }[];
  sheets?: string[];
  handoffs?: string[];
  documents?: string[];
  problems?: string[];
  summary?: string;
}
export interface ChatLine {
  role: 'claude' | 'person';
  text: string;
  choices?: string[];
}
export interface Interview {
  user: string;
  status: 'going' | 'done';
  result: InterviewResult;
  messages: ChatLine[];
  at: string;
}
export interface Suggestion {
  id: string;
  by: string;
  name: string;
  title: string;
  role: Role;
  note: string;
  status: 'ask' | 'added' | 'skipped';
  at: string;
}

export type TurnEvent =
  | { t: 'text'; d: string }
  | { t: 'choices'; options: string[] }
  | { t: 'result'; result: InterviewResult }
  | { t: 'suggested'; name: string }
  | { t: 'finished' }
  | { t: 'tool'; label: string }
  | { t: 'error'; message: string }
  | { t: 'done' };

async function call<T>(path: string, body?: unknown): Promise<T> {
  const r = await fetch(`api/interview${path}`, body === undefined ? undefined : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const j = (await r.json().catch(() => ({}))) as T & { error?: string };
  if (!r.ok) throw new Error(j.error ?? 'შეცდომა');
  return j;
}

export const mine = () => call<{ interview: Interview | null }>('').then((r) => r.interview);
export const all = () => call<{ people: Person[]; interviews: Interview[]; suggestions: Suggestion[] }>('/all');
export const answerSuggestion = (id: string, add: boolean) => call<{ user?: Person }>(`/suggestions/${id}`, { add });
export const interviewLink = (p: Pick<Person, 'token'>) => `${window.location.origin}${window.location.pathname}?interview&login=${p.token}`;

/** One turn: `message` null starts (or resumes) the interview. */
export async function turn(message: string | null, on: (e: TurnEvent) => void, signal?: AbortSignal) {
  const res = await fetch('api/interview', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(message ? { message } : {}), signal });
  if (!res.ok || !res.body) {
    const j = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(j.error ?? `HTTP ${res.status}`);
  }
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
      if (line) on(JSON.parse(line) as TurnEvent);
    }
  }
}
