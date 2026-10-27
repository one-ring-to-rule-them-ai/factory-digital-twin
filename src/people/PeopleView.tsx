/**
 * People & cost (a tab of the plan screen): who works in the plant and on each site, in which role,
 * how many, at what hourly rate, and what it costs per day and for each building, plan vs old way.
 * People and rates are editable (sample numbers to start); edits stay in this browser.
 */
import { useMemo } from 'react';
import clsx from 'clsx';
import { Minus, Plus, RotateCcw } from 'lucide-react';
import { useTwinStore } from '@/store/useTwinStore';
import { usePlan } from '@/plan/usePlan';
import { siteColor } from '@/plan/planLook';
import type { PlanOutcome } from '@/plan/planner';
import {
  DAY_JOB_HOURS,
  costPerDay,
  gel,
  headsPerDay,
  hoursPerDay,
  labourBill,
  plantRoles,
  roleKey,
  siteRoles,
  sum,
  withEdits,
  type Hours,
  type RoleDef,
} from './labour';
import { usePeople } from './usePeople';
import './people.css';

export default function PeopleView({ best, old }: { best: PlanOutcome; old: PlanOutcome }) {
  const factory = useTwinStore((s) => s.factory);
  const edits = usePeople((s) => s.edits);
  const shifts = usePlan((s) => s.setup.shiftsPerDay);
  const plantH: Hours = { shifts, shiftHours: factory.shifts.shiftHours };
  const siteH: Hours = { shifts: 1, shiftHours: DAY_JOB_HOURS };
  const sites = factory.sites ?? [];

  const plant = useMemo(() => withEdits('plant', plantRoles(factory), edits), [factory, edits]);
  const siteR = useMemo(() => Object.fromEntries(sites.map((d) => [d.id, withEdits(d.id, siteRoles(d), edits)])), [sites, edits]);
  const billPlan = labourBill(best, factory, plant, siteR, plantH);
  const billOld = labourBill(old, factory, plant, siteR, plantH);

  const plantPeople = sum(plant, (r) => headsPerDay(r, plantH));
  const sitePeople = sum(sites, (d) => sum(siteR[d.id]!, (r) => headsPerDay(r, siteH)));
  const perDay = sum(plant, (r) => costPerDay(r, plantH)) + sum(sites, (d) => sum(siteR[d.id]!, (r) => costPerDay(r, siteH)));
  const saved = billOld.total - billPlan.total;
  const concrete = sum(billPlan.sites, (s) => s.concreteM3);
  const anyEdits = Object.keys(edits).length > 0;

  return (
    <>
      <section className="plan-card ppl-summary">
        <Stat k="People at work" v={String(plantPeople + sitePeople)} sub={`plant ${plantPeople} (all shifts) · sites ${sitePeople}`} />
        <Stat k="Labour per day" v={gel(perDay)} sub="plant and both sites working" />
        <Stat
          k="Labour for both buildings"
          v={gel(billPlan.total)}
          sub={
            <>
              old way {gel(billOld.total)}
              {saved > 0 && <em className="ppl-good"> {gel(saved)} less</em>}
            </>
          }
          big
        />
        <Stat k="Labour per m³ of concrete" v={gel(billPlan.total / concrete)} sub={`old way ${gel(billOld.total / concrete)}`} />
      </section>

      <section className="plan-card">
        <div className="plan-sec">
          <h2>Per building</h2>
          <span>site crew for its days on site, plus its share of the plant (by concrete)</span>
        </div>
        <table className="ppl-bill">
          <thead>
            <tr>
              <th />
              <th>Days on site</th>
              <th>Site crew</th>
              <th>Plant share</th>
              <th>Labour</th>
              <th>Per piece</th>
              <th>Old way</th>
            </tr>
          </thead>
          <tbody>
            {billPlan.sites.map((s, i) => {
              const o = billOld.sites[i]!;
              return (
                <tr key={s.id}>
                  <th>
                    <i style={{ background: siteColor(s.id) }} />
                    {s.name}
                  </th>
                  <td>
                    {s.days} <small>({o.days} old)</small>
                  </td>
                  <td>{gel(s.site)}</td>
                  <td>{gel(s.plantShare)}</td>
                  <td>
                    <b>{gel(s.total)}</b>
                  </td>
                  <td>{gel(s.total / s.pieces)}</td>
                  <td className="ppl-old">{gel(o.total)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="plan-note">
          The plant works {billPlan.plantDays} days with the plan, {billOld.plantDays} the old way. Fewer days means less labour for the
          same buildings.
        </p>
      </section>

      <RoleTable
        place="plant"
        title="Plant"
        aside={`${shifts} ${shifts === 1 ? 'shift' : 'shifts'} × ${plantH.shiftHours} h; day jobs ${DAY_JOB_HOURS} h`}
        roles={plant}
        h={plantH}
      />
      <div className="plan-two">
        {sites.map((d) => (
          <RoleTable
            key={d.id}
            place={d.id}
            title={`${d.name} site`}
            aside={`one shift, ${DAY_JOB_HOURS} h`}
            roles={siteR[d.id]!}
            h={siteH}
            color={siteColor(d.id)}
          />
        ))}
      </div>
      <p className="ppl-foot">
        <span className="ui-sample">Sample rates</span> Hourly rates in lari before taxes and employer costs. Click a number of people or a rate
        to change it; your changes stay in this browser.
        {anyEdits && (
          <button type="button" className="ui-btn" onClick={() => usePeople.getState().reset()}>
            <RotateCcw size={14} />
            Back to sample numbers
          </button>
        )}
      </p>
    </>
  );
}

function Stat({ k, v, sub, big }: { k: string; v: string; sub?: React.ReactNode; big?: boolean }) {
  return (
    <div className={clsx('ppl-stat', big && 'is-big')}>
      <span className="plan-eyebrow">{k}</span>
      <b>{v}</b>
      {sub && <small>{sub}</small>}
    </div>
  );
}

function RoleTable({ place, title, aside, roles, h, color }: { place: string; title: string; aside: string; roles: RoleDef[]; h: Hours; color?: string }) {
  const edits = usePeople((s) => s.edits);
  const groups = [...new Set(roles.map((r) => r.group))];
  const total = sum(roles, (r) => costPerDay(r, h));
  return (
    <section className="plan-card">
      <div className="plan-sec">
        <h2>
          {color && <i className="ppl-dot" style={{ background: color }} />}
          {title}
        </h2>
        <span>{aside}</span>
      </div>
      <table className="ppl-roles">
        <thead>
          <tr>
            <th>Role</th>
            <th className="is-num">People{h.shifts > 1 ? ' / shift' : ''}</th>
            <th className="is-num">₾ / hour</th>
            <th className="is-num">Hours / day</th>
            <th className="is-num">₾ / day</th>
          </tr>
        </thead>
        {groups.map((g) => {
          const rs = roles.filter((r) => r.group === g);
          return (
            <tbody key={g}>
              <tr className="ppl-group">
                <th colSpan={4}>{g}</th>
                <td className="is-num">{gel(sum(rs, (r) => costPerDay(r, h)))}</td>
              </tr>
              {rs.map((r) => {
                const key = roleKey(place, r.id);
                const changed = !!edits[key];
                return (
                  <tr key={r.id} className={clsx(changed && 'is-changed')}>
                    <td>
                      <b>{r.role}</b>
                      <small>
                        {r.does}
                        {!r.perShift && h.shifts > 1 ? ' · day job' : ''}
                      </small>
                    </td>
                    <td className="is-num">
                      <span className="ppl-step">
                        <button type="button" onClick={() => usePeople.getState().set(key, { people: Math.max(0, r.people - 1) })} aria-label={`One less: ${r.role}`}>
                          <Minus size={12} />
                        </button>
                        <b>{r.people}</b>
                        <button type="button" onClick={() => usePeople.getState().set(key, { people: r.people + 1 })} aria-label={`One more: ${r.role}`}>
                          <Plus size={12} />
                        </button>
                      </span>
                    </td>
                    <td className="is-num">
                      <label className="ppl-rate">
                        ₾
                        <input
                          id={`rate-${key}`}
                          type="number"
                          min={0}
                          step={0.5}
                          value={r.rate}
                          onChange={(e) => {
                            const v = Number(e.target.value);
                            if (Number.isFinite(v) && v >= 0) usePeople.getState().set(key, { rate: v });
                          }}
                          aria-label={`Hourly rate: ${r.role}`}
                        />
                      </label>
                    </td>
                    <td className="is-num ppl-dim">{Math.round(hoursPerDay(r, h))}</td>
                    <td className="is-num">{gel(costPerDay(r, h))}</td>
                  </tr>
                );
              })}
            </tbody>
          );
        })}
        <tfoot>
          <tr>
            <th colSpan={4}>Per working day</th>
            <td className="is-num">
              <b>{gel(total)}</b>
            </td>
          </tr>
        </tfoot>
      </table>
    </section>
  );
}
