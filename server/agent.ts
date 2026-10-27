/**
 * Pourline's agent: a chat about the production plan, run with the Claude Agent SDK on this box's
 * Claude login. It has no file, shell or web tools, only Pourline's own: read the plan, try
 * what-ifs, find pieces, look at a day, apply factory changes, and move the screen. Decisions come
 * from the planner (a program); the agent explains them and runs it.
 *
 * POST /api/agent  { message, sessionId?, context: { applied, view, live, simDay } }
 *   -> newline-delimited JSON events:
 *      { t: 'session', id }        the conversation id (send it back to continue)
 *      { t: 'text', d }            a piece of the answer
 *      { t: 'tool', label }        what the agent is doing now ("Trying a change…")
 *      { t: 'action', action }     something for the app to do (apply changes, open a screen, watch)
 *      { t: 'error', message }     and { t: 'done' }
 *
 * Runs behind the site's password (Caddy proxies /api to it). Port: AGENT_PORT (8787).
 */
import http from 'node:http';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createSdkMcpServer, query, tool } from '@anthropic-ai/claude-agent-sdk';
import { z } from 'zod';
import { changeById } from '@/plan/planner';
import { daySchedule, findPieces, planFor, suggestionIds, summary, whatIf } from './planService';
import { CompanyStore } from './company/store';
import { handleCompany, startCompany } from './company/api';
import { CompanyWorld } from './company/companyWorld';
import { defaultSimulate } from './company/runner';

const PORT = Number(process.env.AGENT_PORT ?? 8787);
const MODEL = process.env.AGENT_MODEL ?? 'claude-opus-5-5';
const WORK_DIR = process.env.AGENT_DIR ?? '/tmp/pourline-agent';
mkdirSync(WORK_DIR, { recursive: true });
/** The company's events (SQLite, one file). */
const DB_FILE = process.env.POURLINE_DB ?? join(homedir(), '.pourline', 'company.db');

export interface AgentContext {
  /** Factory changes applied on the plan screen (change ids). */
  applied: string[];
  /** What is on screen: 'plan', 'map', 'factory', or a site id. */
  view: string;
  live: 'today' | 'plan' | 'old';
  simDay: number;
}

export type AgentAction =
  | { type: 'setApplied'; ids: string[] }
  | { type: 'show'; view: 'plan' | 'people' | 'map' | 'factory' | 'maxima' | 'movie-studio'; piece?: { site: string; mark: string } }
  | { type: 'watch'; way: 'plan' | 'old' | 'today' };

const SYSTEM = `You are the planning assistant inside Pourline, a digital twin of a precast concrete plant and two building sites.
You talk with a precast factory owner. Use plain words, short sentences, no jargon. Answer in 1 to 5 sentences unless asked for more; use a short list only when it helps. No tables, no headings.

What exists:
- Two real buildings, from the Buildable design tool: Maxima (644 pieces) and Movie Studio (718 pieces). Their pieces are real; footings, columns, beams and purlins are made at the plant; steel parts come from a steel supplier; a few big walls and slabs are cast on site.
- A sample plant: its molds, curing, shifts and trucks are made-up sample numbers. Say so when it matters.
- The planner (a program, not AI) decides what the plant casts each day, in which mold, for both buildings, so both finish as soon as possible. The old way: each site orders its next 36 pieces in erection order and the plant makes them first come, first served.
- Kinds of mold: footing molds, column molds, beam molds, purlin beds.

Rules:
- Every number you give must come from a tool result. Never guess numbers. Call get_plan before talking about the plan.
- Day numbers are plan days: day 1 is the first day, both sites start empty.
- How the plan works: sites build the whole building step by step (foundations, columns, beams, roof); each kind of mold makes only its own pieces, in that order, as late as it can while still on time; the slowest molds start on day 1. get_plan gives the details and the stock (days pieces wait).
- To test a change, call what_if. Only call apply_changes when the user asks to change the plan (e.g. "do it", "add it", "apply").
- Changes are ids: "molds:<kind>:+N" or "molds:<kind>:-N" (kind = stairMold for footing molds, columnMold, beamMold, slabBed for purlin beds; -N means molds out of service, e.g. broken), "shifts:1|2|3", "steam:on", "trucks:<n>".
- Labour cost (people, roles, hourly rates in lari) is in get_plan (labourGEL) and on the plan screen's "People & cost" tab (show view "people").
- Use show to bring the right screen up when it helps the user see what you mean (the plan, the map, the plant, a building or one piece). Use watch only when asked to play or watch it.
- If the user asks something the tools cannot answer, say so briefly.`;

