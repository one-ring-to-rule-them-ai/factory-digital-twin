/**
 * Who is signed in (server/company/auth.ts). Each person has a personal link; their role decides
 * what they see. Before the first person is made, the app asks for the owner.
 */
import { create } from 'zustand';

export type Role = 'factory' | 'site' | 'ceo';
export interface Me {
  id: string;
  name: string;
  role: Role;
  /** Their job, free text (Founder, Project Manager). */
  title: string;
  /** A site manager's projects; empty means all. */
  projects: string[];
}
export interface Person extends Me {
  token: string;
  active: boolean;
  at: string;
}

export const ROLE_NAME: Record<Role, string> = { factory: 'საწარმო', site: 'ობიექტი', ceo: 'ხელმძღვანელობა' };
export const loginLink = (p: Pick<Person, 'token'>) => `${window.location.origin}${window.location.pathname}?flow&login=${p.token}`;

async function call<T>(path: string, body?: unknown): Promise<T> {
  const r = await fetch(`api/company/auth${path}`, body === undefined ? undefined : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const j = (await r.json().catch(() => ({}))) as T & { error?: string };
  if (!r.ok) throw new Error(j.error ?? 'შეცდომა');
  return j;
}

interface State {
  ready: boolean;
  setup: boolean;
  me: Me | null;
  error: string | null;
  load: () => Promise<void>;
  login: (token: string) => Promise<void>;
  start: (name: string) => Promise<void>;
  logout: () => Promise<void>;
}

export const useMe = create<State>((set, get) => ({
  ready: false,
  setup: false,
  me: null,
  error: null,
  load: async () => {
    try {
      const r = await call<{ setup: boolean; user: Me | null }>('/me');
      set({ ready: true, setup: r.setup, me: r.user });
    } catch (e) {
      set({ ready: true, error: (e as Error).message });
    }
  },
  login: async (token) => {
    try {
      await call('/login', { token });
      set({ error: null });
    } catch (e) {
      set({ error: (e as Error).message });
    }
    await get().load();
  },
  start: async (name) => {
    try {
      await call('/setup', { name });
    } catch (e) {
      set({ error: (e as Error).message });
    }
    await get().load();
  },
  logout: async () => {
    await call('/logout', {}).catch(() => undefined);
    window.location.href = `${window.location.pathname}?flow`;
  },
}));

export const people = {
  list: () => call<{ users: Person[] }>('/users').then((r) => r.users),
  add: (p: { name: string; role: Role; title: string; projects: string[] }) => call<{ user: Person }>('/users', p).then((r) => r.user),
  change: (id: string, p: Partial<Pick<Person, 'name' | 'role' | 'title' | 'projects' | 'active'>> & { renew?: boolean }) => call<{ user: Person }>(`/users/${id}`, p).then((r) => r.user),
};
