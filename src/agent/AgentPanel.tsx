/**
 * The chat with Claude: a panel on the right, over everything, opened from the top bar.
 * Claude works through Pourline's doors on the server; when it wants to change the company it
 * asks here first (an approval card: Yes / No). When it opens a screen or a draft, the app follows.
 */
import { Fragment, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import clsx from 'clsx';
import { ArrowUp, Check, Loader2, RotateCcw, ShieldQuestion, Sparkles, X, Paperclip } from 'lucide-react';
import { uploadFile, useGrafik } from '@/grafik/useGrafik';
import { useAgent, type ChatMessage } from './useAgent';
import './agent.css';

const STARTERS = [
  'დილის მიმოხილვა',
  'ჩვენი ჟურნალი ნახე: როგორ ვმუშაობთ?',
  'რომელი პროექტი აგვიანებს?',
  'დღევანდელი შეჯამება',
];

export default function AgentPanel() {
  const open = useAgent((s) => s.open);
  const messages = useAgent((s) => s.messages);
  const busy = useAgent((s) => s.busy);
  const doing = useAgent((s) => s.doing);
  const { send, setOpen, reset } = useAgent.getState();
  const [draft, setDraft] = useState('');
  const [attaching, setAttaching] = useState(false);
  const [files, setFiles] = useState<{ name: string; id: string }[]>([]);
  const attach = async (f: File) => {
    setAttaching(true);
    try {
      const up = await uploadFile(f);
      setFiles((x) => [...x, { name: up.name, id: up.file }]);
      input.current?.focus();
    } catch (err) {
      useGrafik.getState().say(`ფაილი ვერ აიტვირთა: ${(err as Error).message}`);
    } finally {
      setAttaching(false);
    }
  };
  const list = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);

  useLayoutEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [messages, doing, open]);
  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, setOpen]);

  if (!open) return null;
  const submit = (text = draft) => {
    if ((!text.trim() && !files.length) || busy) return;
    void send(`${files.map((f) => `[მიმაგრებული ფაილი: ${f.name}, id=${f.id}]\n`).join('')}${text}`);
    setDraft('');
    setFiles([]);
  };
  const last = messages[messages.length - 1];
  return (
    <aside className="agent" aria-label="Ask Pourline">
      <header className="agent-head">
        <Sparkles size={16} />
        <div>
          <b>Claude</b>
        </div>
        {messages.length > 0 && (
          <button type="button" className="ui-icon-btn" onClick={reset} aria-label="ახალი საუბარი" title="ახალი საუბარი">
            <RotateCcw size={15} />
          </button>
        )}
        <button type="button" className="ui-icon-btn" onClick={() => setOpen(false)} aria-label="დახურვა" title="დახურვა (Esc)">
          <X size={16} />
        </button>
      </header>
      <div className="agent-list" ref={list} aria-live="polite">
        {messages.length === 0 && (
          <div className="agent-empty">
            <div className="agent-starters">
              {STARTERS.map((s) => (
                <button key={s} type="button" onClick={() => submit(s)}>
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}
        {messages.map((m) =>
          m.role === 'approval' ? (
            <Approval key={m.id} m={m} />
          ) : m.role === 'user' ? (
            <div key={m.id} className="agent-msg is-user">
              {m.text.replace(/\[მიმაგრებული ფაილი: (.+?), id=[^\]]+\]/g, 'ფაილი: $1')}
            </div>
          ) : m.text ? (
            <div key={m.id} className={clsx('agent-msg is-bot', m.failed && 'is-failed')}>
              <Rich text={m.text} />
            </div>
          ) : null,
        )}
        {busy && (doing || !last?.text) && (
          <div className="agent-doing">
            <Loader2 size={14} className="agent-spin" />
            {doing ?? ('ფიქრობს')}…
          </div>
        )}
      </div>
      {files.length > 0 && (
        <div className="agent-files">
          {files.map((f) => (
            <span key={f.id}>
              <Paperclip size={13} /> {f.name}
              <button type="button" onClick={() => setFiles((x) => x.filter((y) => y.id !== f.id))} aria-label={`მოხსნა: ${f.name}`}>
                ×
              </button>
            </span>
          ))}
        </div>
      )}
      <form
        className="agent-input"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <label className="agent-attach" title="ფაილის მიმაგრება">
          <input
            type="file"
            aria-label="ფაილის მიმაგრება"
            disabled={busy || attaching}
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) void attach(f);
            }}
          />
          {attaching ? <Loader2 size={17} className="agent-spin" /> : <Paperclip size={17} />}
        </label>
        <textarea
          id="agent-input"
          ref={input}
          rows={1}
          value={draft}
          placeholder={'დაწერეთ Claude-ს…'}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              submit();
            }
          }}
          aria-label="თქვენი კითხვა"
        />
        <button type="submit" className="agent-send" disabled={busy || (!draft.trim() && !files.length)} aria-label="გაგზავნა">
          <ArrowUp size={17} />
        </button>
      </form>
    </aside>
  );
}

