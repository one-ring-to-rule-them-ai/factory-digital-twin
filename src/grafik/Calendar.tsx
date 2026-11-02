/**
 * The calendar in the plant's own format: one pair of rows per type (the mark on top, the pieces
 * below), one column per day, the project's colour in each cell, Sundays red. Closed days on the
 * left show what was done (the fact); today is outlined. Below: when each project is done. It is the
 * plant's calendar, with its casting order on top; `only` narrows it to one project for that project's plan.
 */
import React, { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import clsx from 'clsx';
import { Box, Download, Plus, Upload } from 'lucide-react';
import { TYPE_IDS, isGuessed, typeName, type TypeId } from '@/data/realPlant';
import { addDays, dayOf, isOff, whyFinish, type Cast, type DailyPlan } from '@/plan/daily';
import { byType, grafikPlan, leftOf, totalOf, withDraft, type ClosedDay, type GrafikState } from './model';
import { CastOrder } from './Order';
import { useGrafik } from './useGrafik';
import { useGrafikUi } from './useGrafikUi';
import { formatKa, formatN, MONTHS_SHORT, WEEKDAYS_SHORT } from './words';
import { Dot, Empty, Moved, Status, usePlanOf } from './parts';
import { useElementPlan, useModel } from './useModel';

type Range = 14 | 21 | 42 | 0;
const RANGES: { v: Range; label: string }[] = [
  { v: 14, label: '2 კვირა' },
  { v: 21, label: '3 კვირა' },
  { v: 42, label: '6 კვირა' },
  { v: 0, label: 'ყველა' },
];

export default function CalendarScreen({ only }: { only?: string }) {
  const base = useGrafik((x) => x.state)!;
  // The calendar shows the open draft, so its effect can be seen before anyone decides.
  const s = useMemo(() => withDraft(base), [base]);
  const plan = usePlanOf(s)!;
  const [range, setRange] = useState<Range>(21);
  const [order, setOrder] = useState(false);
  const ui = useGrafikUi.getState();
  if (!s.projects.length) {
    return (
      <Empty
        title="პროექტი ჯერ არ არის"
        actions={
          <>
            <button type="button" className="ui-btn ui-btn-primary gk-big-btn" onClick={() => ui.setDialog({ kind: 'add' })}>
              <Plus size={16} /> პროექტის დამატება
            </button>
            <button type="button" className="ui-btn gk-big-btn" onClick={() => ui.setDialog({ kind: 'import', what: 'journal' })}>
              <Upload size={16} /> ჟურნალის ატვირთვა
            </button>
          </>
        }
      >
      </Empty>
    );
  }
  return (
    <div className="gk-screen">
      <div className="gk-head">
        <div>
          <h2>{only ? 'ჩამოსხმა' : 'გეგმა-გრაფიკი'}</h2>
        </div>
        <div className="gk-head-actions">
          <div className="gk-seg" role="radiogroup" aria-label="პერიოდი">
            {RANGES.map((r) => (
              <button key={r.v} type="button" role="radio" aria-checked={range === r.v} className={clsx(range === r.v && 'is-on')} onClick={() => setRange(r.v)}>
                {r.label}
              </button>
            ))}
          </div>
          {!only && (
            <button type="button" className={clsx('ui-btn', order && 'is-on')} aria-pressed={order} onClick={() => setOrder(!order)}>
              ჩამოსხმის რიგი
            </button>
          )}
          {!only && (
            <a className="ui-btn" href="api/company/grafik/export.xlsx" download>
              <Download size={15} /> Excel
            </a>
          )}
        </div>
      </div>
      {!only && order && <CastOrder s={s} />}
      {!only && <Legend s={s} plan={plan} />}
      <Grid s={s} plan={plan} range={range} only={only} />
      {only ? <Finish s={s} plan={plan} only={only} /> : <BlockBar s={s} />}
    </div>
  );
}

/** The block picked on the calendar: what it is, and moving it. */
function BlockBar({ s }: { s: GrafikState }) {
  const ui = useGrafikUi();
  const b = ui.block;
  const plan = usePlanOf(s)!;
  if (!b) return <p className="gw-note gw-block-hint">{window.matchMedia('(pointer: coarse)').matches ? 'დააჭირეთ ბლოკს: ელემენტები 3D-ში გამოჩნდება და კვირით გადატანაც შეგიძლიათ.' : 'დააჭირეთ ბლოკს, რომ მისი ელემენტები 3D-ში ნახოთ. გადაათრიეთ მარცხნივ ან მარჯვნივ გადასატანად.'}</p>;
  const p = s.projects.find((x) => x.id === b.project);
  const span = plan.projects[b.project]?.byType[b.type];
  if (!p) return null;
  const can = (ui.date ?? s.today) === s.today && !!span;
  return (
    <div className="gw-block" aria-live="polite">
      <span>
        <Dot color={p.color} /> <b>{p.name} · {typeName(b.type)}</b> · {formatKa(b.date)}
        {span ? ` · დარჩენილი ${formatKa(span.start)} → ${formatKa(span.finish)}` : ''}
      </span>
      <span className="gw-actions">
        <button type="button" className="ui-btn" disabled={!can} onClick={() => moveBlock(s, b.project, b.type, -7)}>
          1 კვირით ადრე
        </button>
        <button type="button" className="ui-btn" disabled={!can} onClick={() => moveBlock(s, b.project, b.type, 7)}>
          1 კვირით გვიან
        </button>
        <button type="button" className="ui-btn" onClick={() => (ui.setProject(b.project), ui.setFactoryView('project'))}>
          პროექტის გახსნა
        </button>
      </span>
    </div>
  );
}

/** Move a project's type on the calendar: a draft. Sooner also puts it first on that type. */
export function moveBlock(s: GrafikState, project: string, type: TypeId, days: number) {
  const span = grafikPlan(s).projects[project]?.byType[type];
  const p = s.projects.find((x) => x.id === project);
  if (!span || !p || !days) return;
  const wanted = addDays(span.start, days);
  const start = wanted < s.today ? s.today : wanted;
  const events = [{ type: 'grafik.move' as const, data: { side: 'factory' as const, project, type, start } }];
  void useGrafik.getState().propose('factory', `${p.name}, ${typeName(type)}: ${days > 0 ? `${days} დღით გვიან` : `${-days} დღით ადრე`}, იწყება ${formatKa(start)}`, days < 0 && s.first[type]?.[0] !== project ? [...events, { type: 'grafik.first' as const, data: { project, type } }] : events);
}

/** The site's finish beside the factory's, for a project with a model. */
function SiteFinish({ id, s }: { id: string; s: GrafikState }) {
  const p = s.projects.find((x) => x.id === id);
  const model = useModel(p, s);
  const ep = useElementPlan(s, p, model);
  if (!ep?.siteFinish) return null;
  return <span>· ობიექტი {formatKa(ep.siteFinish)}</span>;
}

function Legend({ s, plan }: { s: GrafikState; plan: DailyPlan }) {
  const focus = useGrafikUi((u) => u.project);
  const setFocus = useGrafikUi((u) => u.setProject);
  return (
    <div className="gk-legend" role="group" aria-label="პროექტები">
      {plan.order.map((id) => {
        const p = s.projects.find((x) => x.id === id)!;
        const o = plan.projects[id]!;
        return (
          <button key={id} type="button" className={clsx('gk-chip', focus === id && 'is-on')} aria-pressed={focus === id} onClick={() => setFocus(id)} title="3D-ში ამ პროექტის ჩვენება">
            <i style={{ background: p.color }} />
            <b>{p.name}</b>
            <span>{o.finish ? formatKa(o.finish) : '—'}</span>
            {o.late ? <em className="is-bad">+{o.late} დღე</em> : p.due && o.finish ? <em className="is-ok">✓</em> : null}
            <SiteFinish id={id} s={s} />
          </button>
        );
      })}
    </div>
  );
}

interface Col {
  date: string;
  off: boolean;
  kind: 'past' | 'today' | 'plan';
  casts: Cast[];
  closed?: ClosedDay;
}

function Grid({ s, plan, range, only }: { s: GrafikState; plan: DailyPlan; range: Range; only?: string }) {
  const picked = useGrafikUi((u) => u.project);
  const focus = only ? null : picked;
  const block = useGrafikUi((u) => u.block);
  const shownDate = useGrafikUi((u) => u.date) ?? s.today;
  const wrap = useRef<HTMLDivElement>(null);
  const mine = (x: { project: string }) => !only || x.project === only;
  const cols = useMemo<Col[]>(() => {
    const earliest = shownDate < s.today ? shownDate : null;
    const past = earliest ? s.days.filter((d) => d.date >= earliest) : s.days.slice(-5);
    const last = Object.values(plan.busyUntil).sort().at(-1) ?? s.today;
    let end = range === 0 ? (last > addDays(s.today, 13) ? last : addDays(s.today, 13)) : addDays(s.today, range - 1);
    if (shownDate > addDays(end, -7)) end = addDays(shownDate, 7);
    const out: Col[] = past
      .filter((d) => d.date < s.today)
      .map((d) => ({
        date: d.date,
        off: isOff(s.plant, d.date),
        kind: 'past' as const,
        casts: d.items.filter((it) => it.done > 0 && mine(it)).map((it) => ({ project: it.project, type: it.type, n: it.done, marks: it.marks.map((m) => ({ mark: m, n: 0 })), m3: null })),
        closed: { ...d, items: d.items.filter(mine) },
      }));
    for (let d = s.today; d <= end && out.length < 500; d = addDays(d, 1)) {
      const day = dayOf(plan, s.plant, d);
      out.push({ date: d, off: day.off, kind: d === s.today ? 'today' : 'plan', casts: day.casts.filter(mine) });
    }
    return out;
  }, [s, plan, range, only, shownDate]);
  // The day on screen stays in view.
  useEffect(() => {
    const w = wrap.current;
    const el = w?.querySelector<HTMLElement>('th.is-shown');
    if (w && el) w.scrollTo({ left: Math.max(0, el.offsetLeft - w.clientWidth / 2), behavior: 'smooth' });
  }, [shownDate, cols.length]);
  const projects = s.projects.filter((p) => mine({ project: p.id }));
  const types = TYPE_IDS.filter((t) => projects.some((p) => byType(p.lines).some((x) => x.type === t && x.left > 0)) || cols.some((c) => c.casts.some((x) => x.type === t)));
  const color = (id: string) => s.projects.find((p) => p.id === id)?.color ?? '#d9d9d9';
  const name = (id: string) => s.projects.find((p) => p.id === id)?.name ?? id;
  const leftOfType = (t: TypeId) => projects.reduce((a, p) => a + p.lines.filter((l) => l.type === t).reduce((x, l) => x + l.left, 0), 0);

  return (
    <div className="gk-grid-wrap" ref={wrap}>
      <table className="gk-grid">
        <thead>
          <tr>
            <th className="gk-type-h">ტიპი</th>
            {cols.map((c, k) => {
              const wd = new Date(`${c.date}T00:00:00Z`).getUTCDay();
              const month = c.date.slice(5, 7);
              const newMonth = k === 0 || cols[k - 1]!.date.slice(5, 7) !== month;
              return (
                <th key={c.date} className={clsx(c.off && 'is-off', c.kind === 'today' && 'is-today', c.kind === 'past' && 'is-past', c.date === shownDate && 'is-shown')} title={c.kind === 'past' ? 'დახურული დღე: რა გაკეთდა' : formatKa(c.date, { weekday: true, long: true })}>
                  <span>{c.kind === 'today' ? 'დღეს' : WEEKDAYS_SHORT[wd]}</span>
                  <b>{Number(c.date.slice(8))}</b>
                  <small>{newMonth ? MONTHS_SHORT[Number(month) - 1] : '\u00a0'}</small>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {types.map((t) => (
            <TypeRows key={t} t={t} cols={cols} color={color} name={name} focus={focus} left={leftOfType(t)} s={s} block={block} shownDate={shownDate} pickable={!only} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Which project of a split cell the pointer is on. */
function projectAt(parts: readonly { project: string }[], e: { clientX: number; currentTarget: HTMLElement }): string {
  const r = e.currentTarget.getBoundingClientRect();
  const k = Math.floor(((e.clientX - r.left) / Math.max(1, r.width)) * parts.length);
  return parts[Math.max(0, Math.min(parts.length - 1, k))]!.project;
}

function TypeRows({ t, cols, color, name, focus, left, s, block, shownDate, pickable }: { t: TypeId; cols: Col[]; color: (id: string) => string; name: (id: string) => string; focus: string | null; left: number; s: GrafikState; block: { project: string; type: TypeId; date: string } | null; shownDate: string; pickable: boolean }) {
  const dragged = useRef(false);
  const tip = useRef<HTMLDivElement | null>(null);
  const pick = (c: Col, project: string) => {
    const ui = useGrafikUi.getState();
    ui.setProject(project);
    ui.setBlock({ project, type: t, date: c.date });
    pendingBlock = { project, type: t, date: c.date };
    window.dispatchEvent(new Event('gw-block'));
    // Only if the 3D is out of sight; the calendar stays where it is otherwise.
    const work = document.querySelector('.gw-work');
    const body = document.querySelector('.gw-body');
    if (work && body && work.getBoundingClientRect().top > body.getBoundingClientRect().bottom - 240) work.scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };
  const startDrag = (e: ReactPointerEvent<HTMLTableCellElement>, c: Col, project: string) => {
    dragged.current = false;
    if (e.pointerType !== 'mouse' || c.kind === 'past' || shownDate !== s.today) return;
    const x0 = e.clientX;
    const w = e.currentTarget.getBoundingClientRect().width;
    const days = (x: number) => Math.round((x - x0) / w);
    const move = (ev: PointerEvent) => {
      if (Math.abs(ev.clientX - x0) < 6) return;
      dragged.current = true;
      document.body.classList.add('gw-dragging');
      if (!tip.current) {
        tip.current = document.createElement('div');
        tip.current.className = 'gw-drag-tip';
        document.body.append(tip.current);
      }
      const n = days(ev.clientX);
      tip.current.textContent = `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n)} დღე`;
      tip.current.style.left = `${ev.clientX}px`;
      tip.current.style.top = `${ev.clientY}px`;
    };
    const up = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      document.body.classList.remove('gw-dragging');
      tip.current?.remove();
      tip.current = null;
      if (dragged.current && days(ev.clientX)) moveBlock(s, project, t, days(ev.clientX));
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };
  const cell = (c: Col, top: boolean) => {
    const parts = c.casts.filter((x) => x.type === t);
    const missed = c.closed?.items.filter((it) => it.type === t && it.done < it.planned) ?? [];
    const cls = clsx(c.off && !parts.length && 'is-off', c.kind === 'today' && 'is-today', c.kind === 'past' && 'is-past', missed.length && 'is-missed');
    if (!parts.length) {
      const tip = missed.map((m) => `${name(m.project)}: დაგეგმილი ${m.planned}, გაკეთდა ${m.done}`).join('\n');
      return <td key={c.date} className={cls} title={tip || undefined}>{!top && missed.length ? '0' : ''}</td>;
    }
    const bg = parts.length === 1 ? color(parts[0]!.project) : `linear-gradient(90deg, ${parts.map((p, k) => `${color(p.project)} ${(k / parts.length) * 100}% ${((k + 1) / parts.length) * 100}%`).join(', ')})`;
    const tip = [
      formatKa(c.date, { weekday: true }),
      ...parts.map((p) => `${name(p.project)}: ${p.n} ცალი${p.marks.some((m) => m.mark) ? ` (${p.marks.map((m) => m.mark + (m.n ? ` ×${m.n}` : '')).join(', ')})` : ''}`),
      ...missed.map((m) => `არ გაკეთდა: ${name(m.project)} ${m.planned - m.done}`),
    ].join('\n');
    const marks = [...new Set(parts.flatMap((p) => p.marks.map((m) => m.mark)).filter(Boolean))];
    return (
      <td
        key={c.date}
        className={clsx(cls, 'has-cast', focus && parts.some((p) => p.project === focus) && 'is-focus', top ? 'is-mark' : 'is-n', block && block.type === t && block.date === c.date && 'is-picked', c.date === shownDate && 'is-shown')}
        style={{ background: bg }}
        title={tip}
        {...(pickable
          ? {
              role: 'button',
              tabIndex: top ? -1 : 0,
              onPointerDown: (e: ReactPointerEvent<HTMLTableCellElement>) => startDrag(e, c, projectAt(parts, e)),
              onClick: (e: React.MouseEvent<HTMLTableCellElement>) => !dragged.current && pick(c, projectAt(parts, e)),
              onKeyDown: (e: React.KeyboardEvent) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), pick(c, parts[0]!.project)),
            }
          : {})}
      >
        {top ? (marks.length ? `${marks[0]}${marks.length > 1 ? '…' : ''}` : '') : parts.map((p) => p.n).join('+')}
      </td>
    );
  };
  return (
    <>
      <tr className="gk-row-top">
        <th rowSpan={2} className="gk-type" scope="rowgroup">
          <b>{typeName(t)}</b>
          <small>დარჩა {formatN(left)}</small>
        </th>
        {cols.map((c) => cell(c, true))}
      </tr>
      <tr className="gk-row-n">{cols.map((c) => cell(c, false))}</tr>
    </>
  );
}

/** The block waiting for the 3D's model: the work screen selects its elements. */
export let pendingBlock: { project: string; type: TypeId; date: string } | null = null;
export const takeBlock = () => {
  const b = pendingBlock;
  pendingBlock = null;
  return b;
};

/** When each project is done, and what decides it. */
export function Finish({ s, plan, only }: { s: GrafikState; plan: DailyPlan; only?: string }) {
  const ui = useGrafikUi.getState();
  return (
    <section className="gk-card gk-finish">
      <h3>როდის მორჩება</h3>
      <div className="gk-finish-list">
        {plan.order.filter((id) => !only || id === only).map((id) => {
          const p = s.projects.find((x) => x.id === id)!;
          const o = plan.projects[id]!;
          const w = whyFinish(plan, s.plant, id);
          const ahead = w?.after.map((x) => s.projects.find((q) => q.id === x)?.name ?? x) ?? [];
          return (
            <div key={id} className="gk-finish-row">
              <span className="gk-finish-name">
                <Dot color={p.color} />
                <b>{p.name}</b>
                <small>
                  დარჩა {formatN(leftOf(p))} / {formatN(totalOf(p))}
                </small>
              </span>
              <span className="gk-finish-date">
                <small>მორჩება</small>
                <b>{o.finish ? formatKa(o.finish, { weekday: true }) : '—'}</b>
              </span>
              <span className="gk-finish-due">
                <small>ვადა</small>
                {p.due ? formatKa(p.due) : '—'}
              </span>
              <span className="gk-finish-status">
                <Status p={p} plan={plan} />
                <Moved p={p} plan={plan} />
              </span>
              <span className="gk-finish-why">
                {o.stuck.length
                  ? `${o.stuck.map(typeName).join(', ')}: დღიური ტემპი არ არის მითითებული (საწარმო)`
                  : w
                    ? `თარიღს წყვეტს ${typeName(w.type)}: ${formatN(w.n)} ცალი, დღეში ${w.perDay}${isGuessed(w.type, w.perDay) ? ' (ტემპი ვარაუდია)' : ''}${w.waitsUntil ? `; ${formatKa(w.waitsUntil)}-მდე ${ahead.join(', ')}` : ''}`
                    : ''}
              </span>
              {p.ref && (
                <button type="button" className="ui-icon-btn gk-3d" onClick={() => (ui.setFocus(p.id), ui.setSiteView('plan'), ui.setTab('site'))} title="3D-ში ნახვა" aria-label="3D">
                  <Box size={15} />
                </button>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
