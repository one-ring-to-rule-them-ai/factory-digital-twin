/**
 * The map: a street map near Tbilisi with the plant and each project's site, the road between them
 * and the day's trucks on it (from the flow: each truck's trips, loaded out, empty back). Each pin
 * says the day in a few numbers; a click flies down onto it and opens its 3D. The places are
 * approximate (we do not have the addresses yet).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import clsx from 'clsx';
import maplibregl, { type GeoJSONSource, type LngLatLike } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { Building2, Factory } from 'lucide-react';
import { useGrafik } from './useGrafik';
import { useGrafikUi } from './useGrafikUi';
import { useGrafikTime } from './time';
import { formatN } from './words';
import type { Flows } from './useFlows';
import './map.css';

const STYLE_URL = 'https://tiles.openfreemap.org/styles/positron';

type LatLng = readonly [number, number];

/** Approximate places near Tbilisi: [lat, lng]. */
const PLANT: LatLng = [41.7065, 44.9605];
const PLACES: Record<string, LatLng> = { ponichala: [41.6375, 44.942], 'ponichala-a': [41.6375, 44.942], nikora: [41.786, 44.774] };
const placeOf = (ref: string | undefined, i: number): LatLng => (ref && PLACES[ref]) || [PLANT[0] + 0.05 * Math.cos(i * 2), PLANT[1] + 0.07 * Math.sin(i * 2)];

const ll = (p: LatLng): [number, number] => [p[1], p[0]];

/** A gentle arc from a to b. */
function arc(a: LatLng, b: LatLng, steps = 40): [number, number][] {
  const [ax, ay] = ll(a);
  const [bx, by] = ll(b);
  const mx = (ax + bx) / 2 - (by - ay) * 0.15;
  const my = (ay + by) / 2 + (bx - ax) * 0.15;
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps;
    const u = 1 - t;
    return [u * u * ax + 2 * u * t * mx + t * t * bx, u * u * ay + 2 * u * t * my + t * t * by] as [number, number];
  });
}

function along(line: [number, number][], t: number): [number, number] {
  const f = Math.max(0, Math.min(1, t)) * (line.length - 1);
  const i = Math.min(Math.floor(f), line.length - 2);
  const k = f - i;
  const a = line[i]!;
  const b = line[i + 1]!;
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
}

