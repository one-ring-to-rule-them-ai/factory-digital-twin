/** Step card for a station: the plan's step card fields with live numbers. */
import { ArrowRight } from 'lucide-react';
import { useTwinStore } from '@/store/useTwinStore';
import { alertColor, statusColor } from '@/lib/theme';
import { formatDuration } from '@/lib/time';
import { PIECE_TYPES } from '@/types/factory';
import { DetailsHeader, Missing, Section } from '../DetailsPanel';
import { stageIcon } from '../icons';
import { stationPill, stepDataSource, stepIO } from '../lookup';
import { Bar, KV, Link, Tag } from '../primitives';

const money = (n: number) => `$${n.toFixed(0)}`;

const deliveryWord = {
  arriving: 'Truck arriving',
  waiting: 'Waiting for a crew',
  unloading: 'Unloading',
  leaving: 'Truck leaving',
} as const;

/** "Trucks at 07:00 and 15:00". */
function deliveryPlan(hours: number[] | undefined): string {
  if (!hours?.length) return 'None planned';
  const t = hours.map((h) => `${String(h).padStart(2, '0')}:00`);
  return `Trucks at ${t.length > 1 ? `${t.slice(0, -1).join(', ')} and ${t[t.length - 1]}` : t[0]}`;
}

export function StationDetails({ id }: { id: string }) {
  const factory = useTwinStore((s) => s.factory);
  const scenario = useTwinStore((s) => s.scenario);
  const st = useTwinStore((s) => s.snapshot.stations[id]);
  const isBottleneck = useTwinStore((s) => s.snapshot.bottleneck?.stationId === id);
  const bnReason = useTwinStore((s) => (s.snapshot.bottleneck?.stationId === id ? s.snapshot.bottleneck.reason : null));
  const pieces = useTwinStore((s) => s.snapshot.pieces);
  const crewStates = useTwinStore((s) => s.snapshot.crews);
  const inYard = useTwinStore((s) => s.snapshot.kpis.inYard);
  const delivery = useTwinStore((s) => s.snapshot.rebarDelivery);
  const def = factory.stations.find((s) => s.id === id);
  if (!def || !st) return <Missing what="This step" />;

  const pill = stationPill(st, def.kind);
  const io = stepIO[def.kind];
  const crews = scenario.crews[id] ?? def.crews;
  const cycle = def.kind === 'curing' && scenario.steamCuring && def.steamCycle ? def.steamCycle : def.cycle;
  const perType = PIECE_TYPES.filter((t) => cycle.minutes[t] !== undefined && cycle.minutes[t] !== cycle.minutes.default);
  const queuePieces = st.queue.map((pid) => pieces.find((p) => p.id === pid)).filter((p) => p !== undefined);
  const crewsHere = factory.crews.filter((c) => c.stationId === id && crewStates[c.id]);
  const busyCrews = crewsHere.filter((c) => crewStates[c.id]?.busy).length;
  const cranes = factory.cranes.filter((c) => c.serves.includes(id));
  const cost = def.costPerPiece;

  return (
    <>
      <DetailsHeader
        icon={stageIcon(def.kind, 20)}
        eyebrow={`Step ${def.step} of ${factory.stations.length}`}
        title={def.name}
        sub={def.description}
      />
      <div className="ui-status-row">
        <Tag spec={pill} />
        {isBottleneck && <Tag spec={{ label: 'Bottleneck', color: statusColor.bad }} />}
        <span className="ui-status-note">
          {st.note ?? bnReason ?? (st.status === 'down' && st.downForMin ? `Back in ${formatDuration(st.downForMin)}` : '')}
        </span>
      </div>

      <div className="ui-io">
        <div>
          <span className="ui-eyebrow">In</span>
          {io.inputs}
        </div>
        <ArrowRight size={14} className="ui-io-arrow" />
        <div>
          <span className="ui-eyebrow">Out</span>
          {io.outputs}
        </div>
      </div>

      <Section title="Right now">
        <KV k="Utilization">
          <span className="ui-kv-bar">
            <Bar value={st.utilization} color={st.utilization > 0.85 ? statusColor.bad : undefined} />
            {Math.round(st.utilization * 100)}%
          </span>
        </KV>
        <KV k="Queue">
          <span className="ui-queue" style={{ color: alertColor[st.queueAlert] }}>
            <i style={{ background: alertColor[st.queueAlert] }} />
            {st.queue.length} waiting
          </span>
        </KV>
        <KV k="Avg wait before step">{formatDuration(st.avgWaitMin)}</KV>
        <KV k="In work">
          {st.active.length} / {st.slots} slots
        </KV>
        <KV k="Done today">{st.processedToday}</KV>
        {def.kind === 'stacking' && (
          <KV k="Stacked in the yard">
            {inYard} <span className="ui-muted">· waiting for trucks</span>
          </KV>
        )}
        {def.kind === 'receiving' && (
          <KV k="Rebar delivery">
            {delivery ? (
              <>
                {deliveryWord[delivery.phase]} <span className="ui-muted">· {delivery.tonnes} t</span>
              </>
            ) : (
              <span className="ui-muted">{deliveryPlan(factory.rebarDeliveries?.hours)}</span>
            )}
          </KV>
        )}
        {def.defectRate !== undefined && (
          <KV k="Patched today">
            {st.defectsToday} <span className="ui-muted">· {Math.round(def.defectRate * 100)}% typical</span>
          </KV>
        )}
        {queuePieces.length > 0 && (
          <div className="ui-chips">
            {queuePieces.slice(0, 6).map((p) => (
              <Link key={p.id} to={{ kind: 'piece', id: p.id }}>
                {p.mark}
              </Link>
            ))}
            {queuePieces.length > 6 && <span className="ui-muted">+{queuePieces.length - 6} more</span>}
          </div>
        )}
      </Section>

      <Section title="Step card">
        <KV k="Cycle time">
          {cycle.minutes.default > 0 ? formatDuration(cycle.minutes.default) : 'Until picked up'}
          {def.kind === 'curing' && <span className="ui-muted"> · {scenario.steamCuring ? 'steam' : 'ambient'}</span>}
        </KV>
        {def.parts && def.parts.length > 0 && (
          <div className="ui-subtle-list">
            {def.parts.map((p) => (
              <span key={p.label}>
                {p.label} {formatDuration(p.minutes.default)}
              </span>
            ))}
          </div>
        )}
        {perType.length > 0 && (
          <div className="ui-subtle-list">
            {perType.map((t) => (
              <span key={t}>
                {factory.pieceTypes[t].label} {formatDuration(cycle.minutes[t]!)}
              </span>
            ))}
          </div>
        )}
        <KV k="People">
          {crews > 0 ? (
            <>
              {crews} crew{crews === 1 ? '' : 's'} × {def.workersPerCrew} <span className="ui-muted">· {busyCrews} busy</span>
            </>
          ) : (
            'No crew needed'
          )}
        </KV>
        {crewsHere.length > 0 && (
          <div className="ui-chips">
            {crewsHere.map((c) => (
              <Link key={c.id} to={{ kind: 'crew', id: c.id }}>
                Crew {c.name.slice(-1)}
              </Link>
            ))}
          </div>
        )}
        {cranes.length > 0 && (
          <KV k="Cranes">
            <span className="ui-chips ui-chips-inline">
              {cranes.map((c) => (
                <Link key={c.id} to={{ kind: 'crane', id: c.id }}>
                  {c.name.split(' ')[0]}
                </Link>
              ))}
            </span>
          </KV>
        )}
        {def.usesConcrete && (
          <KV k="Concrete">
            <Link to={{ kind: 'batchingPlant', id: factory.batchingPlant.id }}>Batching plant</Link>
          </KV>
        )}
        <KV k="Equipment">
          <span className="ui-equipment">{def.equipment.join(' · ')}</span>
        </KV>
        {def.breakdown && (
          <KV k="Breakdowns">
            ~every {def.breakdown.mtbfHours} h · {def.breakdown.mttrMinutes} min fix
          </KV>
        )}
        {cost && (
          <KV k="Cost / piece">
            {money(cost.labour + cost.energy)}{' '}
            <span className="ui-muted">
              · {money(cost.labour)} labour, {money(cost.energy)} energy
            </span>
          </KV>
        )}
        <KV k="Data source">
          {stepDataSource[def.kind]} <span className="ui-muted">· sample</span>
        </KV>
      </Section>
    </>
  );
}
