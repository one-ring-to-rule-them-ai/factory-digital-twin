/**
 * Pourline's server: the company API (/api/company, server/company) and Claude, the head and the
 * planner (/api/agent). Claude runs as full Claude Code (its own system prompt and tools, like
 * Buildable's Project Studio agent) on this box's Claude login, in the repo, and works through
 * the doors: `pourline <door>` commands (bin/pourline, server/company/doors.ts). It may read
 * anything in the repo; it changes the company only through the doors, and every door that changes
 * it asks the user for approval in the chat first.
 *
 * POST /api/agent  { message, sessionId?, context: { view, who } }
 *   -> newline-delimited JSON events:
 *      { t: 'session', id }        the conversation id (send it back to continue)
 *      { t: 'text', d }            a piece of the answer
 *      { t: 'tool', label }        what Claude is doing now ("Trying it in the simulator")
 *      { t: 'approve', id, title, detail? }   Claude wants to change the company: answer it
 *      { t: 'approved', id, allow }           the answer
 *      { t: 'action', action }     something for the app (open a screen or a draft, read the state again)
 *      { t: 'error', message }     and { t: 'done' }
 * POST /api/agent/answer { id, allow }   the user's answer to an approval
 *
 * Runs behind the site's password (Caddy proxies /api to it). Port: AGENT_PORT (8787).
 */
import http from 'node:http';
import { randomUUID } from 'node:crypto';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { query, type CanUseTool } from '@anthropic-ai/claude-agent-sdk';
import { CompanyStore } from './company/store';
import { handleCompany, startCompany } from './company/api';
import { CompanyWorld } from './company/companyWorld';
import { defaultSimulate } from './company/runner';
import { DOORS, parseDoorCommand } from './company/doors';
import { GRAFIK_LABELS, grafikApproval } from './grafik/doors';
import { grafikPlan } from '@/grafik/model';
import { formatKa } from '@/grafik/words';

const PORT = Number(process.env.AGENT_PORT ?? 8787);
const MODEL = process.env.AGENT_MODEL ?? 'claude-opus-5-5';
/** Claude works in the repo (the deployed clone): it can read the code, the data and GOAL.txt. */
const REPO = resolve(process.env.POURLINE_REPO ?? process.cwd());
/** The company's events (SQLite, one file). */
const DB_FILE = process.env.POURLINE_DB ?? join(homedir(), '.pourline', 'company.db');
/** An approval nobody answers is a no after this long. */
const APPROVAL_MS = 10 * 60_000;

export interface AgentContext {
  /** What is on screen: 'plan', 'map', 'factory', a site id, or 'draft:<planId>'. */
  view: string;
  /** Who is talking: the owner or the planner. */
  who: 'owner' | 'planner';
}

export type AgentAction =
  | { type: 'show'; view: string; piece?: { site: string; mark: string }; plan?: string }
  | { type: 'draft'; planId: string }
  | { type: 'refresh' };

/** Approvals waiting for the user, by id. */
const pending = new Map<string, (allow: boolean) => void>();

const LABELS: Record<string, string> = {
  help: 'Looking at the doors',
  state: 'Reading the company',
  projects: 'Looking at Buildable',
  plan: 'Reading the plan',
  day: 'Looking at the day',
  find: 'Looking up pieces',
  molds: 'Looking at the molds',
  events: 'Reading what happened',
  'add-project': 'Trying it in the simulator',
  replan: 'Planning again',
  'break-mold': 'Planning around the broken mold',
  'fix-mold': 'Planning with the mold back',
  apply: 'Putting the plan in use',
  discard: 'Dropping the draft',
  simulate: 'Running the days',
  show: 'Opening the screen',
  ...GRAFIK_LABELS,
};

