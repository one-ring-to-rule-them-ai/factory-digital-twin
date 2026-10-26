import { useEffect, useMemo } from 'react';
import { useTwinStore } from '@/store/useTwinStore';
import { createFloorTexture, floorColors } from './floorTexture';

/** Painted ground under the whole site, plus a plain plane to the horizon. */
export default function Ground() {
  const factory = useTwinStore((s) => s.factory);
  const { texture, area } = useMemo(() => createFloorTexture(factory), [factory]);
  useEffect(() => () => texture.dispose(), [texture]);

  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} position={[area.x, -0.05, area.z]} receiveShadow>
        <planeGeometry args={[area.w * 6, area.d * 8]} />
        <meshStandardMaterial color={floorColors.outside} roughness={1} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position={[area.x, 0, area.z]} receiveShadow>
        <planeGeometry args={[area.w, area.d]} />
        <meshStandardMaterial map={texture} roughness={0.95} />
      </mesh>
    </group>
  );
}
