/**
 * Concrete batching plant north of the hall: cement silos, aggregate bins, an inclined conveyor,
 * the mixer tower and a concrete bucket that shuttles into the hall when a batch is delivered.
 */
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { liveSnapshot, useTwinStore } from '@/store/useTwinStore';
import { palette, statusColor } from '@/lib/theme';
import { geo, mat } from './materials';
import { Box, Cyl } from './primitives';
import { displayed } from './registry';
import { damp, selectHandlers } from './util';

const accent = new THREE.Color(palette.accent);
const statusLight = {
  idle: statusColor.off,
  mixing: statusColor.busy,
  delivering: statusColor.ok,
  down: statusColor.bad,
} as const;

function Silo({ x, z, h = 11 }: { x: number; z: number; h?: number }) {
  return (
    <group position={[x, 0, z]}>
      {[-0.9, 0.9].flatMap((dx) =>
        [-0.9, 0.9].map((dz) => <Box key={`${dx}${dz}`} p={[dx, 0, dz]} s={[0.22, 3.2, 0.22]} m={mat.steel} />),
      )}
      <mesh position={[0, 3.6, 0]} castShadow>
        <coneGeometry args={[1.45, 1.6, 16]} />
        <primitive object={mat.white} attach="material" />
      </mesh>
      <mesh position={[0, 3.6, 0]} rotation-x={Math.PI}>
        <coneGeometry args={[1.45, 1.6, 16, 1, true]} />
        <primitive object={mat.white} attach="material" />
      </mesh>
      <Cyl p={[0, 4.4, 0]} s={[2.9, h - 4.4]} m={mat.white} />
      <Cyl p={[0, h - 2.4, 0]} s={[2.95, 0.5]} m={mat.accent} />
      <mesh position={[0, h + 0.35, 0]} castShadow>
        <coneGeometry args={[1.48, 0.7, 16]} />
        <primitive object={mat.wallDark} attach="material" />
      </mesh>
    </group>
  );
}

