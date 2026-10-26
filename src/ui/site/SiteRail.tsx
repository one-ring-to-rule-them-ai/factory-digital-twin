/**
 * Left rail for a building site, in the plant rail's style: one process line from the plant to
 * the building (from the plant -> deliveries -> laydown -> lifting -> installed), what the crane is
 * waiting for (and a jump to the plant when it waits for the factory), then progress by bay and
 * by piece type, and the site crane.
 */
import { useEffect, useRef, useState } from 'react';
import clsx from 'clsx';
import { AlertTriangle, ArrowDownToLine, Building2, Factory, Layers, Table2, Truck } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import type { SiteState } from '@/types/factory';
import { useTwinStore } from '@/store/useTwinStore';
import { dayOf } from '@/lib/time';
import { statusColor } from '@/lib/theme';
import { sitePieceLabel } from '@/data/sites';
import { Gap } from '../ProcessRail';
import { SearchBox } from '../SearchBox';
import { Bar, CraneIcon, Tag } from '../primitives';
import type { PillSpec } from '../lookup';

const pct = (x: number) => `${Math.round(x * 100)}%`;

function useSite(siteId: string) {
  return useTwinStore((s) => s.snapshot.sites?.[siteId]);
}

export function SiteRail({ siteId }: { siteId: string }) {
  const def = useTwinStore((s) => s.factory.sites?.find((x) => x.id === siteId));
  const site = useSite(siteId);
  if (!def || !site) return null;
  return (
    <aside className="ui-rail" data-occlude="left" aria-label={`${def.name} site`}>
      <SearchBox />
      <div className="ui-rail-head">
        <span>Site · {def.name}</span>
        <span className="ui-rail-aside">
          {site.counts.installed}/{def.pieces.length} installed
        </span>
      </div>
      <AllPiecesButton siteId={siteId} total={def.pieces.length} />
      <SiteLine siteId={siteId} />
      <Waiting site={site} />
      <SiteLower siteId={siteId} />
    </aside>
  );
}

/** Opens the full table of the site's pieces (what, when made, delivered and installed). */
function AllPiecesButton({ siteId, total }: { siteId: string; total: number }) {
  const open = useTwinStore((s) => s.pieceTable === siteId);
  const setPieceTable = useTwinStore((s) => s.setPieceTable);
  return (
    <button
      type="button"
      className={clsx('ui-btn ui-rail-table-btn', open && 'is-active')}
      onClick={() => setPieceTable(open ? null : siteId)}
      aria-pressed={open}
    >
      <Table2 size={14} />
      All {total} pieces: what, when made, delivered, installed
    </button>
  );
}

function SiteStep({
  no,
  icon,
  name,
  meta,
  pill,
  load,
  loadLabel,
  state,
  onClick,
  selected,
  title,
}: {
  no: number;
  icon: React.ReactNode;
  name: string;
  meta: React.ReactNode;
  pill: PillSpec;
  load: number;
  loadLabel: string;
  state?: 'wait' | 'off' | 'done';
  onClick?: () => void;
  selected?: boolean;
  title?: string;
}) {
  return (
    <li className={clsx('ui-step', state && `is-${state}`, selected && 'is-selected')}>
      <button type="button" className="ui-step-btn" onClick={onClick} title={title} aria-label={`${no}. ${name}`}>
        <span className="ui-site-node">{icon}</span>
        <span className="ui-step-main">
          <span className="ui-step-name">{name}</span>
          <span className="ui-step-meta">
            <i style={{ background: pill.color }} />
            <span style={{ color: pill.label === 'Working' ? undefined : pill.color }}>{pill.label}</span>
            <span className="ui-muted">· {meta}</span>
          </span>
        </span>
        <span className="ui-step-load">
          <b>{loadLabel}</b>
          <Bar value={load} />
        </span>
      </button>
    </li>
  );
}

