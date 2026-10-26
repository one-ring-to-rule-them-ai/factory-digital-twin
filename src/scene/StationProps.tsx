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
import { Box, Cyl, MergeStatic, StaticInstances, type InstanceSpec } from './primitives';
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

/** Two low trestles with a bar across, where bars for a piece lie while they are worked on. */
function Trestles({ x, z, len, h = 0.85, alongZ = false }: { x: number; z: number; len: number; h?: number; alongZ?: boolean }) {
  const ends = [-len / 2 + 0.6, len / 2 - 0.6];
  return (
    <group>
      {ends.map((o) => (
        <group key={o}>
          <Box p={alongZ ? [x, 0, z + o] : [x + o, 0, z]} s={alongZ ? [1.5, h - 0.08, 0.14] : [0.14, h - 0.08, 1.2]} m={mat.steel} />
          <Box
            p={alongZ ? [x, h - 0.08, z + o] : [x + o, h - 0.08, z]}
            s={alongZ ? [1.7, 0.08, 0.22] : [0.22, 0.08, 1.4]}
            m={mat.charcoal}
          />
        </group>
      ))}
    </group>
  );
}

/** A small yellow forklift facing +x. */
function Forklift({ x, z, r = 0 }: { x: number; z: number; r?: number }) {
  return (
    <group position={[x, 0, z]} rotation-y={r}>
      <Box p={[0, 0.3, 0]} s={[2, 0.9, 1.2]} m={mat.yellow} />
      <Box p={[-0.35, 1.2, 0]} s={[0.9, 0.08, 1.1]} m={mat.charcoal} />
      {[-0.5, 0.5].map((dz) => (
        <Box key={dz} p={[-0.75, 1.2, dz]} s={[0.08, 0.9, 0.08]} m={mat.charcoal} />
      ))}
      <Box p={[1.05, 0, 0]} s={[0.12, 2.3, 0.9]} m={mat.charcoal} />
      {[-0.3, 0.3].map((dz) => (
        <Box key={dz} p={[1.6, 0.1, dz]} s={[1.1, 0.06, 0.14]} m={mat.steel} />
      ))}
      {[-0.6, 0.6].map((dx) => [-0.62, 0.62].map((dz) => <Box key={`${dx}${dz}`} p={[dx, 0, dz]} s={[0.5, 0.5, 0.16]} m={mat.tyre} />))}
    </group>
  );
}

/** Timber bearers under a floor stack of bars (bars lie along x unless `alongZ`). */
function Bearers({ x, z, alongZ = false }: { x: number; z: number; alongZ?: boolean }) {
  return (
    <group>
      {[-1.6, 1.6].map((o) => (
        <Box key={o} p={alongZ ? [x, 0, z + o] : [x + o, 0, z]} s={alongZ ? [3, 0.12, 0.2] : [0.2, 0.12, 3]} m={mat.timber} />
      ))}
    </group>
  );
}

/** Step 1: stock racks of 12 m bars along the west wall, sorting trestles, tag desk, forklift. */
function Receiving({ s }: P) {
  const e = edges(s);
  const rods = useMemo(
    () => [
      ...rebarBundles(e.x0 + 0.7, e.z, 3, 9, 0.95),
      ...rebarBundles(e.x0 + 0.7, e.z, 3, 9, 1.55),
      ...rebarBundles(e.x0 + 0.7, e.z, 2, 9, 2.15),
    ],
    [e.x0, e.z],
  );
  const slots = [0, 1].map((i) => e.z0 + 1 + ((i + 0.5) * (e.z1 - e.z0 - 2)) / 2);
  return (
    <group>
      {/* Cantilever stock racks: three levels of bar bundles, sorted by diameter */}
      {[-3.6, 0, 3.6].map((dz) => (
        <group key={dz}>
          <Box p={[e.x0 + 1.9, 0, e.z + dz]} s={[0.2, 2.7, 0.2]} m={mat.orange} />
          {[0.85, 1.45, 2.05].map((y) => (
            <Box key={y} p={[e.x0 + 1.9, y, e.z + dz]} s={[2.6, 0.12, 0.24]} m={mat.orange} />
          ))}
        </group>
      ))}
      <StaticInstances items={rods} material={mat.rebar} />
      {/* Sorting trestles where the bars for one element are counted and tagged */}
      {slots.map((z) => (
        <Trestles key={z} x={s.footprint.x - 2} z={z} len={5.4} />
      ))}
      <Bearers x={s.queueAt.x} z={s.queueAt.z} />
      {/* Tag printer desk and the bar forklift */}
      <Box p={[e.x1 - 1.3, 0, e.z0 + 1.1]} s={[1.6, 0.9, 0.9]} m={mat.paper} />
      <Box p={[e.x1 - 1.3, 0.9, e.z0 + 1.1]} s={[0.6, 0.25, 0.45]} m={mat.charcoal} />
      <Forklift x={e.x1 - 2.2} z={e.z1 - 1.4} r={Math.PI} />
    </group>
  );
}

