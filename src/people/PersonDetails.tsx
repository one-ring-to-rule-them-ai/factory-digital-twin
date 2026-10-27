/**
 * One person's card: who they are, what they are doing now, today so far (hours, pay, pieces they
 * worked on) and the people they work with. Sample people; see src/people/roster.ts.
 */
import { UserRound } from 'lucide-react';
import { useTwinStore } from '@/store/useTwinStore';
import { statusColor } from '@/lib/theme';
import { DetailsHeader, Missing, Section } from '@/ui/DetailsPanel';
import { KV, Link, Tag } from '@/ui/primitives';
import { crewName, selectionTitle } from '@/ui/lookup';
import { DAY_JOB_HOURS, gel } from './labour';
import { hoursToday, personNow, piecesToday, shiftState, shiftWindow, shiftWords } from './roster';
import { personById, useRoster } from './useRoster';

const PILL = {
  working: { label: 'Working', color: statusColor.ok },
  idle: { label: 'Waiting', color: statusColor.warn },
  off: { label: 'Off shift', color: statusColor.off },
} as const;

export function PersonDetails({ id }: { id: string }) {
  const roster = useRoster();
  const factory = useTwinStore((s) => s.factory);
  const snap = useTwinStore((s) => s.snapshot);
  const p = personById(roster, id);
  if (!p) return <Missing what="This person" />;
  const site = p.place !== 'plant' ? factory.sites?.find((s) => s.id === p.place) : undefined;
  const now = personNow(factory, snap, p);
  const hours = hoursToday(factory, p, snap.t);
  const [a, b] = site ? [site.shift.startHour * 60, site.shift.endHour * 60] : shiftWindow(factory, p.shift);
  const shiftHours = p.shift === 'day' && !site ? DAY_JOB_HOURS : (b - a) / 60;
  const pieces = piecesToday(factory, snap, p);
  const mates = roster.filter(
    (q) => q.id !== p.id && q.place === p.place && q.shift === p.shift && (p.crewId ? q.crewId === p.crewId : p.place !== 'plant' || q.roleId === p.roleId),
  );
  const where = site ? `${site.name} site` : 'Plant';
  return (
    <>
      <DetailsHeader icon={<UserRound size={20} />} eyebrow={`${p.role} · ${where}`} title={p.name} sub={`${shiftWords(factory, p, site)} · ₾${p.rate}/h`} />
      <div className="ui-status-row">
        <Tag spec={PILL[now.state]} />
        {p.crewId && <Tag spec={{ label: crewName(factory, p.crewId), color: statusColor.info }} />}
      </div>
      <Section title="Right now">
        <p className="ui-person-now">{now.text}</p>
        {now.piece && (
          <KV k="Piece">
            <Link to={now.piece}>{selectionTitle(factory, snap, now.piece)}</Link>
          </KV>
        )}
        {now.at && (
          <KV k="At">
            <Link to={now.at}>{selectionTitle(factory, snap, now.at)}</Link>
          </KV>
        )}
      </Section>
      <Section title="Today">
        <KV k="Hours">
          {hours.toFixed(1)} h of {shiftHours} h
          {{ on: '', before: ' · starts later today', after: ' · shift over' }[shiftState(factory, p, snap.t)]}
        </KV>
        <KV k="Pay so far">
          {gel(hours * p.rate)} <span className="ui-muted">at ₾{p.rate}/h</span>
        </KV>
        {p.crewId && (
          <KV k="Pieces worked on">
            {pieces.length ? (
              <span className="ui-person-pieces">
                {pieces.slice(0, 14).map((pc) => (
                  <Link key={pc.id} to={{ kind: 'piece', id: pc.id }}>
                    {pc.mark}
                  </Link>
                ))}
                {pieces.length > 14 && <span className="ui-muted">+{pieces.length - 14} more</span>}
              </span>
            ) : (
              <span className="ui-muted">None yet today</span>
            )}
          </KV>
        )}
      </Section>
      {mates.length > 0 && (
        <Section title={p.crewId ? 'Crew' : site ? 'Site crew' : `Other ${p.role.toLowerCase()}s`}>
          <ul className="ui-person-mates">
            {mates.slice(0, 12).map((q) => (
              <li key={q.id}>
                <Link to={{ kind: 'person', id: q.id }}>{q.name}</Link>
                <span className="ui-muted">{q.role}</span>
              </li>
            ))}
          </ul>
        </Section>
      )}
      <p className="ui-person-note">
        Sample person and pay. In a real plant, people check in to each task with a badge or QR code; nobody is followed around.
      </p>
    </>
  );
}
