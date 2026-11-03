import { describe, expect, it } from 'vitest';
import { buildGrafik, type GrafikEvent } from '@/grafik/model';

let id = 0;
const ev = (type: string, data: unknown, who = 'site') => ({ id: ++id, at: '2026-11-03T10:00:00Z', t: 0, type, data, who }) as unknown as GrafikEvent;
const base = [ev('grafik.started', { mode: 'zero', date: '2026-11-09' })];

describe('the plan between the site and the plant', () => {
  it('keeps dates per element and gives them back when cleared', () => {
    const s = buildGrafik([...base, ev('grafik.planDates', { project: 'p', side: 'site', groups: [{ date: '2026-12-01', ids: ['a', 'b'] }] }), ev('grafik.planDates', { project: 'p', side: 'site', groups: [{ date: null, ids: ['a'] }, { date: '2026-12-05', ids: ['c'] }] })]);
    expect(s.planDates.site.p).toEqual({ b: '2026-12-01', c: '2026-12-05' });
    expect(s.planDates.factory).toEqual({});
  });

  it('records a change with who and why, and the answer', () => {
    const s = buildGrafik([...base, ev('grafik.planChange', { id: 'x', project: 'p', side: 'factory', what: '2 სვეტი', ids: ['a'], from: '2026-12-01', to: '2026-12-08', reason: 'დენი', late: 2 }, 'factory'), ev('grafik.planAnswer', { id: 'x' }, 'site')]);
    expect(s.planChanges[0]).toMatchObject({ who: 'factory', reason: 'დენი', late: 2, accepted: { who: 'site' } });
  });

  it('keeps one report per side and day', () => {
    const r = { project: 'p', side: 'site', date: '2026-12-01', done: 'პირველი' };
    const s = buildGrafik([...base, ev('grafik.report', r), ev('grafik.report', { ...r, done: 'მეორე' })]);
    expect(s.reports.map((x) => x.done)).toEqual(['მეორე']);
  });

  it('the step moves, and undo takes changes back', () => {
    const step = ev('grafik.planStep', { project: 'p', step: 'sent' });
    expect(buildGrafik([...base, step]).planSteps.p).toBe('sent');
    expect(buildGrafik([...base, step, ev('grafik.undo', { ids: [step.id] })]).planSteps.p).toBeUndefined();
  });
});