/** Step 2: shear line, bending machine and stirrup bender, each with its roller table. */
function Cutting({ s }: P) {
  const e = edges(s);
  const n = s.capacity;
  const rows = Array.from({ length: n }, (_, i) => e.z0 + 1 + ((i + 0.5) * (e.z1 - e.z0 - 2)) / n);
  return (
    <group>
      {rows.map((z, i) => (
        <group key={z}>
          {/* Roller table */}
          <Box p={[s.footprint.x - 2, 0, z]} s={[6.6, 0.75, 0.9]} m={mat.steelLight} />
          <Box p={[s.footprint.x - 2, 0.75, z]} s={[6.8, 0.08, 1]} m={mat.charcoal} />
          {i === 0 && (
            // Bar shear: a heavy yellow block with a blue guard
            <>
              <Box p={[e.x0 + 1.5, 0, z]} s={[2, 1.3, 1.8]} m={mat.orange} />
              <Box p={[e.x0 + 1.5, 1.3, z]} s={[1.4, 0.45, 1.2]} m={mat.slate} />
            </>
          )}
          {i === 1 && (
            // Bending machine with its round bending table
            <>
              <Box p={[e.x0 + 1.5, 0, z]} s={[2.2, 1, 1.8]} m={mat.orange} />
              <Box p={[e.x0 + 1.5, 1, z]} s={[2, 0.12, 1.6]} m={mat.charcoal} />
              <Cyl p={[e.x0 + 1.7, 1.12, z]} s={[0.6, 0.22]} m={mat.steel} />
            </>
          )}
          {i === 2 && (
            // Stirrup bender (coil-fed)
            <>
              <Box p={[e.x0 + 1.5, 0, z]} s={[1.8, 1.5, 1.4]} m={mat.paper} />
              <Box p={[e.x0 + 1.5, 1.5, z]} s={[1.9, 0.25, 1.5]} m={mat.slate} />
              <Cyl p={[e.x0 + 0.6, 0, z + 1.1]} s={[1.1, 0.5]} m={mat.rebar} />
            </>
          )}
        </group>
      ))}
      <Bearers x={s.queueAt.x} z={s.queueAt.z} />
      {/* Offcut skip */}
      <Box p={[e.x1 - 1.1, 0, e.z0 + 0.9]} s={[1.5, 0.7, 1.1]} m={mat.orangeDark} />
    </group>
  );
}

/** Step 3: assembly benches (cages lie across them), mesh welder, spacer boxes. */
function CageAssembly({ s }: P) {
  const e = edges(s);
  const n = s.capacity;
  const bx = (i: number) => s.footprint.x - 2 - 6 + (i + 0.5) * (12 / n);
  const bz = s.footprint.z + 1;
  return (
    <group>
      {Array.from({ length: n }, (_, i) => (
        <group key={i}>
          {/* Two long rails on legs, along z */}
          {[-0.9, 0.9].map((dx) => (
            <group key={dx}>
              <Box p={[bx(i) + dx, 0.7, bz]} s={[0.16, 0.1, 9.6]} m={mat.charcoal} />
              {[-4, 0, 4].map((dz) => (
                <Box key={dz} p={[bx(i) + dx, 0, bz + dz]} s={[0.12, 0.7, 0.12]} m={mat.steelLight} />
              ))}
            </group>
          ))}
        </group>
      ))}
      <Bearers x={s.queueAt.x} z={s.queueAt.z} alongZ />
      {/* Mesh welding machine along the north edge */}
      <Box p={[s.footprint.x - 2, 0, e.z0 + 0.9]} s={[5, 1.4, 1.2]} m={mat.paper} />
      <Box p={[s.footprint.x - 2, 1.4, e.z0 + 0.9]} s={[5.2, 0.3, 1.4]} m={mat.slate} />
      {/* Spacer and tie-wire boxes */}
      {[0, 0.9].map((dz) => (
        <Box key={dz} p={[e.x1 - 1.2, 0, e.z0 + 1 + dz]} s={[0.8, 0.5, 0.7]} m={dz ? mat.orange : mat.slate} />
      ))}
    </group>
  );
}

