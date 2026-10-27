/**
 * Cards for a building site: one piece (what it is, its journey from the plant to its place, what
 * it rests on) and the site crane (what it is doing or waiting for, today's lifts, the site log).
 */
import clsx from 'clsx';
import { Check, Factory, Layers, Truck, ArrowDownToLine, Box as BoxIcon, Hammer } from 'lucide-react';
import { useTwinStore } from '@/store/useTwinStore';
import { formatDuration } from '@/lib/time';
import { statusColor } from '@/lib/theme';
import { SITE_MOLD_WORDS, sitePieceLabel } from '@/data/sites';
import { projectData } from '@/data/projectData';
import { DetailsHeader, Missing, Section } from '../DetailsPanel';
import { moldCode, moldKindName } from '../lookup';
import { stamp } from '../journey';
import { Bar, CraneIcon, KV, Link, Tag } from '../primitives';
import { dayClock, parseSitePiece, siteDef, sitePiecePill, weightWords } from './siteLookup';
import { MadeBy } from '@/people/MadeBy';

interface Stop {
  key: string;
  label: string;
  icon: React.ReactNode;
  time?: string;
  state: 'done' | 'current' | 'todo';
  waiting?: boolean;
}

export function SitePieceDetails({ id }: { id: string }) {
  const { siteId, index } = parseSitePiece(id);
  const factory = useTwinStore((s) => s.factory);
  const site = useTwinStore((s) => s.snapshot.sites?.[siteId]);
  const day = useTwinStore((s) => s.snapshot.day);
  const factoryPiece = useTwinStore((s) => {
    const fid = s.snapshot.sites?.[siteId]?.factoryId[index];
    return fid ? s.snapshot.pieces.find((p) => p.id === fid) : undefined;
  });
  const def = siteDef(factory, siteId);
  const p = def?.pieces[index];
  if (!def || !p || !site) return <Missing what="This piece" />;
  const stage = site.stage[index]!;
  const data = projectData[siteId];
  const exp = data?.pieces[index];
  const before = site.before[index];
  const inSitu = p.source === 'site';
  const lift = site.lift?.index === index ? site.lift : undefined;
  const casting = site.casting?.index === index ? site.casting : undefined;
  const at = (t: number | null | undefined) => (t === null || t === undefined ? undefined : stamp(t, day));

  const order = ['planned', 'ordered', 'inFactory', 'onTruck', 'laydown', 'lifting', 'installed'];
  const k = order.indexOf(stage);
  const st = (from: number, to: number): Stop['state'] => (k > to ? 'done' : k >= from ? 'current' : 'todo');
  const stops: Stop[] = inSitu
    ? [
        { key: 'cast', label: 'Cast in place by the in-situ crew', icon: <Hammer size={11} />, state: stage === 'installed' ? 'done' : stage === 'lifting' ? 'current' : 'todo', time: casting ? `${Math.round(casting.progress * 100)}%` : undefined },
        { key: 'in', label: 'Done', icon: <Check size={11} />, state: stage === 'installed' ? 'done' : 'todo', time: at(site.installedAt[index]) },
      ]
    : [
        {
          key: 'made',
          label: p.source === 'supplier' ? 'Ordered from the steel supplier' : 'Made at the plant',
          icon: <Factory size={11} />,
          state: before ? 'done' : st(1, 2),
          time: before ? 'before the twin' : p.source === 'factory' ? at(site.stackedAt[index]) : undefined,
        },
        { key: 'road', label: 'On the road', icon: <Truck size={11} />, state: before ? 'done' : st(3, 3) },
        {
          key: 'laydown',
          label: 'Delivered, on the laydown',
          icon: <Layers size={11} />,
          state: before ? (stage === 'laydown' ? 'current' : 'done') : st(4, 4),
          waiting: stage === 'laydown',
          time: before ? undefined : at(site.deliveredAt[index]),
        },
        { key: 'lift', label: 'On the crane hook', icon: <CraneIcon size={11} />, state: st(5, 5), time: lift ? lift.phase : undefined },
        { key: 'in', label: 'Installed', icon: <ArrowDownToLine size={11} />, state: stage === 'installed' ? 'done' : 'todo', time: before && stage === 'installed' ? 'before the twin' : at(site.installedAt[index]) },
      ];

  const rests = p.restsOn;
  const carries = def.pieces.reduce((n, q) => n + (q.restsOn.includes(index) ? 1 : 0), 0);
  const waitingOn = rests.filter((r) => site.stage[r] !== 'installed');
  const mold = site.mold[index];
  return (
    <>
      <DetailsHeader
        icon={<BoxIcon size={20} />}
        eyebrow={`Site piece · ${sitePieceLabel[p.kind]}`}
        title={p.mark}
        sub={`${def.name} · bay ${def.zones[p.zone]?.name ?? '—'} · ${p.id}`}
      />
      <div className="ui-status-row">
        <Tag spec={sitePiecePill(stage, inSitu)} />
        {stage !== 'installed' && waitingOn.length > 0 && <Tag spec={{ label: `Needs ${waitingOn.length} below first`, color: statusColor.warn }} />}
        {before && <Tag spec={{ label: 'Before the twin', color: statusColor.off }} />}
      </div>
      {(lift || casting) && (
        <div className="ui-progress-line">
          <Bar value={lift ? lift.progress : casting!.progress} />
          <span>{Math.round((lift ? lift.progress : casting!.progress) * 100)}%</span>
        </div>
      )}
      <Section title="Journey">
        <ol className="ui-journey">
          {stops.map((s) => (
            <li key={s.key} className={clsx(`is-${s.state}`, s.waiting && 'is-waiting')}>
              <span className="ui-journey-dot">{s.state === 'done' ? <Check size={11} strokeWidth={3} /> : s.icon}</span>
              <span className="ui-journey-name">{s.label}</span>
              <span className="ui-journey-time">{s.time}</span>
            </li>
          ))}
        </ol>
      </Section>
      {p.source === 'factory' && (
        <Section title="Made at the plant">
          {before ? (
            <KV k="Record">Made and delivered before the twin started</KV>
          ) : (
            <>
              <KV k="Cast in">{SITE_MOLD_WORDS[p.kind] ?? moldKindName(factory.pieceTypes[p.type!].moldKind)}</KV>
              <KV k="Mold">{mold ? <Link to={{ kind: 'mold', id: mold }}>{moldCode(mold)}</Link> : stage === 'planned' ? 'Not called off yet' : 'Not cast yet'}</KV>
              <KV k="Cast">{site.castAt[index] !== null ? dayClock(site.castAt[index]!) : '—'}</KV>
              <KV k="Stacked">{site.stackedAt[index] !== null ? dayClock(site.stackedAt[index]!) : '—'}</KV>
              {factoryPiece && (
                <KV k="At the plant now">
                  <Link to={{ kind: 'piece', id: factoryPiece.id }}>Follow it in the plant</Link>
                </KV>
              )}
            </>
          )}
        </Section>
      )}
      <Section title="On site">
        <KV k="Delivered">{site.deliveredAt[index] !== null ? dayClock(site.deliveredAt[index]!) : before && stage !== 'planned' ? 'Before the twin' : '—'}</KV>
        <KV k="Installed">
          {site.installedAt[index] !== null ? dayClock(site.installedAt[index]!) : stage === 'installed' ? 'Before the twin' : '—'}
          {site.installedAt[index] !== null && site.deliveredAt[index] !== null && (
            <span className="ui-muted"> · {formatDuration(site.installedAt[index]! - site.deliveredAt[index]!)} on the laydown</span>
          )}
        </KV>
        <KV k="Rests on">
          {rests.length === 0 ? (
            'The ground'
          ) : (
            <span className="ui-rests">
              {rests.slice(0, 6).map((r) => (
                <Link key={r} to={{ kind: 'sitePiece', id: `${siteId}:${r}` }}>
                  {def.pieces[r]!.mark}
                  {site.stage[r] === 'installed' ? '' : ' ·'}
                </Link>
              ))}
              {rests.length > 6 && <span className="ui-muted">+{rests.length - 6}</span>}
            </span>
          )}
        </KV>
        <KV k="Carries">{carries ? `${carries} piece${carries === 1 ? '' : 's'}` : 'Nothing'}</KV>
      </Section>
      <MadeBy
        history={factoryPiece?.history}
        installed={stage === 'installed' && !before && site.installedAt[index] !== null ? { siteId, at: site.installedAt[index]! } : undefined}
      />
      <Section title="Element">
        <KV k="Type">
          {sitePieceLabel[p.kind]}
          {p.source === 'supplier' ? ' · bought-in steel' : inSitu ? ' · cast in place' : ' · precast'}
        </KV>
        {exp && (
          <KV k="Size">
            {exp.box[0].toFixed(2)} × {exp.box[1].toFixed(2)} × {exp.box[2].toFixed(2)} m
          </KV>
        )}
        <KV k="Weight">{weightWords(p.weightT)}</KV>
        {p.concreteM3 > 0 && <KV k="Concrete">{p.concreteM3.toFixed(2)} m³</KV>}
      </Section>
      <div className="ui-site-src">
        From the {def.source.system} design {def.source.id} (rev {def.source.revision}), read-only. Weights are estimates.
      </div>
    </>
  );
}

