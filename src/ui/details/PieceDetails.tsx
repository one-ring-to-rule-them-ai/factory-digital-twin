/** Details for one precast piece: what it is, where it is, when it is due. */
import { useTwinStore } from '@/store/useTwinStore';
import { formatDayClock, formatDuration } from '@/lib/time';
import { CURING_COLOR, statusColor } from '@/lib/theme';
import { DetailsHeader, Missing, Section } from '../DetailsPanel';
import { stageIcon } from '../icons';
import { craneCode, moldCode, piecePill, projectName, stageLabel, stationName, truckName } from '../lookup';
import { Bar, KV, Link, Tag } from '../primitives';
import { PieceJourney } from './PieceJourney';

export function PieceDetails({ id }: { id: string }) {
  const factory = useTwinStore((s) => s.factory);
  const p = useTwinStore((s) => s.snapshot.pieces.find((x) => x.id === id));
  const now = useTwinStore((s) => s.snapshot.t);
  if (!p) return <Missing what="This piece" />;
  const spec = factory.pieceTypes[p.type];
  const left = p.dueAt - now;
  const project = factory.projects.find((x) => x.id === p.projectId);
  const showProgress = p.status === 'inProcess' && p.stage !== 'stacked' && p.stage !== 'delivered';

  return (
    <>
      <DetailsHeader
        icon={stageIcon(p.stage === 'delivered' ? 'delivered' : 'planned', 20)}
        eyebrow={`Piece · ${spec.label}`}
        title={p.mark}
        sub={`${p.orderId} · ${projectName(factory, p.projectId)}`}
      />
      <div className="ui-status-row">
        <Tag spec={piecePill(p)} />
        {p.late && <Tag spec={{ label: 'Late', color: statusColor.bad }} />}
        {p.defect && <Tag spec={{ label: 'Reworked', color: statusColor.warn }} />}
        <span className="ui-status-note">{stageLabel[p.stage]}</span>
      </div>
      {showProgress && (
        <div className="ui-progress-line">
          <Bar value={p.progress} color={p.stage === 'curing' ? CURING_COLOR : undefined} />
          <span>{Math.round(p.progress * 100)}%</span>
        </div>
      )}
      <Section title="Journey">
        <PieceJourney piece={p} />
      </Section>
      <Section title="Where">
        <KV k="Step">
          {p.stationId ? (
            <Link to={{ kind: 'station', id: p.stationId }}>{stationName(factory, p.stationId)}</Link>
          ) : p.stage === 'stacked' ? (
            'In the yard, waiting for a truck'
          ) : (
            stageLabel[p.stage]
          )}
        </KV>
        {p.moldId && (
          <KV k="Mold">
            <Link to={{ kind: 'mold', id: p.moldId }}>{moldCode(p.moldId)}</Link>
          </KV>
        )}
        {p.craneId && (
          <KV k="Crane">
            <Link to={{ kind: 'crane', id: p.craneId }}>{craneCode(factory, p.craneId)}</Link>
          </KV>
        )}
        {p.truckId && (
          <KV k="Truck">
            <Link to={{ kind: 'truck', id: p.truckId }}>{truckName(factory, p.truckId)}</Link>
          </KV>
        )}
      </Section>
      <Section title="Order">
        <KV k="Due">
          {formatDayClock(p.dueAt)}{' '}
          {p.stage !== 'delivered' && (
            <span style={{ color: left < 0 ? statusColor.bad : left < 360 ? statusColor.warn : 'var(--text-muted)' }}>
              · {left < 0 ? `${formatDuration(-left)} late` : `in ${formatDuration(left)}`}
            </span>
          )}
        </KV>
        <KV k="Released">{formatDayClock(p.releasedAt)}</KV>
        <KV k="In plant for">{formatDuration(now - p.releasedAt)}</KV>
        {project && <KV k="Site">{project.site}</KV>}
      </Section>
      <Section title="Element">
        <KV k="Size">
          {spec.dims.length} × {spec.dims.width} × {spec.dims.height} m
        </KV>
        <KV k="Weight">{spec.weightT} t</KV>
        <KV k="Concrete">{spec.concreteM3} m³</KV>
        <KV k="Quality">{p.defect ? 'Defect found at demolding, patched' : 'No defects so far'}</KV>
      </Section>
    </>
  );
}