function SiteLine({ siteId }: { siteId: string }) {
  const site = useSite(siteId)!;
  const def = useTwinStore((s) => s.factory.sites!.find((x) => x.id === siteId)!);
  const day = useTwinStore((s) => s.snapshot.day);
  const selected = useTwinStore((s) => s.selection?.kind === 'siteCrane' && s.selection.id === siteId);
  const { select, setPlace } = useTwinStore.getState();
  const c = site.counts;
  const atPlant = c.ordered + c.inFactory;
  const deliveredToday = site.deliveredAt.filter((t) => t !== null && dayOf(t) === day).length;
  const ready = site.laydown.filter((i) => def.pieces[i]!.restsOn.every((s) => site.stage[s] === 'installed')).length;
  const lift = site.lift;
  const liftMark = lift ? def.pieces[lift.index]!.mark : '';
  const crane = site.crane.status;
  const cranePill: PillSpec =
    crane === 'lifting'
      ? { label: 'Lifting', color: statusColor.busy }
      : crane === 'waiting'
        ? { label: 'Waiting', color: site.waiting?.factory ? statusColor.bad : statusColor.warn }
        : crane === 'offShift'
          ? { label: 'Off shift', color: statusColor.off }
          : { label: 'Idle', color: statusColor.ok };
  const truck = site.deliveries[0];
  // The laydown's capacity is for plant pieces; steel items go on racks beside it.
  const plantOnLaydown = site.laydown.filter((i) => def.pieces[i]!.source === 'factory').length;
  const laydownAlert = plantOnLaydown >= def.laydownCap ? 'critical' : plantOnLaydown > def.laydownCap * 0.75 ? 'warn' : 'ok';
  const done = site.complete >= 1;
  const crSel = { kind: 'siteCrane', id: siteId } as const;
  return (
    <ol className="ui-line">
      <li className="ui-term">
        <button type="button" onClick={() => setPlace('factory')} title="Pieces this site has called off that are still at the plant (ordered, in production, in the yard). Click to see the plant.">
          <span className="ui-term-ico">
            <Factory size={13} />
          </span>
          <span className="ui-term-text">
            From the plant: <b>{atPlant}</b> called off
            {c.planned > 0 && <small> · {c.planned} still to call off</small>}
          </span>
        </button>
      </li>
      <Gap queue={c.onTruck} alert="ok" />
      <SiteStep
        no={1}
        icon={<Truck size={12} />}
        name="Deliveries"
        meta={truck ? `${truck.name} unloading` : c.onTruck ? `${c.onTruck} on the road` : `${deliveredToday} today`}
        pill={truck ? { label: 'Unloading', color: statusColor.info } : { label: c.onTruck ? 'On the road' : 'None now', color: c.onTruck ? statusColor.info : statusColor.off }}
        load={truck ? truck.progress : 0}
        loadLabel={`${deliveredToday}`}
        state={truck ? undefined : 'off'}
        title="Trucks from the plant and the steel supplier unloading at the gate. The number is pieces delivered today."
      />
      <Gap queue={c.laydown} alert={laydownAlert} />
      <SiteStep
        no={2}
        icon={<Layers size={12} />}
        name="Laydown"
        meta={`${ready} ready to lift`}
        pill={c.laydown ? { label: `${c.laydown} waiting`, color: statusColor.warn } : { label: 'Empty', color: statusColor.off }}
        load={Math.min(1, plantOnLaydown / def.laydownCap)}
        loadLabel={`${plantOnLaydown}/${def.laydownCap}`}
        state={c.laydown ? undefined : 'off'}
        onClick={() => select(crSel)}
        title="Delivered pieces waiting to be lifted (ready = what they rest on is already in). The number is plant pieces against the laydown room; steel goes on racks beside it."
      />
      <Gap queue={0} alert="ok" />
      <SiteStep
        no={3}
        icon={<CraneIcon size={12} />}
        name="Lifting"
        meta={lift ? `${liftMark} · ${lift.phase}` : site.casting ? `casting ${def.pieces[site.casting.index]!.mark}` : `${site.crane.liftsToday} lifts today`}
        pill={cranePill}
        load={site.crane.utilization}
        loadLabel={pct(site.crane.utilization)}
        state={crane === 'waiting' && site.waiting?.factory ? 'wait' : crane === 'offShift' ? 'off' : undefined}
        onClick={() => select(selected ? null : crSel)}
        selected={selected}
        title="The tower crane: hook on, hoist, slew, lower, fix. Busy share of site hours."
      />
      <Gap queue={0} alert="ok" />
      <SiteStep
        no={4}
        icon={done ? <Building2 size={12} /> : <ArrowDownToLine size={12} />}
        name="Installed"
        meta={`${site.installedToday} today`}
        pill={done ? { label: 'Building done', color: statusColor.ok } : { label: pct(site.complete), color: statusColor.ok }}
        load={site.complete}
        loadLabel={`${c.installed}`}
        state={done ? 'done' : undefined}
        title="Pieces in place (and walls / slabs cast on site)."
      />
    </ol>
  );
}

function Waiting({ site }: { site: SiteState }) {
  const setPlace = useTwinStore((s) => s.setPlace);
  const w = site.waiting;
  if (!w) {
    if (!site.onShift) return <div className="ui-site-ok">Off shift. The crew is back at 07:00.</div>;
    if (site.complete >= 1) return <div className="ui-site-ok">Every piece is in.</div>;
    return (
      <div className="ui-site-ok">
        The crane has work.
        {site.waitingOnFactory > 0 && ` ${site.waitingOnFactory} of the next pieces are still at the plant.`}
      </div>
    );
  }
  const fromPlant = w.factory > 0;
  return (
    <div className={clsx('ui-site-wait', !fromPlant && 'is-supplier')} role="status">
      <AlertTriangle size={15} />
      <b>{w.text}</b>
      {fromPlant ? (
        <button type="button" onClick={() => setPlace('factory')}>
          See the plant →
        </button>
      ) : (
        <small>The steel supplier delivers at 10:00 and 14:00.</small>
      )}
    </div>
  );
}

