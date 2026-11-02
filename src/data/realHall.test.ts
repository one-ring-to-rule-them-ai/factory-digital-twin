import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { REAL_HALL } from './realHall';

// The layout as it is in the client's own file (window.__FACTORY_INITIAL__).
const html = readFileSync(new URL('../../files/საწარმო • 3D განლაგება.html', import.meta.url), 'utf8');
const at = html.indexOf('window.__FACTORY_INITIAL__=') + 'window.__FACTORY_INITIAL__='.length;
const json = (() => {
  let depth = 0;
  for (let k = at; k < html.length; k++) {
    if (html[k] === '{') depth++;
    else if (html[k] === '}' && --depth === 0) return JSON.parse(html.slice(at, k + 1));
  }
  throw new Error('no layout');
})() as typeof REAL_HALL & { version: number; units: string };

describe("the client's hall layout", () => {
  it('is the one in their 3D file, object by object', () => {
    expect(json.version).toBe(2);
    expect(json.units).toBe('mm');
    expect(REAL_HALL.building).toEqual(json.building);
    expect(REAL_HALL.objects.map((o) => o.id)).toEqual(json.objects.map((o) => o.id));
    for (const [k, o] of REAL_HALL.objects.entries()) {
      const f = json.objects[k]!;
      expect([o.type, o.name, o.angle]).toEqual([f.type, f.name, f.angle]);
      expect(Math.abs(o.x - f.x)).toBeLessThan(1);
      expect(Math.abs(o.y - f.y)).toBeLessThan(1);
      if (f.params) expect(o.params).toEqual(f.params);
    }
  });

  it('has their molds: 12 for columns, one for ფახვერკი (4 grooves), 4 for sockets', () => {
    const n = (t: string) => REAL_HALL.objects.filter((o) => o.type === t).length;
    expect([n('frame'), n('fachwerk'), n('socket'), n('core')]).toEqual([12, 1, 4, 4]);
    expect(REAL_HALL.building).toEqual({ width: 18000, length: 108000 });
  });
});
