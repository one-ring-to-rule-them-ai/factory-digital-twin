/**
 * ?interview: Claude interviews the signed-in person, one question at a time, with answers to tap.
 * Their picture (job, team, daily report…) fills in under the chat as they answer.
 * ?interview&all: the owner sees everyone: who is done, what each said, and the people the
 * interviews named, to add (with a link to send) or skip.
 */
import { useEffect, useRef, useState } from 'react';
import { ArrowUp, Check, Copy, Loader2 } from 'lucide-react';
import { useMe, ROLE_NAME, type Person } from '@/auth/useMe';
import { all, answerSuggestion, interviewLink, mine, turn, type ChatLine, type Interview, type InterviewResult, type Suggestion } from './api';
import './interview.css';

const search = new URLSearchParams(window.location.search);

export default function InterviewApp() {
  const me = useMe((x) => x.me)!;
  if (me.role === 'ceo' && search.has('all')) return <Overview />;
  return <Chat />;
}

function Chat() {
  const me = useMe((x) => x.me)!;
  const [lines, setLines] = useState<ChatLine[]>([]);
  const [result, setResult] = useState<InterviewResult>({});
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [doing, setDoing] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [pic, setPic] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const started = useRef(false);

  const go = async (message: string | null) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    setDoing('ფიქრობს');
    let got = '';
    setLines((l) => [...l, ...(message ? [{ role: 'person' as const, text: message }] : []), { role: 'claude', text: '' }]);
    const write = (patch: Partial<ChatLine>) => setLines((l) => l.map((x, i) => (i === l.length - 1 ? { ...x, ...patch } : x)));
    try {
      await turn(message, (e) => {
        if (e.t === 'text') {
          got = (got + e.d).replace(/^\s+/, '');
          write({ text: got });
          if (got) setDoing(null);
        } else if (e.t === 'choices') write({ choices: e.options });
        else if (e.t === 'result') setResult(e.result);
        else if (e.t === 'finished') setDone(true);
        else if (e.t === 'tool') setDoing(e.label);
        else if (e.t === 'error') setError(e.message);
      });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLines((l) => (l.length && !l[l.length - 1].text ? l.slice(0, -1) : l));
      setBusy(false);
      setDoing(null);
    }
  };

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void mine().then((iv: Interview | null) => {
      if (iv) {
        setLines(iv.messages);
        setResult(iv.result);
        setDone(iv.status === 'done');
      }
      // A new interview, or one where the person spoke last: Claude speaks.
      const last = iv?.messages[iv.messages.length - 1];
      if (!iv || !last || last.role === 'person') void go(null);
    }, (e: Error) => setError(e.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    end.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [lines, doing, busy]);

  const last = lines[lines.length - 1];
  const send = (t: string) => {
    const m = t.trim();
    if (!m || busy) return;
    setText('');
    void go(m);
  };
  return (
    <div className="iv">
      <header className="ivtop">
        <div className="ivwho"><span className="ivav">{me.name.slice(0, 1)}</span><div><b>{me.name}</b><small>{me.title || ROLE_NAME[me.role]}</small></div></div>
        <button type="button" className="ivtag ivpicbtn" aria-expanded={pic} onClick={() => setPic(!pic)}>{pic ? 'საუბარი' : 'თქვენი სურათი'}</button>
        <span className="ivtag ivwide">ინტერვიუ</span>
      </header>
      <div className={`ivbody${pic ? ' pic' : ''}`}>
        <main className="ivchat">
          {lines.map((l, i) => (
            <div key={i} className={`ivmsg ${l.role}`}>{l.text}</div>
          ))}
          {doing && <div className="ivdoing"><Loader2 size={14} className="spin" />{doing}</div>}
          {!busy && !done && last?.role === 'claude' && last.choices && (
            <div className="ivpicks">{last.choices.map((c) => <button key={c} type="button" onClick={() => send(c)}>{c}</button>)}</div>
          )}
          {done && <div className="ivdone"><Check size={16} />მადლობა! ინტერვიუ დასრულებულია. თუ რამე დაგავიწყდათ, შეგიძლიათ აქვე დაწეროთ.</div>}
          {error && <div className="iverr">{error}</div>}
          <div ref={end} />
        </main>
        <aside className="ivside"><Picture r={result} title="თქვენი სურათი" /></aside>
      </div>
      <form className="ivsend" onSubmit={(e) => { e.preventDefault(); send(text); }}>
        <textarea rows={1} aria-label="პასუხი" placeholder="დაწერეთ პასუხი…" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(text); } }} />
        <button type="submit" aria-label="გაგზავნა" disabled={busy || !text.trim()}><ArrowUp size={18} /></button>
      </form>
    </div>
  );
}

const STATE: Record<string, string> = { confirmed: 'დადასტურდა', new: 'ახალი', unused: 'არ იყენებს', open: 'ჯერ არ უკითხავს' };

