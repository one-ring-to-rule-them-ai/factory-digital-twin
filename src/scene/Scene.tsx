/**
 * PLACEHOLDER 3D scene. Owned by agent B (src/scene), who will replace it.
 * Draws the layout as flat boxes and pieces as small blocks so the data can be checked.
 */
import { Canvas } from '@react-three/fiber';
import { OrthographicCamera, OrbitControls } from '@react-three/drei';
import { useTwinStore } from '@/store/useTwinStore';
import { palette, pieceColor, stationStatusColor } from '@/lib/theme';

function Layout() {
  const factory = useTwinStore((s) => s.factory);
  const stations = useTwinStore((s) => s.snapshot.stations);
  const select = useTwinStore((s) => s.select);
  const { bounds, hall, yard } = factory.layout;
  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} position={[bounds.x, -0.01, bounds.z]} receiveShadow>
        <planeGeometry args={[bounds.w, bounds.d]} />
        <meshStandardMaterial color={palette.ground} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position={[hall.x, 0, hall.z]}>
        <planeGeometry args={[hall.w, hall.d]} />
        <meshStandardMaterial color={palette.hallWall} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position={[yard.x, 0, yard.z]}>
        <planeGeometry args={[yard.w, yard.d]} />
        <meshStandardMaterial color={palette.road} />
      </mesh>
      {factory.stations.map((st) => (
        <mesh
          key={st.id}
          position={[st.footprint.x, 0.1, st.footprint.z]}
          onClick={(e) => {
            e.stopPropagation();
            select({ kind: 'station', id: st.id });
          }}
        >
          <boxGeometry args={[st.footprint.w - 1, 0.2, st.footprint.d - 1]} />
          <meshStandardMaterial color={stationStatusColor[stations[st.id]?.status ?? 'idle']} transparent opacity={0.35} />
        </mesh>
      ))}
    </group>
  );
}

function Pieces() {
  const pieces = useTwinStore((s) => s.snapshot.pieces);
  const factory = useTwinStore((s) => s.factory);
  return (
    <group>
      {pieces
        .filter((p) => p.stage !== 'delivered' && p.status !== 'done')
        .map((p) => {
          const d = factory.pieceTypes[p.type].dims;
          return (
            <mesh key={p.id} position={[p.pos.x, p.pos.y + d.height / 2 + 0.2, p.pos.z]} rotation-y={p.rotY ?? 0}>
              <boxGeometry args={[d.length * 0.4, Math.max(0.3, d.height), d.width * 0.6]} />
              <meshStandardMaterial color={pieceColor[p.type]} />
            </mesh>
          );
        })}
    </group>
  );
}

function Cranes() {
  const cranes = useTwinStore((s) => s.snapshot.cranes);
  return (
    <group>
      {Object.values(cranes).map((c) => (
        <mesh key={c.id} position={[c.x, 8, c.z]}>
          <boxGeometry args={[1, 1, 36]} />
          <meshStandardMaterial color={c.enabled ? palette.machineYellow : palette.steel} />
        </mesh>
      ))}
    </group>
  );
}

function Trucks() {
  const trucks = useTwinStore((s) => s.snapshot.trucks);
  return (
    <group>
      {Object.values(trucks)
        .filter((t) => t.onSite)
        .map((t) => (
          <mesh key={t.id} position={[t.pos.x, 1.2, t.pos.z]} rotation-y={t.heading}>
            <boxGeometry args={[9, 2.4, 2.5]} />
            <meshStandardMaterial color={palette.accent} />
          </mesh>
        ))}
    </group>
  );
}

export default function Scene() {
  const select = useTwinStore((s) => s.select);
  return (
    <Canvas shadows dpr={[1, 2]} onPointerMissed={() => select(null)} style={{ background: palette.ground }}>
      <OrthographicCamera makeDefault position={[120, 110, 140]} zoom={7} near={-500} far={2000} />
      <OrbitControls target={[30, 0, 4]} enableRotate={false} />
      <ambientLight intensity={0.8} />
      <directionalLight position={[60, 120, 40]} intensity={1.2} />
      <Layout />
      <Pieces />
      <Cranes />
      <Trucks />
    </Canvas>
  );
}
