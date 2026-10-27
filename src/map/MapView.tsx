/**
 * The map: a real street map with the plant and every place it delivers to, the truck routes
 * between them and the trucks on the road (from the live sim). It is the app's start screen.
 * Click the plant or a building site and the map flies down onto it, then hands over to its 3D view;
 * the "Map" tab in the top bar comes back here.
 *
 * Locations are sample coordinates in Georgia (src/data/geo.ts). "Move pins" makes the pins
 * draggable; moved pins are kept in this browser.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import clsx from 'clsx';
import maplibregl, { type GeoJSONSource, type LngLatLike } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { CalendarRange, Factory, Move, Plus, RotateCcw, Undo2 } from 'lucide-react';
import { useCompany } from '@/company/useCompany';
import { useCompanyUi } from '@/company/useCompanyUi';
import { dayOf } from '@/lib/time';
import { useShallow } from 'zustand/react/shallow';
import type { ProjectDef, TruckState } from '@/types/factory';
import { liveSnapshot, useTwinStore } from '@/store/useTwinStore';
import { PLANT_PIN, distanceKm, locationOf, useGeo, type LatLng } from '@/data/geo';
import { siteColor } from '@/plan/planLook';
import './map.css';

/** Light, quiet base map (OpenStreetMap data, no key needed). */
const STYLE_URL = 'https://tiles.openfreemap.org/styles/positron';
/** Zoom the map flies to before handing over to the 3D view. */
const ARRIVE_ZOOM = 16.2;
const FLY_MS = 1700;

/** MapLibre colour expression: each building's own colour (as on the plan screen), by `site` property. */
const BY_SITE = ['match', ['get', 'site'], 'maxima', siteColor('maxima'), 'movie-studio', siteColor('movie-studio'), '#9b958b'];

const ll = (p: LatLng): [number, number] => [p[1], p[0]];

/** A gentle arc from a to b (so routes to nearby places do not lie on top of each other). */
function arc(a: LatLng, b: LatLng, steps = 32): [number, number][] {
  const [ax, ay] = ll(a);
  const [bx, by] = ll(b);
  const mx = (ax + bx) / 2 - (by - ay) * 0.12;
  const my = (ay + by) / 2 + (bx - ax) * 0.12;
  const out: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    out.push([u * u * ax + 2 * u * t * mx + t * t * bx, u * u * ay + 2 * u * t * my + t * t * by]);
  }
  return out;
}

function along(line: [number, number][], t: number): [number, number] {
  const f = Math.max(0, Math.min(1, t)) * (line.length - 1);
  const i = Math.min(Math.floor(f), line.length - 2);
  const k = f - i;
  const a = line[i]!;
  const b = line[i + 1]!;
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
}

/** Where a truck is on the map now, or null while it is at the plant. */
function truckAt(tr: TruckState, routes: Map<string, [number, number][]>): [number, number] | null {
  const line = tr.projectId ? routes.get(tr.projectId) : undefined;
  if (!line) return null;
  if (tr.status === 'enRoute') return along(line, tr.progress);
  if (tr.status === 'returning') return along(line, 1 - tr.progress);
  if (tr.status === 'atSite') return line[line.length - 1]!;
  return null;
}

interface Pin {
  id: string;
  kind: 'plant' | 'site' | 'customer';
  name: string;
  /** The 3D place it opens ('factory' or a site id); customers have none. */
  place?: string;
}

