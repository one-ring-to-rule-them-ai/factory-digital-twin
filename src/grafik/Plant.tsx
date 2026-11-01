/**
 * The plant: pieces a day per type and the days off. Each pace shows what the plant's own plan
 * uses and what the journal shows, so the number can be checked against reality. Extra work on a
 * given day (overtime, a Sunday) is listed and can be taken away.
 */
import { useEffect, useState } from 'react';
import clsx from 'clsx';
import { Info, Plus, Trash2 } from 'lucide-react';
import { ELEMENT_TYPES, OWN_PLAN_PACE, isGuessed, typeById, typeName, type TypeId } from '@/data/realPlant';
import { REAL_HALL } from '@/data/realHall';
import { DEFAULT_SETUP, setupOf } from './flow';
import type { SetupChange } from './model';
import { isOff, nextWorkday } from '@/plan/daily';
import { useGrafik } from './useGrafik';
import { formatDate, WEEKDAYS, WEEKDAYS_MID } from './words';

const WEEK = [1, 2, 3, 4, 5, 6, 0];

export default function PlantScreen() {
  const s = useGrafik((x) => x.state)!;
  const plant = s.plant;
  const save = (rates: Partial<Record<TypeId, number>>, offDays = plant.offDays) =>
    void useGrafik.getState().add([{ type: 'grafik.plant', data: { rates: { ...plant.rates, ...rates }, offDays } }], 'Saving');
  const types = ELEMENT_TYPES.filter((t) => t.inPlant);
  return (
    <div className="gk-screen gk-plant">
      <div className="gk-head">
        <div>
          <h2>Plant</h2>
        </div>
      </div>
      <section className="gk-card">
        <div className="gk-rates" role="table" aria-label="Daily output">
          <div className="gk-rates-h" role="row">
            <span role="columnheader">Type</span>
            <span role="columnheader">Per day</span>
            <span role="columnheader">Your plan</span>
            <span role="columnheader">Journal</span>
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
                    <em className="gk-ask" title="Not in the questionnaire: our guess. Please confirm.">
                      ? Guess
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
                      {most ? <small> · max {most}</small> : null}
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
          <Info size={14} /> “Per day”: the plant head’s answers (questionnaire, question 3). “Your plan”: KMC’s plan. “Journal”: average casts per working day over the last 12 weeks, and the most in one day
          {s.journal ? '' : ' (journal not uploaded yet)'}.
        </p>
      </section>

      <section className="gk-card">
        <h3>Days off</h3>
        <div className="gk-week" role="group" aria-label="Days off">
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
        <p className="gk-note">Red: not working. Usually Sunday.</p>
      </section>

      <Extra />
      <Assumptions />
    </div>
  );
}

/**
 * What the 3D view needs and the plant has not told us yet: the molds their layout does not have,
 * the trucks, the crane on site. Each is our assumption ("Guess") until they say.
 */
