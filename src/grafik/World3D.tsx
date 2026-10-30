/**
 * The calendar in 3D, one place at a time: the plant (their own hall from their layout file, each
 * day's casts in their molds, the yard) or a site (the building going up in a valid order, its
 * crane and trucks). The one clock (time.ts) moves every place together. The making is exactly the
 * calendar's (flow.ts); what we assume (the molds their layout does not have, the trucks, the
 * crane) is marked "ვარაუდი".
 */
import { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Html, OrbitControls } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import * as THREE from 'three';
import clsx from 'clsx';
import { REAL_HALL } from '@/data/realHall';
import type { ProjectData } from '@/data/projectData';
import { typeName, type TypeId } from '@/data/realPlant';
import { loftGeometry } from '@/scene/site/siteModel';
import type { Flow, HallMold, SiteInput } from './flow';
import { useGrafik } from './useGrafik';
import { useGrafikUi } from './useGrafikUi';
import { formatKa, formatN } from './words';
import { useGrafikTime } from './time';
import type { Flows } from './useFlows';
import { siteZones } from './zones';
import { sequenceOf } from './sequence';
import { BatchingPlant, FloorMarks, RebarShop, Ground, ParkedTrucks, PlantHall, SiteCamp, TreeRing, WallSign, Workers, YardGantry } from './Scenery';

/** One colour per type for the building (the projects keep their calendar colour in the plant). */
export const TYPE_COLOR: Record<TypeId, string> = {
  socket: '#8d6e63',
  column: '#5b8def',
  truss: '#e8a33d',
  gutter: '#2bb3a3',
  purlin: '#e76f51',
  fachwerk: '#8e7cc3',
  beam: '#6aa84f',
  tt: '#d16ba5',
  slab: '#a0a0a0',
  wall: '#b5b5b5',
};

type View = 'factory' | 'site' | 'all';

/** A piece the site held up (wind, a missing part): red until it is up. */
const HELD_COLOR = '#d9443a';

const HALL_W = REAL_HALL.building.width / 1000;
const HALL_L = REAL_HALL.building.length / 1000;
/** Their hall coordinates (x across, y along, metres) in the scene (x right, z towards the viewer). */
const S = (x: number, y: number): [number, number, number] => [x - HALL_W / 2, 0, -(y - HALL_L / 2)];
/** The yard, past the hall's far end (their coordinates). */
/** The yard, before the hall's mold end (their coordinates): the pieces go out that way. */
const YARD = { x0: -2, x1: 38, y0: -44, y1: -8 };
/** The site's centre in the scene: not to scale with the real distance, close enough to watch. */
const SITE = { x: 330, z: -330 };
/** Their work zone (W1 in their layout), in the scene: the rebar shop. */
const WORK_ZONE = (() => {
  const w = REAL_HALL.objects.find((o) => o.id === 'W1');
  const cx = (w?.x ?? 9000) / 1000 - HALL_W / 2;
  const cy = (w?.y ?? 76426) / 1000;
  const len = (w?.length ?? 30000) / 1000;
  const wid = (w?.width ?? 18000) / 1000;
  return { x0: cx - wid / 2 + 1, x1: cx + wid / 2 - 1, z0: -(cy + len / 2 - HALL_L / 2), z1: -(cy - len / 2 - HALL_L / 2) };
})();
/** The yard and the road out of the plant, in the scene (for keeping trees off them). */
/** The yard's gravel: room for four blocks of stacks side by side (a full yard grows to the side). */
const YARD_AREA = { x0: YARD.x0 - HALL_W / 2 - 2, x1: YARD.x0 - HALL_W / 2 + 41 * 4, z0: -(YARD.y1 - HALL_L / 2) - 2, z1: -(YARD.y0 - HALL_L / 2) + 2 };
const ROAD_AREA = { x0: YARD.x0 - HALL_W / 2 + 10, x1: YARD.x0 - HALL_W / 2 + 26, z0: -(YARD.y0 - HALL_L / 2), z1: 400 };