export default function BatchingPlant() {
  const bp = useTwinStore((s) => s.factory.batchingPlant);
  const casting = useTwinStore((s) => s.factory.stations.find((st) => st.usesConcrete) ?? s.factory.stations[0]);
  const { footprint: fp, deliveryPoint: dp } = bp;
  const towerX = fp.x + fp.w / 2 - 3.2;
  const towerZ = fp.z + 1;
  const drum = useRef<THREE.Mesh>(null);
  const bucket = useRef<THREE.Group>(null);
  const light = useRef<THREE.MeshBasicMaterial>(null);
  const shell = useMemo(() => {
    const m = mat.white.clone();
    m.emissive = new THREE.Color(0);
    return m;
  }, []);
  const bucketT = useRef(0);

  // Overhead track: tower -> through the north door -> over the casting station.
  const track = useMemo(() => {
    const end = casting ? { x: casting.footprint.x, z: casting.footprint.z } : dp;
    return [
      new THREE.Vector3(towerX - 1.6, 6.2, towerZ),
      new THREE.Vector3(dp.x, 6.2, towerZ),
      new THREE.Vector3(dp.x, 6.2, dp.z),
      new THREE.Vector3(end.x, 6.2, end.z),
    ];
  }, [towerX, towerZ, dp, casting]);
  const trackLen = useMemo(
    () => track.slice(1).reduce((s, p, i) => s + p.distanceTo(track[i]!), 0),
    [track],
  );

  useFrame((_, dt) => {
    const st = useTwinStore.getState();
    const b = liveSnapshot().batching;
    if (drum.current && b.status === 'mixing') drum.current.rotation.x += dt * 3;
    if (light.current) light.current.color.set(statusLight[b.status]);
    // Bucket: rides out while delivering, otherwise returns to the tower.
    const goal = b.status === 'delivering' ? Math.min(1, 0.15 + b.progress) : 0;
    bucketT.current += (goal - bucketT.current) * damp(2.5, dt);
    if (bucket.current) {
      let d = bucketT.current * trackLen;
      const pos = bucket.current.position.copy(track[0]!);
      for (let i = 1; i < track.length; i++) {
        const seg = track[i]!.distanceTo(track[i - 1]!);
        if (d <= seg) {
          pos.copy(track[i - 1]!).lerp(track[i]!, seg > 0 ? d / seg : 0);
          break;
        }
        d -= seg;
        pos.copy(track[i]!);
      }
    }
    const isSel = st.selection?.kind === 'batchingPlant';
    const isHov = st.hover?.kind === 'batchingPlant';
    shell.emissive.copy(accent).multiplyScalar(isSel ? 0.25 : isHov ? 0.12 : 0);
    Object.assign(displayed('batchingPlant', bp.id), {
      x: fp.x,
      y: 0.05,
      z: fp.z,
      w: fp.w + 1,
      d: fp.d + 1,
      rotY: 0,
      top: 15,
      visible: true,
    });
  });

  return (
    <group {...selectHandlers({ kind: 'batchingPlant', id: bp.id })}>
      {/* Pad */}
      <Box p={[fp.x, 0, fp.z]} s={[fp.w, 0.12, fp.d]} m={mat.wallDark} shadow={false} />
      {/* Cement silos */}
      <Silo x={fp.x - fp.w / 2 + 2} z={fp.z + 1.5} />
      <Silo x={fp.x - fp.w / 2 + 5.2} z={fp.z + 1.5} h={10} />
      {/* Aggregate bins with sand / gravel piles */}
      {[0, 1, 2].map((i) => {
        const x = fp.x - fp.w / 2 + 2 + i * 3.4;
        const z = fp.z - fp.d / 2 + 1.8;
        return (
          <group key={i}>
            <Box p={[x - 1.6, 0, z]} s={[0.3, 1.6, 3]} m={mat.concrete} />
            <mesh position={[x, 0.7, z]} castShadow material={i === 1 ? mat.gravel : mat.sand}>
              <coneGeometry args={[1.4, 1.5, 7]} />
            </mesh>
          </group>
        );
      })}
      {/* Inclined conveyor to the tower */}
      <mesh
        position={[(fp.x + towerX) / 2 + 0.5, 4, fp.z - fp.d / 2 + 2.6]}
        rotation={[0, Math.atan2(towerZ - (fp.z - fp.d / 2 + 1.8), towerX - fp.x) * -1, 0.55]}
        material={mat.steelLight}
        castShadow
      >
        <boxGeometry args={[9, 0.35, 0.9]} />
      </mesh>
      {/* Mixer tower */}
      <Box p={[towerX, 0, towerZ]} s={[4.2, 2.4, 4.2]} m={mat.steel} />
      <Box p={[towerX, 2.4, towerZ]} s={[4.6, 5.2, 4.6]} m={shell} />
      <Box p={[towerX, 7.6, towerZ]} s={[4.9, 0.6, 4.9]} m={mat.accent} />
      <Box p={[towerX - 2.32, 4.6, towerZ]} s={[0.05, 1.1, 3]} m={mat.windshield} shadow={false} />
      <mesh ref={drum} position={[towerX, 1.2, towerZ - 2.7]} rotation-z={Math.PI / 2} castShadow>
        <cylinderGeometry args={[0.8, 0.8, 2.2, 10]} />
        <primitive object={mat.yellow} attach="material" />
      </mesh>
      <mesh position={[towerX + 1.6, 8.5, towerZ + 1.6]} geometry={geo.sphere} scale={0.5}>
        <meshBasicMaterial ref={light} color={statusColor.off} toneMapped={false} />
      </mesh>
      {/* Bucket track (overhead monorail) */}
      {track.slice(1).map((p, i) => {
        const a = track[i]!;
        const len = a.distanceTo(p);
        if (len < 0.01) return null;
        const mid = a.clone().add(p).multiplyScalar(0.5);
        const ang = Math.atan2(-(p.z - a.z), p.x - a.x);
        return (
          <mesh key={i} position={[mid.x, mid.y + 0.9, mid.z]} rotation-y={ang} material={mat.steel} castShadow>
            <boxGeometry args={[len + 0.3, 0.3, 0.3]} />
          </mesh>
        );
      })}
      <group ref={bucket}>
        <Box p={[0, 0, 0]} s={[0.3, 0.9, 0.3]} m={mat.dark} />
        <mesh position={[0, -0.6, 0]} castShadow>
          <cylinderGeometry args={[0.9, 0.45, 1.3, 10]} />
          <primitive object={mat.yellow} attach="material" />
        </mesh>
      </group>
    </group>
  );
}
