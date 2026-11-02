/**
 * Today: in the morning, the list of what to cast (project, mark, type, pieces); in the evening,
 * what was done. "All done" in one tap; whatever was not done is unticked with its reason. Closing
 * the day plans again from the next working day; if a project now ends later than its first plan,
 * a way to catch up is offered with its effect.
 */
import { useEffect, useMemo, useState } from 'react';
import clsx from 'clsx';
import { Check, CheckCheck, Minus, Plus, Sparkles, X } from 'lucide-react';
import { TYPE_IDS, typeName, type TypeId } from '@/data/realPlant';
import { dayOf, nextWorkday, shifts, type Cast, type Shift } from '@/plan/daily';
import { REASONS, grafikPlan, type DayItem, type MissReason } from './model';
import { catchUp, type CatchUp } from './catchup';
import { useGrafik } from './useGrafik';
import { useGrafikUi } from './useGrafikUi';
import { formatKa, formatN, moveWords } from './words';
import { Dot, Empty, concrete, usePlanOf } from './parts';
import { useAgent } from '@/agent/useAgent';

interface Mark {
  done: number;
  reason?: MissReason;
}

const key = (c: Pick<Cast, 'project' | 'type'>) => `${c.project}|${c.type}`;

interface Closed {
  date: string;
  next: string;
  moved: Shift[];
  missed: DayItem[];
  options: CatchUp[];
  answered?: 'yes' | 'no';
}