export function SiteCraneDetails({ id }: { id: string }) {
  const factory = useTwinStore((s) => s.factory);
  const site = useTwinStore((s) => s.snapshot.sites?.[id]);
  const day = useTwinStore((s) => s.snapshot.day);
  const select = useTwinStore((s) => s.select);
  const setPlace = useTwinStore((s) => s.setPlace);
  const def = siteDef(factory, id);
  if (!def || !site) return <Missing what="This crane" />;
  const c = site.crane;
  const lift = site.lift;
  const pill =
    c.status === 'lifting'
      ? { label: 'Lifting', color: statusColor.busy }
      : c.status === 'waiting'
        ? { label: 'Waiting', color: site.waiting?.factory ? statusColor.bad : statusColor.warn }
        : c.status === 'offShift'
          ? { label: 'Off shift', color: statusColor.off }
          : { label: 'Idle', color: statusColor.ok };
  const minutes = def.crane.liftMinutes;
  return (
    <>
      <DetailsHeader icon={<CraneIcon size={20} />} eyebrow={`Site crane · ${def.name}`} title={def.crane.name} sub={`Crew of ${def.crewWorkers} · site hours ${def.shift.startHour}:00–${def.shift.endHour}:00`} />
      <div className="ui-status-row">
        <Tag spec={pill} />
        <span className="ui-status-note">
          {lift ? `${def.pieces[lift.index]!.mark} · ${lift.phase}` : site.waiting ? site.waiting.text : c.status === 'offShift' ? 'Outside site hours' : 'Ready'}
        </span>
      </div>
      {lift && (
        <div className="ui-progress-line">
          <Bar value={lift.progress} />
          <span>{Math.round(lift.progress * 100)}%</span>
        </div>
      )}
      {site.waiting && site.waiting.factory > 0 && (
        <div className="ui-site-wait" style={{ margin: '0 0 10px' }}>
          <b style={{ gridColumn: '1 / 3' }}>{site.waiting.text}</b>
          <button type="button" onClick={() => setPlace('factory')}>
            See the plant →
          </button>
        </div>
      )}
      <Section title="Today">
        <KV k="Lifts">{c.liftsToday}</KV>
        <KV k="Installed">{site.installedToday} pieces</KV>
        <KV k="Idle, waiting for the plant">{site.waitedTodayMin > 0 ? formatDuration(site.waitedTodayMin) : 'Not today'}</KV>
        <KV k="Busy">{Math.round(c.utilization * 100)}% of site hours</KV>
      </Section>
      {lift && (
        <Section title="On the hook">
          <KV k="Piece">
            <Link to={{ kind: 'sitePiece', id: `${id}:${lift.index}` }}>
              {def.pieces[lift.index]!.mark} · {sitePieceLabel[def.pieces[lift.index]!.kind]}
            </Link>
          </KV>
          <KV k="Weight">{weightWords(def.pieces[lift.index]!.weightT)}</KV>
        </Section>
      )}
      <Section title="Lift times (sample)">
        <KV k="Column">{minutes.column ?? minutes.default} min</KV>
        <KV k="Roof beam">{minutes.roofBeam ?? minutes.default} min</KV>
        <KV k="Purlin">{minutes.purlin ?? minutes.default} min</KV>
        <KV k="Steel girt">{minutes.girt ?? minutes.default} min</KV>
      </Section>
      <Section title="Site log">
        <ol className="ui-site-log">
          {site.events.slice(0, 8).map((e) => (
            <li key={e.id}>
              <button type="button" disabled={!e.ref} onClick={() => e.ref && select(e.ref)}>
                <time>{stamp(e.t, day)}</time>
                <i style={{ background: e.level === 'warn' ? statusColor.warn : e.level === 'alert' ? statusColor.bad : 'var(--muted)' }} />
                <span>{e.text}</span>
              </button>
            </li>
          ))}
          {site.events.length === 0 && <li className="ui-muted">Nothing yet.</li>}
        </ol>
      </Section>
    </>
  );
}