/** The place shown: the plant (casts, yard, trucks leaving) or one site (the building going up). */
export default function World3D({ flows, place }: { flows: Flows; place: 'factory' | 'site' }) {
  const s = useGrafik((x) => x.state)!;
  const focus = useGrafikUi((u) => u.focus);
  const k0 = useGrafikTime((t) => t.k);
  const p = useGrafikTime((t) => t.p);
  const sites = [...flows.sites.values()];
  const siteId = focus && flows.sites.has(focus) ? focus : (sites[0]?.site.project ?? null);
  const one = siteId ? flows.sites.get(siteId)! : null;
  const view: View = place === 'site' && one ? 'site' : 'factory';
  const flow = view === 'site' ? one!.flow : flows.plant;
  const site = view === 'site' ? one!.site : (sites[0]?.site ?? null);
  const k = Math.min(k0, flow.dates.length - 1);
  const colors = Object.fromEntries(s.projects.map((x) => [x.id, x.color]));
  const names = Object.fromEntries(s.projects.map((x) => [x.id, x.name]));
  const t = flow.totals[k]!;
  const date = flow.dates[k]!;
  const plantPieces = view === 'site' && flow.site ? flow.site.plant.filter(Boolean).length : 0;
  let yard = 0;
  for (const [id, x] of flows.sites) yard += x.flow.yard[Math.min(k0, x.flow.yard.length - 1)]?.[id] ?? 0;

  if (place === 'site' && !one)
    return (
      <div className="gk-world">
        <p className="gk-world-note gk-world-empty">ობიექტი ჯერ არ არის</p>
      </div>
    );

  return (
    <div className="gk-world">
      <div className="gk-world-stage">
        <Canvas orthographic camera={{ zoom: 5, near: -4000, far: 8000, position: [420, 520, 520] }} dpr={[1, 2]} gl={{ antialias: true }}>
          <color attach="background" args={[view === 'site' ? '#e6e9e0' : '#ebe6dc']} />
          <hemisphereLight args={['#fffaf2', '#b9b1a5', 1.7]} />
          <directionalLight position={[view === 'site' ? SITE.x - 160 : -90, 220, view === 'site' ? SITE.z + 200 : 160]} intensity={1.9} color="#fff6ea" />
          <Scene flow={flow} site={site} k={k} p={p} view={view} colors={colors} names={names} leaving={[...flows.sites.values()].map((x) => x.flow)} />
          <Camera view={view} site={site} />
        </Canvas>
        <div className="gk-world-top">
          <div className="gk-world-date">
            <b>{formatKa(date, { weekday: true, long: true, year: true })}</b>
          </div>
          <div className="gk-world-stats">
            {view === 'factory' ? (
              <>
                <span>
                  <small>დღეს ჩამოისხა</small>
                  <b>{formatN(t.cast)}</b>
                </span>
                <span>
                  <small>ეზოში</small>
                  <b>{formatN(yard)}</b>
                </span>
              </>
            ) : (
              <>
                <span className="is-big">
                  <small>აწყობილია</small>
                  <b>
                    {formatN(t.installed)} <em>/ {formatN(plantPieces)}</em>
                  </b>
                  <i className="gk-progress">
                    <i style={{ width: `${plantPieces ? (t.installed / plantPieces) * 100 : 0}%`, background: 'var(--green)' }} />
                  </i>
                </span>
                <span>
                  <small>ელოდება ამწეს</small>
                  <b>{formatN(t.waiting)}</b>
                </span>
                <span>
                  <small>მანქანით დღეს</small>
                  <b>{formatN(t.shipped)}</b>
                </span>
              </>
            )}
          </div>
        </div>
        <div className="gk-world-side">
          {view === 'site' && sites.length > 1 && (
            <div className="gk-seg" role="radiogroup" aria-label="ობიექტი">
              {sites.map(({ site: x }) => (
                <button key={x.project} type="button" role="radio" aria-checked={siteId === x.project} className={clsx(siteId === x.project && 'is-on')} onClick={() => useGrafikUi.getState().setFocus(x.project)}>
                  <i className="gk-dot" style={{ background: colors[x.project] }} /> {names[x.project]}
                </button>
              ))}
            </div>
          )}
          {view === 'site' && one && <Zones site={one.site} flow={one.flow} k={k} />}
          {view === 'factory' && <Legend flow={flow} colors={colors} names={names} k={k} />}
        </div>
      </div>
    </div>
  );
}

/** The site by place: each zone's share up today and the days it starts and ends. */
function Zones({ site, flow, k }: { site: SiteInput; flow: Flow; k: number }) {
  const seq = useGrafik((x) => (x.state ? sequenceOf(x.state, site.project) : null));
  const zones = useMemo(() => (seq ? siteZones(site.def, flow.site!, seq) : []), [site, flow, seq]);
  const day = (i: number) => (i >= 0 ? formatKa(flow.dates[i]!) : '—');
  return (
    <div className="gk-zones">
      {zones.map((z) => {
        const up = z.upBy(k);
        return (
          <div key={z.name} className={clsx('gk-zone', up === z.total && 'is-done', up > 0 && up < z.total && 'is-on')}>
            <b>{z.name}</b>
            <i className="gk-progress">
              <i style={{ width: `${(up / Math.max(1, z.total)) * 100}%` }} />
            </i>
            <small>
              {day(z.first)} → {day(z.last)}
            </small>
          </div>
        );
      })}
    </div>
  );
}

/** Today in the molds: one chip per project, its colour and pieces. */
function Legend({ flow, colors, names, k }: { flow: Flow; colors: Record<string, string>; names: Record<string, string>; k: number }) {
  const inMolds = new Map<string, number>();
  for (const c of flow.casts[k] ?? []) inMolds.set(c.project, (inMolds.get(c.project) ?? 0) + 1);
  if (!inMolds.size) return null;
  return (
    <div className="gk-world-legend">
      {[...inMolds].map(([id, n]) => (
        <span key={id}>
          <i style={{ background: colors[id] }} /> {names[id] ?? id} <b>{n}</b>
        </span>
      ))}
    </div>
  );
}

/* ---------------------------------- the scene ---------------------------------- */

const steel = new THREE.MeshLambertMaterial({ color: '#8f9aa6' });
const steelDark = new THREE.MeshLambertMaterial({ color: '#5f6a75' });
const assumedMat = new THREE.MeshLambertMaterial({ color: '#d9b45a' });
const floorMat = new THREE.MeshLambertMaterial({ color: '#d9d4ca' });
const hallFloor = new THREE.MeshLambertMaterial({ color: '#cfc9be' });
const roadMat = new THREE.MeshLambertMaterial({ color: '#8f8a84' });
const laneMat = new THREE.MeshBasicMaterial({ color: '#f4f1ea' });
const yardMat = new THREE.MeshLambertMaterial({ color: '#c9c2b5' });
const ghostMat = new THREE.MeshLambertMaterial({ color: '#c9cfd6', transparent: true, opacity: 0.2, depthWrite: false });
const solidMat = new THREE.MeshLambertMaterial({ color: '#ffffff', flatShading: true });
const boxGeo = new THREE.BoxGeometry(1, 1, 1);
const concreteMat = new THREE.MeshLambertMaterial({ color: '#bdb7ad' });