/** `addable`: the plant head can also write down what was cast outside the plan. */
export default function TodayScreen({ addable = false }: { addable?: boolean }) {
  const s = useGrafik((x) => x.state)!;
  const busy = useGrafik((x) => x.busy);
  const plan = usePlanOf(s)!;
  const day = dayOf(plan, s.plant, s.today);
  const casts = useMemo(() => [...day.casts].sort((a, b) => TYPE_IDS.indexOf(a.type) - TYPE_IDS.indexOf(b.type)), [day]);
  const [marks, setMarks] = useState<Record<string, Mark>>({});
  const [closed, setClosed] = useState<Closed | null>(null);
  const [added, setAdded] = useState<DayItem[]>([]);
  useEffect(() => {
    setMarks({});
    setAdded([]);
  }, [s.today]);
  const name = (id: string) => s.projects.find((p) => p.id === id)?.name ?? id;
  const color = (id: string) => s.projects.find((p) => p.id === id)?.color ?? '#ddd';
  const markOf = (c: Cast): Mark => marks[key(c)] ?? { done: c.n };
  const set = (c: Cast, m: Mark) => setMarks((x) => ({ ...x, [key(c)]: m }));
  const pieces = casts.reduce((a, c) => a + c.n, 0);
  const notDone = casts.filter((c) => markOf(c).done < c.n);
  const conc = concrete(casts);

  const close = async () => {
    const items: DayItem[] = casts.map((c) => {
      const m = markOf(c);
      return { project: c.project, type: c.type, marks: c.marks.map((x) => x.mark), planned: c.n, done: m.done, ...(m.done < c.n ? { reason: m.reason ?? 'other' } : {}) };
    });
    const before = plan;
    const r = await useGrafik.getState().closeFactory(items.map((x) => ({ project: x.project, type: x.type, done: x.done, ...(x.reason ? { reason: x.reason } : {}) })), added);
    if (!r) return;
    const next = useGrafik.getState().state!;
    const after = grafikPlan(next);
    setClosed({ date: s.today, next: next.today, moved: shifts(before, after).filter((x) => x.days), missed: items.filter((x) => x.done < x.planned), options: catchUp(next) });
  };

  return (
    <div className="gk-screen gk-today">
      {closed && <ClosedCard c={closed} name={name} onAnswer={(a) => setClosed({ ...closed, answered: a })} onClose={() => setClosed(null)} />}
      <div className="gk-head">
        <div>
          <span className="gk-kicker">{closed ? 'ახალი დღე' : 'დღეს'}</span>
          <h2>{formatKa(s.today, { weekday: true, long: true })}</h2>
          <p className="gk-sub">
            {day.off
              ? 'დასვენების დღეა.'
              : pieces
                ? `${formatN(pieces)} ელემენტი${conc ? ` · ბეტონი ${conc.m3.toLocaleString('en-US')} მ³${conc.all ? '' : ' (მხოლოდ Buildable-ის პროექტებში: დანარჩენის მოცულობა უცნობია)'}` : ''}`
                : 'დღეს ჩამოსასხმელი არაფერია.'}
          </p>
        </div>
        {!day.off && casts.length > 0 && (
          <div className="gk-head-actions">
            <button type="button" className="ui-btn" onClick={() => setMarks({})} disabled={!notDone.length}>
              <CheckCheck size={15} /> ყველა შესრულდა
            </button>
            <button type="button" className="ui-btn ui-btn-primary" onClick={() => void close()} disabled={!!busy}>
              <Check size={15} /> დღის დახურვა
            </button>
          </div>
        )}
      </div>

      {day.off || !casts.length ? (
        <Empty
          title={day.off ? 'დღეს დასვენებაა' : 'დღეს გეგმა ცარიელია'}
          actions={
            <button type="button" className="ui-btn ui-btn-primary" onClick={() => void useGrafik.getState().add([{ type: 'grafik.day', data: { date: s.today, items: [] } }], 'დღე იხურება')}>
              შემდეგ სამუშაო დღეზე: {formatKa(nextWorkday(s.plant, s.today), { weekday: true })}
            </button>
          }
        >
          {s.projects.length ? 'კალენდარში ეს დღე ცარიელია.' : 'ჯერ პროექტი არ არის.'}
        </Empty>
      ) : (
        <section className="gk-card gk-list" aria-label="დღის სია">
          {casts.map((c) => {
            const m = markOf(c);
            const ok = m.done >= c.n;
            return (
              <div key={key(c)} className={clsx('gk-item', !ok && 'is-not')}>
                <button type="button" className={clsx('gk-check', ok && 'is-on')} onClick={() => set(c, ok ? { done: 0, reason: m.reason } : { done: c.n })} aria-pressed={ok} aria-label={ok ? 'გაკეთდა' : 'არ გაკეთდა'}>
                  {ok ? <Check size={16} /> : <X size={16} />}
                </button>
                <Dot color={color(c.project)} />
                <b className="gk-item-p">{name(c.project)}</b>
                <span className="gk-item-t">{typeName(c.type)}</span>
                <span className="gk-item-m" title={c.marks.map((x) => `${x.mark || typeName(c.type)} ×${x.n}`).join(', ')}>
                  {c.marks
                    .filter((x) => x.mark)
                    .slice(0, 4)
                    .map((x) => `${x.mark}${c.marks.length > 1 ? ` ×${x.n}` : ''}`)
                    .join(', ')}
                  {c.marks.filter((x) => x.mark).length > 4 ? ` +${c.marks.length - 4}` : ''}
                </span>
                <span className="gk-item-n">
                  {ok ? (
                    <b>× {c.n}</b>
                  ) : (
                    <span className="gk-stepper" aria-label="რამდენი გაკეთდა">
                      <button type="button" onClick={() => set(c, { ...m, done: Math.max(0, m.done - 1) })} aria-label="ნაკლები" disabled={m.done <= 0}>
                        <Minus size={13} />
                      </button>
                      <b>
                        {m.done} / {c.n}
                      </b>
                      <button type="button" onClick={() => set(c, { ...m, done: Math.min(c.n, m.done + 1) })} aria-label="მეტი">
                        <Plus size={13} />
                      </button>
                    </span>
                  )}
                </span>
                {!ok && (
                  <div className="gk-reasons" role="radiogroup" aria-label="რატომ">
                    <span>რატომ:</span>
                    {(Object.keys(REASONS) as MissReason[]).map((r) => (
                      <button key={r} type="button" role="radio" aria-checked={(m.reason ?? 'other') === r} className={clsx((m.reason ?? 'other') === r && 'is-on')} onClick={() => set(c, { ...m, reason: r })}>
                        {REASONS[r]}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
          {notDone.length > 0 && (
            <p className="gk-list-foot">
              არ გაკეთდება: {notDone.map((c) => `${name(c.project)} ${typeName(c.type)} ${c.n - markOf(c).done}`).join(', ')}. დახურვის შემდეგ გეგმა ხვალიდან თავიდან დაითვლება.
            </p>
          )}
        </section>
      )}
      {addable && !day.off && <AddCast added={added} onChange={setAdded} name={name} />}
    </div>
  );
}

/** What was cast outside the plan: project, type, pieces. It goes in with the day. */
export function AddCast({ added, onChange, name }: { added: DayItem[]; onChange: (x: DayItem[]) => void; name: (id: string) => string }) {
  const projects = useGrafik((x) => x.state!.projects);
  const [project, setProject] = useState('');
  const [type, setType] = useState<TypeId>(TYPE_IDS[0]!);
  const [n, setN] = useState(1);
  const add = () => {
    const id = project || projects[0]?.id;
    if (id && n > 0) onChange([...added, { project: id, type, marks: [], planned: 0, done: n }]);
  };
  return (
    <section className="gk-card gk-add-cast" aria-label="გეგმაში არმყოფი ელემენტი">
      <b>გეგმაში არმყოფი ელემენტი</b>
      {added.map((a, i) => (
        <p key={i}>
          {name(a.project)} · {typeName(a.type)} × {a.done}{' '}
          <button type="button" className="gk-link" onClick={() => onChange(added.filter((_, k) => k !== i))}>
            წაშლა
          </button>
        </p>
      ))}
      <div className="gk-add-cast-row">
        <select aria-label="პროექტი" value={project} onChange={(e) => setProject(e.target.value)}>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <select aria-label="ტიპი" value={type} onChange={(e) => setType(e.target.value as TypeId)}>
          {TYPE_IDS.map((t) => (
            <option key={t} value={t}>
              {typeName(t)}
            </option>
          ))}
        </select>
        <input aria-label="რაოდენობა" type="number" min={1} value={n} onChange={(e) => setN(Math.max(1, Number(e.target.value) || 1))} />
        <button type="button" className="ui-btn" onClick={add}>
          დამატება
        </button>
      </div>
    </section>
  );
}

function ClosedCard({ c, name, onAnswer, onClose }: { c: Closed; name: (id: string) => string; onAnswer: (a: 'yes' | 'no') => void; onClose: () => void }) {
  const best = c.options[0];
  const later = c.moved.filter((m) => (m.days ?? 0) > 0);
  const ask = () => {
    const text = `დღეს (${formatKa(c.date, { weekday: true })}) ვერ გაკეთდა: ${c.missed.map((m) => `${name(m.project)} ${typeName(m.type)} ${m.planned - m.done} (${REASONS[m.reason ?? 'other']})`).join(', ')}. როგორ დავეწიოთ?`;
    const a = useAgent.getState();
    a.setOpen(true);
    void a.send(text);
  };
  const accept = async () => {
    if (!best) return;
    const ok = await useGrafik.getState().add([{ type: 'grafik.extra', data: { date: best.date, type: best.type, n: best.n, why: best.text } }], 'ინახება');
    if (ok) onAnswer('yes');
  };
  return (
    <section className={clsx('gk-closed', later.length ? 'is-warn' : 'is-ok')} aria-live="polite">
      <button type="button" className="gk-closed-x" onClick={onClose} aria-label="დახურვა">
        <X size={15} />
      </button>
      <h3>
        {formatKa(c.date, { weekday: true })} დაიხურა. ახლა: {formatKa(c.next, { weekday: true })}
      </h3>
      {later.length ? (
        <p>
          <b>⚠ {later.length === 1 ? 'გადაიწია' : `${later.length} პროექტი გადაიწია`}:</b> {later.map((m) => `${name(m.id)} ${m.before ? formatKa(m.before) : '—'} → ${m.after ? formatKa(m.after) : '—'} (${moveWords(m.days)})`).join(' · ')}
        </p>
      ) : (
        <p>{c.missed.length ? 'რაც არ გაკეთდა, დასრულების თარიღებს არ ცვლის.' : 'ყველაფერი გეგმით შესრულდა.'}</p>
      )}
      {best && c.answered !== 'no' && (
        <div className="gk-suggest">
          <Sparkles size={16} />
          <div>
            <b>შეთავაზება:</b> {best.text}. {best.backOnPlan ? 'ყველა პროექტი პირველ გეგმას დაუბრუნდება' : `შედეგი: ${best.effect.map((e) => `${e.name} ${e.after ? formatKa(e.after) : '—'}`).join(', ')}`}.
            {c.answered === 'yes' ? (
              <p className="gk-suggest-done">
                <Check size={14} /> შენახულია: კალენდარში ჩანს.
              </p>
            ) : (
              <div className="gk-suggest-btns">
                <button type="button" className="ui-btn ui-btn-primary" onClick={() => void accept()}>
                  კი, გავაკეთოთ
                </button>
                <button type="button" className="ui-btn" onClick={() => onAnswer('no')}>
                  არა
                </button>
                <button type="button" className="ui-btn gk-ask" onClick={ask}>
                  <Sparkles size={14} /> Claude-თან განხილვა
                </button>
              </div>
            )}
          </div>
        </div>
      )}
      {!best && later.length > 0 && (
        <div className="gk-suggest-btns">
          <button type="button" className="ui-btn gk-ask" onClick={ask}>
            <Sparkles size={14} /> ჰკითხეთ Claude-ს, როგორ დავეწიოთ
          </button>
        </div>
      )}
      <p className="gk-closed-foot">
        პირველი გეგმა შენახულია: <button type="button" className="gk-link" onClick={() => useGrafikUi.getState().setTab('all')}>კალენდარში</button> ჩანს, რამდენით ჩამოვრჩით.
      </p>
    </section>
  );
}
