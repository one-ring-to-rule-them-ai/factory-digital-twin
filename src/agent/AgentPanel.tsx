/**
 * The chat with Claude: a panel on the right, over everything, opened from the top bar.
 * Claude works through Pourline's doors on the server; when it wants to change the company it
 * asks here first (an approval card: Yes / No). When it opens a screen or a draft, the app follows.
 */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import clsx from 'clsx';
import { ArrowUp, Check, Loader2, RotateCcw, ShieldQuestion, Sparkles, X, Paperclip } from 'lucide-react';
import { useAgent, type ChatMessage } from './useAgent';
import { useGrafikUi } from '@/grafik/useGrafikUi';
import { uploadFile, useGrafik } from '@/grafik/useGrafik';
import './agent.css';

const STARTERS = [
  'How is the company today?',
  'Maxima comes in, the customer wants it by 10 December. Can we take it?',
  'Run the factory 5 days',
  'What does the plant cast tomorrow?',
  'Column mold CM-02 broke this morning',
  'Why is the plan faster than the old way?',
];

/** The plant calendar speaks Georgian: so does the chat while it is open. */
const STARTERS_KA = [
  'რა ჩამოვასხათ დღეს?',
  'ნიკორა შემოდის, ვადა 1 ივლისი. რა მოხდება, თუ ავიღებთ?',
  'როდის მორჩება ყველა პროექტი?',
  'დღეს დენი გაითიშა: გრძივი ვერ ჩამოვასხით',
  'რომელი ყალიბია ყველაზე დატვირთული?',
];

export default function AgentPanel() {
  const ka = useGrafikUi((u) => u.open);
  const open = useAgent((s) => s.open);
  const messages = useAgent((s) => s.messages);
  const busy = useAgent((s) => s.busy);
  const doing = useAgent((s) => s.doing);
  const { send, setOpen, reset } = useAgent.getState();
  const [draft, setDraft] = useState('');
  const [attaching, setAttaching] = useState(false);
  const attach = async (f: File) => {
    setAttaching(true);
    try {
      const up = await uploadFile(f);
      setDraft((d) => `${d}${d ? '\n' : ''}[მიმაგრებული ფაილი: ${up.name}, id=${up.file}]\n`);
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
  }, [messages, doing]);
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
    if (!text.trim() || busy) return;
    void send(text);
    setDraft('');
  };
  const last = messages[messages.length - 1];
  return (
    <aside className="agent" aria-label="Ask Pourline">
      <header className="agent-head">
        <Sparkles size={16} />
        <div>
          <b>Claude</b>
          <span>{ka ? 'გეგმავს კალკულატორით და ყოველ ცვლილებამდე გეკითხებათ.' : "Plans with the calculator, asks before it changes anything. The plant's numbers are sample data."}</span>
        </div>
        {messages.length > 0 && (
          <button type="button" className="ui-icon-btn" onClick={reset} aria-label="New conversation" title="New conversation">
            <RotateCcw size={15} />
          </button>
        )}
        <button type="button" className="ui-icon-btn" onClick={() => setOpen(false)} aria-label="Close" title="Close (Esc)">
          <X size={16} />
        </button>
      </header>
      <div className="agent-list" ref={list} aria-live="polite">
        {messages.length === 0 && (
          <div className="agent-empty">
            <p>
              {ka
                ? 'უთხარით Claude-ს, რა მოხდა (პროექტი შემოვიდა, დენი გაითიშა), ან ჰკითხეთ „რა მოხდება, თუ…“. გეგმავს კალკულატორით და ცვლის მხოლოდ მაშინ, როცა იტყვით „კი“.'
                : 'Tell Claude what happens (a project comes in, a mold breaks) or ask what if. It plans with the calculator, shows you a draft, and changes the company only when you say yes.'}
            </p>
            <div className="agent-starters">
              {(ka ? STARTERS_KA : STARTERS).map((s) => (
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
              {m.text}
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
            {doing ?? (ka ? 'ფიქრობს' : 'Thinking')}…
          </div>
        )}
      </div>
      <form
        className="agent-input"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        {ka && (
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
        )}
        <textarea
          id="agent-input"
          ref={input}
          rows={1}
          value={draft}
          placeholder={ka ? 'დაწერეთ Claude-ს…' : 'Tell Claude or ask…'}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              submit();
            }
          }}
          aria-label="Your question"
        />
        <button type="submit" className="agent-send" disabled={busy || !draft.trim()} aria-label="Send">
          <ArrowUp size={17} />
        </button>
      </form>
    </aside>
  );
}

/** Claude wants to change the company: the user says yes or no. */
function Approval({ m }: { m: ChatMessage }) {
  const ka = useGrafikUi((u) => u.open);
  const a = m.approval!;
  const { answer } = useAgent.getState();
  return (
    <div className={clsx('agent-approve', a.answer === 'yes' && 'is-yes', a.answer === 'no' && 'is-no')} role="group" aria-label="Approval">
      <span className="agent-approve-k">
        <ShieldQuestion size={14} />
        {a.answer === 'yes' ? (ka ? 'დადასტურდა' : 'Approved') : a.answer === 'no' ? (ka ? 'არ გაკეთდა' : 'Not done') : ka ? 'Claude გეკითხებათ' : 'Claude asks'}
      </span>
      <b>{a.title}</b>
      {a.detail && <p>{a.detail}</p>}
      {(a.answer === 'ask' || a.answer === 'sending') && (
        <div className="agent-approve-btns">
          <button type="button" className="ui-btn" onClick={() => void answer(a.id, false)} disabled={a.answer === 'sending'}>
            {ka ? 'არა' : 'No'}
          </button>
          <button type="button" className="ui-btn ui-btn-primary" onClick={() => void answer(a.id, true)} disabled={a.answer === 'sending'}>
            <Check size={15} />
            {ka ? 'კი, გავაკეთოთ' : 'Yes, do it'}
          </button>
        </div>
      )}
    </div>
  );
}

/** Plain text with paragraphs, "- " lists and **bold**: what the agent writes. */
function Rich({ text }: { text: string }) {
  const blocks = text.trim().split(/\n{2,}/);
  return (
    <>
      {blocks.map((b, i) => {
        const lines = b.split('\n');
        if (lines.every((l) => /^\s*([-*•]|\d+\.)\s+/.test(l)))
          return (
            <ul key={i}>
              {lines.map((l, j) => (
                <li key={j}>{bold(l.replace(/^\s*([-*•]|\d+\.)\s+/, ''))}</li>
              ))}
            </ul>
          );
        return <p key={i}>{lines.map((l, j) => (j ? [<br key={j} />, bold(l)] : bold(l)))}</p>;
      })}
    </>
  );
}

function bold(s: string): ReactNode[] {
  return s.split(/\*\*(.+?)\*\*/g).map((part, i) => (i % 2 ? <b key={i}>{part}</b> : part));
}
