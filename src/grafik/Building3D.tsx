/**
 * A Buildable project in 3D, as the calendar makes it: drag the date and the pieces cast by then
 * are solid (in their type's colour), the rest see-through. The next step after the calendar: the
 * site's own schedule (what goes up when) on the same pieces.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { Loader2 } from 'lucide-react';
import type { ProjectData } from '@/data/projectData';
import { projectData } from '@/data/projectData';
import { loftGeometry } from '@/scene/site/siteModel';
import { TYPE_IDS, typeById, typeName, typeOfBuildable, type TypeId } from '@/data/realPlant';
import { addDays, daysBetween } from '@/plan/daily';
import { useGrafik } from './useGrafik';
import { formatKa, formatN } from './words';
import { usePlanOf } from './parts';

/** One colour per type, as on the plant floor (steel and cast-in-place in grey). */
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

/** The plant's type of a piece it makes; null for steel and what is cast on site. */
function plantType(pc: ProjectData['pieces'][number]): TypeId | null {
  const t = pc.material === 'concrete' && !pc.castInPlace ? typeOfBuildable(pc.kind, pc.mark) : null;
  return t && typeById[t].inPlant ? t : null;
}

const P = new THREE.Matrix4().set(1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1);

async function load(ref: string): Promise<ProjectData> {
  if (projectData[ref]) return projectData[ref]!;
  if (ref === 'nikora') return (await import('@/data/projects/nikora.json')).default as unknown as ProjectData;
  throw new Error(ref);
}