/** One conversation turn: runs the agent and writes events to `send`. */
export async function runTurn(
  input: { message: string; sessionId?: string; context: AgentContext },
  send: (e: object) => void,
  abort: AbortController,
) {
  const ctx = input.context;
  let applied = ctx.applied.filter((id) => changeById(id));
  const act = (action: AgentAction) => send({ t: 'action', action });
  const json = (o: unknown) => ({ content: [{ type: 'text' as const, text: JSON.stringify(o) }] });
  const changeList = z.array(z.string()).describe('Change ids, e.g. ["molds:slabBed:+2", "shifts:3"]');

  const pourline = createSdkMcpServer({
    name: 'pourline',
    version: '1.0.0',
    tools: [
      tool('get_plan', 'The current production plan vs the old way: finish days, crane waiting, how busy each kind of mold is, what limits it, and the factory changes in effect.', {}, async () => {
        const p = await planFor(applied);
        return json({ ...summary(p), changesYouCanTry: suggestionIds() });
      }),
      tool(
        'what_if',
        'Try factory changes on top of the current plan in the simulation (nothing changes for the user). Use for questions like "what if a mold breaks" or "would a third shift help".',
        { changes: changeList },
        async ({ changes }) => json(await whatIf(await planFor(applied), changes)),
      ),
      tool(
        'find_pieces',
        'Find pieces in the plan and when each is cast, delivered and installed. Filter by site (Maxima / Movie Studio), mark (e.g. "C1") or type (footing, column, beam, roof beam, gutter beam, purlin, steel...).',
        { site: z.string().optional(), mark: z.string().optional(), type: z.string().optional(), limit: z.number().int().optional() },
        async (f) => json(findPieces(await planFor(applied), f)),
      ),
      tool('day_schedule', 'What happens on one day of the plan: pieces cast at the plant, delivered and installed, per building.', { day: z.number().int() }, async ({ day }) =>
        json(daySchedule(await planFor(applied), day)),
      ),
      tool(
        'apply_changes',
        'Change the factory in the app and plan again: replaces the changes in effect with this list (pass [] to go back to the factory as it is). Only when the user asks for it.',
        { changes: changeList },
        async ({ changes }) => {
          const ids = changes.filter((id) => changeById(id));
          const unknown = changes.filter((id) => !changeById(id));
          if (unknown.length) return json({ error: `Unknown change ids: ${unknown.join(', ')}` });
          applied = ids;
          act({ type: 'setApplied', ids });
          act({ type: 'show', view: 'plan' });
          return json({ applied: ids.map((id) => changeById(id)!.label), plan: summary(await planFor(ids)) });
        },
      ),
      tool(
        'show',
        'Bring a screen up in the app: the plan, people & cost (labour), the map, the plant in 3D, a building site in 3D, or one piece (site + mark) in its building.',
        {
          view: z.enum(['plan', 'people', 'map', 'factory', 'maxima', 'movie-studio']),
          site: z.enum(['maxima', 'movie-studio']).optional(),
          mark: z.string().optional(),
        },
        async ({ view, site, mark }) => {
          act({ type: 'show', view, ...(site && mark ? { piece: { site, mark } } : {}) });
          return json({ shown: view });
        },
      ),
      tool('watch', 'Play the plan (or the old way) live from empty sites on the map, fast; or go back to today ("today").', { way: z.enum(['plan', 'old', 'today']) }, async ({ way }) => {
        act({ type: 'watch', way });
        return json({ playing: way });
      }),
    ],
  });

  const labels: Record<string, string> = {
    get_plan: 'Reading the plan',
    what_if: 'Trying it in the simulation',
    find_pieces: 'Looking up pieces',
    day_schedule: 'Looking at the day',
    apply_changes: 'Planning again',
    show: 'Opening the screen',
    watch: 'Starting it',
  };
  const allowed = Object.keys(labels).map((n) => `mcp__pourline__${n}`);
  const where = `On screen now: ${ctx.view}. Live view: ${ctx.live === 'today' ? "today's state" : ctx.live === 'plan' ? 'playing the plan' : 'playing the old way'}, day ${ctx.simDay}. Changes in effect: ${applied.length ? applied.join(', ') : 'none'}.`;

  const q = query({
    prompt: `${input.message}\n\n<context>${where}</context>`,
    options: {
      model: MODEL,
      cwd: WORK_DIR,
      ...(input.sessionId ? { resume: input.sessionId } : {}),
      systemPrompt: SYSTEM,
      tools: [],
      mcpServers: { pourline },
      // Only Pourline's tools: built-ins are off (tools: []), and this lets nothing else through.
      canUseTool: async (name, toolInput) =>
        allowed.includes(name) ? { behavior: 'allow', updatedInput: toolInput } : { behavior: 'deny', message: 'Not available here.' },
      settingSources: [],
      includePartialMessages: true,
      maxTurns: 12,
      abortController: abort,
      env: { ...process.env, CLAUDE_AGENT_SDK_CLIENT_APP: 'pourline-agent/0.1.0' },
    },
  });

  for await (const m of q) {
    if (m.type === 'system' && m.subtype === 'init') send({ t: 'session', id: m.session_id });
    else if (m.type === 'stream_event' && m.parent_tool_use_id === null) {
      const ev = m.event;
      if (ev.type === 'content_block_delta' && ev.delta.type === 'text_delta') send({ t: 'text', d: ev.delta.text });
      else if (ev.type === 'content_block_start' && ev.content_block.type === 'text') send({ t: 'text', d: '\n\n' });
      else if (ev.type === 'content_block_start' && (ev.content_block.type === 'tool_use' || ev.content_block.type === 'mcp_tool_use')) {
        const name = String((ev.content_block as { name?: string }).name ?? '').replace('mcp__pourline__', '');
        send({ t: 'tool', label: labels[name] ?? 'Working' });
      }
    } else if (m.type === 'result') {
      if (m.subtype !== 'success') send({ t: 'error', message: 'The assistant could not finish this answer.' });
    }
  }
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
    if (req.method !== 'POST' || req.url !== '/api/agent') {
      res.writeHead(404).end();
      return;
    }
    let body = '';
    req.on('data', (c) => {
      body += c;
      if (body.length > 64_000) req.destroy();
    });
    req.on('end', async () => {
      let input: { message: string; sessionId?: string; context: AgentContext };
      try {
        input = JSON.parse(body);
        if (typeof input.message !== 'string' || !input.message.trim()) throw new Error('empty');
        input.context = {
          applied: Array.isArray(input.context?.applied) ? input.context.applied.map(String) : [],
          view: String(input.context?.view ?? 'map'),
          live: (['today', 'plan', 'old'] as const).includes(input.context?.live) ? input.context.live : 'today',
          simDay: Number(input.context?.simDay) || 1,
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
        await runTurn(input, send, abort);
      } catch (err) {
        if (!abort.signal.aborted) {
          console.error(err);
          send({ t: 'error', message: 'The assistant is not available right now.' });
        }
      }
      send({ t: 'done' });
      res.end();
    });
  });
  server.listen(PORT, '127.0.0.1', () => console.log(`pourline agent on :${PORT} (${MODEL}), company in ${DB_FILE}`));
  // Warm the plan for the factory as it is, so the first question is quick.
  void planFor([]);
}

serve();
