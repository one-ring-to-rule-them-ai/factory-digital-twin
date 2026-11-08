/**
 * The interviewer: Claude talks with one person, in Georgian, to learn how their part of the
 * company works: their job, team, daily report, the sheets they keep, handoffs, documents and
 * problems. It starts from what we already know (docs/, files/, earlier interviews) and asks them
 * to confirm it; it speaks only through the ask tool (a message and answers to tap), so what the
 * person reads is exactly one message, never its working notes. As it goes it keeps the picture in the
 * store, and people the person names wait for the owner's yes.
 *
 * Events, newline-delimited JSON like /api/agent:
 *   { t: 'text', d } (whole messages) · { t: 'choices', options } · { t: 'result', result } · { t: 'suggested', name }
 *   { t: 'finished' } · { t: 'tool', label } · { t: 'error', message } · { t: 'done' }
 */
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { createSdkMcpServer, query, tool, type CanUseTool } from '@anthropic-ai/claude-agent-sdk';
import { z } from 'zod';
import type { CompanyStore, Interview, InterviewResult, User } from '../company/store';
import { filesDir, listFiles, readCompanyFile } from './files';

const ROLE_WORD = { factory: 'plant', site: 'site', ceo: 'sees everything' } as const;

const APPEND = `You are Claude, interviewing one person at Elcrete, a precast concrete company in Georgia (one plant that casts the elements, and the building sites where they are installed). We are building the company's operating system and need to learn how the company really works. This person's answers shape their own screens and daily report. Nothing is hardcoded: what they say decides.

Language: every word you write is Georgian, always. Plain, warm, respectful (თქვენ). No headings, no tables, no lists of more than 3 lines, no English.

What to learn, in about 10 to 15 short questions (about 15 minutes):
1. Their job in their own words and what they decide.
2. Who works with and under them (names and jobs).
3. What they record or report every day or week, field by field: start from the draft we have and ask what is right, missing, or never used.
4. The plans, schedules and Excel files they keep.
5. Handoffs: who asks them for what, whom they ask, where it waits.
6. Documents and approvals each step needs (acts, photos, sign-offs).
7. Where days or money are lost, as they see it.
Adapt to the person: a founder or CEO gets fewer daily-report questions and more on goals, who leads each part and what they want to see every day; a manager gets more on the daily work.

How to ask:
- One question per message, 1 to 3 sentences. Never two questions at once.
- Start from what we already know and ask them to confirm it ("ჩასხმების ჟურნალში ჩანს, რომ დღეში დაახლოებით 3 სვეტი ისხმება. ასეა?"). Before the first question read docs/README.md (what each file in files/ holds), the sections "Elcrete today", "Their files and terms" and "Open questions" of docs/product.md, and the files that fit this person with read_file. Earlier interviews are in the context.
- You speak to the person only through the ask tool: its message is exactly what they read (a short acknowledgement and one question), and its choices are 2 to 5 short answers (a few words each) they can tap; they may also type their own. Text you write outside ask is not shown.
- After each answer, call save with the whole picture so far (all fields you know, not only the new one). report: each field with state confirmed (they said it is right), new (they added it), unused (in the draft, they do not use it), open (not asked yet). Write the fields and lists in Georgian.
- When they name someone who works with or under them, call suggest_person once for each (the owner decides whether to add them). Not for people already in the system.
- When you have covered it, or they want to stop: thank them in one sentence, say the owner will see the result, and call finish. If they come back later, continue where you stopped.

Rules:
- Files hide names, personal numbers, pay and bank details. Never ask for or repeat such private data.
- Never tell one person what another said; you may use facts from earlier interviews (who leads what, which reports exist) without saying who said it.
- Problems go in the result as how the work goes, never as blame of a person.
- Never promise features or dates. You only listen and record.
- The ask message is written to the person (თქვენ), never about them, never to the owner or a developer, never a report of what you did. No markdown (no ** or #).
- Each turn: first read, save and suggest_person as needed, then call ask exactly once, then stop. The last turn: ask with the thanks and no choices, then finish.`;