const tmp = new THREE.Object3D();
const tmpColor = new THREE.Color();

function Scene({ flow, site, k, p, view, colors, names, leaving }: { flow: Flow; site: SiteInput | null; k: number; p: number; view: View; colors: Record<string, string>; names: Record<string, string>; leaving: Flow[] }) {
  const siteBox = useMemo(() => (site ? siteBounds(site.data) : null), [site]);
  const gate: [number, number] = siteBox ? [SITE.x - siteBox.w / 2 - 30, SITE.z] : [SITE.x, SITE.z];
  const path = useMemo<[number, number][]>(() => {
    const [yx, , yz] = S(YARD.x1, (YARD.y0 + YARD.y1) / 2);
    return [
      [yx, yz],
      [gate[0], yz],
      [gate[0], gate[1]],
    ];
  }, [gate[0], gate[1]]);
  // From the plant: out of the yard's front edge and down the road, off towards the sites.
  const exitPath = useMemo<[number, number][]>(
    () => [
      [YARD_AREA.x0 + 24, YARD_AREA.z1 + 6],
      [YARD_AREA.x0 + 24, YARD_AREA.z1 + 70],
    ],
    [],
  );
  return (
    <>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[SITE.x / 2, -0.12, SITE.z / 2]} material={floorMat}>
        <planeGeometry args={[4000, 4000]} />
      </mesh>
      {view === 'factory' && (
        <>
          <Ground area={{ x0: -220, x1: 340, z0: -200, z1: 260 }} apron={{ x0: -HALL_W / 2 - 8, x1: HALL_W / 2 + 30, z0: -HALL_L / 2 - 8, z1: HALL_L / 2 + 8 }} gravel={[YARD_AREA]} />
          <TreeRing area={{ x0: -60, x1: 70, z0: -70, z1: 110 }} keepOut={[YARD_AREA, ROAD_AREA]} band={45} count={90} />
          <Hall labels={false} />
          <PlantHall x0={-HALL_W / 2} bays={[HALL_W, 20]} l={HALL_L} />
          <FloorMarks w={HALL_W} l={HALL_L} />
          <RebarShop area={WORK_ZONE} />
          <WallSign at={[-HALL_W / 2 - 0.05, 6.4, 0]} text="ბეტონის ქარხანა" width={34} />
          <CastWorkers flow={flow} k={k} />
          <BatchingPlant at={[-HALL_W / 2 - 18, -HALL_L / 2 + 20]} />
          <ParkedTrucks at={[-HALL_W / 2 - 22, YARD_AREA.z0 + 6]} n={3} />
          {leaving.map((f, i) => (
            <Trucks key={i} flow={f} site={null} k={k} p={p} path={exitPath} labels={false} leave />
          ))}
          <YardGantry area={{ x0: YARD.x0 - HALL_W / 2 - 1, x1: YARD.x1 - HALL_W / 2 + 1, z0: -(YARD.y1 - HALL_L / 2), z1: -(YARD.y0 - HALL_L / 2) }} />
          <Molds molds={flow.molds} labels={false} />
          <Casts flow={flow} site={site} k={k} p={p} colors={colors} names={names} labels={false} />
          <Yard flow={flow} site={site} k={k} p={p} colors={colors} names={names} labels={false} />
        </>
      )}
      <Road path={view === 'factory' ? exitPath : path} />
      {view === 'site' && site && siteBox && (
        <>
          <Ground area={{ x0: SITE.x - siteBox.w, x1: SITE.x + siteBox.w, z0: SITE.z - siteBox.l, z1: SITE.z + siteBox.l }} gravel={[{ x0: SITE.x - siteBox.w / 2 - 55, x1: SITE.x + siteBox.w / 2 + 15, z0: SITE.z - siteBox.l / 2 - 15, z1: SITE.z + siteBox.l / 2 + 15 }]} />
          <SiteCamp area={{ x0: SITE.x - siteBox.w / 2 - 55, x1: SITE.x + siteBox.w / 2 + 15, z0: SITE.z - siteBox.l / 2 - 15, z1: SITE.z + siteBox.l / 2 + 15 }} gate={gate} />
          <TreeRing area={{ x0: SITE.x - siteBox.w / 2 - 60, x1: SITE.x + siteBox.w / 2 + 20, z0: SITE.z - siteBox.l / 2 - 20, z1: SITE.z + siteBox.l / 2 + 20 }} keepOut={[{ x0: -1e4, x1: gate[0], z0: gate[1] - 8, z1: gate[1] + 8 }]} band={50} count={110} seed={11} />
          <SiteBuilding flow={flow} site={site} k={k} p={p} />
          <Laydown flow={flow} site={site} k={k} p={p} at={[gate[0] + 14, gate[1]]} />
          <Crane at={[SITE.x - siteBox.w / 2 + 6, SITE.z + siteBox.l * 0.1]} height={Math.max(36, siteBox.h + 18)} />
          <SiteWorkers flow={flow} site={site} k={k} />
          <Trucks flow={flow} site={site} k={k} p={p} path={path} labels={false} />
        </>
      )}
    </>
  );
}

function siteBounds(d: ProjectData) {
  const [x0, y0, z0, x1, y1, z1] = d.bounds;
  return { w: x1 - x0, l: y1 - y0, h: z1 - z0 };
}

