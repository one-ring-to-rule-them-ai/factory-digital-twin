/**
 * The agent chat: a panel on the right, over everything, opened from the top bar ("Ask").
 * The answers come from the agent server (Claude, on the box's login) using the planner's numbers;
 * when it changes the plan or moves the screen, the app follows (useAgent.runAction).
 */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import clsx from 'clsx';
import { ArrowUp, Loader2, RotateCcw, Sparkles, X } from 'lucide-react';
import { useAgent } from './useAgent';
import './agent.css';

const STARTERS = [
  'Why is the plan faster than the old way?',
  'What limits the plan?',
  'What if one footing mold breaks?',
  'Would a third shift be worth it?',
  'When is column C1 installed at Movie Studio?',
  'Play the plan on the map',
];

export default function AgentPanel() {
  const open = useAgent((s) => s.open);
  const messages = useAgent((s) => s.messages);
  const busy = useAgent((s) => s.busy);
  const doing = useAgent((s) => s.doing);
  const { send, setOpen, reset } = useAgent.getState();
  const [draft, setDraft] = useState('');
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
          <b>Ask Pourline</b>
          <span>Answers from the planner's numbers. The plant's numbers are sample data.</span>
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
            <p>Ask about the plan for Maxima and Movie Studio: why it works, what limits it, what a change would do. Ask it to change the plan or play it, and the app follows.</p>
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
          m.role === 'user' ? (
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
            {doing ?? 'Thinking'}…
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
        <textarea
          id="agent-input"
          ref={input}
          rows={1}
          value={draft}
          placeholder="Ask about the plan…"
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
