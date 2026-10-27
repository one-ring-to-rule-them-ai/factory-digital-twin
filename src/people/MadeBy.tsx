/**
 * "Made by": the people who worked on a piece, step by step (the crew on shift when the step
 * started), and for a site piece who put it up. Sample people; see src/people/roster.ts.
 */
import type { StageRecord } from '@/types/factory';
import { useTwinStore } from '@/store/useTwinStore';
import { formatDayClock } from '@/lib/time';
import { Section } from '@/ui/DetailsPanel';
import { KV, Link } from '@/ui/primitives';
import { stationName } from '@/ui/lookup';
import { whoDid } from './roster';
import { useRoster } from './useRoster';

export function MadeBy({ history, installed }: { history?: readonly StageRecord[]; installed?: { siteId: string; at: number } }) {
  const factory = useTwinStore((s) => s.factory);
  const roster = useRoster();
  const steps = (history ?? []).filter((h) => h.crewId && h.startedAt !== undefined);
  const site = installed ? roster.filter((p) => p.place === installed.siteId && (p.roleId === 'craneOp' || (p.roleId === 'erectors' && p.n < 3))) : [];
  if (!steps.length && !site.length) return null;
  return (
    <Section title="Made by">
      {steps.map((h) => {
        const people = whoDid(factory, roster, h.crewId!, h.startedAt!);
        return (
          <KV key={`${h.stage}-${h.startedAt}`} k={stationName(factory, h.stationId ?? '')}>
            {people.length ? (
              <span className="ui-person-pieces" title={formatDayClock(h.startedAt!)}>
                {people.map((p) => (
                  <Link key={p.id} to={{ kind: 'person', id: p.id }}>
                    {p.name}
                  </Link>
                ))}
              </span>
            ) : (
              <span className="ui-muted">Relief crew</span>
            )}
          </KV>
        );
      })}
      {site.length > 0 && (
        <KV k="Installed by">
          <span className="ui-person-pieces" title={formatDayClock(installed!.at)}>
            {site.map((p) => (
              <Link key={p.id} to={{ kind: 'person', id: p.id }}>
                {p.name}
              </Link>
            ))}
          </span>
        </KV>
      )}
    </Section>
  );
}
