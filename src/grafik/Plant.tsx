/**
 * The plant: pieces a day per type and the days off. Each pace shows what the plant's own plan
 * uses and what the journal shows, so the number can be checked against reality. Extra work on a
 * given day (overtime, a Sunday) is listed and can be taken away.
 */
import { useEffect, useState } from 'react';
import clsx from 'clsx';
import { Info, Plus, Trash2 } from 'lucide-react';
import { ELEMENT_TYPES, OWN_PLAN_PACE, isGuessed, typeName, type TypeId } from '@/data/realPlant';
import { isOff, nextWorkday } from '@/plan/daily';
import { useGrafik } from './useGrafik';
import { formatKa, WEEKDAYS, WEEKDAYS_MID } from './words';

const WEEK = [1, 2, 3, 4, 5, 6, 0];

export default function PlantScreen() {
  const s = useGrafik((x) => x.state)!;
  const plant = s.plant;
  const save = (rates: Partial<Record<TypeId, number>>, offDays = plant.offDays) =>
    void useGrafik.getState().add([{ type: 'grafik.plant', data: { rates: { ...plant.rates, ...rates }, offDays } }], 'ინახება');
  const types = ELEMENT_TYPES.filter((t) => t.inPlant);
  return (
    <div className="gk-screen gk-plant">
      <div className="gk-head">
        <div>
          <h2>საწარმო</h2>
          <p className="gk-sub">რამდენი ელემენტი მზადდება 24 საათში თითო ტიპზე (არმატურა, ყალიბი, ჩასხმა, განყალიბება). ციფრი რომ შეიცვალოს, კალენდარიც მაშინვე შეიცვლება.</p>
        </div>
      </div>
      <section className="gk-card">
        <div className="gk-rates" role="table" aria-label="დღიური წარმადობა">
          <div className="gk-rates-h" role="row">
            <span role="columnheader">ტიპი</span>
            <span role="columnheader">დღეში</span>
            <span role="columnheader">თქვენს გეგმაში</span>
            <span role="columnheader">ჟურნალში</span>
          </div>
          {types.map((t) => {
            const rate = plant.rates[t.id] ?? 0;
            const own = OWN_PLAN_PACE[t.id];
            const pace = s.journal?.pace[t.id];
            const most = s.journal?.most[t.id];
            return (
              <div key={t.id} className="gk-rates-r" role="row">
                <span role="cell">
                  <b>{t.name}</b>
                  {isGuessed(t.id, rate) && (
                    <em className="gk-ask" title="კითხვარში არ წერია: ჩვენი ვარაუდია. დააზუსტეთ.">
                      ? ვარაუდი
                    </em>
                  )}
                </span>
                <span role="cell">
                  <RateInput value={rate} onSave={(v) => save({ [t.id]: v })} label={t.name} />
                </span>
                <span role="cell" className="gk-hint">
                  {own ? (
                    <>
                      {own.perDay}
                      {own.note && <small> ({own.note})</small>}
                    </>
                  ) : (
                    '—'
                  )}
                </span>
                <span role="cell" className="gk-hint">
                  {pace != null ? (
                    <>
                      {pace.toLocaleString('en-US')}
                      {most ? <small> · მაქს. {most}</small> : null}
                    </>
                  ) : (
                    '—'
                  )}
                </span>
              </div>
            );
          })}
        </div>
        <p className="gk-note">
          <Info size={14} /> „დღეში“: საწარმოს ხელმძღვანელის პასუხებიდან (კითხვარი, კითხვა 3). „თქვენს გეგმაში“: KMC-ის გეგმა-გრაფიკიდან. „ჟურნალში“: ჩასხმების საშუალო სამუშაო დღეზე ბოლო 12 კვირაში და ყველაზე მეტი ერთ დღეში
          {s.journal ? '' : ' (ჟურნალი ჯერ არ არის ატვირთული)'}.
        </p>
      </section>

      <section className="gk-card">
        <h3>დასვენების დღეები</h3>
        <div className="gk-week" role="group" aria-label="დასვენების დღეები">
          {WEEK.map((k) => {
            const off = plant.offDays.includes(k);
            return (
              <button
                key={k}
                type="button"
                aria-pressed={off}
                className={clsx(off && 'is-off')}
                title={WEEKDAYS[k]}
                onClick={() => save({}, off ? plant.offDays.filter((x) => x !== k) : [...plant.offDays, k].sort())}
              >
                {WEEKDAYS_MID[k]}
              </button>
            );
          })}
        </div>
        <p className="gk-note">წითელი: არ მუშაობენ. ჩვეულებრივ კვირა.</p>
      </section>

      <Extra />
    </div>
  );
}