/** What an interview found so far. */
function Picture({ r, title }: { r: InterviewResult; title?: string }) {
  const empty = !r.role && !r.team?.length && !r.report?.length;
  return (
    <div className="ivpic">
      {title && <h2>{title}</h2>}
      {empty && <p className="ivfine">აქ გამოჩნდება, რასაც საუბრისას ვიგებთ: თქვენი საქმე, გუნდი, დღის რეპორტი.</p>}
      {r.summary && <p className="ivsum">{r.summary}</p>}
      {r.role && <Sec h="საქმე"><p>{r.role}</p></Sec>}
      {!!r.team?.length && <Sec h="გუნდი">{r.team.map((t) => <div key={t.name} className="ivrow"><span>{t.name}</span><small>{t.title}</small></div>)}</Sec>}
      {!!r.report?.length && (
        <Sec h="დღის რეპორტი">
          {r.report.map((f) => (
            <div key={f.field} className="ivrow"><span className={f.state === 'unused' ? 'struck' : ''}>{f.field}{f.note && <small className="ivnote">{f.note}</small>}</span><span className={`ivst ${f.state}`}>{STATE[f.state]}</span></div>
          ))}
        </Sec>
      )}
      <List h="ცხრილები და გეგმები" items={r.sheets} />
      <List h="ვინ ვის რას სთხოვს" items={r.handoffs} />
      <List h="დოკუმენტები და დადასტურებები" items={r.documents} />
      <List h="სად იკარგება დრო" items={r.problems} />
    </div>
  );
}
const Sec = ({ h, children }: { h: string; children: React.ReactNode }) => <section className="ivsec"><h3>{h}</h3>{children}</section>;
const List = ({ h, items }: { h: string; items?: string[] }) => (items?.length ? <Sec h={h}><ul>{items.map((x) => <li key={x}>{x}</li>)}</ul></Sec> : null);

function Overview() {
  const [data, setData] = useState<{ people: Person[]; interviews: Interview[]; suggestions: Suggestion[] } | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = () => all().then(setData, (e: Error) => setError(e.message));
  useEffect(() => {
    void load();
    const t = window.setInterval(() => void load(), 15_000);
    return () => window.clearInterval(t);
  }, []);
  const copy = async (p: Person) => {
    await navigator.clipboard?.writeText(interviewLink(p)).catch(() => undefined);
    setCopied(p.id);
    window.setTimeout(() => setCopied(null), 2000);
  };
  const answer = async (s: Suggestion, add: boolean) => {
    try {
      const r = await answerSuggestion(s.id, add);
      if (r.user) await copy(r.user);
      await load();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  if (!data) return <div className="iv"><div className="ivdoing" style={{ margin: 24 }}><Loader2 size={14} className="spin" />{error ?? 'იტვირთება'}</div></div>;
  const iv = new Map(data.interviews.map((i) => [i.user, i]));
  const name = (id: string) => data.people.find((p) => p.id === id)?.name ?? '';
  const ask = data.suggestions.filter((s) => s.status === 'ask');
  const people = data.people.filter((p) => p.active);
  const doneN = people.filter((p) => iv.get(p.id)?.status === 'done').length;
  return (
    <div className="iv ivall">
      <header className="ivtop">
        <div className="ivwho"><div><b>ინტერვიუები</b><small>{doneN} / {people.length} დასრულდა</small></div></div>
        <a className="ivtag" href="?flow">აპი</a>
      </header>
      <div className="ivlist">
        {ask.length > 0 && (
          <section>
            <h2>ინტერვიუებში დასახელდნენ</h2>
            {ask.map((s) => (
              <div key={s.id} className="ivcard">
                <b>{s.name} · {s.title}</b>
                <small>{name(s.by)}: {s.note}</small>
                <div className="ivacts">
                  <button type="button" className="ivprimary" onClick={() => void answer(s, true)}>დამატება და ბმულის კოპირება</button>
                  <button type="button" className="ivghost" onClick={() => void answer(s, false)}>გამოტოვება</button>
                </div>
              </div>
            ))}
          </section>
        )}
        <section>
          <h2>ხალხი</h2>
          {people.map((p) => {
            const i = iv.get(p.id);
            const st = !i ? 'not' : i.status;
            return (
              <div key={p.id} className="ivperson">
                <button type="button" className="ivphead" aria-expanded={open === p.id} onClick={() => setOpen(open === p.id ? null : p.id)}>
                  <span><b>{p.name}</b><small>{p.title || ROLE_NAME[p.role]}</small></span>
                  <span className={`ivst ${st === 'done' ? 'confirmed' : st === 'going' ? 'new' : 'open'}`}>{st === 'done' ? 'დასრულდა' : st === 'going' ? 'მიმდინარეობს' : 'არ დაწყებულა'}</span>
                </button>
                {open === p.id && (
                  <div className="ivpbody">
                    <div className="ivacts">
                      <input readOnly className="ivlink" aria-label={`${p.name}: ინტერვიუს ბმული`} value={interviewLink(p)} onFocus={(e) => e.target.select()} />
                      <button type="button" className="ivghost" onClick={() => void copy(p)}>{copied === p.id ? <><Check size={13} /> დაკოპირდა</> : <><Copy size={13} /> ბმული</>}</button>
                    </div>
                    {i ? <Picture r={i.result} /> : <p className="ivfine">გაუგზავნეთ ბმული. გახსნისას ინტერვიუ თავისით დაიწყება.</p>}
                  </div>
                )}
              </div>
            );
          })}
        </section>
        {error && <div className="iverr">{error}</div>}
      </div>
    </div>
  );
}