/** Step 4: mold cleaning unit, release-oil drums and sprayer, embed and anchor shelves. */
function IntoMold({ s }: P) {
  const e = edges(s);
  return (
    <group>
      {/* Cleaning unit (west) */}
      <Box p={[e.x0 + 1.4, 0, e.z0 + 1.6]} s={[1.8, 1.4, 2.6]} m={mat.orange} />
      <Cyl p={[e.x0 + 1.4, 1.4, e.z0 + 1.6]} s={[0.8, 0.8]} m={mat.charcoal} />
      {/* Release-oil drums and sprayer cart (east) */}
      {[0, 0.75, 1.5].map((dz) => (
        <Cyl key={dz} p={[e.x1 - 1, 0, e.z0 + 1 + dz]} s={[0.6, 0.9]} m={dz === 0.75 ? mat.orange : mat.slate} />
      ))}
      <Box p={[e.x1 - 1, 0, e.z0 + 3.4]} s={[1, 1, 1.2]} m={mat.slate} />
      <Cyl p={[e.x1 - 1, 1, e.z0 + 3.4]} s={[0.7, 0.9]} m={mat.paper} />
      {/* Embed / anchor shelves (east) */}
      {[0, 1].map((i) => (
        <group key={i} position={[e.x1 - 1, 0, e.z1 - 2.2 - i * 3]}>
          <Box p={[0, 0, 0]} s={[0.8, 1.8, 2.4]} m={mat.steelLight} />
          {[0.5, 1.1, 1.7].map((y) => (
            <Box key={y} p={[0.05, y, 0]} s={[0.8, 0.12, 2.2]} m={mat.slate} />
          ))}
        </group>
      ))}
    </group>
  );
}

function Pouring({ s }: P) {
  const e = edges(s);
  return (
    <group>
      {/* Vibrating table frames along the back */}
      <Box p={[e.x, 0, e.z0 + 0.9]} s={[e.x1 - e.x0 - 2, 0.5, 0.8]} m={mat.orangeDark} />
      {/* Distributor bridge over the station */}
      {[e.x0 + 0.6, e.x1 - 0.6].map((x) => (
        <Box key={x} p={[x, 0, e.z]} s={[0.4, 5.6, 0.4]} m={mat.orange} />
      ))}
      <Box p={[e.x, 5.6, e.z]} s={[e.x1 - e.x0 - 0.8, 0.5, 0.6]} m={mat.orange} />
    </group>
  );
}

function CuringChamber({ s }: P) {
  const e = edges(s);
  const steam = useTwinStore((st) => st.scenario.steamCuring);
  const W = e.x1 - e.x0;
  const D = e.z1 - e.z0;
  const H = 3.2;
  const glass = useMemo(() => new THREE.MeshLambertMaterial({ color: '#c9d3dc', transparent: true, opacity: 0.3, depthWrite: false }), []);
  return (
    <group>
      {/* Insulated back + side walls, glass front, blue cap */}
      <Box p={[e.x, 0, e.z0 + 0.2]} s={[W, H, 0.4]} m={mat.paper} />
      <Box p={[e.x0 + 0.2, 0, e.z]} s={[0.4, H, D]} m={mat.paper} />
      <Box p={[e.x1 - 0.2, 0, e.z]} s={[0.4, H, D]} m={mat.paper} />
      <Box p={[e.x, 0, e.z1 - 0.15]} s={[W, H * 0.6, 0.12]} m={glass} />
      <Box p={[e.x, H, e.z0 + 0.2]} s={[W + 0.4, 0.3, 0.7]} m={mat.charcoal} />
      <Box p={[e.x0 + 0.2, H, e.z]} s={[0.7, 0.3, D]} m={mat.charcoal} />
      <Box p={[e.x1 - 0.2, H, e.z]} s={[0.7, 0.3, D]} m={mat.charcoal} />
      {/* Steam pipes */}
      {steam && <Box p={[e.x, H - 0.8, e.z0 + 0.6]} s={[W - 1, 0.3, 0.3]} m={mat.red} />}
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
  const matl = useMemo(() => new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.6, depthWrite: false }), []);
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

/**
 * Step 7: demolding bays in the north half (tilting table hydraulics, lifting beams), and the
 * outbound area by the east door in the south half: cart rails, patch tubs, a light tower, forklift.
 */
