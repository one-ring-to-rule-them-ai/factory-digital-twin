/**
 * The site's tower crane and the piece on its hook. One lift (from the sim): hook on at the laydown,
 * hoist clear of the building, slew round the mast, lower into place, hold while the crew fixes it.
 * Between lifts the empty hook swings back to the laydown. The jib turns with the hook; the trolley
 * runs along the jib; the cable stretches down to the hook block.
 */
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { liveSnapshot, useTwinStore } from '@/store/useTwinStore';
import { palette } from '@/lib/theme';
import { mat, speckleTexture } from '../materials';
import { BlobShadow, Box, MergeStatic } from '../primitives';
import { pickHandlers, selectHandlers } from '../util';
import { laydownPose, sitePieceColor, type SiteModel } from './siteModel';
import { siteAnim } from './siteAnim';

/** Yellow truss faces: solid yellow with darker chords and one diagonal per bay (no see-through, so no shimmer). */
const latticeTexture = (() => {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = palette.safetyYellow;
  g.fillRect(0, 0, 64, 64);
  g.strokeStyle = '#b98c0c';
  g.lineWidth = 5;
  g.beginPath();
  g.moveTo(0, 64);
  g.lineTo(64, 0);
  g.stroke();
  g.fillStyle = '#d9a514';
  g.fillRect(0, 0, 64, 6);
  g.fillRect(0, 58, 64, 6);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
})();

function latticeMat(rx: number, ry: number) {
  const map = latticeTexture.clone();
  map.repeat.set(rx, ry);
  map.needsUpdate = true;
  return new THREE.MeshLambertMaterial({ map, flatShading: true });
}

const pieceMat = new THREE.MeshLambertMaterial({ color: '#ffffff', flatShading: true, map: speckleTexture });
const sel = new THREE.Color(palette.orange);

const smooth = (p: number) => p * p * (3 - 2 * p);

const v = new THREE.Vector3();
const s1 = new THREE.Vector3(1, 1, 1);
const m4 = new THREE.Matrix4();
const box = new THREE.Box3();