/** A number that saves when you leave the field or press Enter. */
function RateInput({ value, onSave, label }: { value: number; onSave: (v: number) => void; label: string }) {
  const [v, setV] = useState(String(value));
  useEffect(() => setV(String(value)), [value]);
  const commit = () => {
    const n = Math.max(0, Math.round(Number(v.replace(',', '.')) * 10) / 10);
    if (Number.isFinite(n) && n !== value) onSave(n);
    else setV(String(value));
  };
  return (
    <span className="gk-num">
      <button type="button" onClick={() => onSave(Math.max(0, value - 1))} aria-label={`${label}: ნაკლები`} disabled={value <= 0}>
        −
      </button>
      <input inputMode="decimal" value={v} onChange={(e) => setV(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} aria-label={label} />
      <button type="button" onClick={() => onSave(value + 1)} aria-label={`${label}: მეტი`}>
        +
      </button>
    </span>
  );
}

function Extra() {
  const s = useGrafik((x) => x.state)!;
  const list = s.extra.filter((x) => x.date >= s.today);
  const [date, setDate] = useState(isOff(s.plant, s.today) ? nextWorkday(s.plant, s.today) : s.today);
  const [type, setType] = useState<TypeId>('purlin');
  const [n, setN] = useState('');
  const add = () => {
    const k = Math.round(Number(n));
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(k) || k < 0) return;
    void useGrafik.getState().add([{ type: 'grafik.extra', data: { date, type, n: k } }]);
    setN('');
  };
  return (
    <section className="gk-card">
      <h3>დამატებითი სამუშაო</h3>
      <p className="gk-sub">ერთ დღეს ერთ ტიპზე სხვა რაოდენობა: ზეგანაკვეთური, მეორე ცვლა, სამუშაო კვირა (ან 0, თუ ყალიბი არ მუშაობს).</p>
      {list.length > 0 && (
        <ul className="gk-extra">
          {list.map((x) => (
            <li key={`${x.date}|${x.type}`}>
              <b>{formatKa(x.date, { weekday: true })}</b>
              <span>
                {typeName(x.type)}: {x.n} <small>(ჩვეულებრივ {s.plant.rates[x.type] ?? 0})</small>
              </span>
              {x.why && <small className="gk-why">{x.why}</small>}
              <button type="button" className="ui-icon-btn" onClick={() => void useGrafik.getState().add([{ type: 'grafik.extraRemoved', data: { date: x.date, type: x.type } }])} aria-label="წაშლა" title="წაშლა">
                <Trash2 size={14} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="gk-extra-add">
        <input type="date" value={date} min={s.today} onChange={(e) => setDate(e.target.value)} aria-label="დღე" />
        <select value={type} onChange={(e) => setType(e.target.value as TypeId)} aria-label="ტიპი">
          {ELEMENT_TYPES.filter((t) => t.inPlant).map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
        <input inputMode="numeric" placeholder="რამდენი" value={n} onChange={(e) => setN(e.target.value)} aria-label="რამდენი" />
        <button type="button" className="ui-btn" onClick={add} disabled={!n.trim()}>
          <Plus size={15} /> დამატება
        </button>
      </div>
    </section>
  );
}
