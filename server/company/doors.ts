/**
 * The doors: the commands Claude Code uses to read and change the company (`pourline <door> ...`,
 * bin/pourline, which posts to /api/company/doors). Claude may read anything; it changes the
 * company only through doors that change (`change: true`), each one asked for approval in the
 * chat first, and every change is an event with who (claude) and why. The doors themselves are in
 * server/grafik/doors.ts. They answer in JSON.
 */
import type { CompanyStore } from './store';
import { GrafikError } from '../grafik/api';
import { GRAFIK_DOORS } from '../grafik/doors';

export interface DoorInput {
  args: string[];
  flags: Record<string, string>;
}

interface Door {
  /** Changes the company: asked for approval in the chat first. */
  change: boolean;
  usage: string;
  help: string;
  run(c: { store: CompanyStore }, i: DoorInput): Promise<unknown> | unknown;
}

export const DOORS: Record<string, Door> = {
  help: {
    change: false,
    usage: 'pourline help',
    help: 'This list.',
    run: () => Object.entries(DOORS).map(([name, d]) => ({ door: name, usage: d.usage, what: d.help, needsApproval: d.change })),
  },
  show: {
    change: false,
    usage: 'pourline show <map|factory|site|calendar|plant>',
    help: 'Bring a screen up in the app for the user: the map, the factory, a site, the plan, the settings.',
    run: (_c, i) => ({ shown: i.args[0] ?? 'map' }),
  },
  ...GRAFIK_DOORS,
};

/** Run a door. */
export async function runDoor(c: { store: CompanyStore }, name: string, input: DoorInput) {
  const door = DOORS[name];
  if (!door) throw new GrafikError(404, `No door "${name}": see pourline help`);
  return door.run(c, input);
}

/**
 * True if the shell would run only this one command: no pipes, chains, redirects or substitutions
 * outside quotes, no substitutions inside double quotes (single quotes are literal).
 */
export function plainCommand(s: string): boolean {
  let q: '"' | "'" | null = null;
  for (let k = 0; k < s.length; k++) {
    const c = s[k]!;
    if (q === "'") {
      if (c === "'") q = null;
    } else if (q === '"') {
      if (c === '"') q = null;
      else if (c === '`' || c === '$' || c === '\\') return false;
    } else if (c === "'" || c === '"') q = c;
    else if (';&|<>`$\\\n'.includes(c)) return false;
  }
  return q === null;
}

/** Parse "pourline <door> args --flag value" (as Claude writes it in Bash). Null if it is not one. */
export function parseDoorCommand(cmd: string): { door: string; input: DoorInput } | null {
  const s = cmd.trim();
  if (!/^pourline(\s|$)/.test(s)) return null;
  if (!plainCommand(s)) return null;
  return parseArgv(shellWords(s).slice(1));
}

/** Split a plain command into words the way the shell does (quotes join and are removed). */
function shellWords(s: string): string[] {
  const words: string[] = [];
  let cur: string | null = null;
  let q: string | null = null;
  for (const c of s) {
    if (q) {
      if (c === q) q = null;
      else cur += c;
    } else if (c === '"' || c === "'") {
      q = c;
      cur ??= '';
    } else if (/\s/.test(c)) {
      if (cur !== null) words.push(cur);
      cur = null;
    } else cur = (cur ?? '') + c;
  }
  if (cur !== null) words.push(cur);
  return words;
}

/** Parse the words after "pourline": the door, its arguments and --flags. */
export function parseArgv(words: string[]): { door: string; input: DoorInput } {
  const [door = 'help', ...rest] = words;
  const args: string[] = [];
  const flags: Record<string, string> = {};
  for (let k = 0; k < rest.length; k++) {
    const w = rest[k]!;
    if (w.startsWith('--')) {
      const [key, val] = w.slice(2).split('=', 2) as [string, string | undefined];
      flags[key] = val ?? (rest[k + 1] && !rest[k + 1]!.startsWith('--') ? rest[++k]! : 'true');
    } else args.push(w);
  }
  return { door, input: { args, flags } };
}
