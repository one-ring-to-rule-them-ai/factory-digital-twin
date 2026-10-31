import { expect, it } from 'vitest';
import { BUILDABLE } from './buildable';
import { drawingDiff } from './revision';

it('compares two versions of Ponichala mark by mark (renames found, turned sections the same)', () => {
  const d = drawingDiff(BUILDABLE['ponichala-a']!, BUILDABLE.ponichala!);
  expect(d.renamed).toContainEqual(expect.objectContaining({ from: 'RT2', to: 'R.T.2' }));
  expect(d.changed.find((c) => c.mark === 'C3')).toMatchObject({ from: { size: '13.25×0.40×0.40' }, to: { size: '11.73×0.40×0.40' } });
  expect(d.changed.some((c) => c.mark === 'C2.1A')).toBe(false);
  expect(drawingDiff(BUILDABLE.ponichala!, BUILDABLE.ponichala!)).toMatchObject({ added: [], removed: [], changed: [], renamed: [] });
});