/** Their hall: floor, walls, the crane rails, the roads, the work zone. */
function Hall({ labels }: { labels: boolean }) {
  const walls = useMemo(() => {
    const out: [number, number, number, number][] = [];
    for (let y = 0; y <= HALL_L; y += 6) {
      out.push([0, y, 0.4, 0.4], [HALL_W, y, 0.4, 0.4]);
    }
    return out;
  }, []);
  const objs = REAL_HALL.objects;
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]} material={hallFloor}>
        <planeGeometry args={[HALL_W, HALL_L]} />
      </mesh>
      {walls.map(([x, y], i) => (
        <mesh key={i} position={[S(x, y)[0], 4, S(x, y)[2]]} material={steelDark} geometry={boxGeo} scale={[0.35, 8, 0.35]} />
      ))}
      {objs
        .filter((o) => o.type === 'rails')
        .map((o) => (
          <group key={o.id}>
            {[-1, 1].map((side) => (
              <mesh key={side} position={[S(o.x / 1000 + (side * (o.width ?? 1600)) / 2000, 0)[0], 0.05, S(0, o.y / 1000)[2]]} material={steelDark} geometry={boxGeo} scale={[0.12, 0.1, (o.length ?? 108000) / 1000]} />
            ))}
          </group>
        ))}
      {objs
        .filter((o) => o.type === 'road')
        .map((o) =>
          o.path ? (
            o.path.slice(1).map((pt, i) => {
              const a = o.path![i]!;
              const ax = (o.x + a[0]) / 1000;
              const ay = (o.y + a[1]) / 1000;
              const bx = (o.x + pt[0]) / 1000;
              const by = (o.y + pt[1]) / 1000;
              const len = Math.hypot(bx - ax, by - ay);
              const [cx, , cz] = S((ax + bx) / 2, (ay + by) / 2);
              return <mesh key={`${o.id}-${i}`} position={[cx, 0.01, cz]} rotation={[0, Math.atan2(bx - ax, by - ay), 0]} material={roadMat} geometry={boxGeo} scale={[4, 0.02, len]} />;
            })
          ) : (
            <mesh key={o.id} position={[S(o.x / 1000, o.y / 1000)[0], 0.01, S(0, o.y / 1000)[2]]} material={roadMat} geometry={boxGeo} scale={[(o.width ?? 4000) / 1000, 0.02, (o.length ?? 108000) / 1000]} />
          ),
        )}
      {objs
        .filter((o) => o.type === 'zone')
        .map((o) => {
          const [x, , z] = S(o.x / 1000, o.y / 1000);
          return (
            <group key={o.id} position={[x, 0.03, z]}>
              <lineSegments>
                <edgesGeometry args={[new THREE.BoxGeometry((o.width ?? 18000) / 1000, 0.01, (o.length ?? 30000) / 1000)]} />
                <lineDashedMaterial color="#b0533a" dashSize={1} gapSize={0.6} />
              </lineSegments>
              {labels && (
                <Html position={[0, 0.5, 0]} center className="gk-3d-tag is-quiet" zIndexRange={[5, 0]}>
                  {o.name}
                </Html>
              )}
            </group>
          );
        })}
      {objs
        .filter((o) => o.type === 'core')
        .map((o) => {
          const [x, , z] = S(o.x / 1000, o.y / 1000);
          return <mesh key={o.id} position={[x, (o.height ?? 1300) / 2000, z]} material={steelDark} geometry={boxGeo} scale={[(o.width ?? 1000) / 1000, (o.height ?? 1300) / 1000, (o.length ?? 1000) / 1000]} />;
        })}
      {labels && (
        <Html position={[0, 10, -HALL_L / 2 - 2]} center className="gk-3d-tag is-big" zIndexRange={[5, 0]}>
          საამქრო {HALL_W} × {HALL_L} მ (მათი განლაგება)
        </Html>
      )}
    </group>
  );
}

/** Where a mold is and how it lies: frames along their own x, the rest across (width) and along (length). */
function moldPose(m: HallMold) {
  const [x, , z] = S(m.x, m.y);
  const isFrame = !!m.section;
  return { x, z, rot: (m.angle * Math.PI) / 180, size: isFrame ? ([m.l, m.h, m.w] as const) : ([m.w, m.h, m.l] as const), along: isFrame ? 'x' : ('z' as 'x' | 'z') };
}

/** A worker beside each of the first molds being cast today. */
function CastWorkers({ flow, k }: { flow: Flow; k: number }) {
  const spots = useMemo(() => {
    const molds = new Map(flow.molds.map((m) => [m.id, m]));
    const seen = new Set<string>();
    const out: { x: number; z: number; r: number }[] = [];
    for (const c of flow.casts[k] ?? []) {
      const m = molds.get(c.mold);
      if (!m || seen.has(m.id) || out.length >= 14) continue;
      seen.add(m.id);
      const q = moldPose(m);
      const side = out.length % 2 ? 1 : -1;
      out.push({ x: q.x + Math.cos(q.rot) * side * 1.8, z: q.z - Math.sin(q.rot) * side * 1.8, r: out.length });
    }
    return out;
  }, [flow, k]);
  return <Workers spots={spots} />;
}

/** The crew on site: by the crane's hook and near where today's pieces go up. */
function SiteWorkers({ flow, site, k }: { flow: Flow; site: SiteInput; k: number }) {
  const spots = useMemo(() => {
    const d = site.data;
    const [x0, y0, , x1, y1] = d.bounds;
    const cx = (x0 + x1) / 2;
    const cy = (y0 + y1) / 2;
    const lifts = flow.site?.lifts[k] ?? [];
    return lifts.slice(0, 8).map((i, n) => {
      const c = d.pieces[i]!.centre;
      return { x: SITE.x + (c[0] - cx) + (n % 2 ? 1.5 : -1.5), z: SITE.z - (c[1] - cy) + 1.2, r: n };
    });
  }, [flow, site, k]);
  return <Workers spots={spots} />;
}

