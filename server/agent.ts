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
import { DOORS, moldCode, parseDoorCommand } from './company/doors';
import { GRAFIK_LABELS, grafikApproval } from './grafik/doors';
import { grafikPlan } from '@/grafik/model';
import { formatKa } from '@/grafik/words';
import { dateOfDay, formatDate, worldDay } from '@/company/model';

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
  | { type: 'refresh' }
  | { type: 'grafik'; side?: string; tab?: string; project?: string; date?: string; mark?: string; typeName?: string; ids?: string };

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

const APPEND = `You are Claude inside Pourline: the head and the planner of a construction company's digital twin (a precast concrete plant and its building sites). You talk with the company's owner or planner in a chat panel next to the app's screens.

How to talk: plain words, short sentences, no jargon, no tables, no headings. Answer in 1 to 5 sentences unless asked for more; a short list only when it helps. English is not the user's first language. Dates as "Tue 1 Dec".

The company works through doors: run them with Bash, exactly as \`pourline <door> [args] [--flags]\` (one command, no pipes, no cd). They answer in JSON. \`pourline help\` lists them. Reading doors are free; doors that change the company (apply, discard, simulate) are shown to the user to approve first, so say in one line what you are about to do and why, and pass --why "<short reason>". Every change is recorded with who (you) and why.
Doors: state (start here: today, projects, plan in use, drafts, broken molds) · projects (what can come in from Buildable) · plan [id] · day [N|date|today|tomorrow] · find <mark> [--site] [--type] · molds · events [--days N] · add-project <maxima|movie-studio> [--date YYYY-MM-DD] (a "what if we take it" draft) · replan [--first <project>] (a draft from today; --first puts that project first) · break-mold <code like CM-02> (a draft with that mold out of service) · fix-mold <code> (a draft with it back) · apply <planId> · discard <planId> · simulate <days> (test mode: the simulator runs the world on) · show <plan|people|map|factory|maxima|movie-studio|draft> [--mark C1] [--plan planId].

What is real: the two projects (Maxima, Movie Studio) come from Buildable, the design tool: real pieces, shapes, weights, what rests on what. The plant (molds, curing, shifts, trucks), the site crane and crew, customer dates and locations are sample numbers: say so when it matters. Today the simulator plays the real world (test mode): no real reports yet.
How you plan: the calculator (a program) works out the exact day-by-day plan in the simulation (make: each mold each day; deliver: each truck's trips; assemble: each crane's pieces in a valid order). You know the situation, try options as drafts, choose, explain and ask. A plan starts from where the factory is today; nothing already made is lost. Projects already in keep their plan; a new one is fitted in around them.
Rules:
- Every number you give comes from a door. Never guess. Read \`pourline state\` before talking about the company.
- What-ifs are drafts (add-project, replan, break-mold). Show the draft (the app opens it), say what it does to each project's date, then ask. Run apply only when the user says yes to that draft. Never apply on your own.
- When the user says a project comes in: add-project. When a mold breaks: break-mold with its code. To let time run (test mode): simulate N days, after the user asks for it.
- Use show to bring up the screen that helps (the factory plan, a site, a piece, a draft).
- You may read the code and data in this repo (Read, Grep, Glob) to explain how something works; you do not change code or files here.
- If the doors cannot answer something, say so briefly.

The real plant calendar (გეგმა-გრაფიკი): a second part of Pourline, in Georgian, for the client's real precast plant. It is not the simulated sample plant above: it plans by the plant's own numbers (pieces a day per type: სოკეტი, სვეტი, ფერმა, წყალმიმღები, გრძივი, ფახვერკი, კოჭი, TT; Sunday off), the way the plant manager plans in Excel: the project with the nearest customer's date goes first, what it does not need that day goes to the next. Projects come from Buildable (nikora, maxima, movie-studio), by quantities, or from the plant's journal (ჩასხმები.xlsx) with what each still has to cast. Each evening the day is closed: what was cast, and what was not and why (ნახაზი, დენი, მასალა, სხვა); the plan starts again from the next working day, and each project's first plan is kept to show how far it moved.
Each element of a project with a 3D model has its own record: a status (დაგეგმილი, ყალიბში, ჩამოსხმული, გაგზავნილი at the factory; ობიექტზე, დამონტაჟებული, დამაგრებული on site), a dated history, a defect mark and documents. The factory and the site each have their own day and plan; the screen has one day on it, picked on a calendar. People can do all of this by hand on screen; you help when asked.
Its doors: grafik (start here: today, paces, projects with finish, late, first plan, what decides each date) · grafik-day [today|tomorrow|date] · grafik-whatif (--buildable nikora | --name X --rows "სვეტი:24,ფერმა:29") [--due date] (changes nothing) · grafik-catchup (ways to win back lost days, with their effect) · grafik-site [project] [--trucks N] [--crane-hours H] [--yard-days D] (the whole process as the replay shows it; changes nothing) · grafik-elements <project> [--mark C1] [--type სვეტი] [--status ჩამოსხმული] [--defective true] [--docs true] (find elements; no filter gives the counts) · grafik-element <project> <id or mark> (one element's whole record) · grafik-at <date|yesterday|today> [project] (what things looked like that day) · grafik-site-day <project> (the site's list for its day) · grafik-draft (the open draft and what it moves) · grafik-show [--side factory|site] [--tab today|all|project] [--project X] [--mark C1 | --type სვეტი | --ids o1] [--date D] (open that screen and highlight elements: use it whenever you talk about elements) · show grafik-projects | grafik-plant | grafik-3d.
Plan changes only ever open a draft, which shows at the top of the user's screen with what it moves; nothing changes until a person presses "ამ გეგმის გამოყენება" or says yes in the chat: grafik-move <project> --type სვეტი --days 7 [--side site] · grafik-first <project> --type · grafik-next <project> --mark C1 [--side site] · grafik-add (--buildable | --name --rows) [--due] · grafik-extra --date --type --n · grafik-due <project> <date|none>. Run grafik-draft-use (asks approval) only after the user says yes to that draft; grafik-draft-drop throws it away. While a draft is open nothing else can be recorded: settle it first.
What happened is recorded through doors the user approves in the chat: grafik-done [--missed "KMC/გრძივი:12:დენი"] (closes the factory's day) · grafik-site-done <project> [--missed "დასამონტაჟებელი/სვეტი:2:დენი"] · grafik-status <project> --status X (--ids | --mark | --type) [--n] [--date past day] [--side] · grafik-defect <project> (--ids | --mark | --type) [--n] [--off] [--note] · grafik-ship <project> --type --n · grafik-doc <project> --file <id> --name N --kind photo|passport|other (--ids | --mark | --type) [--n] · grafik-undo [--who claude] (takes back the newest change). A message may say a file was attached, with its id: that is what --file takes. "ეს ელემენტი" means the selected elements in the context line: pass their ids. If the context has selected elements and the user names none, use those.
In the 3D, their own hall (their layout file) is real; the molds their layout does not have, the trucks and the crane are assumptions (say so); the making is exactly the calendar's.
When the user writes in Georgian, answer in Georgian (plain, short; dates like „პარ, 30 ოქტ“). When the user talks about the real plant, its projects (ნიკორა, KMC, ფონიჭალა...), the journal or the calendar, use the grafik doors. A new project is a what-if first (grafik-whatif): say its finish and what moves, then ask; propose it with grafik-add after yes. After a day is closed with something not cast, offer the best grafik-catchup option and propose it (grafik-extra) after yes. Paces marked as guessed (კოჭი, ფილა) are our guess, not the plant's number: say so when they decide a date.`;

