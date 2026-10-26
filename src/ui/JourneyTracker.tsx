/**
 * Bottom-left: the journey of the selected piece (or the next one due) through the seven steps,
 * then stacked in the yard and delivered by truck.
 */
import clsx from 'clsx';
import { Check, ChevronDown, ChevronRight, ChevronUp, Route } from 'lucide-react';
import type { Piece, Selection, SimSnapshot } from '@/types/factory';
import { useTwinStore } from '@/store/useTwinStore';
import { dayOf, formatClock, formatDayClock } from '@/lib/time';
import { statusColor } from '@/lib/theme';
import { stageIcon } from './icons';
import { JOURNEY, journeyLabel, nextDuePiece, piecePill, projectName, shortDuration, stageIndex, stageLabel, truckPill } from './lookup';
import { IconTile, Pill } from './primitives';

/** Picks the piece to follow: selected piece, first piece on a selected truck, piece in a selected mold, or next due. */
function followedPiece(snap: SimSnapshot, sel: Selection | null): { piece?: Piece; following: boolean } {
  const byId = (id?: string) => (id ? snap.pieces.find((p) => p.id === id) : undefined);
  let piece: Piece | undefined;
  if (sel?.kind === 'piece') piece = byId(sel.id);
  else if (sel?.kind === 'truck') piece = byId(snap.trucks[sel.id]?.pieceIds[0]);
  else if (sel?.kind === 'mold') piece = byId(snap.molds[sel.id]?.pieceId);
  else if (sel?.kind === 'crane') piece = byId(snap.cranes[sel.id]?.carryingPieceId);
  if (piece) return { piece, following: true };
  return { piece: nextDuePiece(snap), following: false };
}

function stamp(t: number, today: number): string {
  const d = dayOf(t);
  return d === today ? formatClock(t) : `D${d} ${formatClock(t)}`;
}

export function JourneyTracker({ collapsed, onToggle }: { collapsed: boolean; onToggle(): void }) {
  const snap = useTwinStore((s) => s.snapshot);
  const sel = useTwinStore((s) => s.selection);
  const factory = useTwinStore((s) => s.factory);
  const select = useTwinStore((s) => s.select);
  const { piece, following } = followedPiece(snap, sel);
  const truck = piece?.truckId ? snap.trucks[piece.truckId] : undefined;
  const pill =
    piece && piece.stage === 'shipping' && truck
      ? truckPill(truck)
      : piecePill(piece);
  const overdue = !!piece && piece.stage !== 'delivered' && piece.dueAt < snap.t;

  return (
    <section className={clsx('ui-journey card', collapsed && 'is-collapsed')} aria-label="Piece journey" data-occlude="bottom">
      <header className="ui-card-head">
        <button type="button" className="ui-card-title ui-card-toggle" onClick={onToggle}>
          <Route size={15} className="ui-accent" />
          Piece journey
        </button>
        <span className="ui-journey-meta">
          {piece && (
            <span className="ui-muted">
              {following ? 'Following' : 'Next due'} · {piece.mark} · {piece.orderId}
            </span>
          )}
          <button type="button" className="ui-card-toggle ui-icon-btn" onClick={onToggle} aria-label={collapsed ? 'Show journey' : 'Hide journey'}>
            {collapsed ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
        </span>
      </header>
      {!collapsed && piece && (
        <div className="ui-journey-body">
          <ol className="ui-timeline">
            {JOURNEY.map((stage, i) => {
              const cur = stageIndex(piece.stage);
              const rec = [...piece.history].reverse().find((h) => h.stage === stage);
              const state = i < cur ? 'done' : i === cur ? 'current' : 'todo';
              let time = '';
              if (state === 'done' && rec?.finishedAt !== undefined) time = stamp(rec.finishedAt, snap.day);
              else if (state === 'done' && stage === 'delivered' && rec) time = stamp(rec.enteredAt, snap.day);
              else if (state === 'current' && stage === 'delivered' && rec) time = stamp(rec.enteredAt, snap.day);
              else if (state === 'current' && piece.stage === 'shipping') {
                // On its way: loading at the bay, then on the road.
                time = truck?.status === 'loading' || !truck ? `loading ${Math.round((truck?.progress ?? 0) * 100)}%` : 'on the road';
              } else if (state === 'current') {
                if (stage === 'stacked') {
                  // "5 h in yard"; long stays just "2 d 1 h" so it fits the column.
                  const d = rec ? shortDuration(snap.t - rec.enteredAt) : '';
                  time = d && d.length <= 5 ? `${d} in yard` : d;
                }
                else if (piece.status === 'waiting') time = rec ? `${shortDuration(snap.t - rec.enteredAt).replace(/ /g, '\u00a0')} wait` : 'waiting';
                else time = `${Math.round(piece.progress * 100)}%`;
              }
              return (
                <li key={stage} className={clsx('ui-timeline-step', `is-${state}`, state === 'current' && piece.status === 'waiting' && 'is-waiting')}>
                    <span className="ui-timeline-dot">
                      {state === 'done' ? <Check size={13} strokeWidth={3} /> : stageIcon(stage, 13)}
                    </span>
                    <span className="ui-timeline-label" title={stageLabel[stage]}>
                      {journeyLabel[stage]}
                    </span>
                    <span className="ui-timeline-time">{time || ' '}</span>
                </li>
              );
            })}
          </ol>
          <button type="button" className="ui-journey-summary" onClick={() => select({ kind: 'piece', id: piece.id })}>
            <IconTile size="lg">{stageIcon('delivered', 20)}</IconTile>
            <span className="ui-journey-summary-text">
              <b>#{piece.mark}</b>
              <small>To: {projectName(factory, piece.projectId)}</small>
              <span className="ui-journey-pills">
                <Pill spec={pill} />
                {(piece.late || overdue) && <Pill spec={{ label: 'Late', color: statusColor.bad }} />}
                {piece.stage !== 'delivered' && !overdue && <small>{shortDuration(piece.dueAt - snap.t)} left</small>}
              </span>
              <small>Due {formatDayClock(piece.dueAt)}</small>
            </span>
            <ChevronRight size={16} className="ui-muted" />
          </button>
        </div>
      )}
      {!collapsed && !piece && <div className="ui-muted ui-pad">No pieces in production yet.</div>}
    </section>
  );
}