function Assumptions() {
  const s = useGrafik((x) => x.state)!;
  const setup = setupOf(s.setup, s.plant.rates);
  const save = (c: SetupChange) => void useGrafik.getState().add([{ type: 'grafik.setup', data: c }], 'Saving');
  const own = (t: string) => REAL_HALL.objects.filter((o) => o.type === t).length;
  const assumedTypes = ELEMENT_TYPES.filter((t) => t.inPlant && DEFAULT_SETUP.molds[t.id]);
  const changed = Object.keys(s.setup).length > 0;
  return (
    <section className="gk-card gk-assume" id="gk-assumptions">
      <h3>
        For 3D: molds, trucks, crane <em className="gk-ask">? Guess</em>
      </h3>
      <p className="gk-sub">
        From their file (Plant • 3D layout): Column molds {own('frame')}, Fachwerk {own('fachwerk')} (4 grooves), Socket {own('socket')}. The rest is our guess until the factory
        tells us. Change it and the 3D follows.
      </p>
      <div className="gk-assume-grid">
        <div>
          <h4>Molds not in their file</h4>
          {assumedTypes.map((t) => {
            const m = setup.molds[t.id] ?? { count: 0, slots: 1 };
            return (
              <div key={t.id} className="gk-assume-row">
                <b>{t.name}</b>
                <RateInput value={m.count} onSave={(v) => save({ molds: { [t.id]: { ...m, count: Math.max(0, Math.round(v)) } } })} label={`${t.name}: molds`} />
                <small>mold{m.count === 1 ? '' : 's'},</small>
                <RateInput value={m.slots} onSave={(v) => save({ molds: { [t.id]: { ...m, slots: Math.max(1, Math.round(v)) } } })} label={`${t.name}: spots per mold`} />
                <small>spot{m.slots === 1 ? '' : 's'} each</small>
              </div>
            );
          })}
        </div>
        <div>
          <h4>Trucks</h4>
          <div className="gk-assume-row">
            <b>How many</b>
            <RateInput value={setup.trucks.count} onSave={(v) => save({ trucks: { count: Math.max(0, Math.round(v)) } })} label="Trucks" />
          </div>
          <div className="gk-assume-row">
            <b>Capacity</b>
            <RateInput value={setup.trucks.tonnes} onSave={(v) => save({ trucks: { tonnes: Math.max(1, v) } })} label="Tonnes" />
            <small>t</small>
          </div>
          <div className="gk-assume-row">
            <b>Trips a day</b>
            <RateInput value={setup.trucks.tripsPerDay} onSave={(v) => save({ trucks: { tripsPerDay: Math.max(1, Math.round(v)) } })} label="Trips" />
          </div>
          <div className="gk-assume-row">
            <b>Yard minimum</b>
            <RateInput value={setup.yardDays} onSave={(v) => save({ yardDays: Math.max(0, Math.round(v)) })} label="Days in yard" />
            <small>day{setup.yardDays === 1 ? '' : 's'} (curing)</small>
          </div>
          <h4>Crane on site</h4>
          <div className="gk-assume-row">
            <b>Work day</b>
            <RateInput value={setup.crane.hoursPerDay} onSave={(v) => save({ crane: { hoursPerDay: Math.max(1, Math.min(24, v)) } })} label="Hours" />
            <small>h</small>
          </div>
          <div className="gk-assume-row">
            <b>Laydown</b>
            <RateInput value={setup.laydown} onSave={(v) => save({ laydown: Math.max(1, Math.round(v)) })} label="Pieces on laydown" />
            <small>pieces max</small>
          </div>
        </div>
        <div>
          <h4>One lift, minutes</h4>
          {ELEMENT_TYPES.filter((t) => t.inPlant && typeById[t.id]).map((t) => (
            <div key={t.id} className="gk-assume-row">
              <b>{t.name}</b>
              <RateInput value={setup.crane.minutes[t.id] ?? 30} onSave={(v) => save({ crane: { minutes: { [t.id]: Math.max(1, Math.round(v)) } } })} label={`${t.name}: minutes`} />
              <small>min</small>
            </div>
          ))}
        </div>
      </div>
      {changed && (
        <button
          type="button"
          className="ui-btn"
          onClick={() => save({ molds: DEFAULT_SETUP.molds, trucks: DEFAULT_SETUP.trucks, crane: DEFAULT_SETUP.crane, yardDays: DEFAULT_SETUP.yardDays, laydown: DEFAULT_SETUP.laydown })}
        >
          Reset guesses
        </button>
      )}
    </section>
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
      <button type="button" onClick={() => onSave(Math.max(0, value - 1))} aria-label={`${label}: less`} disabled={value <= 0}>
        −
      </button>
      <input inputMode="decimal" value={v} onChange={(e) => setV(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} aria-label={label} />
      <button type="button" onClick={() => onSave(value + 1)} aria-label={`${label}: more`}>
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
      <h3>Extra work</h3>
      <p className="gk-sub">A different quantity for one type on one day: overtime, second shift, working Sunday (or 0 if the mold is out).</p>
      {list.length > 0 && (
        <ul className="gk-extra">
          {list.map((x) => (
            <li key={`${x.date}|${x.type}`}>
              <b>{formatDate(x.date, { weekday: true })}</b>
              <span>
                {typeName(x.type)}: {x.n} <small>(usually {s.plant.rates[x.type] ?? 0})</small>
              </span>
              {x.why && <small className="gk-why">{x.why}</small>}
              <button type="button" className="ui-icon-btn" onClick={() => void useGrafik.getState().add([{ type: 'grafik.extraRemoved', data: { date: x.date, type: x.type } }])} aria-label="Delete" title="Delete">
                <Trash2 size={14} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="gk-extra-add">
        <input type="date" value={date} min={s.today} onChange={(e) => setDate(e.target.value)} aria-label="Day" />
        <select value={type} onChange={(e) => setType(e.target.value as TypeId)} aria-label="Type">
          {ELEMENT_TYPES.filter((t) => t.inPlant).map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
        <input inputMode="numeric" placeholder="How many" value={n} onChange={(e) => setN(e.target.value)} aria-label="How many" />
        <button type="button" className="ui-btn" onClick={add} disabled={!n.trim()}>
          <Plus size={15} /> Add
        </button>
      </div>
    </section>
  );
}
