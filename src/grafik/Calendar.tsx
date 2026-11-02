/**
 * The calendar in the plant's own format: one pair of rows per type (the mark on top, the pieces
 * below), one column per day, the project's colour in each cell, Sundays red. Closed days on the
 * left show what was done (the fact); today is outlined. Below: when each project is done. It is the
 * plant's calendar, with its casting order on top; `only` narrows it to one project for that project's plan.
 */
import { useMemo, useState } from 'react';
import clsx from 'clsx';
import { Box, Download, Plus, Upload } from 'lucide-react';
import { TYPE_IDS, isGuessed, typeName, type TypeId } from '@/data/realPlant';
import { addDays, dayOf, isOff, whyFinish, type Cast, type DailyPlan } from '@/plan/daily';
import { byType, leftOf, totalOf, type ClosedDay, type GrafikState } from './model';
import { CastOrder } from './Order';
import { useGrafik } from './useGrafik';
import { useGrafikUi } from './useGrafikUi';
import { formatKa, formatN, MONTHS_SHORT, WEEKDAYS_SHORT } from './words';
import { Dot, Empty, Moved, Status, usePlanOf } from './parts';

type Range = 14 | 21 | 42 | 0;
const RANGES: { v: Range; label: string }[] = [
  { v: 14, label: '2 კვირა' },
  { v: 21, label: '3 კვირა' },
  { v: 42, label: '6 კვირა' },
  { v: 0, label: 'ყველა' },
];

export default function CalendarScreen({ only }: { only?: string }) {
  const s = useGrafik((x) => x.state)!;
  const plan = usePlanOf(s)!;
  const [range, setRange] = useState<Range>(21);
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
            <a className="ui-btn" href="api/company/grafik/export.xlsx" download>
              <Download size={15} /> Excel
            </a>
          )}
        </div>
      </div>
      {!only && <CastOrder s={s} />}
      {!only && <Legend s={s} plan={plan} />}
      <Grid s={s} plan={plan} range={range} only={only} />
      <Finish s={s} plan={plan} only={only} />
    </div>
  );
}

function Legend({ s, plan }: { s: GrafikState; plan: DailyPlan }) {
  const focus = useGrafikUi((u) => u.focus);
  const setFocus = useGrafikUi((u) => u.setFocus);
  return (
    <div className="gk-legend" role="group" aria-label="პროექტები">
      {plan.order.map((id) => {
        const p = s.projects.find((x) => x.id === id)!;
        const o = plan.projects[id]!;
        return (
          <button key={id} type="button" className={clsx('gk-chip', focus === id && 'is-on', focus && focus !== id && 'is-dim')} onClick={() => setFocus(focus === id ? null : id)} title="დააჭირეთ: მხოლოდ ეს პროექტი გამოჩნდეს">
            <i style={{ background: p.color }} />
            <b>{p.name}</b>
            <span>{o.finish ? formatKa(o.finish) : '—'}</span>
            {o.late ? <em className="is-bad">+{o.late}</em> : p.due && o.finish ? <em className="is-ok">✓</em> : null}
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
  const picked = useGrafikUi((u) => u.focus);
  const focus = only ? null : picked;
  const mine = (x: { project: string }) => !only || x.project === only;
  const cols = useMemo<Col[]>(() => {
    const past = s.days.slice(-5);
    const last = Object.values(plan.busyUntil).sort().at(-1) ?? s.today;
    const end = range === 0 ? (last > addDays(s.today, 13) ? last : addDays(s.today, 13)) : addDays(s.today, range - 1);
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
  }, [s, plan, range, only]);
  const projects = s.projects.filter((p) => mine({ project: p.id }));
  const types = TYPE_IDS.filter((t) => projects.some((p) => byType(p.lines).some((x) => x.type === t && x.left > 0)) || cols.some((c) => c.casts.some((x) => x.type === t)));
  const color = (id: string) => s.projects.find((p) => p.id === id)?.color ?? '#d9d9d9';
  const name = (id: string) => s.projects.find((p) => p.id === id)?.name ?? id;
  const leftOfType = (t: TypeId) => projects.reduce((a, p) => a + p.lines.filter((l) => l.type === t).reduce((x, l) => x + l.left, 0), 0);

  return (
    <div className="gk-grid-wrap">
      <table className="gk-grid">
        <thead>
          <tr>
            <th className="gk-type-h">ტიპი</th>
            {cols.map((c, k) => {
              const wd = new Date(`${c.date}T00:00:00Z`).getUTCDay();
              const month = c.date.slice(5, 7);
              const newMonth = k === 0 || cols[k - 1]!.date.slice(5, 7) !== month;
              return (
                <th key={c.date} className={clsx(c.off && 'is-off', c.kind === 'today' && 'is-today', c.kind === 'past' && 'is-past')} title={c.kind === 'past' ? 'დახურული დღე: რა გაკეთდა' : formatKa(c.date, { weekday: true, long: true })}>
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
            <TypeRows key={t} t={t} cols={cols} color={color} name={name} focus={focus} left={leftOfType(t)} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TypeRows({ t, cols, color, name, focus, left }: { t: TypeId; cols: Col[]; color: (id: string) => string; name: (id: string) => string; focus: string | null; left: number }) {
  const cell = (c: Col, top: boolean) => {
    const parts = c.casts.filter((x) => x.type === t);
    const missed = c.closed?.items.filter((it) => it.type === t && it.done < it.planned) ?? [];
    const cls = clsx(c.off && !parts.length && 'is-off', c.kind === 'today' && 'is-today', c.kind === 'past' && 'is-past', missed.length && 'is-missed');
    if (!parts.length) {
      const tip = missed.map((m) => `${name(m.project)}: დაგეგმილი ${m.planned}, გაკეთდა ${m.done}`).join('\n');
      return <td key={c.date} className={cls} title={tip || undefined}>{!top && missed.length ? '0' : ''}</td>;
    }
    const dim = focus && !parts.some((p) => p.project === focus);
    const bg = parts.length === 1 ? color(parts[0]!.project) : `linear-gradient(90deg, ${parts.map((p, k) => `${color(p.project)} ${(k / parts.length) * 100}% ${((k + 1) / parts.length) * 100}%`).join(', ')})`;
    const tip = [
      formatKa(c.date, { weekday: true }),
      ...parts.map((p) => `${name(p.project)}: ${p.n} ცალი${p.marks.some((m) => m.mark) ? ` (${p.marks.map((m) => m.mark + (m.n ? ` ×${m.n}` : '')).join(', ')})` : ''}`),
      ...missed.map((m) => `არ გაკეთდა: ${name(m.project)} ${m.planned - m.done}`),
    ].join('\n');
    const marks = [...new Set(parts.flatMap((p) => p.marks.map((m) => m.mark)).filter(Boolean))];
    return (
      <td key={c.date} className={clsx(cls, 'has-cast', dim && 'is-dim', top ? 'is-mark' : 'is-n')} style={{ background: bg }} title={tip}>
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

function Finish({ s, plan, only }: { s: GrafikState; plan: DailyPlan; only?: string }) {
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
                <button type="button" className="ui-icon-btn gk-3d" onClick={() => (ui.setFocus(p.id), ui.setSiteView('3d'), ui.setTab('site'))} title="3D-ში ნახვა" aria-label="3D">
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
