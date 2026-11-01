/**
 * The project manager's end-of-day form for one site: how many pieces were installed (filled in from
 * the plan), and why the rest were not. The days reported so far sit under it.
 */
import { useState } from 'react';
import clsx from 'clsx';
import { Minus, Plus } from 'lucide-react';
import { useFlows } from './useFlows';
import { useGrafik } from './useGrafik';
import { useGrafikUi } from './useGrafikUi';
import { formatDate } from './words';

const SITE_REASONS = ['Wind', 'Crane', 'Delivery', 'Drawing', 'Other'];

export default function SiteReportScreen() {
  const s = useGrafik((x) => x.state)!;
  const busy = useGrafik((x) => x.busy);
  const id = useGrafikUi((u) => u.focus)!;
  const flows = useFlows();
  const [up, setUp] = useState<number | null>(null);
  const [reason, setReason] = useState<string | null>(null);
  const flow = flows?.sites.get(id)?.flow;
  const k = flow ? flow.dates.indexOf(s.today) : -1;
  const planned = flow?.site && k >= 0 ? flow.site.installed.reduce((a, x) => a + (x === k ? 1 : 0), 0) : 0;
  const reports = s.siteDays.filter((d) => d.project === id).reverse();
  const today = reports.find((d) => d.date === s.today);
  const n = up ?? planned;
  const short = Math.max(0, planned - n);
  const send = () =>
    void useGrafik.getState().add([{ type: 'grafik.siteDay', data: { project: id, date: s.today, up: n, missed: short, ...(short && reason ? { reason } : {}) } }], 'Saving');
  return (
    <div className="gk-screen gk-report">
      <div className="gk-head">
        <h2>Daily report</h2>
        <span className="gk-muted">{formatDate(s.today, { weekday: true, long: true })}</span>
      </div>
      {today ? (
        <section className="gk-card gk-report-done" aria-label="Today's report">
          <b>Sent</b> {line(today)}
        </section>
      ) : (
        <section className="gk-card gk-report-form" aria-label="Today's report">
          <div className="gk-report-row">
            <span>Installed</span>
            <span className="gk-stepper">
              <button type="button" className="gk-step-btn" disabled={n <= 0} onClick={() => setUp(n - 1)} aria-label="One less">
                <Minus size={14} />
              </button>
              <input aria-label="Installed" type="number" min={0} value={n} onChange={(e) => setUp(Math.max(0, Math.round(Number(e.target.value)) || 0))} />
              <button type="button" className="gk-step-btn" onClick={() => setUp(n + 1)} aria-label="One more">
                <Plus size={14} />
              </button>
            </span>
            <small>Planned {planned}</small>
          </div>
          {short > 0 && (
            <div className="gk-report-row">
              <span>{short} not installed</span>
              <div className="gk-seg" role="radiogroup" aria-label="Reason">
                {SITE_REASONS.map((r) => (
                  <button key={r} type="button" role="radio" aria-checked={reason === r} className={clsx(reason === r && 'is-on')} onClick={() => setReason(r)}>
                    {r}
                  </button>
                ))}
              </div>
            </div>
          )}
          <button type="button" className="ui-btn ui-btn-primary gk-big-btn" disabled={!!busy || !flow || (short > 0 && !reason)} onClick={send}>
            Send report
          </button>
        </section>
      )}
      {reports.length > 0 && (
        <section className="gk-card gk-report-list" aria-label="Past reports">
          {reports.map((d, i) => (
            <p key={i}>
              <b>{formatDate(d.date, { weekday: true })}</b> {line(d)}
            </p>
          ))}
        </section>
      )}
    </div>
  );
}

const line = (d: { up: number; missed: number; reason?: string }) => `${d.up} installed${d.missed ? `, ${d.missed} not${d.reason ? `: ${d.reason}` : ''}` : ''}`;
