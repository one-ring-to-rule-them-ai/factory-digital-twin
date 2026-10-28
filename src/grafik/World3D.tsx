/**
 * The calendar in 3D, the whole way: their own hall (their layout file) with each day's casts in
 * their molds, the yard, the trucks to the site and the building going up in a valid order. One
 * date slider and ▶ move it all together. The making is exactly the calendar's (flow.ts); what we
 * assume (the molds their layout does not have, the trucks, the crane) is marked "ვარაუდი".
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Html, OrbitControls } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import * as THREE from 'three';
import clsx from 'clsx';
import { AlertTriangle, Info, Loader2, Pause, Play, SkipBack } from 'lucide-react';
import { REAL_HALL } from '@/data/realHall';
import { projectData, type ProjectData } from '@/data/projectData';
import { buildSiteFrom } from '@/data/sites';
import { TYPE_IDS, typeName, type TypeId } from '@/data/realPlant';
import { loftGeometry } from '@/scene/site/siteModel';
import { buildFlow, setupOf, type Flow, type HallMold, type SiteInput } from './flow';
import { useGrafik } from './useGrafik';
import { useGrafikUi } from './useGrafikUi';
import { formatKa, formatN } from './words';
import { usePlanOf } from './parts';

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

const HALL_W = REAL_HALL.building.width / 1000;
const HALL_L = REAL_HALL.building.length / 1000;
/** Their hall coordinates (x across, y along, metres) in the scene (x right, z towards the viewer). */
const S = (x: number, y: number): [number, number, number] => [x - HALL_W / 2, 0, -(y - HALL_L / 2)];
/** The yard, past the hall's far end (their coordinates). */
const YARD = { x0: -2, x1: 38, y0: HALL_L + 8, y1: HALL_L + 44 };
/** The site's centre in the scene: not to scale with the real distance, close enough to watch. */
const SITE = { x: 330, z: -330 };

async function loadData(ref: string): Promise<ProjectData> {
  if (projectData[ref]) return projectData[ref]!;
  if (ref === 'nikora') return (await import('@/data/projects/nikora.json')).default as unknown as ProjectData;
  throw new Error(ref);
}

/** The site of a Buildable project in the calendar (its design loaded on demand). */
function useSite(projectId: string | null): SiteInput | null | 'loading' {
  const p = useGrafik((x) => x.state?.projects.find((q) => q.id === projectId));
  const [data, setData] = useState<{ ref: string; d: ProjectData } | null>(null);
  useEffect(() => {
    if (p?.ref && data?.ref !== p.ref) void loadData(p.ref).then((d) => setData({ ref: p.ref!, d }));
  }, [p?.ref, data?.ref]);
  return useMemo(() => {
    if (!p?.ref) return null;
    if (!data || data.ref !== p.ref) return 'loading';
    return { project: p.id, data: data.d, def: buildSiteFrom(p.ref, data.d, { projectId: p.id }) };
  }, [p?.id, p?.ref, data]);
}