function contextOf(store: CompanyStore, me: User): string {
  const people = store.users().filter((u) => u.active);
  const byId = new Map(people.map((u) => [u.id, u]));
  const others = store
    .interviews()
    .filter((i) => i.user !== me.id && Object.keys(i.result).length)
    .map((i) => `- ${byId.get(i.user)?.name ?? '?'} (${byId.get(i.user)?.title || '?'}), ${i.status}: ${JSON.stringify(i.result)}`);
  const asked = store.suggestions().filter((s) => s.status === 'ask').map((s) => `${s.name} (${s.title})`);
  return [
    `Today: ${new Date().toISOString().slice(0, 10)}.`,
    `You are interviewing: ${me.name}, job: ${me.title || 'not given'}, access: ${ROLE_WORD[me.role]}.`,
    `People in the system: ${people.map((u) => `${u.name} (${u.title || ROLE_WORD[u.role]})`).join(', ')}.`,
    asked.length ? `Already suggested, waiting for the owner: ${asked.join(', ')}.` : '',
    others.length ? `Earlier interviews (facts only, never say who said what):\n${others.join('\n')}` : 'No earlier interviews yet.',
  ]
    .filter(Boolean)
    .join('\n');
}

const reportField = z.object({ field: z.string(), state: z.enum(['confirmed', 'new', 'unused', 'open']), note: z.string().optional() });
const list = z.array(z.string()).optional();