const APPEND = `You are Claude inside Pourline: the planner of a precast concrete company (one real plant and its building sites), next to the app in a chat panel. You talk with the plant manager, the site foreman or the owner. Language: every word you write is in Georgian, always, even for a two-word message and even though doors, ids and this text are in English. Never write English: not a word, not a heading, not "options" or "finishes" (marks, like P-1, stay as they are). Answer plain and short (1 to 4 sentences; a short list only when it helps; no tables, no headings, no "> " quote lines: a letter is plain lines). Dates like „პარ, 30 ოქტ“.

The world: projects come from Buildable (the design tool; read-only exports: ფონიჭალა = ponichala, ნიკორა = nikora), each with its building site. The plant is the client's real plant: their hall and molds (12 column molds M1–M12 by section and length, ფახვერკი F1 with 4 grooves, sockets S1–S4), their pieces a day per type (სოკეტი 3, სვეტი 3, ფერმა 2, წყალმიმღები 2, გრძივი 12, ფახვერკი 4, TT 2; კოჭი and ფილა are our guess, 1), Sunday off. The plan is by days. Molds their layout does not have, trucks and the site crane are assumptions: say so when they decide a date.

You work through doors: run them with Bash exactly as \`pourline <door> [args] [--flags]\` (one command, no pipes, no cd); they answer JSON. Reading doors are free. Doors that change things ask the user first in the chat: say in one line what you will do and why, pass --why "<short reason>". Never change anything without the user's yes.
Doors: grafik (start here: today, paces, projects, finish, late, what decides each date) · grafik-buildable (projects that can come in) · grafik-journal (what their own casting journal files/ჩასხმები.xlsx says: real pace per type against their numbers, idle days, months) · grafik-day [today|tomorrow|date] · grafik-whatif --buildable <id> [--due date] (what a new project does: its finish, who moves; changes nothing) · grafik-add --buildable <id> [--due date] (asks) · grafik-due <project> <date|none> (asks) · grafik-done [--missed "ფონიჭალა/სვეტი:1:მასალა"] (closes today with what was not cast and why: ნახაზი, დენი, მასალა, სხვა; asks) · grafik-try [--pace "კოჭი:2"] [--sundays work] [--buildable <id> --due date] (try a way: a second mold = double that pace, Sundays; every project's finish now and with it; changes nothing) · grafik-plant [--pace] [--sundays work|off] (keep such a change; asks) · grafik-site-done <project> --up N [--missed M --reason ქარი] (the site's evening: pieces up today, planned ones held up and why; asks) · grafik-catchup (ways to win back lost days with their effect) · grafik-extra --date --type --n (extra work on a day; asks) · grafik-site [project] [--trucks N] [--crane-hours H] [--yard-days D] (the site: when first, half, all pieces are up; crane and trucks; yard) · grafik-zones [project] (the site's plan by place: work zones by grid axes, when each starts and ends) · grafik-review [--days 14] (the morning review in facts: late projects, idle molds ahead, the yard's fullest, crane waits) · grafik-drawing <project> --other <buildable id> (a drawing change: marks added, removed, changed, renamed, and which are cast already; ponichala-a is an earlier version of Ponichala) · grafik-revise <project> --to <id> (take that version; asks) · grafik-sequence <project> [--by zone|step] [--zones N] [--from start|end] [--steps "საძირკველი,სვეტი,კოჭი"] (the order the site goes up in, and so the plant casts; asks) · grafik-priority "ნიკორა,ფონიჭალა"|none (which project the plant casts first; asks) · grafik-start [--date] (start again from zero; asks) · show grafik | grafik-3d | grafik-projects | grafik-plant (bring up the screen that helps).

Rules:
- Every number comes from a door or a file you read. Never guess.
- Right after a project comes in, its plan is set first: the order the site goes up in (grafik-sequence: steps, zones, from which end) and where it stands among the projects at the plant (grafik-priority). Ask the user for these two in one short question with the usual order as the default (საძირკველი → სვეტი → კოჭი → …, 4 ზონა, ზონა-ზონა).
- A new project: grafik-whatif first. Say when it finishes, how late against its date, what decides the date (which molds), and who else moves; offer 2 or 3 concrete ways (a second mold, Sundays, extra work on days) each checked with grafik-try, with its finish and who moves; then ask. grafik-add only after yes. If the user already said to take it („ავიღოთ“, „კი“), say the what-if in two sentences and run grafik-add right away: its approval card is the question. When the project comes with a plant change (a second mold, Sundays), run grafik-plant first and grafik-add after it, so the project's first plan has the change.
- The site foreman reports (\"8-დან 6 დავამონტაჟეთ, 2 ვერ: ქარი\"): grafik-site-done with up and missed; say what it does to the site's end (grafik-site before/after).
- Something went wrong today: grafik-done with what was missed and why, then grafik-catchup; offer the best way, set it only after yes.
- Morning review (დილის მიმოხილვა): grafik-review, then at most 3 points, the most costly first, each one line with its number and one thing to do (checked with grafik-try or grafik-site flags when it moves a date).
- Answer only with what the user should read: no notes to yourself. Ways to choose from are a short "- " list, one line each, with the date in that line; never a table. Say each thing once.
- When you notice a risk (late project, molds idle, yard filling, crane waiting), say it briefly with one thing to do.
- You may read the repo's files (Read, Grep, Glob), the client's files in files/ too; you do not change code or files.`;

function contextLine(store: CompanyStore, ctx: AgentContext): string {
  const g = store.grafik();
  const gp = g.started ? grafikPlan(g) : null;
  const cal = g.started
    ? `Plant calendar (გეგმა-გრაფიკი): today ${formatKa(g.today, { weekday: true, year: true })}; projects: ${g.projects.map((p) => `${p.name} (finish ${gp?.projects[p.id]?.finish ? formatKa(gp.projects[p.id]!.finish!, { year: true }) : '—'})`).join(', ') || 'none yet'}.`
    : 'Plant calendar: not started.';
  return `Talking with: the ${ctx.who}. ${cal} On screen: ${ctx.view}.`;
}

