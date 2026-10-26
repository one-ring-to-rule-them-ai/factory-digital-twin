/** Details views for shared resources: cranes, molds, trucks, crews and the batching plant. */
import { Cylinder, LayoutGrid, Truck, UsersRound } from 'lucide-react';
import { useTwinStore } from '@/store/useTwinStore';
import { formatClock, formatDuration } from '@/lib/time';
import { CURING_COLOR, statusColor } from '@/lib/theme';
import { DetailsHeader, Missing, Section } from '../DetailsPanel';
import { cranePill, moldKindName, moldName, moldPill, projectName, servedName, stationName, truckPill } from '../lookup';
import { Bar, CraneIcon, KV, Link, Tag } from '../primitives';

const pct = (x: number) => `${Math.round(x * 100)}%`;

function UtilKV({ value }: { value: number }) {
  return (
    <KV k="Utilization">
      <span className="ui-kv-bar">
        <Bar value={value} />
        {pct(value)}
      </span>
    </KV>
  );
}

function PieceLink({ id }: { id: string | undefined }) {
  const mark = useTwinStore((s) => (id ? s.snapshot.pieces.find((p) => p.id === id)?.mark : undefined));
  if (!id) return <span className="ui-muted">None</span>;
  return <Link to={{ kind: 'piece', id }}>{mark ?? id}</Link>;
}

const taskWord = { demold: 'Lifting a piece out of its mold', move: 'Moving', load: 'Loading truck', unload: 'Unloading' } as const;

export function CraneDetails({ id }: { id: string }) {
  const factory = useTwinStore((s) => s.factory);
  const c = useTwinStore((s) => s.snapshot.cranes[id]);
  const def = factory.cranes.find((x) => x.id === id);
  if (!def || !c) return <Missing what="This crane" />;
  const [code, ...rest] = def.name.split(' ');
  return (
    <>
      <DetailsHeader
        icon={<CraneIcon size={20} />}
        eyebrow={`${def.kind === 'overhead' ? 'Overhead crane' : 'Gantry crane'} · ${def.capacityT} t`}
        title={code ?? def.name}
        sub={rest.join(' ')}
      />
      <div className="ui-status-row">
        <Tag spec={cranePill(c)} />
        <span className="ui-status-note">
          {c.task
            ? c.status === 'idle'
              ? `${taskWord[c.task.kind]} · paused until the shift starts`
              : taskWord[c.task.kind]
            : c.enabled
              ? 'Waiting for a lift'
              : 'Switched off in this scenario'}
        </span>
      </div>
      {c.task && (
        <div className="ui-progress-line">
          <Bar value={c.task.progress} />
          <span>{pct(c.task.progress)}</span>
        </div>
      )}
      <Section title="Right now">
        <KV k="Carrying">
          <PieceLink id={c.carryingPieceId ?? c.task?.pieceId} />
        </KV>
        <KV k="Position">
          x {c.x.toFixed(0)} m · z {c.z.toFixed(0)} m
        </KV>
        <KV k="Hook height">{c.hookY.toFixed(1)} m</KV>
        <KV k="Lifts today">{c.liftsToday}</KV>
        <KV k="Lifts waiting">
          <span style={{ color: c.queueLength > 2 ? statusColor.bad : undefined }}>{c.queueLength}</span>
        </KV>
        <UtilKV value={c.utilization} />
      </Section>
      <Section title="Setup">
        <KV k="Serves">
          <span className="ui-chips ui-chips-inline">
            {def.serves.map((sid) =>
              factory.stations.some((s) => s.id === sid) ? (
                <Link key={sid} to={{ kind: 'station', id: sid }}>
                  {servedName(factory, sid)}
                </Link>
              ) : (
                <span key={sid}>{servedName(factory, sid)}</span>
              ),
            )}
          </span>
        </KV>
        <KV k="Speed">{def.speedMPerMin} m/min</KV>
        <KV k="Hook on / off">{def.hookMinutes} min</KV>
      </Section>
    </>
  );
}

export function MoldDetails({ id }: { id: string }) {
  const factory = useTwinStore((s) => s.factory);
  const steam = useTwinStore((s) => s.scenario.steamCuring);
  const m = useTwinStore((s) => s.snapshot.molds[id]);
  const piece = useTwinStore((s) => (m?.pieceId ? s.snapshot.pieces.find((p) => p.id === m.pieceId) : undefined));
  if (!m) return <Missing what="This mold" />;
  const [code, ...rest] = moldName(id).split(' ');
  const curing = factory.stations.find((s) => s.kind === 'curing');
  const cureMin = curing ? (steam && curing.steamCycle ? curing.steamCycle : curing.cycle).minutes.default : 0;
  const isCuring = piece?.stage === 'curing' && piece.status === 'inProcess';
  const fits = factory.molds.find((d) => d.kind === m.kind);

  return (
    <>
      <DetailsHeader icon={<LayoutGrid size={20} />} eyebrow={`Mold · ${moldKindName(m.kind)}`} title={code ?? id} sub={rest.join(' ')} />
      <div className="ui-status-row">
        <Tag spec={moldPill(m)} />
        <span className="ui-status-note">{m.stationId ? `At ${stationName(factory, m.stationId)}` : 'In mold store'}</span>
      </div>
      {isCuring && piece && (
        <div className="ui-progress-line">
          <Bar value={piece.progress} color={CURING_COLOR} />
          <span>
            {pct(piece.progress)} · ~{formatDuration((1 - piece.progress) * cureMin)} left
          </span>
        </div>
      )}
      <Section title="Right now">
        <KV k="Holding">
          <PieceLink id={m.pieceId} />
        </KV>
        {m.stationId && (
          <KV k="At step">
            <Link to={{ kind: 'station', id: m.stationId }}>{stationName(factory, m.stationId)}</Link>
          </KV>
        )}
        <KV k="Cycles today">{m.cyclesToday}</KV>
        <UtilKV value={m.utilization} />
      </Section>
      {fits && (
        <Section title="Setup">
          <KV k="Casts">{fits.fits.map((t) => factory.pieceTypes[t].label).join(', ')}</KV>
          <KV k="Size">
            {fits.length} × {fits.width} m
          </KV>
          <KV k="Curing">
            {formatDuration(cureMin)} {steam ? '(steam)' : '(ambient)'}
          </KV>
        </Section>
      )}
    </>
  );
}

