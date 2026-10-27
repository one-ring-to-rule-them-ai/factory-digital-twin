import { afterEach, describe, expect, it } from 'vitest';
import http from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CompanyStore } from './store';
import { handleCompany, startCompany } from './api';
import { CompanyWorld } from './companyWorld';
import { inlineSimulate } from './runner';
import { buildState } from '@/company/model';

const dirs: string[] = [];
const tempDb = () => {
  const d = mkdtempSync(join(tmpdir(), 'pourline-'));
  dirs.push(d);
  return join(d, 'company.db');
};
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

describe('company store', () => {
  it('keeps events and state across a restart', () => {
    const file = tempDb();
    const a = new CompanyStore(file);
    expect(a.state().started).toBeNull();
    startCompany(a, '2026-11-02');
    a.add([{ type: 'factory.changed', data: { changes: ['shifts:3'] }, who: 'planner', why: 'more output' }]);
    const before = a.state();
    expect(before.changes).toEqual(['shifts:3']);
    a.close();

    const b = new CompanyStore(file);
    expect(b.state()).toEqual(before);
    expect(b.events().map((e) => e.type)).toEqual(['company.started', 'factory.changed']);
    expect(b.events()[1]).toMatchObject({ who: 'planner', why: 'more output' });
    b.close();
  });

  it('a new start begins an empty company; the state equals a fold of its events', () => {
    const s = new CompanyStore(':memory:');
    startCompany(s, '2026-11-02');
    s.add([{ type: 'factory.changed', data: { changes: ['steam:on'] }, who: 'owner' }]);
    startCompany(s, '2026-11-09');
    expect(s.state().changes).toEqual([]);
    expect(s.state().started?.startDate).toBe('2026-11-09');
    expect(s.events()).toHaveLength(1);
    expect(buildState(s.events())).toEqual(s.state());
  });
});

describe('company API', () => {
  const serve = (store: CompanyStore) =>
    new Promise<{ url: string; close: () => void }>((resolve) => {
      const server = http.createServer((req, res) => void handleCompany({ store, world: new CompanyWorld(store, inlineSimulate) }, req, res));
      server.listen(0, '127.0.0.1', () => {
        const port = (server.address() as { port: number }).port;
        resolve({ url: `http://127.0.0.1:${port}/api/company`, close: () => server.close() });
      });
    });

  it('reads the state, adds events the app may add, refuses others', async () => {
    const store = new CompanyStore(':memory:');
    startCompany(store, '2026-11-02');
    const api = await serve(store);
    try {
      const post = (path: string, body: unknown) =>
        fetch(`${api.url}${path}`, { method: 'POST', body: JSON.stringify(body) });
      const ok = await post('/events', { who: 'planner', events: [{ type: 'factory.changed', data: { changes: ['molds:columnMold:+2'] } }] });
      expect(ok.status).toBe(200);
      const state = await (await fetch(`${api.url}/state`)).json();
      expect(state.changes).toEqual(['molds:columnMold:+2']);

      expect((await post('/events', { events: [{ type: 'company.started', data: {} }] })).status).toBe(400);
      expect((await post('/events', { events: [{ type: 'factory.changed', data: { changes: ['nonsense'] } }] })).status).toBe(400);

      const events = await (await fetch(`${api.url}/events`)).json();
      expect(events.map((e: { type: string }) => e.type)).toEqual(['company.started', 'factory.changed']);
      expect(events[1].who).toBe('planner');
    } finally {
      api.close();
    }
  });
});
