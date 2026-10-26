/** The journey of one piece through the plant, as stops with a state and a time. Pure; no React. */
import type { Piece, Selection, SimSnapshot } from '@/types/factory';
import { dayOf, formatClock } from '@/lib/time';
import { JOURNEY, nextDuePiece, shortDuration, stageIndex } from './lookup';

export interface JourneyStop {
  stage: Piece['stage'];
  state: 'done' | 'current' | 'todo';
  /** Current stop, but the piece is waiting there (queue, crane, yard). */
  waiting: boolean;
  /** Finish time for done stops, progress or wait for the current one. */
  time: string;
}

/** Picks the piece to follow: selected piece, first piece on a selected truck, piece in a selected mold or on a crane, else the next due. */
export function followedPiece(snap: SimSnapshot, sel: Selection | null): { piece?: Piece; following: boolean } {
  const byId = (id?: string) => (id ? snap.pieces.find((p) => p.id === id) : undefined);
  let piece: Piece | undefined;
  if (sel?.kind === 'piece') piece = byId(sel.id);
  else if (sel?.kind === 'truck') piece = byId(snap.trucks[sel.id]?.pieceIds[0]);
  else if (sel?.kind === 'mold') piece = byId(snap.molds[sel.id]?.pieceId);
  else if (sel?.kind === 'crane') piece = byId(snap.cranes[sel.id]?.carryingPieceId);
  if (piece) return { piece, following: true };
  return { piece: nextDuePiece(snap), following: false };
}

/** "09:42" today, "D2 09:42" another day. */
export function stamp(t: number, today: number): string {
  const d = dayOf(t);
  return d === today ? formatClock(t) : `D${d} ${formatClock(t)}`;
}

export function journeyStops(piece: Piece, snap: SimSnapshot): JourneyStop[] {
  const cur = stageIndex(piece.stage);
  const truck = piece.truckId ? snap.trucks[piece.truckId] : undefined;
  return JOURNEY.map((stage, i) => {
    const rec = [...piece.history].reverse().find((h) => h.stage === stage);
    const state = i < cur ? 'done' : i === cur ? 'current' : 'todo';
    let time = '';
    if (state === 'done' && rec?.finishedAt !== undefined) time = stamp(rec.finishedAt, snap.day);
    else if (stage === 'delivered' && rec && state !== 'todo') time = stamp(rec.enteredAt, snap.day);
    else if (state === 'current' && piece.stage === 'shipping') {
      // On its way: loading at the bay, then on the road.
      time = truck?.status === 'loading' || !truck ? `loading ${Math.round((truck?.progress ?? 0) * 100)}%` : 'on the road';
    } else if (state === 'current') {
      if (stage === 'stacked') time = rec ? `${shortDuration(snap.t - rec.enteredAt)} in yard` : 'in yard';
      else if (piece.status === 'waiting') time = rec ? `waiting ${shortDuration(snap.t - rec.enteredAt)}` : 'waiting';
      else time = `${Math.round(piece.progress * 100)}%`;
    }
    return { stage, state, waiting: state === 'current' && (piece.status === 'waiting' || stage === 'stacked'), time };
  });
}