const truckWord = {
  parked: 'Waiting for a load',
  loading: 'Loading at the truck bay',
  enRoute: 'Driving to site',
  atSite: 'Unloading at site',
  returning: 'Driving back to the plant',
} as const;

export function TruckDetails({ id }: { id: string }) {
  const factory = useTwinStore((s) => s.factory);
  const t = useTwinStore((s) => s.snapshot.trucks[id]);
  const now = useTwinStore((s) => s.snapshot.t);
  const def = factory.trucks.find((x) => x.id === id);
  if (!def || !t) return <Missing what="This truck" />;
  const project = factory.projects.find((p) => p.id === t.projectId);
  return (
    <>
      <DetailsHeader icon={<Truck size={20} />} eyebrow={`Truck · ${def.plate}`} title={def.name} sub={`${def.capacityT} t flatbed`} />
      <div className="ui-status-row">
        <Tag spec={truckPill(t)} />
        <span className="ui-status-note">{truckWord[t.status]}</span>
      </div>
      {t.status !== 'parked' && (
        <div className="ui-progress-line">
          <Bar value={t.progress} />
          <span>{pct(t.progress)}</span>
        </div>
      )}
      <Section title="Trip">
        <KV k="Destination">{project ? projectName(factory, project.id) : <span className="ui-muted">None</span>}</KV>
        {project && <KV k="Site">{project.site}</KV>}
        {t.eta !== undefined && t.status !== 'parked' && (
          <KV k="ETA">
            {formatClock(t.eta)} <span className="ui-muted">· in {formatDuration(t.eta - now)}</span>
          </KV>
        )}
        <KV k="Load">
          <span className="ui-kv-bar">
            <Bar value={t.loadT / def.capacityT} />
            {t.loadT.toFixed(1)} / {def.capacityT} t
          </span>
        </KV>
        <KV k="Trips today">{t.tripsToday}</KV>
      </Section>
      {t.pieceIds.length > 0 && (
        <Section title={`On board (${t.pieceIds.length})`}>
          <div className="ui-chips">
            {t.pieceIds.map((pid) => (
              <PieceLink key={pid} id={pid} />
            ))}
          </div>
        </Section>
      )}
    </>
  );
}

export function CrewDetails({ id }: { id: string }) {
  const factory = useTwinStore((s) => s.factory);
  const c = useTwinStore((s) => s.snapshot.crews[id]);
  const def = factory.crews.find((x) => x.id === id);
  if (!def || !c) return <Missing what="This crew" />;
  return (
    <>
      <DetailsHeader icon={<UsersRound size={20} />} eyebrow="Crew" title={def.name} sub={`${def.workers} workers · ${def.role}`} />
      <div className="ui-status-row">
        <Tag
          spec={
            !c.onShift
              ? { label: 'Off shift', color: statusColor.off }
              : c.busy
                ? { label: 'Working', color: statusColor.busy }
                : { label: 'Idle', color: statusColor.ok }
          }
        />
      </div>
      <Section title="Right now">
        <KV k="Step">
          <Link to={{ kind: 'station', id: c.stationId }}>{stationName(factory, c.stationId)}</Link>
        </KV>
        <KV k="Working on">
          <PieceLink id={c.pieceId} />
        </KV>
        <UtilKV value={c.utilization} />
      </Section>
    </>
  );
}

const batchWord = { idle: 'Idle', mixing: 'Mixing', delivering: 'Delivering', down: 'Down' } as const;

export function BatchingDetails() {
  const factory = useTwinStore((s) => s.factory);
  const b = useTwinStore((s) => s.snapshot.batching);
  const def = factory.batchingPlant;
  const color = b.status === 'down' ? statusColor.bad : b.status === 'idle' ? statusColor.ok : statusColor.busy;
  return (
    <>
      <DetailsHeader
        icon={<Cylinder size={20} />}
        eyebrow="Concrete supply"
        title={def.name}
        sub={`${def.mixerM3} m³ mixer · ${def.batchMinutes} min per batch`}
      />
      <div className="ui-status-row">
        <Tag spec={{ label: batchWord[b.status], color }} />
        {b.forStationId && <span className="ui-status-note">For {stationName(factory, b.forStationId)}</span>}
      </div>
      {b.status !== 'idle' && (
        <div className="ui-progress-line">
          <Bar value={b.progress} />
          <span>{pct(b.progress)}</span>
        </div>
      )}
      <Section title="Today">
        {b.forPieceId && (
          <KV k="Batch for">
            <PieceLink id={b.forPieceId} />
          </KV>
        )}
        <KV k="Batches">{b.batchesToday}</KV>
        <KV k="Concrete">{b.m3Today.toFixed(1)} m³</KV>
        <UtilKV value={b.utilization} />
        <KV k="Supplies">
          <span className="ui-chips ui-chips-inline">
            {factory.stations
              .filter((s) => s.usesConcrete)
              .map((s) => (
                <Link key={s.id} to={{ kind: 'station', id: s.id }}>
                  {s.name}
                </Link>
              ))}
          </span>
        </KV>
      </Section>
    </>
  );
}