export default function Building3D({ id }: { id: string }) {
  const s = useGrafik((x) => x.state)!;
  const plan = usePlanOf(s)!;
  const p = s.projects.find((x) => x.id === id);
  const [data, setData] = useState<ProjectData | null>(null);
  const o = plan.projects[id];
  const end = o?.finish ?? s.today;
  const span = Math.max(1, daysBetween(s.today, end));
  const [k, setK] = useState(span);
  useEffect(() => setK(span), [span]);
  useEffect(() => {
    if (p?.ref) void load(p.ref).then(setData);
  }, [p?.ref]);
  const date = addDays(s.today, Math.min(k, span));

  // Pieces cast by `date`: what was cast before today, then the plan's casts day by day, per mark.
  const castBy = useMemo(() => {
    const n = new Map<string, number>();
    if (!p) return n;
    for (const l of p.lines) n.set(`${l.type}|${l.mark}`, (n.get(`${l.type}|${l.mark}`) ?? 0) + (l.total - l.left));
    for (const d of plan.days) {
      if (d.date > date) break;
      for (const c of d.casts) if (c.project === id) for (const m of c.marks) n.set(`${c.type}|${m.mark}`, (n.get(`${c.type}|${m.mark}`) ?? 0) + m.n);
    }
    return n;
  }, [p, plan, id, date]);

  if (!p) return null;
  const counts = new Map<TypeId, { cast: number; all: number }>();
  if (data) {
    const used = new Map<string, number>();
    for (const pc of data.pieces) {
      const t = plantType(pc);
      if (!t) continue;
      const key = `${t}|${pc.mark}`;
      const u = (used.get(key) ?? 0) + 1;
      used.set(key, u);
      const c = counts.get(t) ?? { cast: 0, all: 0 };
      c.all++;
      if (u <= (castBy.get(key) ?? 0)) c.cast++;
      counts.set(t, c);
    }
  }
  const castAll = [...counts.values()].reduce((a, c) => a + c.cast, 0);
  const all = [...counts.values()].reduce((a, c) => a + c.all, 0);

  return (
    <div className="gk-3d">
      <header className="gk-dlg-head">
        <span className="gk-kicker">შემდეგი ნაბიჯი: ობიექტის გრაფიკი</span>
        <h2>
          {p.name} 3D-ში <small>· {formatN(data?.pieces.length ?? 0)} ელემენტი Buildable-დან</small>
        </h2>
        <p>გადაწიეთ თარიღი: მკვეთრი ფერით ჩანს, რა იქნება ჩამოსხმული ამ დღისთვის, დანარჩენი გამჭვირვალეა.</p>
      </header>
      <div className="gk-3d-view">
        {!data ? (
          <p className="gk-wait">
            <Loader2 size={18} className="gk-spin" /> იტვირთება…
          </p>
        ) : (
          <Canvas camera={cameraFor(data)} dpr={[1, 1.5]} gl={{ antialias: true }}>
            <color attach="background" args={['#efece6']} />
            <hemisphereLight args={['#ffffff', '#b9b2a6', 1.1]} />
            <directionalLight position={[120, 200, 80]} intensity={1.4} />
            <Model data={data} castBy={castBy} />
          </Canvas>
        )}
      </div>
      <div className="gk-3d-foot">
        <label className="gk-3d-slider">
          <span>
            <b>{formatKa(date, { weekday: true, year: true })}</b> · ჩამოსხმულია {formatN(castAll)} / {formatN(all)}
          </span>
          <input type="range" min={0} max={span} value={Math.min(k, span)} onChange={(e) => setK(Number(e.target.value))} aria-label="თარიღი" />
          <small>
            {formatKa(s.today)} → {formatKa(end, { year: true })}
          </small>
        </label>
        <ul className="gk-3d-legend">
          {TYPE_IDS.filter((t) => counts.has(t)).map((t) => (
            <li key={t}>
              <i style={{ background: TYPE_COLOR[t] }} />
              {typeName(t)} <b>{formatN(counts.get(t)!.cast)}</b>/{formatN(counts.get(t)!.all)}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

const ghost = new THREE.MeshLambertMaterial({ color: '#ffffff', transparent: true, opacity: 0.18, depthWrite: false });
const solid = new THREE.MeshLambertMaterial({ color: '#ffffff', flatShading: true });

function Model({ data, castBy }: { data: ProjectData; castBy: Map<string, number> }) {
  const built = useMemo(() => {
    const [x0, y0, z0, x1, y1, z1] = data.bounds;
    const cx = (x0 + x1) / 2;
    const cy = (y0 + y1) / 2;
    const shapeIdx = new Map(data.shapes.map((sh, i) => [sh.id, i]));
    const geos = data.shapes.map(loftGeometry);
    const byShape: number[][] = data.shapes.map(() => []);
    const mats = data.pieces.map((pc, i) => {
      byShape[shapeIdx.get(pc.shape)!]!.push(i);
      const R = pc.R;
      const m = new THREE.Matrix4().set(R[0]!, R[1]!, R[2]!, pc.origin[0], R[3]!, R[4]!, R[5]!, pc.origin[1], R[6]!, R[7]!, R[8]!, pc.origin[2], 0, 0, 0, 1);
      const w = new THREE.Matrix4().multiplyMatrices(P, m);
      w.elements[12] -= cx;
      w.elements[14] += cy;
      return w;
    });
    const types = data.pieces.map(plantType);
    const size = Math.max(x1 - x0, y1 - y0, z1 - z0);
    return { geos, byShape, mats, types, size, h: z1 - z0 };
  }, [data]);
  const solids = useRef<(THREE.InstancedMesh | null)[]>([]);
  const ghosts = useRef<(THREE.InstancedMesh | null)[]>([]);

  useEffect(() => {
    const used = new Map<string, number>();
    const isCast = data.pieces.map((pc, i) => {
      const t = built.types[i];
      if (!t) return true; // steel and cast-in-place: shown as built, in grey
      const key = `${t}|${pc.mark}`;
      const u = (used.get(key) ?? 0) + 1;
      used.set(key, u);
      return u <= (castBy.get(key) ?? 0);
    });
    const color = new THREE.Color();
    built.byShape.forEach((pieces, k) => {
      const sm = solids.current[k];
      const gm = ghosts.current[k];
      if (!sm || !gm) return;
      let a = 0;
      let b = 0;
      for (const i of pieces) {
        const t = built.types[i];
        if (isCast[i]) {
          sm.setMatrixAt(a, built.mats[i]!);
          sm.setColorAt(a, color.set(t ? TYPE_COLOR[t] : '#b5b5b5'));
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
  }, [castBy, built, data]);

  const d = built.size * 1.25;
  return (
    <>
      <group>
        {built.geos.map((g, k) => (
          <group key={k}>
            <instancedMesh ref={(m) => void (solids.current[k] = m)} args={[g, solid, Math.max(1, built.byShape[k]!.length)]} frustumCulled={false} />
            <instancedMesh ref={(m) => void (ghosts.current[k] = m)} args={[g, ghost, Math.max(1, built.byShape[k]!.length)]} frustumCulled={false} />
          </group>
        ))}
      </group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.05, 0]}>
        <planeGeometry args={[built.size * 1.6, built.size * 1.6]} />
        <meshLambertMaterial color="#dcd6cc" />
      </mesh>
      <OrbitControls makeDefault target={[0, built.h * 0.3, 0]} maxPolarAngle={Math.PI * 0.48} maxDistance={d * 3} />
    </>
  );
}

/** A camera that sees the whole building from a corner, a little above. */
function cameraFor(data: ProjectData) {
  const [x0, y0, z0, x1, y1, z1] = data.bounds;
  const d = Math.max(x1 - x0, y1 - y0, z1 - z0) * 1.25;
  return { fov: 35, near: 0.5, far: d * 10, position: [d * 0.55, d * 0.42, d * 0.6] as [number, number, number] };
}
