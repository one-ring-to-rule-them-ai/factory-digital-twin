import { afterEach, describe, expect, it, vi } from 'vitest';
import { CompanyStore } from '../company/store';
import { addLink, parseLink, pieceSheet } from './buildableLink';

const LINK = 'https://app.buildable.to/project-v4/p/tok_abcdef123';

/** A Buildable that has Ponichala (aa25401abb07) shared, and counts what it was asked. */
function fakeBuildable(rev = 112) {
  const asked: string[] = [];
  vi.stubGlobal('fetch', async (u: string) => {
    asked.push(u);
    if (u.endsWith('/project-v4/p/tok_abcdef123/state')) return new Response(JSON.stringify({ sess_id: 'aa25401abb07', name: 'Ponichala', rev, state: { occurrences: [{ id: 'o9', piece_mark: 'C1' }] } }));
    const m = /\/pieces\/(\w+)\/sheet\?name=(\w+)/.exec(u);
    if (m && m[1] === 'o9') return new Response(`<svg>${m[2]}</svg>`, { headers: { 'content-type': 'image/svg+xml', 'x-sheet-names': 'combined,formwork,reinforcement,schedule' } });
    return new Response('{"error":"not found"}', { status: 404 });
  });
  return asked;
}

afterEach(() => vi.unstubAllGlobals());

describe('Buildable share links', () => {
  it('takes only share links of Buildable', () => {
    expect(parseLink(LINK)).toEqual({ base: 'https://app.buildable.to', token: 'tok_abcdef123' });
    expect(parseLink('https://evil.example/project-v4/p/tok_abcdef123')).toBeNull();
    expect(parseLink('http://app.buildable.to/project-v4/p/tok_abcdef123')).toBeNull();
    expect(parseLink('https://app.buildable.to/project-v4/sessions/aa25401abb07')).toBeNull();
  });

  it('finds the twin project the link is, and keeps it', async () => {
    fakeBuildable();
    const store = new CompanyStore(':memory:');
    const l = await addLink(store, LINK, 'owner');
    expect(l).toMatchObject({ ref: 'ponichala', sess: 'aa25401abb07', rev: 112 });
    expect(store.link('ponichala')?.token).toBe('tok_abcdef123');
    await expect(addLink(store, LINK, 'owner', 'nikora')).rejects.toThrow(/სხვა პროექტის/);
  });

  it('draws a piece once per revision, with its sheet names', async () => {
    const asked = fakeBuildable();
    const store = new CompanyStore(':memory:');
    await addLink(store, LINK, 'owner');
    const a = await pieceSheet(store, 'ponichala', 'o9');
    expect(a.svg.toString()).toBe('<svg>formwork</svg>');
    expect(a.names).toEqual(['combined', 'formwork', 'reinforcement', 'schedule']);
    const sheets = () => asked.filter((u) => u.includes('/sheet')).length;
    await pieceSheet(store, 'ponichala', 'o9');
    expect(sheets()).toBe(1);
    expect((await pieceSheet(store, 'ponichala', 'o9', 'reinforcement')).svg.toString()).toBe('<svg>reinforcement</svg>');
    await expect(pieceSheet(store, 'ponichala', 'o404')).rejects.toThrow(/არ არის/);
    await expect(pieceSheet(store, 'ponichala', 'o9', '<script>')).rejects.toThrow();
    await expect(pieceSheet(store, 'nikora', 'o9')).rejects.toThrow(/ბმული არ აქვს/);
  });
});