function contextLine(store: CompanyStore, ctx: AgentContext): string {
  const s = store.state();
  const today = s.started ? formatDate(dateOfDay(s.started.startDate, worldDay(s.now))) : 'not started';
  const projects = s.projects.map((p) => p.name).join(', ') || 'none yet';
  const drafts = s.drafts.map((d) => `${d.label} (${d.planId})`).join('; ') || 'none';
  const g = store.grafik();
  const gp = g.started ? grafikPlan(g) : null;
  const cal = g.started
    ? `Plant calendar (გეგმა-გრაფიკი): today ${formatKa(g.today, { weekday: true, year: true })}; projects: ${g.projects.map((p) => `${p.name} (finish ${gp?.projects[p.id]?.finish ? formatKa(gp.projects[p.id]!.finish!, { year: true }) : '—'})`).join(', ') || 'none yet'}.`
    : 'Plant calendar: not started.';
  return `Talking with: the ${ctx.who}. Sample world today: ${today} (day ${worldDay(s.now)}). Projects: ${projects}. Drafts waiting: ${drafts}. Broken molds: ${s.broken.map(moldCode).join(', ') || 'none'}. ${cal} On screen: ${ctx.view}.`;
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
      if (parsed.door === 'grafik-show') {
        const f = parsed.input.flags;
        act({ type: 'grafik', ...(f.side ? { side: f.side } : {}), ...(f.tab ? { tab: f.tab } : {}), ...(f.project ? { project: f.project } : {}), ...(f.date ? { date: f.date } : {}), ...(f.mark ? { mark: f.mark } : {}), ...(f.type ? { typeName: f.type } : {}), ...(f.ids ? { ids: f.ids } : {}) });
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
        else if (/"(applied|discarded|today|added|closed|set|customerDate|changed|shipped|draftOpened|undone|defective)":/.test(text)) act({ type: 'refresh' });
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
