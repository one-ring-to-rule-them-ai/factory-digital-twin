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
import { useGrafikUi } from '@/grafik/useGrafikUi';
import { useGrafik } from '@/grafik/useGrafik';

/** Questions that fit the plant calendar's screen. */
function useGrafikSuggestions(): string[] {
  const tab = useGrafikUi((u) => u.tab);
  const first = useGrafik((g) => g.state?.projects[0]?.name);
  const any = useGrafik((g) => (g.state?.projects.length ?? 0) > 0);
  if (!any) return ['ნიკორა შემოდის: რა მოხდება, თუ ავიღებთ?', 'როგორ დავიწყო?'];
  if (tab === 'today') return ['რა არის დღეს გასაკეთებელი?', 'დღეს დენი გაითიშა: გრძივი ვერ ჩამოვასხით'];
  if (tab === 'all') return [`როდის მორჩება ${first ?? 'პროექტი'}?`, 'რა მოხდება, თუ სვეტებს ერთი კვირით გადავწევთ?'];
  if (tab === 'project') return ['რა იყო გასულ პარასკევს?', 'იპოვე დეფექტური ელემენტები'];
  if (tab === 'plant') return ['რომელი ყალიბია ყველაზე დატვირთული?', 'ფერმა დღეში 2 თუ გავხადოთ, რა შეიცვლება?'];
  if (tab === '3d') return ['როდის აიწყობა ნიკორა?', 'რა აკლია, რომ უფრო სწრაფად აიწყოს?'];
  return [`როდის მორჩება ${first ?? 'პროექტი'}?`, 'რა მოხდება, თუ ნიკორას ავიღებთ?', 'რატომ ასეთი რიგი?'];
}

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
  const ka = useGrafikUi((u) => u.open);
  const kaDialog = useGrafikUi((u) => !!u.dialog);
  const ka3d = useGrafikUi((u) => u.open && u.tab === '3d');
  const en = useSuggestions();
  const kaSuggestions = useGrafikSuggestions();
  const suggestions = ka ? kaSuggestions : en;
  const [text, setText] = useState('');
  if (open || sheet || kaDialog) return null;
  const ask = (q: string) => {
    if (!q.trim()) return;
    const a = useAgent.getState();
    a.setOpen(true);
    if (!busy) void a.send(q);
    setText('');
  };
  return (
    <div className={clsx('cbox', in3d && !ka && 'is-3d', ka && 'is-ka', ka3d && 'is-up')} role="search" aria-label="Claude">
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
          placeholder={ka ? 'უთხარით Claude-ს, რა მოხდა, ან ჰკითხეთ…' : 'Tell Claude what happened, or ask…'}
          aria-label={ka ? 'დაწერეთ Claude-ს' : 'Tell Claude or ask'}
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
        <button type="button" className="cbox-open" onClick={() => useAgent.getState().setOpen(true)} title={ka ? 'საუბრის გახსნა' : 'Open the conversation'}>
          {ka ? 'ჩატი' : 'Open the chat'}
        </button>
      </div>
    </div>
  );
}
