/**
 * Bottom status bar under the 3D view. Left: the plant log (latest event, the last few on click).
 * Right: the piece being followed (selected, or on the selected truck / mold / crane), else the
 * next one due, as a strip of nine stops; click it for the piece's details.
 */
import { useEffect, useRef, useState } from 'react';
import clsx from 'clsx';
import { ChevronUp, ListTree } from 'lucide-react';
import { useTwinStore } from '@/store/useTwinStore';
import { statusColor } from '@/lib/theme';
import { followedPiece, journeyStops, stamp } from './journey';
import { journeyLabel, shortDuration, stageLabel } from './lookup';

const levelColor = { info: 'var(--muted)', warn: statusColor.warn, alert: statusColor.bad } as const;

export function StatusBar() {
  return (
    <footer className="ui-status" data-occlude="bottom">
      <EventLog />
      <span className="ui-spacer" />
      <FollowedPiece />
    </footer>
  );
}

function EventLog() {
  const events = useTwinStore((s) => s.snapshot.events);
  const today = useTwinStore((s) => s.snapshot.day);
  const select = useTwinStore((s) => s.select);
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const latest = events[0];

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => !root.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div className="ui-log" ref={root}>
      <button type="button" className={clsx('ui-log-btn', open && 'is-on')} onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <ListTree size={13} />
        Log
        <ChevronUp size={12} className="ui-log-chev" />
      </button>
      {latest && (
        <button type="button" className="ui-log-latest" disabled={!latest.ref} onClick={() => latest.ref && select(latest.ref)}>
          <time>{stamp(latest.t, today)}</time>
          <i style={{ background: levelColor[latest.level] }} />
          <span>{latest.text}</span>
        </button>
      )}
      {open && (
        <div className="ui-menu ui-log-menu" role="dialog" aria-label="Plant log">
          <div className="ui-sec-head">
            <span>Plant log</span>
            <span className="ui-sec-aside">latest first</span>
          </div>
          <ul>
            {events.slice(0, 10).map((e) => (
              <li key={e.id}>
                <button type="button" disabled={!e.ref} onClick={() => e.ref && (select(e.ref), setOpen(false))}>
                  <time>{stamp(e.t, today)}</time>
                  <i style={{ background: levelColor[e.level] }} />
                  <span>{e.text}</span>
                </button>
              </li>
            ))}
            {events.length === 0 && <li className="ui-muted">Nothing has happened yet.</li>}
          </ul>
        </div>
      )}
    </div>
  );
}

function FollowedPiece() {
  const snap = useTwinStore((s) => s.snapshot);
  const sel = useTwinStore((s) => s.selection);
  const select = useTwinStore((s) => s.select);
  const { piece, following } = followedPiece(snap, sel);
  if (!piece) return <span className="ui-follow ui-muted">No pieces in production yet</span>;
  const stops = journeyStops(piece, snap);
  const current = stops.find((s) => s.state === 'current');
  const overdue = piece.stage !== 'delivered' && piece.dueAt < snap.t;
  const left = piece.dueAt - snap.t;
  return (
    <button
      type="button"
      className="ui-follow"
      onClick={() => select({ kind: 'piece', id: piece.id })}
      title={`${piece.mark} · ${stageLabel[piece.stage]}. Click for its details and journey.`}
    >
      <span className="ui-follow-k">{following ? 'Following' : 'Next due'}</span>
      <b>{piece.mark}</b>
      <span className="ui-follow-strip" aria-hidden>
        {stops.map((s) => (
          <i key={s.stage} className={clsx(`is-${s.state}`, s.waiting && 'is-waiting')} title={journeyLabel[s.stage]} />
        ))}
      </span>
      <span className="ui-follow-where">
        {current ? journeyLabel[current.stage] : journeyLabel[piece.stage]}
        {current?.time ? ` · ${current.time}` : ''}
      </span>
      {piece.stage !== 'delivered' && (
        <span className={clsx('ui-follow-due', (overdue || piece.late) && 'is-late')}>
          {overdue ? `${shortDuration(-left)} late` : `due in ${shortDuration(left)}`}
        </span>
      )}
    </button>
  );
}
