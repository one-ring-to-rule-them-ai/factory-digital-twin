/**
 * A Buildable project's share link (app.buildable.to/project-v4/p/<token>): the twin reads the
 * project through it, read-only, and shows each element's drawings as Buildable draws them
 * (one drawing per mark: Buildable draws a piece as its mark's drawing).
 *
 *   GET <base>/project-v4/p/<token>/state                 the project: id, name, revision, pieces
 *   GET <base>/project-v4/p/<token>/pieces/<occ>/sheet     a piece's sheet, SVG; ?name= picks one of
 *                                                          the names in its X-Sheet-Names header
 */
import type { BuildableLink, CompanyStore } from '../company/store';
import { BUILDABLE } from './buildable';
import { GrafikError } from './api';

/** Where share links may point (the server fetches them, so never anywhere else). */
const HOSTS = (process.env.BUILDABLE_HOSTS ?? 'app.buildable.to').split(',').map((h) => h.trim()).filter(Boolean);

/** A share link's base and token, or null when it is not one. */
export function parseLink(text: string): { base: string; token: string } | null {
  let u: URL;
  try {
    u = new URL(text.trim());
  } catch {
    return null;
  }
  const m = /^\/project-v4\/p\/([\w-]{8,})\/?$/.exec(u.pathname);
  // https only; plain http only for a Buildable on this machine that BUILDABLE_HOSTS names (tests).
  const local = u.protocol === 'http:' && /^(localhost|127\.0\.0\.1)$/.test(u.hostname);
  if (!m || !(u.protocol === 'https:' || local) || !HOSTS.includes(u.hostname)) return null;
  return { base: `${u.protocol}//${u.host}`, token: m[1]! };
}

interface PublicState {
  sess_id: string;
  name: string;
  rev: number;
  state: { occurrences?: { id: string; piece_mark?: string }[] };
}

async function get(url: string, ms = 60_000): Promise<Response> {
  try {
    return await fetch(url, { signal: AbortSignal.timeout(ms), redirect: 'error' });
  } catch {
    throw new GrafikError(502, 'Buildable არ პასუხობს. სცადეთ მოგვიანებით.');
  }
}

async function readState(base: string, token: string): Promise<PublicState> {
  const r = await get(`${base}/project-v4/p/${token}/state`);
  if (r.status === 404) throw new GrafikError(404, 'ეს ბმული Buildable-ში არ იხსნება: შეამოწმეთ, გაზიარება ჩართულია თუ არა.');
  if (!r.ok) throw new GrafikError(502, `Buildable-მა არ გასცა პროექტი (${r.status}).`);
  return (await r.json()) as PublicState;
}

/** The twin's Buildable project that is this Buildable project, by its id there. */
const refOfSess = (sess: string) => Object.entries(BUILDABLE).find(([, d]) => (d.source as { id?: string } | undefined)?.id === sess)?.[0] ?? null;

/** Take a share link: read the project and keep the link for the twin's project it is. */
export async function addLink(store: CompanyStore, text: string, who: string, ref?: string): Promise<BuildableLink> {
  const l = parseLink(text);
  if (!l) throw new GrafikError(400, 'ეს Buildable-ის გაზიარების ბმული არ არის (app.buildable.to/project-v4/p/…).');
  const st = await readState(l.base, l.token);
  const found = refOfSess(st.sess_id);
  if (!found) throw new GrafikError(404, `„${st.name}“ Buildable-შია, მაგრამ აქ ჯერ არ არის შემოტანილი.`);
  if (ref && ref !== found) throw new GrafikError(400, `ეს ბმული სხვა პროექტისაა: „${st.name}“.`);
  const link: BuildableLink = { ref: found, ...l, sess: st.sess_id, name: st.name, rev: st.rev ?? 0, at: new Date().toISOString(), who };
  store.setLink(link);
  return link;
}

/** How long a revision is trusted before the link is read again. */
const FRESH_MS = 10 * 60_000;
const checked = new Map<string, number>();

/** The link with the revision Buildable has now (read again every few minutes). */
async function fresh(store: CompanyStore, ref: string): Promise<BuildableLink> {
  const l = store.link(ref);
  if (!l) throw new GrafikError(404, 'ამ პროექტს Buildable-ის ბმული არ აქვს.');
  if (Date.now() - (checked.get(ref) ?? 0) < FRESH_MS) return l;
  const st = await readState(l.base, l.token);
  checked.set(ref, Date.now());
  if (st.rev !== l.rev || st.name !== l.name) {
    const next = { ...l, rev: st.rev ?? 0, name: st.name };
    store.setLink(next);
    return next;
  }
  return l;
}

const NAME = /^[a-z]+(?::[a-z0-9-]{1,24})?$/;

/** A piece's sheet as Buildable draws it now, kept by revision; and the names of its other sheets. */
export async function pieceSheet(store: CompanyStore, ref: string, occ: string, name = 'formwork'): Promise<{ svg: Buffer; names: string[]; rev: number }> {
  if (!/^[\w-]{1,40}$/.test(occ) || !NAME.test(name)) throw new GrafikError(400, 'ასეთი ნახაზი არ არის.');
  const l = await fresh(store, ref);
  const key = `${occ}|${name}`;
  const kept = store.sheet(ref, l.rev, key);
  const namesKey = `${occ}|names`;
  if (kept) return { svg: kept, names: (store.sheet(ref, l.rev, namesKey)?.toString() ?? name).split(','), rev: l.rev };
  const r = await get(`${l.base}/project-v4/p/${l.token}/pieces/${encodeURIComponent(occ)}/sheet?name=${encodeURIComponent(name)}`, 120_000);
  if (r.status === 404) throw new GrafikError(404, 'ეს ელემენტი Buildable-ის ახლანდელ პროექტში არ არის.');
  if (!r.ok || !(r.headers.get('content-type') ?? '').startsWith('image/svg+xml')) throw new GrafikError(502, 'Buildable-მა ნახაზი ვერ დახატა.');
  const svg = Buffer.from(await r.arrayBuffer());
  const names = (r.headers.get('x-sheet-names') ?? name).split(',').filter((n) => NAME.test(n));
  store.keepSheet(ref, l.rev, key, svg);
  store.keepSheet(ref, l.rev, namesKey, Buffer.from(names.join(',')));
  return { svg, names, rev: l.rev };
}

/** Where a person opens the project in Buildable. */
export const studioUrl = (l: Pick<BuildableLink, 'base' | 'token'>) => `${l.base}/project-v4/p/${l.token}`;
