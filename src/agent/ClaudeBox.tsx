/**
 * The Claude box: always there, small, at the bottom of the screen, with a few questions that fit
 * what is on screen. Using it opens the chat panel (it grows into it).
 */
import { useState } from 'react';
import clsx from 'clsx';
import { ArrowUp, Sparkles } from 'lucide-react';
import { useTwinStore } from '@/store/useTwinStore';
import { useCompany } from '@/company/useCompany';
import { useCompanyUi } from '@/company/useCompanyUi';
import { useAgent } from './useAgent';

function useSuggestions(): string[] {
  const view = useTwinStore((s) => (s.planOpen ? 'plan' : s.mapOpen ? 'projects' : s.place));
  const projects = useCompany((s) => s.state?.projects ?? []);
  const drafts = useCompany((s) => s.state?.drafts.length ?? 0);
  const site = useTwinStore((s) => s.factory.sites?.find((x) => x.id === s.place)?.name);
  if (drafts) return ['What does this draft change?', 'Is there a better option?'];
  if (!projects.length) return ['How is the company today?', 'Maxima comes in: can we take it?'];
  if (view === 'plan') return ['Why this order?', 'What does the plant cast tomorrow?', 'What if a column mold breaks?'];
  if (view === 'projects') return ['What needs me today?', 'Will every project be on time?', 'Run the factory 3 days'];
  if (view === 'factory') return ['What is the plant making today?', 'Which molds are the busiest?'];
  return [`When is ${site ?? 'this building'} done?`, 'What is the crane waiting for?'];
}

export default function ClaudeBox() {
  const open = useAgent((s) => s.open);
  const busy = useAgent((s) => s.busy);
  const sheet = useCompanyUi((s) => s.open);
  const in3d = useTwinStore((s) => !s.planOpen && !s.mapOpen);
  const suggestions = useSuggestions();
  const [text, setText] = useState('');
  if (open || sheet) return null;
  const ask = (q: string) => {
    if (!q.trim()) return;
    const a = useAgent.getState();
    a.setOpen(true);
    if (!busy) void a.send(q);
    setText('');
  };
  return (
    <div className={clsx('cbox', in3d && 'is-3d')} role="search" aria-label="Claude">
      <form
        className="cbox-row"
        onSubmit={(e) => {
          e.preventDefault();
          ask(text);
        }}
      >
        <Sparkles size={15} className="cbox-mark" />
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Tell Claude what happened, or ask…"
          aria-label="Tell Claude or ask"
        />
        <button type="submit" disabled={!text.trim()} aria-label="Send">
          <ArrowUp size={15} />
        </button>
      </form>
      <div className="cbox-chips">
        {suggestions.map((s) => (
          <button key={s} type="button" onClick={() => ask(s)}>
            {s}
          </button>
        ))}
        <button type="button" className="cbox-open" onClick={() => useAgent.getState().setOpen(true)} title="Open the conversation">
          Open the chat
        </button>
      </div>
    </div>
  );
}