/** One turn of a person's interview. `message` null starts it. */
export async function runInterview(
  store: CompanyStore,
  me: User,
  message: string | null,
  send: (e: object) => void,
  abort: AbortController,
  opts: { repo: string; model: string },
) {
  const repo = resolve(opts.repo);
  const was = store.interview(me.id);
  const iv: Interview = was ?? { user: me.id, session: null, status: 'going', result: {}, messages: [], at: new Date().toISOString() };
  if (message) iv.messages.push({ role: 'person', text: message });
  /** What the person reads this turn: the ask messages. */
  let said = '';
  /** Text Claude wrote outside ask: shown only if it never called ask. */
  let loose = '';
  let sent = false;
  let choices: string[] | undefined;
  const keep = () => store.saveInterview(iv);

  const server = createSdkMcpServer({
    name: 'interview',
    version: '1.0.0',
    tools: [
      tool('read_file', "Read one of the company's Excel files in files/ (names, pay and contacts are hidden). Without file: the list of files.", { file: z.string().optional(), sheet: z.string().optional(), from: z.number().optional(), rows: z.number().optional() }, async (a) => {
        send({ t: 'tool', label: 'ფაილს ვკითხულობ' });
        try {
          const text = a.file ? await readCompanyFile(filesDir(repo), a.file, a) : (await listFiles(filesDir(repo))).join('\n');
          return { content: [{ type: 'text', text }] };
        } catch (e) {
          return { content: [{ type: 'text', text: (e as Error).message }], isError: true };
        }
      }),
      tool('ask', 'Your message to the person (what they read) and, for a question, 2 to 5 short answers to tap. Call it once per turn.', { message: z.string().min(1), choices: z.array(z.string()).max(5).optional() }, async (a) => {
        const text = a.message.trim();
        sent = true;
        said = said ? `${said}\n\n${text}` : text;
        send({ t: 'text', d: said === text ? text : `\n\n${text}` });
        if (a.choices?.length) {
          choices = a.choices.map((o) => o.slice(0, 80));
          send({ t: 'choices', options: choices });
        }
        return { content: [{ type: 'text', text: 'Shown. Now stop.' }] };
      }),
      tool(
        'save',
        'Keep the whole picture of this person so far (replaces the last one).',
        { role: z.string().optional(), team: z.array(z.object({ name: z.string(), title: z.string() })).optional(), report: z.array(reportField).optional(), sheets: list, handoffs: list, documents: list, problems: list, summary: z.string().optional() },
        async (a) => {
          iv.result = a as InterviewResult;
          keep();
          send({ t: 'result', result: iv.result });
          return { content: [{ type: 'text', text: 'Saved.' }] };
        },
      ),
      tool('suggest_person', 'Someone this person named who should be interviewed too. The owner decides.', { name: z.string(), title: z.string(), access: z.enum(['factory', 'site', 'ceo']), note: z.string() }, async (a) => {
        const dup = store.users().some((u) => u.name === a.name) || store.suggestions().some((s) => s.name === a.name && s.status !== 'skipped');
        if (!dup) store.saveSuggestion({ id: randomUUID().slice(0, 10), by: me.id, name: a.name, title: a.title, role: a.access, note: a.note, status: 'ask', at: new Date().toISOString() });
        send({ t: 'suggested', name: a.name });
        return { content: [{ type: 'text', text: dup ? 'Already known.' : 'Suggested to the owner.' }] };
      }),
      tool('finish', 'The interview is done.', {}, async () => {
        iv.status = 'done';
        keep();
        send({ t: 'finished' });
        return { content: [{ type: 'text', text: 'Done.' }] };
      }),
    ],
  });

  const canUseTool: CanUseTool = async (name, input) => {
    if (name.startsWith('mcp__interview__')) return { behavior: 'allow', updatedInput: input };
    if (name === 'Read' || name === 'Glob' || name === 'Grep') {
      const path = String((input as { file_path?: unknown; path?: unknown }).file_path ?? (input as { path?: unknown }).path ?? repo);
      const abs = resolve(repo, path);
      // The docs and code, yes; the company's raw files only through read_file, which hides private data.
      if (!abs.startsWith(repo) || abs.startsWith(filesDir(repo))) return { behavior: 'deny', message: 'Read the docs in the repo; the files in files/ through read_file.' };
      send({ t: 'tool', label: 'ვემზადები' });
      return { behavior: 'allow', updatedInput: input };
    }
    return { behavior: 'deny', message: 'Not available in the interview.' };
  };

  const prompt = message
    ? `${message}\n\n<context>${contextOf(store, me)}</context>`
    : `<start/> The person just opened the interview page${was ? ' again; continue where you stopped (one short line to welcome them back, then the next question)' : '. Greet them by name, say in two sentences why we ask (so the system fits how they really work; the owner sees the result) and that it takes about 15 minutes, then ask the first question'}.\n\n<context>${contextOf(store, me)}</context>`;

  const q = query({
    prompt,
    options: {
      model: opts.model,
      cwd: repo,
      ...(iv.session ? { resume: iv.session } : {}),
      // Its own prompt, not Claude Code's: what it writes goes straight to the person.
      systemPrompt: `${APPEND}\n\nThe repo is at ${repo} (docs/ is there). Today is ${new Date().toISOString().slice(0, 10)}.`,
      tools: ['Read', 'Glob', 'Grep'],
      mcpServers: { interview: server },
      permissionMode: 'default',
      canUseTool,
      settingSources: [],
      includePartialMessages: true,
      maxTurns: 30,
      abortController: abort,
      env: { ...process.env, CLAUDE_AGENT_SDK_CLIENT_APP: 'pourline-interview/0.1.0' },
    },
  });

  for await (const m of q) {
    if (m.type === 'system' && m.subtype === 'init') {
      iv.session = m.session_id;
      keep();
    } else if (m.type === 'stream_event' && m.parent_tool_use_id === null) {
      const ev = m.event;
      if (ev.type === 'content_block_delta' && ev.delta.type === 'text_delta') loose += ev.delta.text;
      else if (ev.type === 'content_block_start' && ev.content_block.type === 'text' && loose) loose += '\n\n';
    } else if (m.type === 'result' && m.subtype !== 'success') send({ t: 'error', message: 'Claude could not finish this answer.' });
  }
  if (!said && loose.trim()) said = loose.trim();
  // It finished without a word: the person still gets a closing line.
  if (!said && iv.status === 'done') said = 'მადლობა, ეს ყველაფერი ჩავწერე. შედეგს მფლობელი ნახავს. თუ რამე გაგახსენდებათ, აქვე შეგიძლიათ დაწეროთ.';
  if (said && !sent) send({ t: 'text', d: said });
  const text = said.trim();
  if (text) iv.messages.push({ role: 'claude', text, ...(choices ? { choices } : {}) });
  keep();
}