/** A casting form: a steel bed and two low side rails (open on top); an assumed one on an ochre bed. */
function Form({ w, h, l, assumed }: { w: number; h: number; l: number; assumed: boolean }) {
  const rail = Math.min(0.25, w * 0.15);
  return (
    <group>
      <mesh position={[0, 0.15, 0]} material={assumed ? assumedMat : steelDark} geometry={boxGeo} scale={[w + 0.3, 0.3, l + 0.3]} />
      {[-1, 1].map((sd) => (
        <mesh key={sd} position={[(sd * (w - rail)) / 2, 0.3 + h / 2, 0]} material={steel} geometry={boxGeo} scale={[rail, h, l]} />
      ))}
      {[-1, 1].map((sd) => (
        <mesh key={`e${sd}`} position={[0, 0.3 + h / 2, (sd * (l - rail)) / 2]} material={steel} geometry={boxGeo} scale={[w, h, rail]} />
      ))}
    </group>
  );
}

function Molds({ molds, labels }: { molds: HallMold[]; labels: boolean }) {
  const groups = useMemo(() => {
    const g = new Map<TypeId, HallMold[]>();
    for (const m of molds.filter((x) => x.assumed)) g.set(m.type, [...(g.get(m.type) ?? []), m]);
    return [...g];
  }, [molds]);
  return (
    <group>
      {molds.map((m) => {
        const q = moldPose(m);
        return (
          <group key={m.id} position={[q.x, 0, q.z]} rotation={[0, q.rot, 0]}>
            <Form w={q.size[0]} h={Math.min(q.size[1], 1.4)} l={q.size[2]} assumed={m.assumed} />
          </group>
        );
      })}
      {labels &&
        groups.map(([t, list]) => {
          const xs = list.map((m) => S(m.x, m.y));
          const x = Math.max(...xs.map((v) => v[0])) + 4;
          const z = xs.reduce((a, v) => a + v[2], 0) / xs.length;
          return (
            <Html key={t} position={[x, 2, z]} className="gk-3d-tag is-assumed" zIndexRange={[5, 0]}>
              {typeName(t)} · ვარაუდი
            </Html>
          );
        })}
    </group>
  );
}

/** Today's casts: a piece in each mold slot, the cage first, then the concrete (the day's progress). */
function Casts({ flow, site, k, p, colors, names, labels }: { flow: Flow; site: SiteInput | null; k: number; p: number; colors: Record<string, string>; names: Record<string, string>; labels: boolean }) {
  const molds = useMemo(() => new Map(flow.molds.map((m) => [m.id, m])), [flow.molds]);
  const shapes = useMemo(() => (site ? new Map(site.data.shapes.map((x) => [x.id, x])) : null), [site]);
  const fill = Math.max(0.05, Math.min(1, (p - 0.1) / 0.45));
  return (
    <group>
      {(flow.casts[k] ?? []).map((c, i) => {
        const m = molds.get(c.mold);
        if (!m) return null;
        const q = moldPose(m);
        // The piece's size: its design shape, else the mold's.
        let len = (q.along === 'x' ? q.size[0] : q.size[2]) * 0.92;
        let wid = (m.section ? m.section[0] / 100 : Math.min(0.9, (q.along === 'x' ? q.size[2] : q.size[0]) / m.slots)) * 0.95;
        let hei = m.section ? m.section[1] / 100 : Math.min(0.8, q.size[1] * 0.8);
        if (c.piece !== null && site && shapes) {
          const sz = shapes.get(site.data.pieces[c.piece]!.shape)?.size;
          if (sz) [len, wid, hei] = c.type === 'socket' ? [Math.max(sz[1], 0.6), Math.max(sz[2], 0.6), Math.min(sz[0], 2)] : [Math.min(sz[0], len + 1), sz[1], sz[2]];
        }
        const slotW = (q.along === 'x' ? q.size[2] : q.size[0]) / m.slots;
        const off = (c.slot - (m.slots - 1) / 2) * slotW;
        const top = q.size[1];
        const pos: [number, number, number] = q.along === 'x' ? [0, top + (hei * fill) / 2, off] : [off, top + (hei * fill) / 2, 0];
        const scale: [number, number, number] = q.along === 'x' ? [len, hei * fill, wid] : [wid, hei * fill, len];
        return (
          <group key={i} position={[q.x, 0, q.z]} rotation={[0, q.rot, 0]}>
            <mesh position={pos} geometry={boxGeo} scale={scale}>
              <meshLambertMaterial color={colors[c.project] ?? '#cccccc'} emissive={p < 0.6 ? '#5a3a10' : '#000000'} emissiveIntensity={p < 0.6 ? 0.25 : 0} />
            </mesh>
            {labels && c.slot === 0 && (
              <Html position={[0, top + 1.6, 0]} center className="gk-3d-tag" zIndexRange={[5, 0]}>
                {c.mark ? `${c.mark} · ` : ''}
                {names[c.project] ?? c.project}
              </Html>
            )}
          </group>
        );
      })}
    </group>
  );
}

const MAX_YARD = 900;

