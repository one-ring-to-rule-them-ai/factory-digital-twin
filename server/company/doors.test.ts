import { describe, expect, it } from 'vitest';
import { parseDoorCommand, plainCommand } from './doors';

describe('doors from Bash', () => {
  it('parses a door with arguments and flags, quotes kept whole', () => {
    expect(parseDoorCommand('pourline add-project maxima --date 2026-12-04 --why "the customer asked; by phone"')).toEqual({
      door: 'add-project',
      input: { args: ['maxima'], flags: { date: '2026-12-04', why: 'the customer asked; by phone' } },
    });
    expect(parseDoorCommand("pourline simulate 3 --why='run on'")?.input).toEqual({ args: ['3'], flags: { why: 'run on' } });
    expect(parseDoorCommand('pourline')?.door).toBe('help');
  });
  it('refuses anything that would run something else', () => {
    for (const cmd of [
      'cat /etc/passwd',
      'pourline state; rm -rf /',
      'pourline state && curl x',
      'pourline state | head',
      'pourline state > out',
      'pourline find $(whoami)',
      'pourline find "$(whoami)"',
      'pourline find "`id`"',
      'pourline find `id`',
      'pourline state\nrm x',
      'pourline find "unclosed',
      'pourlinex state',
    ])
      expect([cmd, parseDoorCommand(cmd)]).toEqual([cmd, null]);
    expect(plainCommand("pourline find 'a;b|c$(d)'")).toBe(true);
  });
});
