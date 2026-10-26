/** "What if?" panel: change molds, cranes, crews, shifts, curing; run both scenarios headless and compare. */
import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import clsx from 'clsx';
import { ArrowRight, FlaskConical, Loader2, Play, RotateCcw, Sparkles, TrendingDown, TrendingUp } from 'lucide-react';
import type { Scenario, ScenarioResult } from '@/types/factory';
import { MOLD_KINDS } from '@/types/factory';
import { presetScenarios } from '@/data/samplePlant';
import { useTwinStore } from '@/store/useTwinStore';
import { statusColor } from '@/lib/theme';
import { moldKindName, stageLabel } from './lookup';
import { compareResults, describeChanges, resultBottleneck } from './verdict';
import { piecesOfKind } from '@/sim/bottleneck';
import { COMPARE_SEEDS } from '@/store/useTwinStore';
import { CloseButton, SectionHead, Segmented, Stepper, Toggle } from './primitives';

export const TEST_DAYS = 5;
/** Extra molds per kind the casting area has room for. */
const MAX_EXTRA_MOLDS = 6;

/** Scenarios compare equal when every knob matches (ids and names ignored). */
const knobs = (s: Scenario) => JSON.stringify({ ...s, id: '', name: '' });

export function WhatIfPanel({ onClose }: { onClose(): void }) {
  const factory = useTwinStore((s) => s.factory);
  const live = useTwinStore((s) => s.scenario);
  const draft = useTwinStore((s) => s.scenarioDraft);
  const comparison = useTwinStore((s) => s.comparison);
  const comparing = useTwinStore((s) => s.comparing);
  const { updateDraft, resetDraft, runComparison, clearComparison, applyDraft } = useTwinStore.getState();
  const body = useRef<HTMLDivElement>(null);

  const pair = comparison.length >= 2 ? ([comparison[comparison.length - 2]!, comparison[comparison.length - 1]!] as const) : null;
  const stale = pair ? knobs(pair[1].scenario) !== knobs(draft) || knobs(pair[0].scenario) !== knobs(live) : false;
  const changes = describeChanges(factory, live, draft);
  const dirty = changes.length > 0;

  const run = async () => {
    clearComparison();
    const name = dirty ? 'What-if' : draft.name;
    await runComparison([live, { ...draft, name, id: dirty ? 'what-if' : draft.id }], TEST_DAYS);
    body.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const hallMax = factory.cranes.filter((c) => c.kind === 'overhead').length;
  const yardMax = factory.cranes.filter((c) => c.kind === 'gantry').length;
  const crewSteps = factory.stations.filter((s) => s.crews > 0);
  const setCrews = (id: string, n: number) => updateDraft({ crews: { ...draft.crews, [id]: n } });

  return (
    <aside className="ui-panel ui-whatif" aria-label="What if" data-occlude="right">
      <header className="ui-panel-head">
        <span className="ui-panel-ico">
          <FlaskConical size={18} />
        </span>
        <div className="ui-panel-titles">
          <span className="ui-eyebrow">Scenario test · sample data</span>
          <h2>What if?</h2>
          <span className="ui-panel-sub">Change the plant, run {TEST_DAYS} simulated days, compare with today.</span>
        </div>
        <CloseButton onClick={onClose} />
      </header>

      <div className="ui-panel-body" ref={body}>
        <div className="ui-presets">
          {presetScenarios.map((p) => (
            <button
              key={p.id}
              type="button"
              className={clsx('ui-chip', knobs(p) === knobs(draft) && 'is-on')}
              onClick={() => updateDraft(structuredClone(p))}
            >
              {p.name}
            </button>
          ))}
        </div>

        {(comparing || pair) && (
          <div className={clsx('ui-result', stale && 'is-stale')}>
            {comparing ? (
              <div className="ui-result-loading">
                <Loader2 size={16} className="ui-spin" />
                Running {TEST_DAYS} simulated days for both plants ({COMPARE_SEEDS} runs each)…
              </div>
            ) : (
              pair && <ResultView before={pair[0]} after={pair[1]} stale={stale} />
            )}
          </div>
        )}

        <Group title="Molds" hint="More molds = more pieces curing at once">
          {MOLD_KINDS.map((k) => (
            <Knob key={k} label={moldKindName(k)} sub={`for ${piecesOfKind(factory, k)}`}>
              <Stepper
                value={draft.molds[k]}
                base={live.molds[k]}
                // Every kind has orders, so at least one mold must stay; extras must fit the casting area.
                min={1}
                max={live.molds[k] + MAX_EXTRA_MOLDS}
                onChange={(n) => updateDraft({ molds: { ...draft.molds, [k]: n } })}
              />
            </Knob>
          ))}
        </Group>

        <Group title="Cranes" hint="Limited to the cranes this plant has">
          <Knob label="Hall cranes">
            <Stepper
              value={draft.hallCranes}
              base={live.hallCranes}
              min={1}
              max={hallMax}
              onChange={(n) => updateDraft({ hallCranes: n })}
            />
          </Knob>
          <Knob label="Yard gantry">
            <Stepper
              value={draft.yardCranes}
              base={live.yardCranes}
              min={1}
              max={yardMax}
              onChange={(n) => updateDraft({ yardCranes: n })}
            />
          </Knob>
        </Group>

        <Group title="Crews per step" hint="One crew per work place, so the most is the number of places">
          {crewSteps.map((s) => (
            <Knob
              key={s.id}
              label={`${s.step}. ${stageLabel[s.kind]}`}
              sub={`${s.workersPerCrew} worker${s.workersPerCrew === 1 ? '' : 's'} each · ${s.capacity} place${s.capacity === 1 ? '' : 's'}`}
            >
              <Stepper
                value={draft.crews[s.id] ?? s.crews}
                base={live.crews[s.id] ?? s.crews}
                min={1}
                max={s.capacity}
                onChange={(n) => setCrews(s.id, n)}
              />
            </Knob>
          ))}
        </Group>

        <Group title="Schedule and curing">
          <Knob label="Shifts per day" sub={`${factory.shifts.shiftHours} h each`}>
            <Segmented options={[1, 2, 3] as const} value={draft.shiftsPerDay} onChange={(n) => updateDraft({ shiftsPerDay: n })} />
          </Knob>
          <Knob label="Steam curing" sub="Shorter curing, more energy">
            <Toggle label="Steam curing" on={draft.steamCuring} onChange={(v) => updateDraft({ steamCuring: v })} />
          </Knob>
          <Knob label="Trucks">
            <Stepper
              value={draft.trucks}
              base={live.trucks}
              min={1}
              max={factory.trucks.length}
              onChange={(n) => updateDraft({ trucks: n })}
            />
          </Knob>
          <Knob label="Pieces ordered per day" sub="Market demand; the plan books what fits">
            <Stepper
              value={draft.demandPerDay}
              base={live.demandPerDay}
              min={6}
              max={80}
              step={2}
              onChange={(n) => updateDraft({ demandPerDay: n })}
            />
          </Knob>
          <Knob label="Breakdowns">
            <Toggle label="Breakdowns" on={draft.breakdowns} onChange={(v) => updateDraft({ breakdowns: v })} />
          </Knob>
        </Group>
      </div>

      <footer className="ui-panel-foot">
        <span className="ui-changes" title={changes.join(', ')}>
          {dirty ? (
            <>
              <b>
                {changes.length} change{changes.length === 1 ? '' : 's'}:
              </b>{' '}
              {changes.join(', ')}
            </>
          ) : (
            'Same as the live plant'
          )}
        </span>
        <div className="ui-panel-actions">
          <button type="button" className="ui-btn" onClick={resetDraft} disabled={!dirty} title="Back to the live plant settings">
            <RotateCcw size={14} />
            Reset
          </button>
          <button type="button" className="ui-btn ui-btn-primary" onClick={run} disabled={comparing}>
            {comparing ? <Loader2 size={14} className="ui-spin" /> : <Play size={14} />}
            Run {TEST_DAYS}-day test
          </button>
        </div>
        {dirty && (
          <button
            type="button"
            className="ui-btn ui-btn-ink ui-apply"
            onClick={() => {
              const preset = presetScenarios.find((p) => knobs(p) === knobs(draft));
              updateDraft({ id: preset?.id ?? 'custom', name: preset?.name ?? 'Custom what-if' });
              applyDraft();
              onClose();
            }}
          >
            {pair && !stale ? 'Apply this scenario to the live view' : 'Apply to the live view without testing'}
            <ArrowRight size={14} />
          </button>
        )}
      </footer>
    </aside>
  );
}

function Group({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <div className="ui-group">
      <SectionHead aside={hint}>{title}</SectionHead>
      {children}
    </div>
  );
}

function Knob({ label, sub, children }: { label: string; sub?: string; children: ReactNode }) {
  return (
    <div className="ui-knob">
      <span>
        {label}
        {sub && <small>{sub}</small>}
      </span>
      {children}
    </div>
  );
}

function ResultView({ before, after, stale }: { before: ScenarioResult; after: ScenarioResult; stale: boolean }) {
  const factory = useTwinStore((s) => s.factory);
  const c = useMemo(() => compareResults(factory, before, after), [factory, before, after]);
  const up = c.tone === 'up';
  const down = c.tone === 'down';
  const verdictColor = up ? statusColor.ok : down ? statusColor.bad : statusColor.off;
  const maxDay = Math.max(1, ...before.finishedPerDay, ...after.finishedPerDay);
  const stations = factory.stations;

  return (
    <>
      <div className="ui-verdict" style={{ borderColor: verdictColor }}>
        <span className="ui-verdict-icon" style={{ color: verdictColor }}>
          {up ? <TrendingUp size={18} /> : down ? <TrendingDown size={18} /> : <Sparkles size={18} />}
        </span>
        <p>{c.verdict}</p>
      </div>
      {stale && <div className="ui-stale-note">Settings changed since this test. Run it again to update.</div>}

      <div className="ui-compare-head">
        <span>{before.days}-day sim</span>
        <span>Today</span>
        <span>What-if</span>
        <span />
      </div>
      {c.rows.map((r) => (
        <div key={r.label} className="ui-compare-row">
          <span>{r.label}</span>
          <span>{r.before}</span>
          <b>{r.after}</b>
          <span
            className="ui-delta"
            style={{ color: r.better > 0.01 ? statusColor.ok : r.better < -0.01 ? statusColor.bad : 'var(--muted)' }}
          >
            {r.delta}
          </span>
        </div>
      ))}
      <div className="ui-compare-row ui-compare-bn">
        <span>Bottleneck</span>
        <span className="ui-bn-before">{c.bottleneckBefore}</span>
        <ArrowRight size={13} className="ui-muted" />
        <b className="ui-bn-after">{c.bottleneckAfter === c.bottleneckBefore ? 'Same step' : c.bottleneckAfter}</b>
      </div>

      <SectionHead aside="today / what-if">How busy each step is</SectionHead>
      <div className="ui-util-list">
        {stations.map((s) => {
          const b = before.stationUtilization[s.id] ?? 0;
          const a = after.stationUtilization[s.id] ?? 0;
          const bn = after.bottleneckStationId === s.id && resultBottleneck(factory, after) !== 'none';
          return (
            <div key={s.id} className={clsx('ui-util-row', bn && 'is-bn')}>
              <span>
                {s.step}. {stageLabel[s.kind]}
              </span>
              <span className="ui-util-bars">
                <span className="ui-bar is-before">
                  <span style={{ width: `${Math.min(1, b) * 100}%` }} />
                </span>
                <span className="ui-bar">
                  <span style={{ width: `${Math.min(1, a) * 100}%`, background: bn ? statusColor.bad : undefined }} />
                </span>
              </span>
              <small>{Math.round(a * 100)}%</small>
            </div>
          );
        })}
      </div>
      <SectionHead
        aside={
          <span className="ui-legend">
            <i className="is-before" /> Today <i className="is-after" /> What-if
          </span>
        }
      >
        Pieces finished per day
      </SectionHead>
      <div className="ui-days">
        {before.finishedPerDay.map((b, i) => {
          const a = after.finishedPerDay[i] ?? 0;
          return (
            <div key={i} className="ui-day" title={`Day ${i + 1}: ${b} → ${a}`}>
              <div className="ui-day-bars">
                <span className="is-before" style={{ height: `${(b / maxDay) * 100}%` }} />
                <span className="is-after" style={{ height: `${(a / maxDay) * 100}%` }} />
              </div>
              <small>D{i + 1}</small>
            </div>
          );
        })}
      </div>

      <p className="ui-footnote">
        {before.days} simulated days each, averaged over {before.seeds ?? 1} runs with the same random seeds, sample data. Deliveries follow
        the due dates of orders, so extra output reaches building sites a few days later.{' '}
        {c.changes.length > 0 ? `Changes: ${c.changes.join(', ')}.` : 'No changes from today.'}
      </p>
    </>
  );
}