export default function MapView() {
  const open = useTwinStore((s) => s.mapOpen);
  const factory = useTwinStore((s) => s.factory);
  const moved = useGeo((s) => s.moved);
  // Only the two real projects: no other customers. A site shows once its project has come in.
  const onlySites = true;
  const openKey = useTwinStore((s) => Object.values(s.snapshot.sites ?? {}).filter((x) => x.opened !== false).map((x) => x.id).join(','));
  const [editing, setEditing] = useState(false);
  const [ready, setReady] = useState(false);
  const [flying, setFlying] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);

  const pins = useMemo<Pin[]>(
    () => [
      { id: PLANT_PIN, kind: 'plant', name: factory.name, place: 'factory' },
      ...factory.projects.map((p: ProjectDef): Pin =>
        p.siteId ? { id: p.id, kind: 'site', name: p.name, place: p.siteId } : { id: p.id, kind: 'customer', name: p.name },
      ),
    ],
    [factory],
  );

  const routes = useMemo(() => {
    const plant = locationOf(PLANT_PIN, moved);
    return new Map(factory.projects.map((p) => [p.id, arc(plant, locationOf(p.id, moved))]));
  }, [factory, moved]);
  const routesRef = useRef(routes);
  routesRef.current = routes;

  // One map for the app's lifetime.
  useEffect(() => {
    const map = new maplibregl.Map({
      container: box.current!,
      style: STYLE_URL,
      bounds: boundsOf(pins.map((p) => locationOf(p.id))),
      fitBoundsOptions: { padding: framePadding() },
      attributionControl: { compact: true },
      maxPitch: 60,
    });
    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'bottom-right');
    map.on('load', () => {
      map.addSource('routes', { type: 'geojson', data: emptyFc() });
      map.addSource('trucks', { type: 'geojson', data: emptyFc() });
      map.addLayer({
        id: 'routes-customer',
        type: 'line',
        source: 'routes',
        filter: ['==', ['get', 'kind'], 'customer'],
        paint: { 'line-color': '#9b958b', 'line-width': 2, 'line-dasharray': [2, 2] },
      });
      map.addLayer({
        id: 'routes-site',
        type: 'line',
        source: 'routes',
        filter: ['==', ['get', 'kind'], 'site'],
        paint: { 'line-color': BY_SITE as never, 'line-width': 3.5, 'line-opacity': 0.85 },
      });
      map.addLayer({
        id: 'trucks',
        type: 'circle',
        source: 'trucks',
        paint: {
          'circle-radius': 6,
          // Loaded: the building's colour (other customers: dark); going back empty: light grey.
          'circle-color': ['case', ['get', 'loaded'], ['match', ['get', 'site'], 'maxima', siteColor('maxima'), 'movie-studio', siteColor('movie-studio'), '#47433d'], '#bfb8ac'] as never,
          'circle-stroke-color': '#ffffff',
          'circle-stroke-width': 2,
        },
      });
      setReady(true);
    });
    mapRef.current = map;
    // Dev handle for scripted screenshots (production: only with ?debug), like window.__twin.
    if (import.meta.env.DEV || new URLSearchParams(window.location.search).has('debug')) {
      (window as unknown as { __twinMap?: maplibregl.Map }).__twinMap = map;
    }
    return () => {
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Routes follow the pins.
  useEffect(() => {
    if (!ready) return;
    const kindOf = new Map(pins.map((p) => [p.id, p.kind]));
    const siteOf = new Map(pins.map((p) => [p.id, p.kind === 'site' ? p.place : undefined]));
    (mapRef.current!.getSource('routes') as GeoJSONSource).setData({
      type: 'FeatureCollection',
      features: [...routes].map(([id, line]) => ({
        type: 'Feature',
        properties: {
          id,
          kind: kindOf.get(id) === 'customer' || (kindOf.get(id) === 'site' && !openKey.split(',').includes(siteOf.get(id) ?? '')) ? 'hidden' : kindOf.get(id),
          site: siteOf.get(id) ?? '',
        },
        geometry: { type: 'LineString', coordinates: line },
      })),
    });
  }, [ready, routes, pins, openKey]);

  // Trucks on the road, about 10 times a second, only while the map is shown.
  useEffect(() => {
    if (!ready || !open) return;
    const src = mapRef.current!.getSource('trucks') as GeoJSONSource;
    const siteByProject = new Map(useTwinStore.getState().factory.projects.map((p) => [p.id, p.siteId ?? '']));
    const draw = () => {
      const snap = liveSnapshot();
      const features = Object.values(snap.trucks).flatMap((tr) => {
        const at = truckAt(tr, routesRef.current);
        if (!at) return [];
        return [
          {
            type: 'Feature' as const,
            properties: {
              id: tr.id,
              loaded: tr.status !== 'returning' && tr.pieceIds.length > 0,
              site: siteByProject.get(tr.projectId ?? '') ?? '',
            },
            geometry: { type: 'Point' as const, coordinates: at },
          },
        ];
      });
      src.setData({ type: 'FeatureCollection', features });
    };
    draw();
    const id = window.setInterval(draw, 100);
    return () => window.clearInterval(id);
  }, [ready, open]);

  // Coming back from a 3D view: zoom out to show everything again.
  const wasOpen = useRef(open);
  useEffect(() => {
    const map = mapRef.current;
    if (open && !wasOpen.current && map) {
      map.resize();
      map.fitBounds(boundsOf(pins.map((p) => locationOf(p.id))), { padding: framePadding(), pitch: 0, bearing: 0, duration: 1200 });
    }
    wasOpen.current = open;
  }, [open, pins]);

  const goTo = (pin: Pin) => {
    const map = mapRef.current;
    if (!map || !pin.place || flying || editing) return;
    setFlying(true);
    map.flyTo({
      center: ll(locationOf(pin.id)) as LngLatLike,
      zoom: ARRIVE_ZOOM,
      pitch: 50,
      bearing: -20,
      duration: FLY_MS,
      essential: true,
    });
    map.once('moveend', () => {
      setFlying(false);
      useTwinStore.getState().setPlace(pin.place!);
    });
  };

  const anyMoved = Object.keys(moved).length > 0;

  return (
    <div className={clsx('map-layer', !open && 'is-hidden', flying && 'is-flying')} aria-hidden={!open}>
      <div ref={box} className="map-canvas" />
      {ready &&
        pins
          .filter((p) => p.kind === 'plant' || (p.kind === 'site' && openKey.split(',').includes(p.place!)))
          .map((p) => <MapPin key={p.id} map={mapRef.current!} pin={p} editing={editing} onOpen={() => goTo(p)} />)}
      <div className="map-card">
        <div className="map-card-head">
          <b>Plant &amp; sites</b>
          <span className="ui-sample">Sample locations</span>
        </div>
        <p>
          Click the plant or a building site to go in. The coloured roads lead to the two real buildings
          {onlySites ? '' : '; grey ones to other customers'}.
        </p>
        <div className="map-legend">
          <span>
            <i style={{ background: siteColor('maxima') }} /> To Maxima
          </span>
          <span>
            <i style={{ background: siteColor('movie-studio') }} /> To Movie Studio
          </span>
          {!onlySites && (
            <span>
              <i style={{ background: '#47433d' }} /> To other customers
            </span>
          )}
          <span>
            <i style={{ background: '#bfb8ac' }} /> Going back empty
          </span>
        </div>
        <DemoControl />
        <div className="map-card-actions">
          <button
            type="button"
            className={clsx('ui-btn', editing && 'is-active')}
            onClick={() => setEditing((e) => !e)}
            aria-pressed={editing}
          >
            <Move size={14} />
            {editing ? 'Done' : 'Move pins'}
          </button>
          {anyMoved && (
            <button
              type="button"
              className="ui-btn"
              onClick={() => useGeo.getState().resetAll()}
              title="Put every pin back on its default spot"
            >
              <RotateCcw size={14} />
              Reset
            </button>
          )}
        </div>
        {editing && <p className="map-hint">Drag a pin to its real place. Kept in this browser; defaults are in src/data/geo.ts.</p>}
      </div>
    </div>
  );
}

/**
 * The plan, from the map: open the production plan, and while the plan (or the old way) plays
 * live from empty sites, how far it has got, and the way back to today's state.
 */
function DemoControl() {
  const live = useTwinStore((s) => s.live);
  const demo = useTwinStore((s) => s.demo);
  const day = useTwinStore((s) => dayOf(s.snapshot.t));
  const sites = useTwinStore(
    useShallow((s) => Object.values(s.snapshot.sites ?? {}).map((x) => `${x.complete >= 1 ? 1 : 0}|${x.finishedAt ?? ''}`)),
  );
  const { setDemo, setLive, setPlanOpen } = useTwinStore.getState();
  const done = sites.filter((x) => x.startsWith('1')).length;
  const projects = useCompany((s) => s.state?.projects.length ?? 0);
  if (!demo && !projects)
    return (
      <div className="map-demo">
        <button type="button" className="ui-btn ui-btn-primary" onClick={() => useCompanyUi.getState().setOpen('new')}>
          <Plus size={14} />
          Project
        </button>
        <span>The factory is empty. Add a project from Buildable to plan it.</span>
      </div>
    );
  if (!demo)
    return (
      <div className="map-demo">
        <button type="button" className="ui-btn ui-btn-primary" onClick={() => setPlanOpen(true)}>
          <CalendarRange size={14} />
          See the plan
        </button>
        <span>What the plant casts each day, in which mold, for every project.</span>
      </div>
    );
  const lastFinish = done === sites.length && sites.length ? Math.max(...sites.map((x) => Number(x.split('|')[1]) || 0)) : 0;
  const what = live === 'plan' ? 'The plan' : live === 'old' ? 'The old way' : 'Building from zero';
  return (
    <div className="map-demo is-on">
      <span>
        <b>{what}</b> · {lastFinish ? `both done on day ${dayOf(lastFinish)}` : `day ${day} · ${done}/${sites.length} finished`}
      </span>
      <div className="map-demo-actions">
        {live !== 'today' && (
          <button type="button" className="ui-btn" onClick={() => setPlanOpen(true)}>
            <CalendarRange size={14} />
            Plan
          </button>
        )}
        <button
          type="button"
          className="ui-btn"
          onClick={() => (live === 'today' ? setDemo(false) : setLive('today'))}
          title="Restart from today's state of both sites"
        >
          <Undo2 size={14} />
          Back to today
        </button>
      </div>
    </div>
  );
}

/** A pin on the map: an HTML marker whose content React renders through a portal. */
function MapPin({ map, pin, editing, onOpen }: { map: maplibregl.Map; pin: Pin; editing: boolean; onOpen(): void }) {
  const el = useMemo(() => {
    const d = document.createElement('div');
    // The plant above the sites, the sites above the other customers.
    d.style.zIndex = pin.kind === 'plant' ? '3' : pin.kind === 'site' ? '2' : '1';
    return d;
  }, [pin.kind]);
  const marker = useRef<maplibregl.Marker | null>(null);
  const at = useGeo((s) => locationOf(pin.id, s.moved));
  const onOpenRef = useRef(onOpen);
  onOpenRef.current = onOpen;

  useEffect(() => {
    const m = new maplibregl.Marker({ element: el, anchor: 'bottom' }).setLngLat(ll(at)).addTo(map);
    m.on('dragend', () => {
      const p = m.getLngLat();
      useGeo.getState().move(pin.id, [p.lat, p.lng]);
    });
    marker.current = m;
    return () => {
      m.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, el, pin.id]);

  useEffect(() => {
    marker.current?.setLngLat(ll(at));
  }, [at]);
  useEffect(() => {
    marker.current?.setDraggable(editing);
  }, [editing]);

  return createPortal(
    <button
      type="button"
      className={clsx('map-pin', `is-${pin.kind}`, editing && 'is-editing', !pin.place && 'is-static')}
      onClick={() => onOpenRef.current()}
      data-pin={pin.id}
      style={pin.kind === 'site' ? ({ '--site': siteColor(pin.place!) } as React.CSSProperties) : undefined}
    >
      <PinBody pin={pin} at={at} editing={editing} />
      <i className="map-pin-foot" />
    </button>,
    el,
  );
}

function PinBody({ pin, at, editing }: { pin: Pin; at: LatLng; editing: boolean }) {
  const km = useGeo((s) => (pin.id === PLANT_PIN ? 0 : distanceKm(locationOf(PLANT_PIN, s.moved), at)));
  const coords = editing && <small className="map-pin-coords">{`${at[0].toFixed(4)}, ${at[1].toFixed(4)}`}</small>;
  if (pin.kind === 'plant') return <PlantBody name={pin.name} coords={coords} />;
  if (pin.kind === 'site') return <SiteBody siteId={pin.place!} name={pin.name} km={km} coords={coords} />;
  return (
    <span className="map-pin-body">
      <b>{pin.name}</b>
      <small>Customer · {km.toFixed(0)} km</small>
      {coords}
    </span>
  );
}

function PlantBody({ name, coords }: { name: string; coords: ReactNode }) {
  const v = useTwinStore(
    useShallow((s) => ({
      made: s.snapshot.kpis.finishedToday,
      booked: s.snapshot.kpis.bookedToday ?? s.snapshot.kpis.targetPerDay,
      onTime: s.snapshot.kpis.onTimePct,
      yard: s.snapshot.kpis.inYard,
    })),
  );
  return (
    <span className="map-pin-body">
      <span className="map-pin-title">
        <Factory size={14} />
        <b>{name}</b>
      </span>
      <small>
        Made today <b>{v.made}</b>/{v.booked} · on time <b>{v.onTime.toFixed(0)}%</b> · yard {v.yard}
      </small>
      {coords}
    </span>
  );
}

function SiteBody({ siteId, name, km, coords }: { siteId: string; name: string; km: number; coords: ReactNode }) {
  const v = useTwinStore(
    useShallow((s) => {
      const st = s.snapshot.sites?.[siteId];
      return {
        pct: Math.round((st?.complete ?? 0) * 100),
        today: st?.installedToday ?? 0,
        waiting: st?.waiting && st.waiting.factory > 0 ? st.waiting.text : '',
        finishedDay: st && st.complete >= 1 && st.forecastAt != null ? dayOf(st.forecastAt) : 0,
      };
    }),
  );
  return (
    <span className="map-pin-body">
      <span className="map-pin-title">
        <b>{name}</b>
        <small>{km.toFixed(0)} km</small>
      </span>
      <span className="map-pin-bar">
        <i style={{ width: `${v.pct}%` }} />
      </span>
      <small>
        {v.finishedDay ? (
          <>
            <b>Finished</b> on day {v.finishedDay}
          </>
        ) : (
          <>
            <b>{v.pct}%</b> built · {v.today} lifted today
          </>
        )}
      </small>
      {v.waiting && <small className="map-pin-wait">{v.waiting}</small>}
      {coords}
    </span>
  );
}

function boundsOf(points: LatLng[]): [[number, number], [number, number]] {
  const lats = points.map((p) => p[0]);
  const lngs = points.map((p) => p[1]);
  return [
    [Math.min(...lngs), Math.min(...lats)],
    [Math.max(...lngs), Math.max(...lats)],
  ];
}

/** Room for the top bar and the info card, and for the pin labels above each point. */
function framePadding() {
  if (document.documentElement.classList.contains('is-mobile')) return { top: 170, bottom: 190, left: 30, right: 30 };
  return { top: 150, bottom: 90, left: 360, right: 80 };
}

const emptyFc = (): GeoJSON.FeatureCollection => ({ type: 'FeatureCollection', features: [] });