/** The yard: what has left its mold and waits to go (the site's pieces in their type's colour). */
function Yard({ flow, site, k, p, colors, names, labels }: { flow: Flow; site: SiteInput | null; k: number; p: number; colors: Record<string, string>; names: Record<string, string>; labels: boolean }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const yardNow = flow.yard[k] ?? {};
  useEffect(() => {
    const m = mesh.current;
    if (!m) return;
    const items: { color: string; len: number }[] = [];
    const sf = flow.site;
    if (sf && site) {
      // Leaving on a truck later today: still in the yard until its truck goes.
      for (let i = 0; i < sf.cast.length && items.length < MAX_YARD; i++) {
        if (!sf.plant[i] || sf.cast[i] === -1) continue;
        const inYard = (sf.ready[i] === -1 || sf.ready[i] <= k) && (sf.shipped[i] < 0 || sf.shipped[i] > k || (sf.shipped[i] === k && p < 0.1));
        if (inYard) items.push({ color: colors[sf.project] ?? '#cccccc', len: Math.min(site.def.pieces[i]!.dims?.length ?? 4, 9) });
      }
    }
    for (const [id, n] of Object.entries(yardNow)) {
      if (sf && id === sf.project) continue;
      for (let j = 0; j < n && items.length < MAX_YARD; j++) items.push({ color: colors[id] ?? '#cccccc', len: 6 });
    }
    const perRow = 4;
    const rowGap = 1.3;
    // Stacks at most 4 high; a full block of the yard (26 rows × 4) and the next starts beside it.
    items.forEach((it, j) => {
      const block = Math.floor(j / (perRow * 26 * 4));
      const r = j % (perRow * 26 * 4);
      const level = Math.floor(r / (perRow * 26));
      const col = r % perRow;
      const row = Math.floor((r % (perRow * 26)) / perRow);
      const x = YARD.x0 + 1 + block * 41 + col * 9.6 + it.len / 2;
      const y = YARD.y0 + 1 + row * rowGap;
      const [sx, , sz] = S(x, y);
      tmp.position.set(sx, 0.3 + level * 0.62, sz);
      tmp.scale.set(it.len, 0.55, 0.8);
      tmp.rotation.set(0, 0, 0);
      tmp.updateMatrix();
      m.setMatrixAt(j, tmp.matrix);
      m.setColorAt(j, tmpColor.set(it.color));
    });
    m.count = items.length;
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }, [flow, site, k, p < 0.1, yardNow, colors]);
  const [cx, , cz] = S((YARD.x0 + YARD.x1) / 2, (YARD.y0 + YARD.y1) / 2);
  const text = Object.entries(yardNow)
    .map(([id, n]) => `${names[id] ?? id} ${formatN(n)}`)
    .join(' · ');
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[cx, -0.01, cz]} material={yardMat}>
        <planeGeometry args={[YARD.x1 - YARD.x0, YARD.y1 - YARD.y0]} />
      </mesh>
      <instancedMesh ref={mesh} args={[boxGeo, solidMat, MAX_YARD]} frustumCulled={false} />
      {labels && (
        <Html position={[cx, 6, S(0, YARD.y1)[2] - 2]} center className="gk-3d-tag is-big" zIndexRange={[5, 0]}>
          ეზო{text ? `: ${text}` : ': ცარიელია'}
        </Html>
      )}
    </group>
  );
}

