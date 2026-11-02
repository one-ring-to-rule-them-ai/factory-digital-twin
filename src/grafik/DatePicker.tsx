/**
 * The day on screen, for every screen: a real month calendar. Closed days carry a mark (red when
 * something was not done), Sundays are red, today stands out, days before the start are off.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import clsx from 'clsx';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { addDays, isOff } from '@/plan/daily';
import type { GrafikState } from './model';
import { MONTHS, WEEKDAYS_SHORT, formatKa } from './words';

const MONDAY_FIRST = [1, 2, 3, 4, 5, 6, 0];
const pad = (n: number) => String(n).padStart(2, '0');

export interface DateInfo {
  today: string;
  /** Marks on the month: done, or something not done. */
  marks: Map<string, 'done' | 'missed'>;
}

/** The relative word for a day. */
export function dayWord(date: string, today: string): string {
  if (date === today) return 'დღეს';
  if (date === addDays(today, -1)) return 'გუშინ';
  if (date === addDays(today, 1)) return 'ხვალ';
  return date < today ? 'წარსული დღე' : 'გეგმა';
}

export default function DatePicker({ s, info, date, onChange, place }: { s: GrafikState; info: DateInfo; date: string; onChange: (d: string | null) => void; place: string }) {
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(date.slice(0, 7));
  const box = useRef<HTMLDivElement>(null);
  const min = s.started?.date ?? '2020-01-01';
  useEffect(() => setMonth(date.slice(0, 7)), [date]);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', key);
    };
  }, [open]);
  const cells = useMemo(() => {
    const [y, m] = month.split('-').map(Number) as [number, number];
    const first = `${y}-${pad(m)}-01`;
    const lead = MONDAY_FIRST.indexOf(new Date(`${first}T00:00:00Z`).getUTCDay());
    return Array.from({ length: 42 }, (_, k) => addDays(first, k - lead));
  }, [month]);
  const stepMonth = (by: number) => {
    const [y, m] = month.split('-').map(Number) as [number, number];
    const d = new Date(Date.UTC(y, m - 1 + by, 1));
    setMonth(`${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`);
  };
  const pick = (d: string) => {
    onChange(d === info.today ? null : d);
    setOpen(false);
  };
  const step = (by: number) => {
    const next = addDays(date, by);
    if (next >= min) onChange(next === info.today ? null : next);
  };
  const yesterday = addDays(info.today, -1);
  return (
    <div className="gw-date" ref={box}>
      <button type="button" className="gw-date-step" onClick={() => step(-1)} disabled={date <= min} aria-label="წინა დღე">
        <ChevronLeft size={16} />
      </button>
      <button type="button" className={clsx('gw-date-main', date !== info.today && (date < info.today ? 'is-past' : 'is-future'))} onClick={() => setOpen(!open)} aria-haspopup="dialog" aria-expanded={open}>
        <CalendarDays size={16} />
        <span>
          <b>{formatKa(date, { weekday: true })}</b>
          <small>{date === info.today ? `${place}: დღეს` : dayWord(date, info.today)}</small>
        </span>
      </button>
      <button type="button" className="gw-date-step" onClick={() => step(1)} aria-label="შემდეგი დღე">
        <ChevronRight size={16} />
      </button>
      {open && (
        <div className="gw-cal" role="dialog" aria-label="აირჩიეთ დღე">
          <div className="gw-cal-quick">
            <button type="button" className={clsx('ui-btn', date === yesterday && 'is-on')} onClick={() => pick(yesterday)} disabled={yesterday < min}>
              გუშინ
            </button>
            <button type="button" className={clsx('ui-btn', date === info.today && 'is-on')} onClick={() => pick(info.today)}>
              დღეს
            </button>
            <button type="button" className="ui-btn" onClick={() => pick(addDays(info.today, 1))}>
              ხვალ
            </button>
          </div>
          <div className="gw-cal-head">
            <button type="button" className="gw-date-step" onClick={() => stepMonth(-1)} aria-label="წინა თვე" disabled={`${month}-01` <= min.slice(0, 7) + '-01'}>
              <ChevronLeft size={16} />
            </button>
            <b>
              {MONTHS[Number(month.slice(5)) - 1]} {month.slice(0, 4)}
            </b>
            <button type="button" className="gw-date-step" onClick={() => stepMonth(1)} aria-label="შემდეგი თვე">
              <ChevronRight size={16} />
            </button>
          </div>
          <div className="gw-cal-grid">
            {MONDAY_FIRST.map((k) => (
              <span key={k} className={clsx('gw-cal-wd', k === 0 && 'is-off')}>
                {WEEKDAYS_SHORT[k]}
              </span>
            ))}
            {cells.map((d) => {
              const mark = info.marks.get(d);
              return (
                <button
                  key={d}
                  type="button"
                  disabled={d < min}
                  aria-pressed={d === date}
                  aria-label={`${formatKa(d, { weekday: true, long: true })}${d === info.today ? ', დღეს' : ''}`}
                  className={clsx('gw-cal-day', d.slice(0, 7) !== month && 'is-other', isOff(s.plant, d) && 'is-off', d === info.today && 'is-today', d === date && 'is-on')}
                  onClick={() => pick(d)}
                >
                  {Number(d.slice(8))}
                  {mark && <i className={clsx('gw-cal-mark', mark === 'missed' && 'is-bad')} />}
                </button>
              );
            })}
          </div>
          <p className="gw-cal-legend">
            <i className="gw-cal-mark" /> დახურული დღე <i className="gw-cal-mark is-bad" /> ნაწილი არ შესრულდა
          </p>
        </div>
      )}
    </div>
  );
}
