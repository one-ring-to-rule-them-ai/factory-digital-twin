/**
 * Static low-poly equipment that makes each station recognisable. Props sit near the edges of the
 * station footprint so the pieces (placed by the sim) stay readable. Clicking a prop selects its station.
 */
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useTwinStore } from '@/store/useTwinStore';
import type { StationDef } from '@/types/factory';
import { mat } from './materials';
import { Box, Cyl, StaticInstances, type InstanceSpec } from './primitives';
import { selectHandlers } from './util';

type P = { s: StationDef };

/** Footprint edges. */
const edges = (s: StationDef) => {
  const f = s.footprint;
  return { x0: f.x - f.w / 2, x1: f.x + f.w / 2, z0: f.z - f.d / 2, z1: f.z + f.d / 2, x: f.x, z: f.z };
};

/** Bundles of thin rebar rods lying along z, `n` bundles side by side from x. */
function rebarBundles(x: number, z: number, n: number, len: number, y = 0): InstanceSpec[] {
  const out: InstanceSpec[] = [];
  for (let b = 0; b < n; b++) {
    for (let i = 0; i < 9; i++) {
      out.push({ p: [x + b * 0.9 + (i % 3) * 0.16, y + Math.floor(i / 3) * 0.14, z], s: [0.08, 0.08, len] });
    }
  }
  return out;
}

function RebarShop({ s }: P) {
  const e = edges(s);
  const rods = useMemo(
    () => [
      // Stock rack along the west side: three levels of bar bundles.
      ...rebarBundles(e.x0 + 0.8, e.z, 3, 10, 0.95),
      ...rebarBundles(e.x0 + 0.8, e.z, 3, 10, 1.55),
      // Cut bars waiting at the bending machine.
      ...rebarBundles(e.x0 + 7.5, e.z0 + 1.8, 2, 4, 0.05),
    ],
    [e.x0, e.z, e.z0],
  );
  return (
    <group>
      {/* Steel bar rack along the west side */}
      {[-4.5, 0, 4.5].map((dz) => (
        <group key={dz}>
          <Box p={[e.x0 + 1.9, 0, e.z + dz]} s={[0.2, 2.1, 0.2]} m={mat.accent} />
          <Box p={[e.x0 + 1.9, 0.85, e.z + dz]} s={[2.6, 0.12, 0.24]} m={mat.accent} />
          <Box p={[e.x0 + 1.9, 1.45, e.z + dz]} s={[2.6, 0.12, 0.24]} m={mat.accent} />
        </group>
      ))}
      <StaticInstances items={rods} material={mat.rebar} />
      {/* Bending machine (yellow, with its dark bending table) and the mesh welder */}
      <Box p={[e.x0 + 5, 0, e.z0 + 1.6]} s={[2.6, 1.1, 1.6]} m={mat.yellow} />
      <Box p={[e.x0 + 5, 1.1, e.z0 + 1.6]} s={[2.2, 0.15, 1.2]} m={mat.dark} />
      <Cyl p={[e.x0 + 5.4, 1.25, e.z0 + 1.6]} s={[0.5, 0.25]} m={mat.steel} />
      <Box p={[e.x1 - 3, 0, e.z0 + 1.4]} s={[4, 1.6, 1.4]} m={mat.white} />
      <Box p={[e.x1 - 3, 1.6, e.z0 + 1.4]} s={[4.2, 0.3, 1.6]} m={mat.accent} />
      {/* Steel tying benches */}
      {[-1, 0, 1].map((i) => (
        <group key={i}>
          <Box p={[e.x + i * 5.5, 0, e.z1 - 1.3]} s={[4.4, 0.75, 1.3]} m={mat.steelLight} />
          <Box p={[e.x + i * 5.5, 0.75, e.z1 - 1.3]} s={[4.6, 0.08, 1.4]} m={mat.dark} shadow={false} />
        </group>
      ))}
    </group>
  );
}