function OutAndStacking({ s }: P) {
  const e = edges(s);
  const bayZ0 = -15;
  const drop = s.dropAt ?? s.queueAt;
  const hallEast = useTwinStore((st) => st.factory.layout.hall.x + st.factory.layout.hall.w / 2);
  return (
    <group>
      {/* Tilting table hydraulics */}
      {[-3, 3].map((dx) => (
        <group key={dx}>
          <Box p={[e.x + dx, 0, bayZ0 + 0.4]} s={[0.9, 0.6, 0.9]} m={mat.charcoal} />
          <mesh position={[e.x + dx, 1.2, bayZ0 + 0.6]} rotation-x={0.4} material={mat.orange}>
            <cylinderGeometry args={[0.18, 0.18, 1.8, 10]} />
          </mesh>
        </group>
      ))}
      {/* Lifting beam rack */}
      <Box p={[e.x1 - 1, 0, bayZ0 + 3]} s={[1, 1.4, 1.6]} m={mat.steelLight} />
      <Box p={[e.x1 - 1, 1.4, bayZ0 + 3]} s={[0.3, 0.25, 3.4]} m={mat.orange} />
      {/* Outbound cart rails to the east door, and the cart where the crane sets pieces down */}
      {[-0.8, 0.8].map((dz) => (
        <Box key={dz} p={[(drop.x - 4 + hallEast) / 2, 0, drop.z + dz]} s={[hallEast - drop.x + 4, 0.08, 0.14]} m={mat.steel} />
      ))}
      <Box p={[drop.x, 0.08, drop.z]} s={[4.2, 0.35, 2.4]} m={mat.orange} />
      {/* Check and patch corner: light tower, patch mortar tubs */}
      <Cyl p={[e.x0 + 1, 0, drop.z - 3]} s={[0.18, 3.6]} m={mat.steel} />
      <Box p={[e.x0 + 1, 3.6, drop.z - 3]} s={[0.9, 0.35, 0.5]} m={mat.orange} />
      <Cyl p={[e.x0 + 1.2, 0, e.z1 - 1.4]} s={[0.9, 0.7]} m={mat.slate} />
      <Cyl p={[e.x0 + 2.4, 0, e.z1 - 1.4]} s={[0.9, 0.7]} m={mat.concreteDark} />
      <Forklift x={e.x0 + 3.5} z={drop.z + 3.6} />
    </group>
  );
}

/** Not a numbered step: timber bearers on the yard stack places, and the truck dispatch office. */
function YardProps() {
  const { yardSlots, truckBay } = useTwinStore((st) => st.factory.layout);
  const bearers = useMemo(
    () =>
      yardSlots.flatMap((p) =>
        [-1.6, 1.6].map((dx) => ({ p: [p.x + dx, 0, p.z] as [number, number, number], s: [0.25, 0.14, 2.6] as [number, number, number] })),
      ),
    [yardSlots],
  );
  const ox = truckBay.x + 18;
  const oz = truckBay.z - 1;
  return (
    <group>
      <StaticInstances items={bearers} material={mat.timber} />
      {/* Small dispatch office by the loading bay */}
      <Box p={[ox, 0, oz]} s={[4.5, 2.8, 3]} m={mat.paper} />
      <Box p={[ox, 2.8, oz]} s={[4.9, 0.3, 3.4]} m={mat.slate} />
      <Box p={[ox - 2.27, 1, oz]} s={[0.04, 1, 2]} m={mat.windshield} />
      {/* Load frames */}
      <Box p={[truckBay.x - 13, 0, truckBay.z - 2.6]} s={[1.6, 1.8, 0.2]} m={mat.steelLight} />
      <Box p={[truckBay.x - 11, 0, truckBay.z - 2.6]} s={[1.6, 1.8, 0.2]} m={mat.steelLight} />
    </group>
  );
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
      [x0 + 47, 'sacks'],
      [x0 + 49, 'sacks'],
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
            <Box p={[p.x, 0.15, p.z]} s={[1.05, 0.7, 0.9]} m={mat.paper} />
          ) : (
            <Box p={[p.x, 0.15, p.z]} s={[1.1, 0.45, 0.95]} m={mat.orangeDark} />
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

const PROPS: Record<StationDef['kind'], (p: P) => JSX.Element> = {
  receiving: Receiving,
  cutting: Cutting,
  cage: CageAssembly,
  intoMold: IntoMold,
  pouring: Pouring,
  curing: CuringChamber,
  stacking: OutAndStacking,
};

export default function StationProps() {
  const stations = useTwinStore((s) => s.factory.stations);
  // The curing chamber shows steam pipes only with steam curing: re-merge when that changes.
  const steam = useTwinStore((s) => s.scenario.steamCuring);
  return (
    <group>
      {stations.map((s) => {
        const C = PROPS[s.kind];
        return C ? (
          <group key={s.id} {...selectHandlers({ kind: 'station', id: s.id })}>
            <MergeStatic version={s.kind === 'curing' ? String(steam) : ''}>
              <C s={s} />
            </MergeStatic>
          </group>
        ) : null;
      })}
      <MergeStatic>
        <SetDressing />
        <YardProps />
      </MergeStatic>
    </group>
  );
}