function SiteLower({ siteId }: { siteId: string }) {
  const v = useTwinStore(
    useShallow((s) => {
      const site = s.snapshot.sites?.[siteId];
      return {
        zones: site?.zones ?? [],
        kinds: site?.byKind ?? [],
        crane: site?.crane,
        lift: site?.lift?.index,
        waiting: site?.waiting,
      };
    }),
  );
  const def = useTwinStore((s) => s.factory.sites!.find((x) => x.id === siteId)!);
  const selection = useTwinStore((s) => s.selection);
  const { select, setHover } = useTwinStore.getState();
  const body = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(false);
  useEffect(() => {
    const el = body.current;
    if (!el) return;
    const check = () => setMore(el.scrollTop + el.clientHeight < el.scrollHeight - 4);
    check();
    el.addEventListener('scroll', check, { passive: true });
    window.addEventListener('resize', check);
    return () => {
      el.removeEventListener('scroll', check);
      window.removeEventListener('resize', check);
    };
  }, []);
  const src = new Map(def.pieces.map((p) => [p.kind, p.source]));
  const crSel = { kind: 'siteCrane', id: siteId } as const;
  const on = selection?.kind === 'siteCrane' && selection.id === siteId;
  const c = v.crane;
  return (
    <div className={clsx('ui-equip')} style={{ marginTop: 2 }}>
      <div className={clsx('ui-site-scroll', more && 'has-more')} ref={body} style={{ margin: '0 -12px' }}>
        <div className="ui-site-sec">
          <div className="ui-sec-head">
            <span>By bay</span>
            <span className="ui-sec-aside">grid axes</span>
          </div>
          {v.zones.map((z) => (
            <div key={z.name} className={clsx('ui-prog', z.installed === z.total && 'is-done')}>
              <span>Bay {z.name}</span>
              <b>
                {z.installed}
                <small>/{z.total}</small>
              </b>
              <Bar value={z.total ? z.installed / z.total : 0} color={z.installed === z.total ? statusColor.ok : undefined} />
            </div>
          ))}
        </div>
        <div className="ui-site-sec">
          <div className="ui-sec-head">
            <span>By type</span>
            <span className="ui-sec-aside">installed / all</span>
          </div>
          <div className="ui-kinds">
            {v.kinds.map((k) => {
              const s = src.get(k.kind);
              return (
                <div key={k.kind} className={clsx('ui-prog', k.installed === k.total && 'is-done')} title={s === 'supplier' ? 'Bought in from the steel supplier' : s === 'site' ? 'Cast in place on site' : 'Made at the plant'}>
                  <span>
                    {sitePieceLabel[k.kind]}
                    {s === 'site' && <i className="ui-prog-src">in situ</i>}
                  </span>
                  <b>
                    {k.installed}
                    <small>/{k.total}</small>
                  </b>
                  <Bar value={k.total ? k.installed / k.total : 0} color={k.installed === k.total ? statusColor.ok : undefined} />
                </div>
              );
            })}
          </div>
        </div>
        {c && (
          <div className="ui-site-sec">
            <div className="ui-sec-head">
              <span>Site crane</span>
              <span className="ui-sec-aside">{def.shift.startHour}:00–{def.shift.endHour}:00</span>
            </div>
            <div className="ui-site-crane">
              <button
                type="button"
                className={clsx('ui-row', on && 'is-selected')}
                onClick={() => select(on ? null : crSel)}
                onMouseEnter={() => setHover(crSel)}
                onMouseLeave={() => setHover(null)}
              >
                <span className="ui-row-name">
                  <b>{def.crane.name}</b>
                  <small>
                    {v.lift !== undefined ? `Lifting ${def.pieces[v.lift]!.mark}` : `${c.liftsToday} lifts today`} · crew of {def.crewWorkers}
                  </small>
                </span>
                <Tag
                  spec={
                    c.status === 'lifting'
                      ? { label: 'Lifting', color: statusColor.busy }
                      : c.status === 'waiting'
                        ? { label: 'Waiting', color: v.waiting?.factory ? statusColor.bad : statusColor.warn }
                        : c.status === 'offShift'
                          ? { label: 'Off shift', color: statusColor.off }
                          : { label: 'Idle', color: statusColor.ok }
                  }
                />
                <span className="ui-row-bar">
                  <small>{pct(c.utilization)}</small>
                  <Bar value={c.utilization} />
                </span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
