/** A piece's journey as a small vertical process line: the seven steps, the yard, delivery. */
import clsx from 'clsx';
import { Check } from 'lucide-react';
import type { Piece } from '@/types/factory';
import { useTwinStore } from '@/store/useTwinStore';
import { stageIcon } from '../icons';
import { journeyStops } from '../journey';
import { journeyLabel } from '../lookup';

export function PieceJourney({ piece }: { piece: Piece }) {
  const snap = useTwinStore((s) => s.snapshot);
  const stops = journeyStops(piece, snap);
  return (
    <ol className="ui-journey">
      {stops.map((s, i) => (
        <li key={s.stage} className={clsx(`is-${s.state}`, s.waiting && 'is-waiting')}>
          <span className="ui-journey-dot">{s.state === 'done' ? <Check size={11} strokeWidth={3} /> : stageIcon(s.stage, 11)}</span>
          <span className="ui-journey-name">
            {i < 7 && <small>{i + 1}</small>}
            {journeyLabel[s.stage]}
          </span>
          <span className="ui-journey-time">{s.time}</span>
        </li>
      ))}
    </ol>
  );
}