function MoldPrep({ s }: P) {
  const e = edges(s);
  const q = s.queueAt;
  return (
    <group>
      {/* Cage rack: finished cages wait here for their mold */}
      {[-3.6, 0, 3.6].map((dz) => (
        <Box key={dz} p={[q.x - 1.4, 0, q.z + dz]} s={[0.18, 1.5, 0.18]} m={mat.steel} />
      ))}
      <Box p={[q.x - 1.4, 1.5, q.z]} s={[0.22, 0.18, 7.6]} m={mat.steel} />
      {/* Release-oil drums */}
      {[0, 0.75, 1.5].map((dx) => (
        <Cyl key={dx} p={[e.x1 - 1.2 - dx, 0, e.z1 - 1.2]} s={[0.6, 0.9]} m={dx === 0.75 ? mat.yellow : mat.accent} />
      ))}
      {/* Cleaning unit + release-oil sprayer cart */}
      <Box p={[e.x0 + 2.2, 0, e.z0 + 1.4]} s={[3, 1.4, 1.6]} m={mat.yellow} />
      <Cyl p={[e.x0 + 2.2, 1.4, e.z0 + 1.4]} s={[0.8, 0.8]} m={mat.dark} />
      <Box p={[e.x1 - 1.6, 0, e.z0 + 1.4]} s={[1.4, 1, 1]} m={mat.accent} />
      <Cyl p={[e.x1 - 1.6, 1, e.z0 + 1.4]} s={[0.7, 0.9]} m={mat.white} />
    </group>
  );
}

function Placement({ s }: P) {
  const e = edges(s);
  return (
    <group>
      {/* Embed / anchor shelves */}
      {[0, 1].map((i) => (
        <group key={i} position={[e.x0 + 2 + i * 3, 0, e.z0 + 1]}>
          <Box p={[0, 0, 0]} s={[2.4, 1.8, 0.8]} m={mat.steelLight} />
          {[0.5, 1.1, 1.7].map((y) => (
            <Box key={y} p={[0, y, 0.05]} s={[2.2, 0.12, 0.8]} m={mat.accent} shadow={false} />
          ))}
        </group>
      ))}
    </group>
  );
}

function Casting({ s }: P) {
  const e = edges(s);
  return (
    <group>
      {/* Vibrating table frames along the back */}
      <Box p={[e.x, 0, e.z0 + 0.9]} s={[e.x1 - e.x0 - 2, 0.5, 0.8]} m={mat.yellowDark} />
      {/* Distributor bridge over the station */}
      {[e.x0 + 0.6, e.x1 - 0.6].map((x) => (
        <Box key={x} p={[x, 0, e.z]} s={[0.4, 5.6, 0.4]} m={mat.yellow} />
      ))}
      <Box p={[e.x, 5.6, e.z]} s={[e.x1 - e.x0 - 0.8, 0.5, 0.6]} m={mat.yellow} />
    </group>
  );
}

function CuringChamber({ s }: P) {
  const e = edges(s);
  const steam = useTwinStore((st) => st.scenario.steamCuring);
  const W = e.x1 - e.x0;
  const D = e.z1 - e.z0;
  const H = 3.2;
  const glass = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#c7d7f5', transparent: true, opacity: 0.28, roughness: 0.2, depthWrite: false }),
    [],
  );
  return (
    <group>
      {/* Insulated back + side walls, glass front, blue cap */}
      <Box p={[e.x, 0, e.z0 + 0.2]} s={[W, H, 0.4]} m={mat.white} />
      <Box p={[e.x0 + 0.2, 0, e.z]} s={[0.4, H, D]} m={mat.white} />
      <Box p={[e.x1 - 0.2, 0, e.z]} s={[0.4, H, D]} m={mat.white} />
      <Box p={[e.x, 0, e.z1 - 0.15]} s={[W, H * 0.6, 0.12]} m={glass} shadow={false} />
      <Box p={[e.x, H, e.z0 + 0.2]} s={[W + 0.4, 0.3, 0.7]} m={mat.trim} />
      <Box p={[e.x0 + 0.2, H, e.z]} s={[0.7, 0.3, D]} m={mat.trim} />
      <Box p={[e.x1 - 0.2, H, e.z]} s={[0.7, 0.3, D]} m={mat.trim} />
      {/* Steam pipes */}
      {steam && <Box p={[e.x, H - 0.8, e.z0 + 0.6]} s={[W - 1, 0.3, 0.3]} m={mat.red} shadow={false} />}
      {steam && <Steam x0={e.x0 + 2} x1={e.x1 - 2} z={e.z0 + 1.2} y={H} />}
    </group>
  );
}

