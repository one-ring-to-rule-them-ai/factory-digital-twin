import { describe, expect, it } from 'vitest';
import { readCompanyFile } from './files';

describe('company files for the interviewer', () => {
  it('keeps the site report columns but hides names and pay', async () => {
    const t = await readCompanyFile('files', 'ობიექტის ყოველდღიური რეპორტი.xlsx', { sheet: 'გაერთიანებული რეპორტი', from: 5, rows: 3 });
    expect(t).toContain('გვარი სახელი');
    expect(t).toContain('ტარიფი');
    const row = t.split('\n').find((l) => l.startsWith('6:'))!;
    expect(row.split(' | ')[2]).toBe('•');
    expect(row).not.toContain('250');
  });
  it('refuses files outside files/', async () => {
    await expect(readCompanyFile('files', '../package.json')).rejects.toThrow();
  });
});