export default function World3D() {
  const s = useGrafik((x) => x.state)!;
  const plan = usePlanOf(s)!;
  const ui = useGrafikUi();
  const buildables = s.projects.filter((p) => p.ref);
  const [siteId, setSiteId] = useState<string | null>(ui.focus && buildables.some((p) => p.id === ui.focus) ? ui.focus : (buildables[0]?.id ?? null));
  useEffect(() => {
    if (!buildables.some((p) => p.id === siteId)) setSiteId(buildables[0]?.id ?? null);
  }, [buildables, siteId]);
  const site = useSite(siteId);
  const setup = useMemo(() => setupOf(s.setup), [s.setup]);
  const flow = useMemo(() => (site === 'loading' ? null : buildFlow(s, plan, setup, site)), [s, plan, setup, site]);
  const [k, setK] = useState(0);
  const [p, setP] = useState(0.5);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [info, setInfo] = useState(true);
  const [view, setView] = useState<View>('factory');
  // Once the site is there, show both (the factory and the building) at first.
  const shownSite = useRef(false);
  useEffect(() => {
    if (site && site !== 'loading' && !shownSite.current) {
      shownSite.current = true;
      setView(ui.focus && ui.tab === '3d' ? 'site' : 'all');
    }
  }, [site, ui.focus, ui.tab]);
  const last = (flow?.dates.length ?? 1) - 1;
  useEffect(() => {
    if (k > last) setK(last);
  }, [k, last]);

  // ▶: one day per second at 1×; the day's own movement (casting, trucks, the crane) in between.
  const clock = useRef({ k, p });
  clock.current = { k, p };
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let t0 = performance.now();
    const tick = (t: number) => {
      const dt = Math.min(0.3, (t - t0) / 1000);
      t0 = t;
      let { k: kk, p: pp } = clock.current;
      pp += dt * speed;
      while (pp >= 1) {
        pp -= 1;
        kk++;
      }
      if (kk >= last) {
        setK(last);
        setP(1);
        setPlaying(false);
        return;
      }
      setK(kk);
      setP(pp);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, speed, last]);

  if (!flow) {
    return (
      <p className="gk-wait">
        <Loader2 size={18} className="gk-spin" /> 3D იტვირთება…
      </p>
    );
  }
  const siteIn = site === 'loading' ? null : site;
  const t = flow.totals[k]!;
  const plantPieces = flow.site ? flow.site.plant.filter(Boolean).length : 0;
  const date = flow.dates[k]!;
  const siteName = s.projects.find((x) => x.id === siteIn?.project)?.name;

  return (
    <div className="gk-world">
      <div className="gk-world-stage">
        <Canvas camera={{ fov: 38, near: 1, far: 6000, position: [420, 520, 520] }} dpr={[1, 1.5]} gl={{ antialias: true }}>
          <color attach="background" args={['#e9e5dd']} />
          <hemisphereLight args={['#ffffff', '#b8b0a2', 1.15]} />
          <directionalLight position={[200, 400, 150]} intensity={1.3} />
          <Scene flow={flow} site={siteIn} k={k} p={p} view={view} colors={Object.fromEntries(s.projects.map((x) => [x.id, x.color]))} names={Object.fromEntries(s.projects.map((x) => [x.id, x.name]))} />
          <Camera view={view} site={siteIn} />
        </Canvas>
        <div className="gk-world-top">
          <div className="gk-world-date">
            <b>{formatKa(date, { weekday: true, long: true, year: true })}</b>
            <span>
              დღე {k + 1} / {flow.dates.length}
            </span>
          </div>
          <div className="gk-world-stats">
            <span>
              <small>დღეს ჩამოისხა</small>
              <b>{formatN(t.cast)}</b>
            </span>
            <span>
              <small>ეზოში</small>
              <b>{formatN(t.yard)}</b>
            </span>
            {flow.site && (
              <>
                <span>
                  <small>მანქანით დღეს</small>
                  <b>{formatN(t.shipped)}</b>
                </span>
                <span>
                  <small>ობიექტზე ელოდება</small>
                  <b>{formatN(t.waiting)}</b>
                </span>
                <span className="is-big">
                  <small>{siteName} აწყობილია</small>
                  <b>
                    {formatN(t.installed)} <em>/ {formatN(plantPieces)}</em>
                  </b>
                  <i className="gk-progress">
                    <i style={{ width: `${plantPieces ? (t.installed / plantPieces) * 100 : 0}%`, background: 'var(--green)' }} />
                  </i>
                </span>
              </>
            )}
          </div>
        </div>
        <div className="gk-world-side">
          <div className="gk-seg" role="radiogroup" aria-label="ხედი">
            {(
              [
                ['factory', 'ქარხანა'],
                ['site', 'ობიექტი'],
                ['all', 'ორივე'],
              ] as const
            ).map(([v, label]) => (
              <button key={v} type="button" role="radio" aria-checked={view === v} disabled={v !== 'factory' && !siteIn} className={clsx(view === v && 'is-on')} onClick={() => setView(v)}>
                {label}
              </button>
            ))}
          </div>
          <button type="button" className={clsx('ui-btn gk-world-info', info && 'is-on')} onClick={() => setInfo(!info)} aria-pressed={info}>
            <Info size={14} /> {info ? 'ინფორმაციის დამალვა' : 'ინფორმაცია'}
          </button>
          {buildables.length > 1 && (
            <select className="gk-world-pick" value={siteId ?? ''} onChange={(e) => setSiteId(e.target.value)} aria-label="ობიექტი">
              {buildables.map((b) => (
                <option key={b.id} value={b.id}>
                  ობიექტი: {b.name}
                </option>
              ))}
            </select>
          )}
          {info && <Legend flow={flow} colors={Object.fromEntries(s.projects.map((x) => [x.id, x.color]))} names={Object.fromEntries(s.projects.map((x) => [x.id, x.name]))} k={k} />}
          {info && <Assumed />}
          {!buildables.length && <p className="gk-world-note">ობიექტის 3D-სთვის დაამატეთ პროექტი Buildable-დან (მაგ. ნიკორა).</p>}
          {info && flow.warnings.length > 0 && (
            <div className="gk-world-warn">
              <AlertTriangle size={14} />
              <ul>
                {flow.warnings.slice(0, 4).map((w) => (
                  <li key={w.text}>{w.text}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
      <div className="gk-world-bar">
        <button type="button" className="ui-btn ui-btn-primary gk-play" onClick={() => (k >= last ? (setK(0), setP(0), setPlaying(true)) : setPlaying(!playing))} aria-label={playing ? 'პაუზა' : 'დაკვრა'}>
          {playing ? <Pause size={16} /> : <Play size={16} />}
        </button>
        <button type="button" className="ui-icon-btn" onClick={() => (setPlaying(false), setK(0), setP(0.5))} title="დღეს" aria-label="დღეს">
          <SkipBack size={15} />
        </button>
        <div className="gk-seg" role="radiogroup" aria-label="სიჩქარე">
          {[1, 3, 10].map((v) => (
            <button key={v} type="button" role="radio" aria-checked={speed === v} className={clsx(speed === v && 'is-on')} onClick={() => setSpeed(v)} title={`${v} დღე წამში`}>
              {v}×
            </button>
          ))}
        </div>
        <label className="gk-world-slider">
          <input type="range" min={0} max={last} value={k} onChange={(e) => (setPlaying(false), setK(Number(e.target.value)), setP(0.5))} aria-label="თარიღი" />
          <span>
            <small>{formatKa(flow.dates[0]!, { year: true })}</small>
            <small>{formatKa(flow.dates[last]!, { year: true })}</small>
          </span>
        </label>
      </div>
    </div>
  );
}

function Legend({ flow, colors, names, k }: { flow: Flow; colors: Record<string, string>; names: Record<string, string>; k: number }) {
  const inMolds = new Map<string, number>();
  for (const c of flow.casts[k] ?? []) inMolds.set(c.project, (inMolds.get(c.project) ?? 0) + 1);
  const types = flow.site ? TYPE_IDS.filter((t) => flow.site!.type.includes(t)) : [];
  return (
    <div className="gk-world-legend">
      <b>ყალიბებში დღეს</b>
      {[...inMolds].length ? (
        [...inMolds].map(([id, n]) => (
          <span key={id}>
            <i style={{ background: colors[id] }} /> {names[id] ?? id} · {n}
          </span>
        ))
      ) : (
        <span className="gk-muted">არაფერი (დასვენება ან გეგმა ცარიელია)</span>
      )}
      {types.length > 0 && (
        <>
          <b>შენობა: ტიპები</b>
          <span className="gk-world-types">
            {types.map((t) => (
              <span key={t}>
                <i style={{ background: TYPE_COLOR[t] }} /> {typeName(t)}
              </span>
            ))}
          </span>
          <span className="gk-muted">მკვეთრი: აწყობილია · გამჭვირვალე: ჯერ არა</span>
        </>
      )}
    </div>
  );
}

/** What we assume: shown with the "ვარაუდი" tag; changed in the plant screen. */
function Assumed() {
  const s = useGrafik((x) => x.state)!;
  const setup = setupOf(s.setup);
  const molds = TYPE_IDS.filter((t) => setup.molds[t] && (setup.molds[t]!.count ?? 0) > 0);
  return (
    <div className="gk-world-assumed">
      <b>
        <em className="gk-ask">? ვარაუდი</em> სანამ ქარხანა გვეტყვის
      </b>
      <span>ყალიბები (მათ ფაილში არ არის): {molds.map((t) => `${typeName(t)} ${setup.molds[t]!.count}${setup.molds[t]!.slots > 1 ? `×${setup.molds[t]!.slots}` : ''}`).join(', ') || '—'}</span>
      <span>
        მანქანები: {setup.trucks.count} × {setup.trucks.tonnes} ტ, დღეში {setup.trucks.tripsPerDay} რეისი
      </span>
      <span>
        ამწე: {setup.crane.hoursPerDay} სთ დღეში · ეზოში მინიმუმ {setup.yardDays} დღე · ობიექტზე მაქს. {setup.laydown}
      </span>
      <button type="button" className="gk-link" onClick={() => useGrafikUi.getState().setTab('plant')}>
        შეცვლა
      </button>
    </div>
  );
}

/* ---------------------------------- the scene ---------------------------------- */

const steel = new THREE.MeshLambertMaterial({ color: '#8f9aa6' });
const steelDark = new THREE.MeshLambertMaterial({ color: '#5f6a75' });
const assumedMat = new THREE.MeshLambertMaterial({ color: '#f3c650', transparent: true, opacity: 0.45 });
const floorMat = new THREE.MeshLambertMaterial({ color: '#d9d4ca' });
const hallFloor = new THREE.MeshLambertMaterial({ color: '#cfc9be' });
const roadMat = new THREE.MeshLambertMaterial({ color: '#a39d93' });
const yardMat = new THREE.MeshLambertMaterial({ color: '#c9c2b5' });
const ghostMat = new THREE.MeshLambertMaterial({ color: '#e4e9ef', transparent: true, opacity: 0.34, depthWrite: false });
const sitePad = new THREE.MeshLambertMaterial({ color: '#cbc4b8' });
const solidMat = new THREE.MeshLambertMaterial({ color: '#ffffff', flatShading: true });
const boxGeo = new THREE.BoxGeometry(1, 1, 1);
const tmp = new THREE.Object3D();
const tmpColor = new THREE.Color();

function Scene({ flow, site, k, p, view, colors, names }: { flow: Flow; site: SiteInput | null; k: number; p: number; view: View; colors: Record<string, string>; names: Record<string, string> }) {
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
  return (
    <>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[SITE.x / 2, -0.06, SITE.z / 2]} material={floorMat}>
        <planeGeometry args={[1400, 1400]} />
      </mesh>
      <Hall labels={view === 'factory'} />
      <Molds molds={flow.molds} labels={view === 'factory'} />
      <Casts flow={flow} site={site} k={k} p={p} colors={colors} names={names} labels={view === 'factory'} />
      <Yard flow={flow} site={site} k={k} p={p} colors={colors} names={names} labels={view !== 'site'} />
      <Road path={path} />
      {site && siteBox && (
        <>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[SITE.x - 20, -0.03, SITE.z]} material={sitePad}>
            <planeGeometry args={[siteBox.w + 70, siteBox.l + 30]} />
          </mesh>
          <SiteBuilding flow={flow} site={site} k={k} p={p} />
          <Laydown flow={flow} site={site} k={k} p={p} at={[gate[0] + 14, gate[1]]} />
          <Crane at={[SITE.x - siteBox.w / 2 + 6, SITE.z + siteBox.l * 0.1]} height={Math.max(36, siteBox.h + 18)} />
          <Trucks flow={flow} site={site} k={k} p={p} path={path} labels={view !== 'factory'} />
          <Html position={[SITE.x, siteBox.h + 12, SITE.z - siteBox.l / 2]} center className="gk-3d-tag is-big" zIndexRange={[5, 0]}>
            ობიექტი: {names[site.project] ?? site.project}
          </Html>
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
      {[0, HALL_W].map((x) => (
        <mesh key={x} position={[S(x, HALL_L / 2)[0], 8, 0]} material={steelDark} geometry={boxGeo} scale={[0.3, 0.3, HALL_L]} />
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
            <mesh position={[0, q.size[1] / 2, 0]} material={m.assumed ? assumedMat : steel} geometry={boxGeo} scale={[q.size[0], q.size[1], q.size[2]]} />
            {m.assumed && (
              <lineSegments position={[0, q.size[1] / 2, 0]}>
                <edgesGeometry args={[new THREE.BoxGeometry(q.size[0], q.size[1], q.size[2])]} />
                <lineBasicMaterial color="#b07e08" />
              </lineSegments>
            )}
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
        if (inYard) items.push({ color: TYPE_COLOR[sf.type[i]!], len: Math.min(site.def.pieces[i]!.dims?.length ?? 4, 9) });
      }
    }
    for (const [id, n] of Object.entries(yardNow)) {
      if (sf && id === sf.project) continue;
      for (let j = 0; j < n && items.length < MAX_YARD; j++) items.push({ color: colors[id] ?? '#cccccc', len: 6 });
    }
    const perRow = 4;
    const rowGap = 1.3;
    items.forEach((it, j) => {
      const col = j % perRow;
      const row = Math.floor(j / perRow) % 26;
      const level = Math.floor(j / (perRow * 26));
      const x = YARD.x0 + 1 + col * 9.6 + it.len / 2;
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
        return <mesh key={i} position={[(a[0] + b[0]) / 2, 0.01, (a[1] + b[1]) / 2]} rotation={[0, Math.atan2(b[0] - a[0], b[1] - a[1]), 0]} material={roadMat} geometry={boxGeo} scale={[6, 0.02, len + 6]} />;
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
function Trucks({ flow, k, p, path, labels }: { flow: Flow; site: SiteInput; k: number; p: number; path: [number, number][]; labels: boolean }) {
  const trips = flow.site?.trips[k] ?? [];
  const perTruck = Math.max(1, ...trips.map((t) => t.trip + 1));
  return (
    <group>
      {trips.map((t) => {
        const slot = 0.92 / perTruck;
        const t0 = 0.04 + t.trip * slot;
        const f = (p - t0) / slot;
        if (f < 0 || f > 1) return null;
        const go = f < 0.45;
        const at = go ? along(path, f / 0.45) : f < 0.55 ? along(path, 1) : along(path, 1 - (f - 0.55) / 0.45);
        const side = (t.truck - 1) * 3.2;
        return (
          <group key={`${t.truck}-${t.trip}`} position={[at.x + (go ? side : -side), 0, at.z]} rotation={[0, at.yaw + (go || f < 0.55 ? 0 : Math.PI), 0]}>
            <mesh position={[0, 1.6, 4.2]} material={cabMat} geometry={boxGeo} scale={[2.5, 2.6, 2.2]} />
            <mesh position={[0, 1.1, -1]} material={bedMat} geometry={boxGeo} scale={[2.5, 0.4, 9]} />
            {f < 0.5 &&
              Array.from({ length: Math.min(6, t.pieces.length) }, (_, j) => <mesh key={j} position={[0, 1.6 + j * 0.45, -1]} material={solidMat} geometry={boxGeo} scale={[2, 0.4, 8]} />)}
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
    const isUp = (i: number) => (sf.installed[i]! >= 0 && sf.installed[i]! < k) || upToday.has(i);
    built.byShape.forEach((pieces, j) => {
      const sm = solids.current[j];
      const gm = ghosts.current[j];
      if (!sm || !gm) return;
      let a = 0;
      let b = 0;
      for (const i of pieces) {
        if (isUp(i)) {
          sm.setMatrixAt(a, built.mats[i]!);
          const t = sf.type[i];
          sm.setColorAt(a, tmpColor.set(t ? TYPE_COLOR[t] : '#b5b5b5'));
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
      const up = (sf.installed[i]! >= 0 && sf.installed[i]! < k) || upToday.has(i);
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

function Crane({ at, height }: { at: [number, number]; height: number }) {
  return (
    <group position={[at[0], 0, at[1]]}>
      <mesh position={[0, height / 2, 0]} material={craneMat} geometry={boxGeo} scale={[1.6, height, 1.6]} />
      <mesh position={[22, height + 1, 0]} material={craneMat} geometry={boxGeo} scale={[60, 1.2, 1.2]} />
      <mesh position={[-10, height + 1.4, 0]} material={steelDark} geometry={boxGeo} scale={[6, 2.4, 2.4]} />
    </group>
  );
}

/** The camera goes calmly to the factory, the site or both. */
function Camera({ view, site }: { view: View; site: SiteInput | null }) {
  const controls = useRef<OrbitControlsImpl>(null);
  const { camera } = useThree();
  const goal = useMemo(() => {
    const b = site ? siteBounds(site.data) : { w: 150, l: 300, h: 20 };
    if (view === 'factory') return { pos: new THREE.Vector3(70, 82, 92), target: new THREE.Vector3(6, 0, -6) };
    if (view === 'site') {
      const d = Math.max(b.w, b.l);
      return { pos: new THREE.Vector3(SITE.x + d * 0.62, d * 0.55, SITE.z + d * 0.75), target: new THREE.Vector3(SITE.x, b.h * 0.3, SITE.z) };
    }
    return { pos: new THREE.Vector3(SITE.x / 2 + 360, 460, SITE.z / 2 + 420), target: new THREE.Vector3(SITE.x / 2, 0, SITE.z / 2) };
  }, [view, site]);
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
    c.update();
  });
  return <OrbitControls ref={controls} makeDefault maxPolarAngle={Math.PI * 0.47} maxDistance={2200} minDistance={8} />;
}