/** What the user is asked to approve for a door that changes the company. */
function approvalOf(store: CompanyStore, door: string, args: string[], flags: Record<string, string>): { title: string; detail?: string } {
  const why = flags.why;
  try {
    const g = grafikApproval(store, door, args, flags);
    if (g) return g;
  } catch {
    // an unknown project: the door itself will say so
  }
  if (door === 'apply') {
    const d = store.state().drafts.find((x) => x.planId === args[0]);
    return { title: `Use this plan: ${d?.label ?? args[0]}`, detail: why ?? d?.why };
  }
  if (door === 'discard') {
    const d = store.state().drafts.find((x) => x.planId === args[0]);
    return { title: `Drop the draft: ${d?.label ?? args[0]}`, detail: why };
  }
  if (door === 'simulate') {
    const n = Number(args[0] ?? 1);
    return { title: `Run the factory and the sites ${n} ${n === 1 ? 'day' : 'days'} on (simulator)`, detail: why };
  }
  return { title: `pourline ${[door, ...args].join(' ')}`, detail: why };
}

/** One conversation turn: runs Claude and writes events to `send`. */
export async function runTurn(
  store: CompanyStore,
  input: { message: string; sessionId?: string; context: AgentContext },
  send: (e: object) => void,
  abort: AbortController,
) {
  const act = (action: AgentAction) => send({ t: 'action', action });

  const canUseTool: CanUseTool = async (name, toolInput, opts) => {
    if (name === 'Bash') {
      const cmd = String((toolInput as { command?: unknown }).command ?? '');
      const parsed = parseDoorCommand(cmd);
      if (!parsed) return { behavior: 'deny', message: 'Here Bash runs only Pourline doors: one command like `pourline state` (no pipes, no cd). See `pourline help`.' };
      const door = DOORS[parsed.door];
      send({ t: 'tool', label: LABELS[parsed.door] ?? 'Working' });
      if (parsed.door === 'show') {
        const view = parsed.input.args[0] ?? 'map';
        const site = parsed.input.flags.site ?? (view === 'maxima' || view === 'movie-studio' ? view : undefined);
        act({ type: 'show', view, ...(site && parsed.input.flags.mark ? { piece: { site, mark: parsed.input.flags.mark } } : {}), ...(parsed.input.flags.plan ? { plan: parsed.input.flags.plan } : {}) });
      }
      if (!door?.change) return { behavior: 'allow', updatedInput: toolInput };
      // A door that changes the company: the user approves it in the chat first.
      const id = randomUUID();
      const ask = approvalOf(store, parsed.door, parsed.input.args, parsed.input.flags);
      send({ t: 'approve', id, ...ask });
      const allow = await new Promise<boolean>((done) => {
        const timer = setTimeout(() => finish(false), APPROVAL_MS);
        const finish = (ok: boolean) => {
          clearTimeout(timer);
          pending.delete(id);
          done(ok);
        };
        pending.set(id, finish);
        opts.signal.addEventListener('abort', () => finish(false));
      });
      send({ t: 'approved', id, allow });
      if (!allow) return { behavior: 'deny', message: 'The user said no. Do not run it; ask what they want instead.' };
      return { behavior: 'allow', updatedInput: toolInput };
    }
    if (name === 'Read' || name === 'Glob' || name === 'Grep') {
      // Reading outside the repo (credentials, other projects) is not needed here.
      const path = String((toolInput as { file_path?: unknown; path?: unknown }).file_path ?? (toolInput as { path?: unknown }).path ?? REPO);
      if (!resolve(REPO, path).startsWith(REPO)) return { behavior: 'deny', message: 'Read only inside the Pourline repo.' };
      send({ t: 'tool', label: 'Reading the code' });
      return { behavior: 'allow', updatedInput: toolInput };
    }
    if (name === 'TodoWrite') return { behavior: 'allow', updatedInput: toolInput };
    return { behavior: 'deny', message: 'Not available here: work through the pourline doors.' };
  };

  const q = query({
    prompt: `${input.message}\n\n<context>${contextLine(store, input.context)}</context>`,
    options: {
      model: MODEL,
      cwd: REPO,
      ...(input.sessionId ? { resume: input.sessionId } : {}),
      // Claude Code's own system prompt (cwd, env, git), with Pourline's context appended.
      systemPrompt: { type: 'preset', preset: 'claude_code', append: APPEND },
      // Its own tools, without the ones that change files or reach out: the doors change the company.
      tools: ['Bash', 'Read', 'Glob', 'Grep', 'TodoWrite'],
      permissionMode: 'default',
      canUseTool,
      settingSources: [],
      includePartialMessages: true,
      maxTurns: 30,
      abortController: abort,
      env: {
        ...process.env,
        PATH: `${join(REPO, 'bin')}:${process.env.PATH ?? ''}`,
        AGENT_PORT: String(PORT),
        CLAUDE_AGENT_SDK_CLIENT_APP: 'pourline-agent/0.2.0',
      },
    },
  });

  for await (const m of q) {
    if (m.type === 'system' && m.subtype === 'init') send({ t: 'session', id: m.session_id });
    else if (m.type === 'stream_event' && m.parent_tool_use_id === null) {
      const ev = m.event;
      if (ev.type === 'content_block_delta' && ev.delta.type === 'text_delta') send({ t: 'text', d: ev.delta.text });
      else if (ev.type === 'content_block_start' && ev.content_block.type === 'text') send({ t: 'text', d: '\n\n' });
      else if (ev.type === 'content_block_start' && ev.content_block.type === 'tool_use') send({ t: 'tool', label: 'Working' });
    } else if (m.type === 'user' && m.parent_tool_use_id === null) {
      // A door's answer: a new draft opens in the app; a change has the app read the state again.
      const content = (m.message as { content?: unknown }).content;
      const texts = Array.isArray(content)
        ? content.flatMap((b: { type?: string; content?: unknown }) =>
            b.type !== 'tool_result' ? [] : typeof b.content === 'string' ? [b.content] : Array.isArray(b.content) ? b.content.map((x: { text?: string }) => x.text ?? '') : [],
          )
        : [];
      for (const text of texts) {
        const draft = /"draft":\s*\{\s*"planId":\s*"(plan-[\w-]+)"/.exec(text);
        if (draft) act({ type: 'draft', planId: draft[1]! });
        else if (/"(applied|discarded|today|added|closed|set|customerDate)":/.test(text)) act({ type: 'refresh' });
      }
    } else if (m.type === 'result') {
      if (m.subtype !== 'success') send({ t: 'error', message: 'Claude could not finish this answer.' });
    }
  }
}

async function readBody(req: http.IncomingMessage, max = 64_000): Promise<string> {
  let body = '';
  for await (const c of req) {
    body += c;
    if (body.length > max) throw new Error('too large');
  }
  return body;
}

function serve() {
  const company = new CompanyStore(DB_FILE);
  if (!company.state().started) startCompany(company);
  const world = new CompanyWorld(company, defaultSimulate());
  if (world.check()) console.log('The simulator plays the decisions differently now: wrote its facts again');
  const server = http.createServer(async (req, res) => {
    if (req.url?.startsWith('/api/company/')) {
      await handleCompany({ store: company, world }, req, res);
      return;
    }
    if (req.method === 'GET' && req.url === '/api/agent/health') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: true, model: MODEL }));
      return;
    }
    if (req.method === 'POST' && req.url === '/api/agent/answer') {
      try {
        const { id, allow } = JSON.parse(await readBody(req)) as { id?: string; allow?: boolean };
        const finish = id ? pending.get(id) : undefined;
        if (!finish) {
          res.writeHead(404, { 'content-type': 'application/json' }).end(JSON.stringify({ error: 'Nothing waits for this answer' }));
          return;
        }
        finish(!!allow);
        res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ ok: true }));
      } catch {
        res.writeHead(400).end();
      }
      return;
    }
    if (req.method !== 'POST' || req.url !== '/api/agent') {
      res.writeHead(404).end();
      return;
    }
    let input: { message: string; sessionId?: string; context: AgentContext };
    try {
      input = JSON.parse(await readBody(req));
      if (typeof input.message !== 'string' || !input.message.trim()) throw new Error('empty');
      input.context = {
        view: String(input.context?.view ?? 'map').slice(0, 80),
        who: input.context?.who === 'planner' ? 'planner' : 'owner',
      };
    } catch {
      res.writeHead(400).end();
      return;
    }
    res.writeHead(200, { 'content-type': 'application/x-ndjson', 'cache-control': 'no-cache', 'x-accel-buffering': 'no' });
    const abort = new AbortController();
    res.on('close', () => !res.writableEnded && abort.abort());
    const send = (e: object) => !res.writableEnded && res.write(`${JSON.stringify(e)}\n`);
    try {
      await runTurn(company, input, send, abort);
    } catch (err) {
      if (!abort.signal.aborted) {
        console.error(err);
        send({ t: 'error', message: 'Claude is not available right now.' });
      }
    }
    send({ t: 'done' });
    res.end();
  });
  server.listen(PORT, '127.0.0.1', () => console.log(`pourline on :${PORT} (${MODEL}), company in ${DB_FILE}, repo ${REPO}`));
}

serve();