function Road({ path }: { path: [number, number][] }) {
  return (
    <group>
      {path.slice(1).map((b, i) => {
        const a = path[i]!;
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const yaw = Math.atan2(b[0] - a[0], b[1] - a[1]);
        const dashes = Math.floor(len / 6);
        return (
          <group key={i} position={[(a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2]} rotation={[0, yaw, 0]}>
            <mesh position={[0, 0.01, 0]} material={roadMat} geometry={boxGeo} scale={[8, 0.02, len + 8]} />
            {Array.from({ length: dashes }, (_, d) => (
              <mesh key={d} position={[0, 0.03, -len / 2 + 3 + d * 6]} material={laneMat} geometry={boxGeo} scale={[0.25, 0.02, 2.6]} />
            ))}
          </group>
        );
      })}
    </group>
  );
}

/** A point along the road at fraction f (0 = the yard, 1 = the site) and the way it faces. */
function along(path: [number, number][], f: number): { x: number; z: number; yaw: number } {
  const lens = path.slice(1).map((b, i) => Math.hypot(b[0] - path[i]![0], b[1] - path[i]![1]));
  let d = Math.max(0, Math.min(1, f)) * lens.reduce((a, b) => a + b, 0);
  for (let i = 0; i < lens.length; i++) {
    if (d <= lens[i]! || i === lens.length - 1) {
      const a = path[i]!;
      const b = path[i + 1]!;
      const t = lens[i]! ? Math.min(1, d / lens[i]!) : 0;
      return { x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t, yaw: Math.atan2(b[0] - a[0], b[1] - a[1]) };
    }
    d -= lens[i]!;
  }
  return { x: path[0]![0], z: path[0]![1], yaw: 0 };
}

const cabMat = new THREE.MeshLambertMaterial({ color: '#ee6a1f' });
const bedMat = new THREE.MeshLambertMaterial({ color: '#4a4f55' });

/** Today's trips: each truck goes loaded, unloads, comes back; its trips spread over the day. */
/** The day's trucks: on a site's road, there and back; leaving the plant (`leave`), loaded by the yard, then off down the road. */
function Trucks({ flow, k, p, path, labels, leave }: { flow: Flow; site: SiteInput | null; k: number; p: number; path: [number, number][]; labels: boolean; leave?: boolean }) {
  const trips = flow.site?.trips[k] ?? [];
  const perTruck = Math.max(1, ...trips.map((t) => t.trip + 1));
  return (
    <group>
      {trips.map((t) => {
        const slot = 0.92 / perTruck;
        const t0 = 0.04 + t.trip * slot;
        // Before its trip it stands at the start of the road, being loaded.
        const f = Math.max(0, (p - t0) / slot);
        if (f > 1) return null;
        // Leaving the plant: loading by the yard for the first half of its slot, then away (back the next trip).
        if (leave && f > 0.85) return null;
        const go = leave || f < 0.45;
        const at = leave ? along(path, Math.max(0, (f - 0.45) / 0.4)) : go ? along(path, f / 0.45) : f < 0.55 ? along(path, 1) : along(path, 1 - (f - 0.55) / 0.45);
        const side = leave ? (t.truck - 1) * 4.2 : (t.truck - 1) * 3.2;
        return (
          <group key={`${t.truck}-${t.trip}`} position={[at.x + (go ? side : -side), 0, at.z]} rotation={[0, at.yaw + (go || f < 0.55 ? 0 : Math.PI), 0]}>
            <mesh position={[0, 1.6, 4.2]} material={cabMat} geometry={boxGeo} scale={[2.5, 2.6, 2.2]} />
            <mesh position={[0, 1.1, -1]} material={bedMat} geometry={boxGeo} scale={[2.5, 0.4, 9]} />
            {(leave || f < 0.5) &&
              Array.from({ length: leave && f < 0.45 ? Math.ceil(Math.min(6, t.pieces.length) * Math.min(1, f / 0.4 + 0.15)) : Math.min(6, t.pieces.length) }, (_, j) => <mesh key={j} position={[0, 1.6 + j * 0.45, -1]} material={solidMat} geometry={boxGeo} scale={[2, 0.4, 8]} />)}
            {labels && (
              <Html position={[0, 7, 0]} center className="gk-3d-tag" zIndexRange={[5, 0]}>
                🚚 {t.truck + 1}
                {go ? ` · ${t.pieces.length} ელ. · ${t.tonnes} ტ` : ''}
              </Html>
            )}
          </group>
        );
      })}
    </group>
  );
}

const P = new THREE.Matrix4().set(1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1);

/** The building: what is up solid in its type's colour (the day's lifts appear as the day goes), the rest see-through. */
function SiteBuilding({ flow, site, k, p }: { flow: Flow; site: SiteInput; k: number; p: number }) {
  const built = useMemo(() => {
    const d = site.data;
    const [x0, y0, , x1, y1] = d.bounds;
    const cx = (x0 + x1) / 2;
    const cy = (y0 + y1) / 2;
    const idx = new Map(d.shapes.map((sh, i) => [sh.id, i]));
    const geos = d.shapes.map(loftGeometry);
    const byShape: number[][] = d.shapes.map(() => []);
    const mats = d.pieces.map((pc, i) => {
      byShape[idx.get(pc.shape)!]!.push(i);
      const R = pc.R;
      const m = new THREE.Matrix4().set(R[0]!, R[1]!, R[2]!, pc.origin[0], R[3]!, R[4]!, R[5]!, pc.origin[1], R[6]!, R[7]!, R[8]!, pc.origin[2], 0, 0, 0, 1);
      const w = new THREE.Matrix4().multiplyMatrices(P, m);
      w.elements[12] += SITE.x - cx;
      w.elements[14] += SITE.z + cy;
      return w;
    });
    return { geos, byShape, mats };
  }, [site]);
  const solids = useRef<(THREE.InstancedMesh | null)[]>([]);
  const ghosts = useRef<(THREE.InstancedMesh | null)[]>([]);
  const sf = flow.site!;
  const lifts = sf.lifts[k] ?? [];
  const shown = Math.floor(Math.max(0, Math.min(1, (p - 0.05) / 0.9)) * lifts.length);
  useEffect(() => {
    const upToday = new Set(lifts.slice(0, shown));
    const isUp = (i: number) => sf.before[i] === 1 || (sf.installed[i]! >= 0 && sf.installed[i]! < k) || upToday.has(i);
    // Held up on site (the last report): red until the crane puts it up.
    const held = (i: number) => sf.delayed[i] === 1 && !isUp(i);
    built.byShape.forEach((pieces, j) => {
      const sm = solids.current[j];
      const gm = ghosts.current[j];
      if (!sm || !gm) return;
      let a = 0;
      let b = 0;
      for (const i of pieces) {
        if (isUp(i) || held(i)) {
          sm.setMatrixAt(a, built.mats[i]!);
          const t = sf.type[i];
          sm.setColorAt(a, tmpColor.set(held(i) ? HELD_COLOR : t ? TYPE_COLOR[t] : '#b5b5b5'));
          a++;
        } else {
          gm.setMatrixAt(b, built.mats[i]!);
          b++;
        }
      }
      sm.count = a;
      gm.count = b;
      sm.instanceMatrix.needsUpdate = true;
      if (sm.instanceColor) sm.instanceColor.needsUpdate = true;
      gm.instanceMatrix.needsUpdate = true;
    });
  }, [built, sf, k, shown, lifts]);
  return (
    <group>
      {built.geos.map((g, j) => (
        <group key={j}>
          <instancedMesh ref={(m) => void (solids.current[j] = m)} args={[g, solidMat, Math.max(1, built.byShape[j]!.length)]} frustumCulled={false} />
          <instancedMesh ref={(m) => void (ghosts.current[j] = m)} args={[g, ghostMat, Math.max(1, built.byShape[j]!.length)]} frustumCulled={false} />
        </group>
      ))}
    </group>
  );
}

const MAX_LAYDOWN = 400;

/** Pieces on site, waiting for the crane, beside the gate. */
function Laydown({ flow, site, k, p, at }: { flow: Flow; site: SiteInput; k: number; p: number; at: [number, number] }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const sf = flow.site!;
  const lifts = sf.lifts[k] ?? [];
  const shown = Math.floor(Math.max(0, Math.min(1, (p - 0.05) / 0.9)) * lifts.length);
  const arrivedToday = p > 0.5;
  useEffect(() => {
    const m = mesh.current;
    if (!m) return;
    const upToday = new Set(lifts.slice(0, shown));
    let n = 0;
    for (let i = 0; i < sf.cast.length && n < MAX_LAYDOWN; i++) {
      if (!sf.plant[i] || sf.shipped[i] < 0) continue;
      const arrived = sf.shipped[i]! < k || (sf.shipped[i] === k && arrivedToday);
      const up = sf.before[i] === 1 || sf.delayed[i] === 1 || (sf.installed[i]! >= 0 && sf.installed[i]! < k) || upToday.has(i);
      if (!arrived || up) continue;
      const len = Math.min(site.def.pieces[i]!.dims?.length ?? 4, 9);
      tmp.position.set(at[0] + (n % 3) * 10 + len / 2, 0.3 + Math.floor(n / 30) * 0.6, at[1] - 14 + (Math.floor(n / 3) % 10) * 2.8);
      tmp.scale.set(len, 0.55, 0.9);
      tmp.updateMatrix();
      m.setMatrixAt(n, tmp.matrix);
      m.setColorAt(n, tmpColor.set(TYPE_COLOR[sf.type[i]!]));
      n++;
    }
    m.count = n;
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }, [sf, site, k, shown, arrivedToday, lifts, at[0], at[1]]);
  return <instancedMesh ref={mesh} args={[boxGeo, solidMat, MAX_LAYDOWN]} frustumCulled={false} />;
}

const craneMat = new THREE.MeshLambertMaterial({ color: '#efb917' });

/** A tower crane: a lattice mast on a base, the cab, the jib with its trolley and hook, the counter-jib and weights. */
function Crane({ at, height }: { at: [number, number]; height: number }) {
  const bands = useMemo(() => Array.from({ length: Math.floor(height / 3) }, (_, i) => 1.5 + i * 3), [height]);
  const jib = 58;
  return (
    <group position={[at[0], 0, at[1]]}>
      <mesh position={[0, 0.6, 0]} material={concreteMat} geometry={boxGeo} scale={[6, 1.2, 6]} />
      {[-1, 1].map((sx) => [-1, 1].map((sz) => <mesh key={`${sx}${sz}`} position={[sx * 0.8, height / 2, sz * 0.8]} material={craneMat} geometry={boxGeo} scale={[0.22, height, 0.22]} />))}
      {bands.map((y) => (
        <mesh key={y} position={[0, y, 0]} material={craneMat} geometry={boxGeo} scale={[1.8, 0.14, 1.8]} />
      ))}
      <mesh position={[1.4, height - 1, 1.2]} material={cabMat} geometry={boxGeo} scale={[2.2, 2, 2]} />
      <mesh position={[0, height + 3, 0]} material={craneMat} geometry={boxGeo} scale={[0.6, 6, 0.6]} />
      <mesh position={[jib / 2, height + 0.6, 0]} material={craneMat} geometry={boxGeo} scale={[jib, 1.1, 1.1]} />
      <mesh position={[-8, height + 0.6, 0]} material={craneMat} geometry={boxGeo} scale={[16, 1, 1]} />
      <mesh position={[-14, height - 0.6, 0]} material={concreteMat} geometry={boxGeo} scale={[3.5, 2.6, 2.4]} />
      <mesh position={[jib * 0.55, height - 0.1, 0]} material={steelDark} geometry={boxGeo} scale={[1.4, 0.7, 1.4]} />
      <mesh position={[jib * 0.55, height - 6, 0]} material={steelDark} geometry={boxGeo} scale={[0.06, 11, 0.06]} />
      <mesh position={[jib * 0.55, height - 11.6, 0]} material={cabMat} geometry={boxGeo} scale={[0.7, 0.5, 0.7]} />
    </group>
  );
}

/** The camera goes calmly to the factory, the site or both. */
function Camera({ view, site }: { view: View; site: SiteInput | null }) {
  const controls = useRef<OrbitControlsImpl>(null);
  const { camera, size } = useThree();
  // Isometric, as the sample plant: the camera looks down from the south-east; the zoom fits the place.
  const goal = useMemo(() => {
    const iso = (target: THREE.Vector3) => target.clone().add(new THREE.Vector3(300, 300, 300));
    if (view === 'site' && site) {
      const b = siteBounds(site.data);
      const target = new THREE.Vector3(SITE.x - 15, 0, SITE.z);
      return { pos: iso(target), target, zoom: Math.min(size.width, size.height) / (Math.max(b.w, b.l) * 0.95 + 30) };
    }
    const target = new THREE.Vector3(10, 0, 30);
    return { pos: iso(target), target, zoom: Math.min(size.width, size.height) / 92 };
  }, [view, site, size.width, size.height]);
  const moving = useRef(1);
  useEffect(() => {
    moving.current = 0;
  }, [goal]);
  useFrame((_, dt) => {
    const c = controls.current;
    if (!c || moving.current >= 1) return;
    moving.current = Math.min(1, moving.current + dt / 0.9);
    const t = 1 - Math.pow(1 - moving.current, 3);
    camera.position.lerp(goal.pos, t);
    c.target.lerp(goal.target, t);
    camera.zoom += (goal.zoom - camera.zoom) * t;
    camera.updateProjectionMatrix();
    c.update();
  });
  return <OrbitControls ref={controls} makeDefault maxPolarAngle={Math.PI * 0.42} minZoom={0.5} maxZoom={60} />;
}