/** Claude wants to change the company: the user says yes or no. */
function Approval({ m }: { m: ChatMessage }) {
  const a = m.approval!;
  const { answer } = useAgent.getState();
  return (
    <div className={clsx('agent-approve', a.answer === 'yes' && 'is-yes', a.answer === 'no' && 'is-no')} role="group" aria-label="დადასტურება">
      <span className="agent-approve-k">
        <ShieldQuestion size={14} />
        {a.answer === 'yes' ? ('დადასტურდა') : a.answer === 'no' ? ('არ გაკეთდა') : 'Claude გეკითხებათ'}
      </span>
      <b>{a.title}</b>
      {a.detail && <p>{a.detail}</p>}
      {(a.answer === 'ask' || a.answer === 'sending') && (
        <div className="agent-approve-btns">
          <button type="button" className="ui-btn" onClick={() => void answer(a.id, false)} disabled={a.answer === 'sending'}>
            {'არა'}
          </button>
          <button type="button" className="ui-btn ui-btn-primary" onClick={() => void answer(a.id, true)} disabled={a.answer === 'sending'}>
            <Check size={15} />
            {'კი, გავაკეთოთ'}
          </button>
        </div>
      )}
    </div>
  );
}

const LIST_LINE = /^\s*([-*•]|\d+\.)\s+/;

/** Plain text with paragraphs, "- " lists, "| a | b |" tables and **bold**: what the agent writes. */
function Rich({ text }: { text: string }) {
  const blocks = text.trim().split(/\n{2,}/);
  return (
    <>
      {blocks.map((b, i) => {
        const lines = b.split('\n');
        if (lines.length > 1 && lines.every((l) => l.trim().startsWith('|'))) return <Table key={i} lines={lines} />;
        // Lines before the list (its title) are a paragraph of their own.
        const first = lines.findIndex((l) => LIST_LINE.test(l));
        const text = first < 0 ? lines : lines.slice(0, first);
        const items = first < 0 ? [] : lines.slice(first);
        return (
          <Fragment key={i}>
            {text.length > 0 && <p>{text.map((l, j) => (j ? [<br key={j} />, bold(l)] : bold(l)))}</p>}
            {items.length > 0 && (
              <ul>
                {items.map((l, j) => (
                  <li key={j}>{bold(l.replace(LIST_LINE, ''))}</li>
                ))}
              </ul>
            )}
          </Fragment>
        );
      })}
    </>
  );
}

function Table({ lines }: { lines: string[] }) {
  const cells = (l: string) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
  const rows = lines.filter((l) => !/^[\s|:-]+$/.test(l)).map(cells);
  const [head, ...body] = rows;
  return (
    <table className="agent-table">
      <thead>
        <tr>
          {head?.map((c, j) => (
            <th key={j}>{bold(c)}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {body.map((r, i) => (
          <tr key={i}>
            {r.map((c, j) => (
              <td key={j}>{bold(c)}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function bold(s: string): ReactNode[] {
  return s.split(/\*\*(.+?)\*\*/g).map((part, i) => (i % 2 ? <b key={i}>{part}</b> : part));
}