/** A few soft puffs rising from the curing chamber when steam curing is on. */
function Steam({ x0, x1, z, y }: { x0: number; x1: number; z: number; y: number }) {
  const N = 10;
  const ref = useRef<THREE.InstancedMesh>(null);
  const seeds = useMemo(() => Array.from({ length: N }, (_, i) => ({ x: x0 + ((x1 - x0) * (i + 0.5)) / N, ph: i / N })), [x0, x1]);
  const tmp = useMemo(() => new THREE.Object3D(), []);
  const matl = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#ffffff', transparent: true, opacity: 0.55, depthWrite: false }),
    [],
  );
  useFrame(({ clock }) => {
    const m = ref.current;
    if (!m) return;
    seeds.forEach((sd, i) => {
      const t = (clock.elapsedTime * 0.35 + sd.ph) % 1;
      tmp.position.set(sd.x + Math.sin(t * 6 + i) * 0.4, y + t * 4, z + t * 1.5);
      tmp.scale.setScalar(0.6 + t * 1.6);
      tmp.updateMatrix();
      m.setMatrixAt(i, tmp.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh ref={ref} args={[undefined, matl, N]} frustumCulled={false} raycast={() => null}>
      <icosahedronGeometry args={[0.6, 0]} />
    </instancedMesh>
  );
}

function Demolding({ s }: P) {
  const e = edges(s);
  return (
    <group>
      {/* Tilting table hydraulics */}
      {[-3, 3].map((dx) => (
        <group key={dx}>
          <Box p={[e.x + dx, 0, e.z0 + 1]} s={[0.9, 0.6, 0.9]} m={mat.dark} />
          <mesh position={[e.x + dx, 1.2, e.z0 + 1.2]} rotation-x={0.4} material={mat.yellow} castShadow>
            <cylinderGeometry args={[0.18, 0.18, 1.8, 10]} />
          </mesh>
        </group>
      ))}
      {/* Lifting beam rack */}
      <Box p={[e.x1 - 1.4, 0, e.z0 + 1.2]} s={[1.6, 1.4, 1]} m={mat.steelLight} />
      <Box p={[e.x1 - 1.4, 1.4, e.z0 + 1.2]} s={[3.4, 0.25, 0.3]} m={mat.yellow} />
    </group>
  );
}

function Finishing({ s }: P) {
  const e = edges(s);
  return (
    <group>
      {/* QC desk with tablet, inspection light towers */}
      <Box p={[e.x1 - 1.6, 0, e.z1 - 1.3]} s={[2.4, 0.9, 1.1]} m={mat.white} />
      <Box p={[e.x1 - 1.6, 0.9, e.z1 - 1.3]} s={[0.7, 0.05, 0.5]} m={mat.dark} shadow={false} />
      {[e.x0 + 1, e.x1 - 1].map((x) => (
        <group key={x}>
          <Cyl p={[x, 0, e.z0 + 1]} s={[0.18, 3.6]} m={mat.steel} />
          <Box p={[x, 3.6, e.z0 + 1]} s={[0.9, 0.35, 0.5]} m={mat.yellow} />
        </group>
      ))}
      {/* Patch mortar tubs */}
      <Cyl p={[e.x0 + 1.4, 0, e.z1 - 1.2]} s={[0.9, 0.7]} m={mat.accent} />
      <Cyl p={[e.x0 + 2.6, 0, e.z1 - 1.2]} s={[0.9, 0.7]} m={mat.concreteDark} />
    </group>
  );
}

function Dispatch({ s }: P) {
  const e = edges(s);
  return (
    <group>
      {/* Small dispatch office */}
      <Box p={[e.x1 + 4, 0, e.z - 1]} s={[4.5, 2.8, 3]} m={mat.white} />
      <Box p={[e.x1 + 4, 2.8, e.z - 1]} s={[4.9, 0.3, 3.4]} m={mat.accent} />
      <Box p={[e.x1 + 1.73, 1, e.z - 1]} s={[0.04, 1, 2]} m={mat.windshield} shadow={false} />
      {/* Load frames */}
      <Box p={[e.x0 + 1, 0, e.z - 2.6]} s={[1.6, 1.8, 0.2]} m={mat.steelLight} />
      <Box p={[e.x0 + 3, 0, e.z - 2.6]} s={[1.6, 1.8, 0.2]} m={mat.steelLight} />
    </group>
  );
}

function Storage({ s }: P) {
  const slots = useTwinStore((st) => st.factory.layout.yardSlots);
  const bearers = useMemo(
    () => slots.flatMap((p) => [-1.6, 1.6].map((dx) => ({ p: [p.x + dx, 0, p.z] as [number, number, number], s: [0.25, 0.14, 2.6] as [number, number, number] }))),
    [slots],
  );
  void s;
  return <StaticInstances items={bearers} material={mat.timber} shadow={false} />;
}

/** Cheap set dressing around the hall: pallets with sacks, spare formwork, a tool cart. */
function SetDressing() {
  const f = useTwinStore((st) => st.factory);
  const { hall, moldStore } = f.layout;
  const x0 = hall.x - hall.w / 2;
  const z1 = hall.z + hall.d / 2;
  const pallets = useMemo(() => {
    const out: { x: number; z: number; load: 'sacks' | 'boards' }[] = [];
    // Along the south walkway, between stations.
    for (const [x, load] of [
      [x0 + 26, 'sacks'],
      [x0 + 28, 'sacks'],
      [x0 + 63, 'boards'],
      [x0 + 65.2, 'sacks'],
    ] as const)
      out.push({ x, z: z1 - 4.4, load });
    return out;
  }, [x0, z1]);
  return (
    <group>
      {pallets.map((p, i) => (
        <group key={i}>
          <Box p={[p.x, 0, p.z]} s={[1.2, 0.15, 1]} m={mat.timber} />
          {p.load === 'sacks' ? (
            <Box p={[p.x, 0.15, p.z]} s={[1.05, 0.7, 0.9]} m={mat.white} />
          ) : (
            <Box p={[p.x, 0.15, p.z]} s={[1.1, 0.45, 0.95]} m={mat.yellowDark} />
          )}
        </group>
      ))}
      {/* Spare side shutters stacked by the mold store */}
      {[0, 1, 2].map((i) => (
        <Box key={i} p={[moldStore.x + moldStore.w / 2 + 1.4, i * 0.22, moldStore.z]} s={[1.2, 0.18, 6]} m={mat.steel} />
      ))}
    </group>
  );
}

const PROPS: Partial<Record<StationDef['kind'], (p: P) => JSX.Element>> = {
  rebar: RebarShop,
  moldPrep: MoldPrep,
  placement: Placement,
  casting: Casting,
  curing: CuringChamber,
  demolding: Demolding,
  finishing: Finishing,
  storage: Storage,
  dispatch: Dispatch,
};

export default function StationProps() {
  const stations = useTwinStore((s) => s.factory.stations);
  return (
    <group>
      {stations.map((s) => {
        const C = PROPS[s.kind];
        return C ? (
          <group key={s.id} {...selectHandlers({ kind: 'station', id: s.id })}>
            <C s={s} />
          </group>
        ) : null;
      })}
      <SetDressing />
    </group>
  );
}