export default function TowerCrane({ model }: { model: SiteModel }) {
  const { crane, height } = model.layout;
  const siteId = model.def.id;
  const base = model.layout.pit.depth;
  const jibY = crane.height;
  const mastH = jibY - base;
  const mats = useMemo(
    () => ({
      mast: latticeMat(1, mastH / 1.8),
      jib: latticeMat(crane.jib / 1.6, 1),
      counter: latticeMat(14 / 1.6, 1),
    }),
    [mastH, crane.jib],
  );
  const slew = useRef<THREE.Group>(null);
  const trolley = useRef<THREE.Group>(null);
  const cable = useRef<THREE.Mesh>(null);
  const hook = useRef<THREE.Group>(null);
  const piece = useRef<THREE.Mesh>(null);
  const pieceMatSel = useMemo(() => pieceMat.clone(), []);
  const st = useRef({
    angle: 0,
    r: 14,
    hookY: jibY - 8,
    hook: new THREE.Vector3(crane.x + 14, jibY - 8, crane.z),
    liftIndex: -1,
    from: new THREE.Vector3(),
  });

  useFrame(() => {
    const snap = liveSnapshot();
    const site = snap.sites?.[siteId];
    const s = st.current;
    const lift = site?.lift;
    const p = piece.current;
    let hookPos = s.hook;
    if (lift && p) {
      const i = lift.index;
      if (s.liftIndex !== i) {
        s.liftIndex = i;
        s.from.copy(s.hook);
      }
      const g = model.geometries[model.shapeOf[i]!]!;
      if (p.geometry !== g) p.geometry = g;
      if (!g.boundingBox) g.computeBoundingBox();
      const localC = g.boundingBox!.getCenter(new THREE.Vector3());
      const slot = siteAnim.getSlot(siteId, i) ?? { x: model.layout.laydown.x, y: 0.15, z: model.layout.laydown.z, yaw: 0 };
      const L = laydownPose(model, i, slot, new THREE.Matrix4());
      const F = model.pose[i]!;
      const qL = new THREE.Quaternion();
      const qF = new THREE.Quaternion();
      L.decompose(v, qL, s1);
      F.decompose(v, qF, s1);
      const cL = localC.clone().applyMatrix4(L);
      const cF = model.centre[i]!;
      box.copy(g.boundingBox!).applyMatrix4(L);
      const hL = (box.max.y - box.min.y) / 2;
      box.copy(g.boundingBox!).applyMatrix4(F);
      const hF = (box.max.y - box.min.y) / 2;
      const clear = height + 2.5 + Math.max(hL, hF);
      const c = new THREE.Vector3();
      const quat = new THREE.Quaternion();
      let half = hL;
      const t = smooth(Math.min(1, Math.max(0, lift.phaseProgress)));
      switch (lift.phase) {
        case 'hook':
          c.copy(cL);
          quat.copy(qL);
          break;
        case 'hoist':
          c.set(cL.x, cL.y + (clear - cL.y) * t, cL.z);
          quat.copy(qL);
          break;
        case 'slew': {
          const a0 = Math.atan2(cL.z - crane.z, cL.x - crane.x);
          let a1 = Math.atan2(cF.z - crane.z, cF.x - crane.x);
          if (a1 - a0 > Math.PI) a1 -= Math.PI * 2;
          if (a0 - a1 > Math.PI) a1 += Math.PI * 2;
          const r0 = Math.hypot(cL.x - crane.x, cL.z - crane.z);
          const r1 = Math.hypot(cF.x - crane.x, cF.z - crane.z);
          const a = a0 + (a1 - a0) * t;
          const r = r0 + (r1 - r0) * t;
          c.set(crane.x + Math.cos(a) * r, clear, crane.z + Math.sin(a) * r);
          quat.slerpQuaternions(qL, qF, t);
          half = hL + (hF - hL) * t;
          break;
        }
        case 'lower':
          c.set(cF.x, clear + (cF.y - clear) * t, cF.z);
          quat.copy(qF);
          half = hF;
          break;
        case 'fix':
          c.copy(cF);
          quat.copy(qF);
          half = hF;
          break;
      }
      // Piece pose: rotate about its own centre, then put the centre at c.
      m4.compose(c, quat, s1);
      const off = localC.clone().applyQuaternion(quat);
      m4.setPosition(c.x - off.x, c.y - off.y, c.z - off.z);
      p.matrix.copy(m4);
      p.matrixWorldNeedsUpdate = true;
      p.visible = true;
      const selNow = useTwinStore.getState().selection;
      const isSel = selNow?.kind === 'sitePiece' && selNow.id === `${siteId}:${i}`;
      pieceMatSel.color.set(isSel ? sel : sitePieceColor[model.def.pieces[i]!.kind]);
      const target = new THREE.Vector3(c.x, c.y + half + 1.4, c.z);
      if (lift.phase === 'hook') {
        // The empty hook swings back from where it was to the pick.
        const k = smooth(Math.min(1, lift.phaseProgress / 0.7));
        hookPos = s.from.clone().lerp(target, k);
      } else hookPos = target;
      siteAnim.load.set(siteId, { x: c.x, y: c.y, z: c.z, tx: cF.x, ty: cF.y - hF, tz: cF.z, phase: lift.phase });
    } else {
      if (p) p.visible = false;
      s.liftIndex = -1;
      // Empty hook rises clear and waits.
      hookPos = s.hook.clone();
      hookPos.y += (Math.min(jibY - 6, height + 5) - hookPos.y) * 0.08;
      siteAnim.load.set(siteId, null);
    }
    s.hook.copy(hookPos);
    const dx = hookPos.x - crane.x;
    const dz = hookPos.z - crane.z;
    const r = Math.max(4, Math.min(crane.jib - 1, Math.hypot(dx, dz)));
    if (Math.hypot(dx, dz) > 0.5) s.angle = Math.atan2(-dz, dx);
    if (slew.current) slew.current.rotation.y = s.angle;
    if (trolley.current) trolley.current.position.x = r;
    const drop = Math.max(0.5, jibY - 0.9 - (hookPos.y + 0.5));
    // Cable and hook live in the slewing group (origin at the jib, y = jibY).
    if (cable.current) {
      cable.current.scale.set(0.06, drop, 0.06);
      cable.current.position.set(r, -0.9 - drop / 2, 0);
    }
    if (hook.current) hook.current.position.set(r, hookPos.y + 0.3 - jibY, 0);
  });

  const J = crane.jib;
  return (
    <group>
      <group position={[crane.x, 0, crane.z]} {...selectHandlers({ kind: 'siteCrane', id: siteId })}>
        <BlobShadow w={6} d={6} />
        <group position={[0, base, 0]} userData={{ bake: true }}>
          <MergeStatic>
            {/* Foundation block and mast. */}
            <Box p={[0, 0, 0]} s={[5, 1, 5]} m={mat.concreteDark} />
          </MergeStatic>
          <mesh material={mats.mast} position={[0, 1 + (mastH - 1) / 2, 0]} scale={[1.8, mastH - 1, 1.8]}>
            <boxGeometry />
          </mesh>
        </group>
        <group ref={slew} position={[0, jibY, 0]}>
          <MergeStatic>
            {/* Slewing unit, operator cab, apex. */}
            <Box p={[0, -0.6, 0]} s={[2.6, 1.2, 2.6]} m={mat.charcoal} />
            <Box p={[1.2, -1.6, 1.5]} s={[1.8, 1.8, 1.4]} m={mat.paper} />
            <Box p={[1.95, -1.3, 1.5]} s={[0.06, 0.8, 1.2]} m={mat.windshield} />
            <Box p={[0, 0, 0]} s={[1.2, 5.5, 1.2]} m={mat.yellow} />
            {/* Counterweights at the end of the counter-jib. */}
            <Box p={[-12, -1.6, 0]} s={[2.4, 2.4, 2]} m={mat.concrete} />
          </MergeStatic>
          <mesh material={mats.jib} position={[J / 2 + 0.6, 0.55, 0]} scale={[J, 1.1, 1]}>
            <boxGeometry />
          </mesh>
          <mesh material={mats.counter} position={[-7.5, 0.4, 0]} scale={[14, 0.9, 1.8]}>
            <boxGeometry />
          </mesh>
          <group ref={trolley} position={[14, 0, 0]}>
            <Box p={[0, -0.6, 0]} s={[1.4, 0.5, 1.5]} m={mat.charcoal} />
          </group>
          <mesh ref={cable} material={mat.charcoal} raycast={() => null}>
            <boxGeometry />
          </mesh>
          <group ref={hook}>
            <Box p={[0, 0, 0]} s={[0.7, 0.8, 0.5]} m={mat.orange} />
          </group>
        </group>
      </group>
      {/* The piece on the hook, in world space. */}
      <mesh
        ref={piece}
        material={pieceMatSel}
        matrixAutoUpdate={false}
        visible={false}
        frustumCulled={false}
        {...pickHandlers(() => {
          const l = liveSnapshot().sites?.[siteId]?.lift;
          return l ? { kind: 'sitePiece', id: `${siteId}:${l.index}` } : null;
        })}
      />
    </group>
  );
}