function km(a: LatLng, b: LatLng) {
  const r = Math.PI / 180;
  const h = Math.sin(((b[0] - a[0]) * r) / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(((b[1] - a[1]) * r) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

const fc = (features: GeoJSON.Feature[]): GeoJSON.FeatureCollection => ({ type: 'FeatureCollection', features });

interface Pin {
  id: string;
  kind: 'plant' | 'site';
  name: string;
  color: string;
  at: LatLng;
}

export default function GrafikMap({ flows }: { flows: Flows }) {
  const projects = useGrafik((x) => x.state?.projects ?? []);
  const box = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const [ready, setReady] = useState(false);
  const [flying, setFlying] = useState(false);

  const pins = useMemo<Pin[]>(
    () => [
      { id: 'plant', kind: 'plant', name: 'ქარხანა', color: '#3b3833', at: PLANT },
      ...projects.filter((p) => p.ref).map((p, i): Pin => ({ id: p.id, kind: 'site', name: p.name, color: p.color, at: placeOf(p.ref, i) })),
    ],
    [projects],
  );
  const routes = useMemo(() => new Map(pins.filter((p) => p.kind === 'site').map((p) => [p.id, arc(PLANT, p.at)])), [pins]);
  const routesRef = useRef(routes);
  routesRef.current = routes;
  const flowsRef = useRef(flows);
  flowsRef.current = flows;

  useEffect(() => {
    const map = new maplibregl.Map({
      locale: { 'NavigationControl.ZoomIn': 'გადიდება', 'NavigationControl.ZoomOut': 'დაპატარავება', 'NavigationControl.ResetBearing': 'ჩრდილოეთით მობრუნება', 'AttributionControl.ToggleAttribution': 'წყაროების ჩვენება' },
      container: box.current!,
      style: STYLE_URL,
      bounds: boundsOf(pins.map((p) => p.at)),
      fitBoundsOptions: { padding: 140 },
      attributionControl: { compact: true },
      maxPitch: 60,
    });
    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'bottom-right');
    map.on('load', () => {
      map.addSource('routes', { type: 'geojson', data: fc([]) });
      map.addSource('trucks', { type: 'geojson', data: fc([]) });
      map.addLayer({ id: 'routes-under', type: 'line', source: 'routes', paint: { 'line-color': '#ffffff', 'line-width': 8, 'line-opacity': 0.9 }, layout: { 'line-cap': 'round' } });
      map.addLayer({ id: 'routes', type: 'line', source: 'routes', paint: { 'line-color': ['get', 'color'] as never, 'line-width': 4 }, layout: { 'line-cap': 'round' } });
      map.addLayer({
        id: 'trucks',
        type: 'circle',
        source: 'trucks',
        paint: {
          'circle-radius': 7,
          'circle-color': ['case', ['get', 'loaded'], ['get', 'color'], '#c9c2b6'] as never,
          'circle-stroke-color': '#1f1d1a',
          'circle-stroke-width': 1.5,
        },
      });
      setReady(true);
    });
    mapRef.current = map;
    if (import.meta.env.DEV) (window as unknown as { __grafikMap?: maplibregl.Map }).__grafikMap = map;
    return () => {
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The roads, coloured by project.
  useEffect(() => {
    if (!ready) return;
    const color = new Map(pins.map((p) => [p.id, p.color]));
    (mapRef.current!.getSource('routes') as GeoJSONSource).setData(
      fc([...routes].map(([id, line]) => ({ type: 'Feature', properties: { id, color: darker(color.get(id) ?? '#888') }, geometry: { type: 'LineString', coordinates: line } }))),
    );
    mapRef.current!.fitBounds(boundsOf(pins.map((p) => p.at)), { padding: 140, duration: 600 });
  }, [ready, routes, pins]);

  // The trucks of the day, moving with the clock.
  useEffect(() => {
    if (!ready) return;
    const src = mapRef.current!.getSource('trucks') as GeoJSONSource;
    const color = new Map(pins.map((p) => [p.id, darker(p.color)]));
    const draw = (k: number, p: number) => {
      const features: GeoJSON.Feature[] = [];
      for (const [id, { flow }] of flowsRef.current.sites) {
        const line = routesRef.current.get(id);
        const trips = flow.site?.trips[k] ?? [];
        if (!line || !trips.length) continue;
        const perTruck = Math.max(1, ...trips.map((t) => t.trip + 1));
        for (const t of trips) {
          const u = p * perTruck - t.trip;
          if (u < 0 || u > 1) continue;
          const loaded = u < 0.5;
          features.push({ type: 'Feature', properties: { loaded, color: color.get(id) }, geometry: { type: 'Point', coordinates: along(line, loaded ? u * 2 : 2 - u * 2) } });
        }
      }
      src.setData(fc(features));
    };
    const t = useGrafikTime.getState();
    draw(t.k, t.p);
    return useGrafikTime.subscribe((s) => draw(s.k, s.p));
  }, [ready, pins, flows]);

  const open = (pin: Pin) => {
    const map = mapRef.current;
    if (!map || flying) return;
    setFlying(true);
    map.flyTo({ center: ll(pin.at) as LngLatLike, zoom: 15.5, pitch: 50, bearing: -20, duration: 1400, essential: true });
    map.once('moveend', () => {
      setFlying(false);
      const ui = useGrafikUi.getState();
      if (pin.kind === 'site') ui.setFocus(pin.id);
      ui.setTab(pin.kind === 'plant' ? 'factory' : 'site');
    });
  };

  return (
    <div className={clsx('gk-map', flying && 'is-flying')}>
      <div ref={box} className="map-canvas" />
      {ready && pins.map((p) => <MapPin key={p.id} map={mapRef.current!} pin={p} flows={flows} onOpen={() => open(p)} />)}
      <span className="gk-map-note">ადგილები დაახლოებითია</span>
    </div>
  );
}

function MapPin({ map, pin, flows, onOpen }: { map: maplibregl.Map; pin: Pin; flows: Flows; onOpen(): void }) {
  const el = useMemo(() => {
    const d = document.createElement('div');
    d.style.zIndex = pin.kind === 'plant' ? '3' : '2';
    return d;
  }, [pin.kind]);
  useEffect(() => {
    const m = new maplibregl.Marker({ element: el, anchor: 'bottom' }).setLngLat(ll(pin.at)).addTo(map);
    return () => void m.remove();
  }, [map, el, pin.at]);
  const k = useGrafikTime((t) => t.k);
  return createPortal(
    <button type="button" className={clsx('map-pin gk-pin', `is-${pin.kind}`)} onClick={onOpen} style={{ '--pin': pin.color } as React.CSSProperties}>
      <span className="map-pin-body">{pin.kind === 'plant' ? <PlantBody flows={flows} k={k} /> : <SiteBody pin={pin} flows={flows} k={k} />}</span>
      <i className="map-pin-foot" />
    </button>,
    el,
  );
}

function PlantBody({ flows, k }: { flows: Flows; k: number }) {
  const cast = flows.plant.casts[k]?.length ?? 0;
  let yard = 0;
  for (const [id, { flow }] of flows.sites) yard += flow.yard[Math.min(k, flow.yard.length - 1)]?.[id] ?? 0;
  return (
    <>
      <span className="map-pin-title">
        <Factory size={14} />
        <b>ქარხანა</b>
      </span>
      <span className="gk-pin-stats">
        <span>
          <b>{formatN(cast)}</b>
          <small>ჩამოისხა</small>
        </span>
        <span>
          <b>{formatN(yard)}</b>
          <small>ეზოში</small>
        </span>
      </span>
    </>
  );
}

function SiteBody({ pin, flows, k }: { pin: Pin; flows: Flows; k: number }) {
  const f = flows.sites.get(pin.id)?.flow;
  const all = f?.site ? f.site.plant.filter(Boolean).length : 0;
  const t = f ? f.totals[Math.min(k, f.totals.length - 1)] : undefined;
  const pct = all && t ? Math.round((t.installed / all) * 100) : 0;
  return (
    <>
      <span className="map-pin-title">
        <Building2 size={14} />
        <b>{pin.name}</b>
        <small>{km(PLANT, pin.at).toFixed(0)} კმ</small>
      </span>
      <span className="map-pin-bar">
        <i style={{ width: `${pct}%`, background: darker(pin.color) }} />
      </span>
      <span className="gk-pin-stats">
        <span>
          <b>{pct}%</b>
          <small>აშენდა</small>
        </span>
        <span>
          <b>{formatN(t?.waiting ?? 0)}</b>
          <small>ელოდება</small>
        </span>
      </span>
    </>
  );
}

/** The project's soft calendar colour, darker for lines and dots on the map. */
function darker(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  const c = (v: number) => Math.round(v * 0.72).toString(16).padStart(2, '0');
  return `#${c((n >> 16) & 255)}${c((n >> 8) & 255)}${c(n & 255)}`;
}

function boundsOf(points: LatLng[]): [[number, number], [number, number]] {
  const lats = points.map((p) => p[0]);
  const lngs = points.map((p) => p[1]);
  const pad = points.length < 2 ? 0.03 : 0;
  return [
    [Math.min(...lngs) - pad, Math.min(...lats) - pad],
    [Math.max(...lngs) + pad, Math.max(...lats) + pad],
  ];
}
