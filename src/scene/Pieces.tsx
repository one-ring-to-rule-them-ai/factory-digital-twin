/**
 * All precast pieces, drawn with instancing (one solid + one rebar-cage mesh per piece type, plus
 * one shared mesh of bar bundles).
 *
 * Look by stage: 1 receiving -> a bundle of tagged bars; 2 cutting -> shorter cut bars;
 * 3 cage assembly -> bars waiting, then the cage on the bench; 4 into mold -> the cage (waiting in
 * the aisle, then in the mold); 5 pouring -> cage with concrete rising; curing onward -> solid concrete.
 * Positions glide toward the snapshot (with a small lift when travelling far, like a crane move);
 * pieces on trucks or crane hooks are glued to them.
 *
 * Pieces of the real building sites are drawn as their real castings, at their real size (one
 * instanced mesh per casting, src/scene/realPieces.ts), with a rebar cage shaped to the casting, and
 * tinted with their building's colour (as on the map and the plan).
 */
import { useEffect, useMemo, useRef, type MutableRefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { liveSnapshot, useTwinStore } from '@/store/useTwinStore';
import { PIECE_TYPES, type Piece, type PieceType, type SimSnapshot } from '@/types/factory';
import { CURING_COLOR, palette, pieceColor, rebarColor, statusColor } from '@/lib/theme';
import { speckleTexture } from './materials';
import { barBundleGeometry, buildPieceGeometries, visualHeight } from './pieceGeometry';
import { pieceDims, realKeyOf, realShapes } from './realPieces';
import { siteColor } from '@/plan/planLook';
import { displayed, hookPos, peekDisplayed, pruneDisplayed } from './registry';
import { ringQueue } from './ProgressRings';
import { damp, dampAngle, pickHandlers } from './util';

const MAX_PER_TYPE = 700;
const MAX_BARS = 240;
/** Height of a mold's base plate; pieces in a mold sit on top of it. */
export const MOLD_H = 0.3;
/** Truck bed height and centre (truck-local, truck faces +x). */
export const TRUCK_BED = { y: 1.35, x: -1.5 };

type Look = 'hidden' | 'bars' | 'cage' | 'cast' | 'solid';

function lookOf(p: Piece): Look {
  if (p.stage === 'planned' || p.stage === 'delivered' || p.status === 'done') return 'hidden';
  switch (p.stage) {
    case 'receiving':
    case 'cutting':
      return 'bars';
    case 'cage':
      return p.status === 'waiting' || p.status === 'moving' ? 'bars' : 'cage';
    case 'intoMold':
      return 'cage';
    case 'pouring':
      return p.status === 'inProcess' ? 'cast' : 'cage';
    default:
      return 'solid';
  }
}

/** Length of the bar bundle drawn for a piece: stock bars at receiving, shorter cut bars after. */
const barLength = (p: Piece, length: number) => Math.max(2.4, length * (p.stage === 'receiving' ? 0.55 : 0.42));

const IN_MOLD = new Set(['intoMold', 'pouring', 'curing', 'stacking']);
/** In a mold: from the moment the cage is lifted in (mold phase 'rebar') until it is lifted out. */
export const isInMold = (p: Piece, snap?: SimSnapshot) =>
  !!p.moldId && IN_MOLD.has(p.stage) && (p.stage !== 'intoMold' || snap?.molds[p.moldId]?.phase === 'rebar');

interface Disp {
  pos: THREE.Vector3;
  rotY: number;
}

const colors = {
  rework: new THREE.Color(statusColor.bad),
  accent: new THREE.Color(palette.orange),
  rebar: new THREE.Color(rebarColor),
  casting: new THREE.Color(statusColor.busy),
  curing: new THREE.Color(CURING_COLOR),
  ready: new THREE.Color(statusColor.ok),
};
// Pieces carry the colour: one strong tint per type (see the legend).
const typeColor = Object.fromEntries(PIECE_TYPES.map((t) => [t, new THREE.Color(pieceColor[t])])) as Record<
  PieceType,
  THREE.Color
>;

/** Progress rings show from this camera zoom on (and always for the selected / hovered piece or mold). */
export const RING_ZOOM = 15;

const tmpObj = new THREE.Object3D();
const tmpCol = new THREE.Color();
const target = new THREE.Vector3();

/** Where each truck-borne piece sits, in truck-local coordinates. */
function truckSlots(snap: SimSnapshot, heightOf: (p: Piece) => number) {
  const out = new Map<string, { truckId: string; y: number; i: number }>();
  for (const tr of Object.values(snap.trucks)) {
    let y = TRUCK_BED.y;
    tr.pieceIds.forEach((id, i) => {
      const p = snap.pieces.find((q) => q.id === id);
      out.set(id, { truckId: tr.id, y, i });
      y += (p ? heightOf(p) : 0.3) + 0.08;
    });
  }
  return out;
}

export default function Pieces() {
  const factory = useTwinStore((s) => s.factory);
  const geos = useMemo(() => buildPieceGeometries(factory.pieceTypes), [factory]);
  useEffect(
    () => () => Object.values(geos).forEach((g) => (g.solid.dispose(), g.cage.dispose())),
    [geos],
  );
  const heights = useMemo(
    () => Object.fromEntries(PIECE_TYPES.map((t) => [t, visualHeight(factory.pieceTypes[t])])) as Record<PieceType, number>,
    [factory],
  );
  // The real castings of the building sites (built once per factory).
  const real = useMemo(() => realShapes(factory), [factory]);
  /** Drawn height of a piece: its real height for site pieces. */
  const heightOf = (p: Piece) => (p.site ? Math.max(0.3, pieceDims(factory, p).height) : heights[p.type]);

  // Cast concrete: flat shading with a speckle map (piece UVs are in metres, so one tile is ~1.4 m).
  const solidMat = useMemo(() => {
    const map = speckleTexture.clone();
    map.repeat.set(0.7, 0.7);
    map.needsUpdate = true;
    return new THREE.MeshLambertMaterial({ color: '#ffffff', flatShading: true, map });
  }, []);
  const cageMat = useMemo(() => new THREE.MeshLambertMaterial({ color: '#ffffff' }), []);

  const barsGeo = useMemo(() => barBundleGeometry(), []);
  useEffect(() => () => barsGeo.dispose(), [barsGeo]);
  const barsRef = useRef<THREE.InstancedMesh | null>(null);
  const barsIds = useRef<string[]>([]);
  const solidRefs = useRef<Partial<Record<PieceType, THREE.InstancedMesh>>>({});
  const realRefs = useRef<Record<string, THREE.InstancedMesh>>({});
  const realIds = useRef<Record<string, string[]>>({});
  const realCageRefs = useRef<Record<string, THREE.InstancedMesh>>({});
  const realCageIds = useRef<Record<string, string[]>>({});
  /** Concrete tinted with each building's colour. */
  const siteTint = useMemo(() => {
    const out: Record<string, THREE.Color> = {};
    // Concrete first; just a hint of the building's colour (the tag and the card say which building).
    for (const d of factory.sites ?? []) out[d.id] = new THREE.Color('#d6d1c8').lerp(new THREE.Color(siteColor(d.id)), 0.22);
    return out;
  }, [factory]);
  const cageRefs = useRef<Partial<Record<PieceType, THREE.InstancedMesh>>>({});
  /** instanceId -> piece id, per mesh. */
  const solidIds = useRef<Record<PieceType, string[]>>(Object.fromEntries(PIECE_TYPES.map((t) => [t, []])) as never);
  const cageIds = useRef<Record<PieceType, string[]>>(Object.fromEntries(PIECE_TYPES.map((t) => [t, []])) as never);
  const disp = useRef(new Map<string, Disp>());

  useFrame((state, dt) => {
    const st = useTwinStore.getState();
    const snap = liveSnapshot();
    const near = ((state.camera as THREE.OrthographicCamera).zoom || 1) >= RING_ZOOM;
    const sel = st.selection;
    const hov = st.hover;
    const f = damp(5, dt);
    const slots = truckSlots(snap, heightOf);
    const carried = new Map<string, string>();
    for (const c of Object.values(snap.cranes)) if (c.carryingPieceId) carried.set(c.carryingPieceId, c.id);

    let nBars = 0;
    const nSolid: Record<string, number> = {};
    const nCage: Record<string, number> = {};
    for (const t of PIECE_TYPES) {
      nSolid[t] = 0;
      nCage[t] = 0;
    }
    const nReal: Record<string, number> = {};
    const nRealCage: Record<string, number> = {};
    for (const r of real.shapes) {
      nReal[r.key] = 0;
      nRealCage[r.key] = 0;
    }
    const seen = new Set<string>();

    for (const p of snap.pieces) {
      const spec = factory.pieceTypes[p.type];
      const dims = pieceDims(factory, p);
      const realKey = realKeyOf(factory, p);
      const hp = heightOf(p);
      let look = lookOf(p);
      let attached = false;
      let rotY = p.rotY ?? 0;
      const slot = slots.get(p.id);
      const craneId = carried.get(p.id);
      if (slot) {
        const tr = snap.trucks[slot.truckId];
        const td = peekDisplayed('truck', slot.truckId);
        if (!tr?.onSite || !td?.visible) look = 'hidden';
        else {
          const lx = TRUCK_BED.x;
          const c = Math.cos(td.rotY);
          const s = Math.sin(td.rotY);
          target.set(td.x + lx * c, slot.y, td.z - lx * s);
          rotY = td.rotY;
          attached = true;
        }
      } else if (craneId && hookPos.has(craneId)) {
        const h = hookPos.get(craneId)!;
        target.set(h.x, Math.max(0, h.y - 0.9 - hp), h.z);
        attached = true;
      } else {
        target.set(p.pos.x, p.pos.y + (isInMold(p, snap) ? MOLD_H : 0), p.pos.z);
      }

      // Smooth display state.
      let d = disp.current.get(p.id);
      if (!d) {
        d = { pos: target.clone(), rotY };
        disp.current.set(p.id, d);
      }
      const far = Math.hypot(target.x - d.pos.x, target.z - d.pos.z);
      if (attached || far > 90) {
        d.pos.copy(target);
        d.rotY = rotY;
      } else {
        d.pos.lerp(target, f);
        d.rotY = dampAngle(d.rotY, rotY, 6, dt);
      }
      const lift = attached ? 0 : Math.min(3.5, far * 0.4);
      seen.add(p.id);

      const bars = look === 'bars';
      const h = bars ? 0.3 : look === 'solid' || look === 'cast' ? hp : hp * 0.8;
      const reg = displayed('piece', p.id);
      reg.x = d.pos.x;
      reg.y = d.pos.y + lift;
      reg.z = d.pos.z;
      reg.w = (bars ? barLength(p, dims.length) : dims.length) + 0.6;
      reg.d = (bars ? 0.5 : dims.width) + 0.6;
      reg.rotY = d.rotY;
      reg.top = reg.y + h + 0.4;
      reg.visible = look !== 'hidden';
      if (look === 'hidden') continue;

      const isSel = sel?.kind === 'piece' && sel.id === p.id;
      const isHov = hov?.kind === 'piece' && hov.id === p.id;
      const tint = (base: THREE.Color) => {
        tmpCol.copy(base);
        if (p.status === 'rework') tmpCol.lerp(colors.rework, 0.45);
        if (isSel) tmpCol.lerp(colors.accent, 0.4);
        else if (isHov) tmpCol.lerp(colors.accent, 0.22);
        return tmpCol;
      };

      tmpObj.position.set(d.pos.x, d.pos.y + lift, d.pos.z);
      tmpObj.rotation.set(0, d.rotY, 0);

      if (bars) {
        const mesh = barsRef.current;
        if (mesh && nBars < MAX_BARS) {
          tmpObj.scale.set(barLength(p, dims.length), 1, 1);
          tmpObj.updateMatrix();
          mesh.setMatrixAt(nBars, tmpObj.matrix);
          mesh.setColorAt(nBars, tint(colors.rebar));
          barsIds.current[nBars] = p.id;
          nBars += 1;
        }
        continue;
      }

      if ((look === 'cage' || look === 'cast') && realKey) {
        // The cage shaped to the real casting.
        const mesh = realCageRefs.current[realKey];
        const i = nRealCage[realKey]!;
        if (mesh && i < mesh.instanceMatrix.count) {
          tmpObj.scale.set(1, 1, 1);
          tmpObj.updateMatrix();
          mesh.setMatrixAt(i, tmpObj.matrix);
          mesh.setColorAt(i, tint(colors.rebar));
          realCageIds.current[realKey]![i] = p.id;
          nRealCage[realKey] = i + 1;
        }
      } else if (look === 'cage' || look === 'cast') {
        const mesh = cageRefs.current[p.type];
        const i = nCage[p.type]!;
        if (mesh && i < MAX_PER_TYPE) {
          // A site piece's cage: the type's cage stretched to the real size.
          if (realKey) tmpObj.scale.set(dims.length / spec.dims.length, hp / heights[p.type], dims.width / spec.dims.width);
          else tmpObj.scale.set(1, 1, 1);
          tmpObj.updateMatrix();
          mesh.setMatrixAt(i, tmpObj.matrix);
          mesh.setColorAt(i, tint(colors.rebar));
          cageIds.current[p.type][i] = p.id;
          nCage[p.type] = i + 1;
        }
      }
      if ((look === 'solid' || look === 'cast') && realKey) {
        const mesh = realRefs.current[realKey];
        const i = nReal[realKey]!;
        if (mesh && i < mesh.instanceMatrix.count) {
          const fill = look === 'cast' ? Math.max(0.08, Math.min(1, p.progress)) : 1;
          tmpObj.scale.set(1, fill, 1);
          tmpObj.updateMatrix();
          mesh.setMatrixAt(i, tmpObj.matrix);
          mesh.setColorAt(i, tint(siteTint[p.site!.siteId] ?? typeColor[p.type]));
          realIds.current[realKey]![i] = p.id;
          nReal[realKey] = i + 1;
        }
      } else if (look === 'solid' || look === 'cast') {
        const mesh = solidRefs.current[p.type];
        const i = nSolid[p.type]!;
        if (mesh && i < MAX_PER_TYPE) {
          const fill = look === 'cast' ? Math.max(0.08, Math.min(1, p.progress)) : 1;
          tmpObj.scale.set(1, fill, 1);
          tmpObj.updateMatrix();
          mesh.setMatrixAt(i, tmpObj.matrix);
          mesh.setColorAt(i, tint(typeColor[p.type]));
          solidIds.current[p.type][i] = p.id;
          nSolid[p.type] = i + 1;
        }
      }

      // Progress rings: casting (orange), curing (steel blue), ready to demold (green). Close up they lie
      // flat on the piece; zoomed out only the selected / hovered one shows, floating above it.
      const ready = (p.stage === 'curing' && p.progress >= 1) || (p.stage === 'stacking' && p.status === 'waiting');
      const focus = isSel || isHov || (!!p.moldId && (sel?.kind === 'mold' && sel.id === p.moldId));
      if ((near || focus) && (look === 'cast' || (p.stage === 'curing' && p.status !== 'moving') || ready)) {
        ringQueue.push({
          x: d.pos.x,
          y: d.pos.y + lift + h + (near ? 0.06 : 1.6),
          z: d.pos.z,
          progress: ready ? 1 : Math.max(0.02, Math.min(1, p.progress)),
          color: ready ? colors.ready : look === 'cast' ? colors.casting : colors.curing,
          flat: near,
        });
      }
    }

    for (const t of PIECE_TYPES) {
      for (const [mesh, n] of [
        [solidRefs.current[t], nSolid[t]!],
        [cageRefs.current[t], nCage[t]!],
      ] as const) {
        if (!mesh) continue;
        mesh.count = n;
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        mesh.boundingSphere = null; // recomputed lazily for raycasting
      }
    }
    for (const r of real.shapes) {
      for (const [mesh, count] of [
        [realRefs.current[r.key], nReal[r.key]!],
        [realCageRefs.current[r.key], nRealCage[r.key]!],
      ] as const) {
        if (!mesh) continue;
        mesh.count = count;
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        mesh.boundingSphere = null;
      }
    }
    const bm = barsRef.current;
    if (bm) {
      bm.count = nBars;
      bm.instanceMatrix.needsUpdate = true;
      if (bm.instanceColor) bm.instanceColor.needsUpdate = true;
      bm.boundingSphere = null;
    }
    for (const id of disp.current.keys()) if (!seen.has(id)) disp.current.delete(id);
    pruneDisplayed('piece', seen);
  }, -1);

  const handlers = (ids: MutableRefObject<Record<PieceType, string[]>>, t: PieceType) =>
    pickHandlers((e) => {
      const id = e.instanceId !== undefined ? ids.current[t][e.instanceId] : undefined;
      return id ? { kind: 'piece', id } : null;
    });

  return (
    <group>
      <instancedMesh
        ref={(m) => {
          barsRef.current = m;
          if (m && !m.instanceColor) m.setColorAt(0, colors.rebar);
        }}
        args={[barsGeo, cageMat, MAX_BARS]}
        frustumCulled={false}
        {...pickHandlers((e) => {
          const id = e.instanceId !== undefined ? barsIds.current[e.instanceId] : undefined;
          return id ? { kind: 'piece', id } : null;
        })}
      />
      {PIECE_TYPES.map((t) => (
        <group key={t}>
          <instancedMesh
            ref={(m) => {
              if (m) {
                solidRefs.current[t] = m;
                if (!m.instanceColor) m.setColorAt(0, typeColor[t]);
              }
            }}
            args={[geos[t].solid, solidMat, MAX_PER_TYPE]}
            frustumCulled={false}
            {...handlers(solidIds, t)}
          />
          <instancedMesh
            ref={(m) => {
              if (m) {
                cageRefs.current[t] = m;
                if (!m.instanceColor) m.setColorAt(0, colors.rebar);
              }
            }}
            args={[geos[t].cage, cageMat, MAX_PER_TYPE]}
            frustumCulled={false}
            {...handlers(cageIds, t)}
          />
        </group>
      ))}
      {real.shapes.map((r) => (
        <instancedMesh
          key={`cage-${r.key}`}
          ref={(m) => {
            if (m) {
              realCageRefs.current[r.key] = m;
              realCageIds.current[r.key] ??= [];
              if (!m.instanceColor) m.setColorAt(0, colors.rebar);
            }
          }}
          args={[r.form.cage, cageMat, r.count]}
          frustumCulled={false}
          {...pickHandlers((e) => {
            const id = e.instanceId !== undefined ? realCageIds.current[r.key]?.[e.instanceId] : undefined;
            return id ? { kind: 'piece', id } : null;
          })}
        />
      ))}
      {real.shapes.map((r) => (
        <instancedMesh
          key={r.key}
          ref={(m) => {
            if (m) {
              realRefs.current[r.key] = m;
              realIds.current[r.key] ??= [];
              if (!m.instanceColor) m.setColorAt(0, colors.rebar);
            }
          }}
          args={[r.geometry, solidMat, r.count]}
          frustumCulled={false}
          {...pickHandlers((e) => {
            const id = e.instanceId !== undefined ? realIds.current[r.key]?.[e.instanceId] : undefined;
            return id ? { kind: 'piece', id } : null;
          })}
        />
      ))}
    </group>
  );
}
