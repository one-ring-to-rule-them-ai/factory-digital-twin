/**
 * The building and the laydown, drawn with instancing: per casting one solid mesh (installed pieces
 * in place, delivered pieces on the laydown) and one see-through "ghost" mesh (where every piece
 * not yet installed will go). Rebuilt only when a piece changes stage; colours follow the
 * selection and hover.
 */
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { liveSnapshot, useTwinStore } from '@/store/useTwinStore';
import { palette } from '@/lib/theme';
import type { SiteState } from '@/types/factory';
import { speckleTexture } from '../materials';
import { pickHandlers } from '../util';
import { laydownPose, laydownSlots, sitePieceColor, type SiteModel } from './siteModel';
import { siteAnim } from './siteAnim';

const solidMat = new THREE.MeshLambertMaterial({ color: '#ffffff', flatShading: true, map: speckleTexture });
const ghostMat = new THREE.MeshLambertMaterial({
  color: '#f7f4ee',
  flatShading: true,
  transparent: true,
  opacity: 0.32,
  depthWrite: false,
});
const accent = new THREE.Color(palette.orange);
const hoverTint = new THREE.Color('#f6b98f');
const ghostSel = new THREE.Color(palette.orange);
const ghostBase = new THREE.Color('#ffffff');
/** Fresh concrete being cast in place. */
const castTint = new THREE.Color('#f2a46e');

export default function Building({ model }: { model: SiteModel }) {
  const siteId = model.def.id;
  const solids = useRef<(THREE.InstancedMesh | null)[]>([]);
  const ghosts = useRef<(THREE.InstancedMesh | null)[]>([]);
  /** Which piece each instance shows, per mesh. */
  const solidIdx = useRef<number[][]>(model.byShape.map(() => []));
  const ghostIdx = useRef<number[][]>(model.byShape.map(() => []));
  const state = useRef({ version: -1, sel: '', hov: '' });
  const casting = useRef(-1);
  const simRef = useRef<unknown>(null);
  const colors = useMemo(() => model.def.pieces.map((p) => new THREE.Color(sitePieceColor[p.kind])), [model]);
  const tmp = useMemo(() => new THREE.Matrix4(), []);

  useEffect(() => {
    state.current.version = -1;
  }, [model]);

  const rebuild = (site: SiteState) => {
    const slots = laydownSlots(model, site.laydown);
    for (const [i, s] of slots) siteAnim.slot(siteId, i, s);
    model.byShape.forEach((pieces, k) => {
      const solid = solids.current[k];
      const ghost = ghosts.current[k];
      if (!solid || !ghost) return;
      const sIdx: number[] = [];
      const gIdx: number[] = [];
      for (const i of pieces) {
        const st = site.stage[i];
        // Installed, or a wall / slab being cast in place right now (tinted while the crew works).
        if (st === 'installed' || (st === 'lifting' && model.def.pieces[i]!.source === 'site')) {
          solid.setMatrixAt(sIdx.length, model.pose[i]!);
          sIdx.push(i);
          continue;
        }
        ghost.setMatrixAt(gIdx.length, model.pose[i]!);
        gIdx.push(i);
        const slot = st === 'laydown' ? slots.get(i) : undefined;
        if (slot) {
          solid.setMatrixAt(sIdx.length, laydownPose(model, i, slot, tmp));
          sIdx.push(i);
        }
      }
      solid.count = sIdx.length;
      ghost.count = gIdx.length;
      solid.instanceMatrix.needsUpdate = true;
      ghost.instanceMatrix.needsUpdate = true;
      solid.computeBoundingSphere();
      ghost.computeBoundingSphere();
      solidIdx.current[k] = sIdx;
      ghostIdx.current[k] = gIdx;
    });
  };

  const recolor = (sel: number, hov: number) => {
    model.byShape.forEach((_, k) => {
      const solid = solids.current[k];
      const ghost = ghosts.current[k];
      if (!solid || !ghost) return;
      solidIdx.current[k]!.forEach((i, n) =>
        solid.setColorAt(n, i === sel ? accent : i === hov ? hoverTint : i === casting.current ? castTint : colors[i]!),
      );
      ghostIdx.current[k]!.forEach((i, n) => ghost.setColorAt(n, i === sel || i === hov ? ghostSel : ghostBase));
      if (solid.instanceColor) solid.instanceColor.needsUpdate = true;
      if (ghost.instanceColor) ghost.instanceColor.needsUpdate = true;
    });
  };

  useFrame(() => {
    const site = liveSnapshot().sites?.[siteId];
    if (!site) return;
    const st = useTwinStore.getState();
    const idxOf = (s: typeof st.selection) => (s?.kind === 'sitePiece' && s.id.startsWith(`${siteId}:`) ? Number(s.id.split(':')[1]) : -1);
    const sel = idxOf(st.selection);
    const hov = idxOf(st.hover);
    const c = state.current;
    // A restarted sim starts its versions again: rebuild on a new sim too.
    const changed = site.version !== c.version || st.sim !== simRef.current;
    simRef.current = st.sim;
    casting.current = site.casting?.index ?? -1;
    if (changed) {
      c.version = site.version;
      rebuild(site);
    }
    if (changed || c.sel !== String(sel) || c.hov !== String(hov)) {
      c.sel = String(sel);
      c.hov = String(hov);
      recolor(sel, hov);
    }
  });

  const handlers = (list: typeof solidIdx, k: number) =>
    pickHandlers((e) => {
      const i = e.instanceId !== undefined ? list.current[k]?.[e.instanceId] : undefined;
      return i === undefined ? null : { kind: 'sitePiece', id: `${siteId}:${i}` };
    });

  return (
    <group>
      {/* Solid pieces cast baked shadows; ghosts are see-through and do not. */}
      <group userData={{ bake: true }}>
        {model.geometries.map((g, k) => (
          <instancedMesh
            key={`s${k}`}
            ref={(m) => (solids.current[k] = m)}
            args={[g, solidMat, Math.max(1, model.byShape[k]!.length)]}
            count={0}
            frustumCulled={false}
            {...handlers(solidIdx, k)}
          />
        ))}
      </group>
      {model.geometries.map((g, k) => (
        <instancedMesh
          key={`g${k}`}
          ref={(m) => (ghosts.current[k] = m)}
          args={[g, ghostMat, Math.max(1, model.byShape[k]!.length)]}
          count={0}
          frustumCulled={false}
          renderOrder={2}
          {...handlers(ghostIdx, k)}
        />
      ))}
    </group>
  );
}
