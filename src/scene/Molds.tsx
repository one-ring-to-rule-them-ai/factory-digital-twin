/**
 * Molds / casting beds: a base plate plus four dark steel side rails, instanced.
 * The base plate is filled with the mold's state colour (empty, being prepared / cast, curing,
 * cured and ready to demold, down; see the legend). Molds holding a piece follow that piece;
 * free molds stack by kind in the mold store.
 *
 * A mold holding a real site piece is drawn as that casting's own form: a base plate in the state
 * colour and steel side forms following the piece's outline (src/scene/realForms.ts).
 */
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { liveSnapshot, useTwinStore } from '@/store/useTwinStore';
import { MOLD_KINDS, type MoldKind, type MoldState, type SimSnapshot } from '@/types/factory';
import { moldPhaseColor, palette } from '@/lib/theme';
import { geo } from './materials';
import { displayed, peekDisplayed, pruneDisplayed } from './registry';
import { MOLD_H } from './Pieces';
import { damp, dampAngle, pickHandlers } from './util';
import { realKeyOf, realShapes } from './realPieces';

const MAX = 160;
/** Free molds per stack in the mold store. */
const STACK_MAX = 5;
const RAIL_H = 0.28;
const RAIL_T = 0.14;

const base = Object.fromEntries(Object.entries(moldPhaseColor).map(([k, v]) => [k, new THREE.Color(v)])) as Record<
  keyof typeof moldPhaseColor,
  THREE.Color
>;
const railColor = new THREE.Color(palette.charcoal);
/** Side forms of a real piece's mold: light steel, so the piece inside reads. */
const formColor = new THREE.Color('#8d96a0');
const accent = new THREE.Color(palette.orange);

/** Which fill a mold gets. */
function baseOf(m: MoldState, ready: boolean): keyof typeof moldPhaseColor {
  if (m.status === 'down') return 'down';
  if (ready) return 'ready';
  if (m.status === 'curing') return 'curing';
  if (m.status === 'free') return 'free';
  return 'working';
}

interface Disp {
  pos: THREE.Vector3;
  rotY: number;
}

const tmp = new THREE.Object3D();
const tmpCol = new THREE.Color();
const goal = new THREE.Vector3();

export default function Molds() {
  const factory = useTwinStore((s) => s.factory);
  const dims = useMemo(() => {
    const out = {} as Record<MoldKind, { length: number; width: number }>;
    for (const k of MOLD_KINDS) {
      const d = factory.molds.find((m) => m.kind === k);
      out[k] = { length: d?.length ?? 6, width: d?.width ?? 2 };
    }
    return out;
  }, [factory]);

  /** Row (z) of each kind inside the mold store, widest first. */
  const storeRows = useMemo(() => {
    const ms = factory.layout.moldStore;
    const rows = {} as Record<MoldKind, { x: number; z: number }>;
    const gap = 0.2;
    const total = MOLD_KINDS.reduce((s, k) => s + dims[k].width, 0) + gap * (MOLD_KINDS.length - 1);
    let z = ms.z - total / 2;
    for (const k of MOLD_KINDS) {
      rows[k] = { x: ms.x - ms.w / 2 + dims[k].length / 2 + 0.4, z: z + dims[k].width / 2 };
      z += dims[k].width + gap;
    }
    return rows;
  }, [factory, dims]);

  const baseRef = useRef<THREE.InstancedMesh | null>(null);
  const railRef = useRef<THREE.InstancedMesh | null>(null);
  const ids = useRef<string[]>([]);
  const real = useMemo(() => realShapes(factory), [factory]);
  const plateRefs = useRef<Record<string, THREE.InstancedMesh>>({});
  const wallRefs = useRef<Record<string, THREE.InstancedMesh>>({});
  const formIds = useRef<Record<string, string[]>>({});
  const disp = useRef(new Map<string, Disp>());
  const materials = useMemo(
    () => ({
      base: new THREE.MeshLambertMaterial({ color: '#ffffff' }),
      rail: new THREE.MeshLambertMaterial({ color: '#ffffff' }),
    }),
    [],
  );

  useFrame((_, dt) => {
    const st = useTwinStore.getState();
    const snap: SimSnapshot = liveSnapshot();
    const baseMesh = baseRef.current;
    const railMesh = railRef.current;
    if (!baseMesh || !railMesh) return;
    const f = damp(5, dt);
    const stackLevel: Partial<Record<MoldKind, number>> = {};
    const seen = new Set<string>();
    const pieceById = new Map(snap.pieces.map((p) => [p.id, p]));
    let n = 0;
    const nForm: Record<string, number> = {};
    for (const r of real.shapes) nForm[r.key] = 0;

    for (const m of Object.values(snap.molds)) {
      if (n >= MAX) break;
      const piece = m.pieceId ? pieceById.get(m.pieceId) : undefined;
      const pd = m.pieceId ? peekDisplayed('piece', m.pieceId) : undefined;
      // A mold holding a real site piece is set up to that piece's size (side forms moved out).
      const L = Math.max(dims[m.kind].length, piece?.site && pd ? pd.w : 0);
      const W = Math.max(dims[m.kind].width, piece?.site && pd ? pd.d : 0);
      let rotY = 0;
      let follow = false;
      if (piece && pd) {
        goal.set(pd.x, Math.max(0, pd.y - MOLD_H), pd.z);
        rotY = pd.rotY;
        follow = true;
      } else if (!m.pieceId && (m.status === 'free' || (m.status === 'down' && !m.stationId))) {
        const lvl = stackLevel[m.kind] ?? 0;
        stackLevel[m.kind] = lvl + 1;
        // Stacks of at most STACK_MAX; further molds start a new stack next to it.
        const row = storeRows[m.kind];
        const col = Math.floor(lvl / STACK_MAX);
        goal.set(row.x + col * (L + 0.6), (lvl % STACK_MAX) * (MOLD_H + RAIL_H + 0.05), row.z);
      } else {
        goal.set(m.pos.x, m.y ?? 0, m.pos.z);
      }

      let d = disp.current.get(m.id);
      if (!d) {
        d = { pos: goal.clone(), rotY };
        disp.current.set(m.id, d);
      }
      const far = Math.hypot(goal.x - d.pos.x, goal.z - d.pos.z);
      if (follow || far > 90) {
        d.pos.copy(goal);
        d.rotY = rotY;
      } else {
        d.pos.lerp(goal, f);
        d.rotY = dampAngle(d.rotY, rotY, 6, dt);
      }
      const lift = follow ? 0 : Math.min(3, far * 0.4);
      const y = d.pos.y + lift;
      seen.add(m.id);

      const reg = displayed('mold', m.id);
      reg.x = d.pos.x;
      reg.y = y;
      reg.z = d.pos.z;
      reg.w = L + 0.5;
      reg.d = W + 0.5;
      reg.rotY = d.rotY;
      reg.top = y + 1.4;
      reg.visible = true;

      const isSel = st.selection?.kind === 'mold' && st.selection.id === m.id;
      const isHov = st.hover?.kind === 'mold' && st.hover.id === m.id;
      const ready =
        !!piece && ((piece.stage === 'curing' && piece.progress >= 1) || (piece.stage === 'stacking' && piece.status === 'waiting'));

      // A real site piece: its own form instead of the generic plate and rails.
      const formKey = piece ? realKeyOf(factory, piece) : undefined;
      const plateMesh = formKey ? plateRefs.current[formKey] : undefined;
      const wallMesh = formKey ? wallRefs.current[formKey] : undefined;
      if (formKey && plateMesh && wallMesh && nForm[formKey]! < plateMesh.instanceMatrix.count) {
        const shape = real.shapes.find((r) => r.key === formKey)!;
        reg.w = shape.form.length + 0.3;
        reg.d = shape.form.width + 0.3;
        const i = nForm[formKey]!;
        tmp.position.set(d.pos.x, y, d.pos.z);
        tmp.rotation.set(0, d.rotY, 0);
        tmp.scale.set(1, 1, 1);
        tmp.updateMatrix();
        plateMesh.setMatrixAt(i, tmp.matrix);
        wallMesh.setMatrixAt(i, tmp.matrix);
        tmpCol.copy(base[baseOf(m, ready)]);
        if (isSel) tmpCol.lerp(accent, 0.45);
        else if (isHov) tmpCol.lerp(accent, 0.25);
        plateMesh.setColorAt(i, tmpCol);
        wallMesh.setColorAt(i, isSel ? tmpCol.copy(formColor).lerp(accent, 0.5) : formColor);
        formIds.current[formKey]![i] = m.id;
        nForm[formKey] = i + 1;
        continue;
      }

      // Base plate.
      tmp.position.set(d.pos.x, y, d.pos.z);
      tmp.rotation.set(0, d.rotY, 0);
      tmp.scale.set(L, MOLD_H, W);
      tmp.updateMatrix();
      baseMesh.setMatrixAt(n, tmp.matrix);
      tmpCol.copy(base[baseOf(m, ready)]);
      if (isSel) tmpCol.lerp(accent, 0.45);
      else if (isHov) tmpCol.lerp(accent, 0.25);
      baseMesh.setColorAt(n, tmpCol);

      // Rails: two long sides, two ends.
      const railCol = railColor;
      const c = Math.cos(d.rotY);
      const s = Math.sin(d.rotY);
      const put = (k: number, lx: number, lz: number, sx: number, sz: number) => {
        tmp.position.set(d!.pos.x + lx * c + lz * s, y + MOLD_H, d!.pos.z - lx * s + lz * c);
        tmp.scale.set(sx, RAIL_H, sz);
        tmp.updateMatrix();
        railMesh.setMatrixAt(n * 4 + k, tmp.matrix);
        railMesh.setColorAt(n * 4 + k, railCol);
      };
      put(0, 0, W / 2 - RAIL_T / 2, L, RAIL_T);
      put(1, 0, -W / 2 + RAIL_T / 2, L, RAIL_T);
      put(2, L / 2 - RAIL_T / 2, 0, RAIL_T, W);
      put(3, -L / 2 + RAIL_T / 2, 0, RAIL_T, W);

      ids.current[n] = m.id;
      n++;
    }

    for (const r of real.shapes) {
      for (const mesh of [plateRefs.current[r.key], wallRefs.current[r.key]]) {
        if (!mesh) continue;
        mesh.count = nForm[r.key]!;
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        mesh.boundingSphere = null;
      }
    }
    baseMesh.count = n;
    railMesh.count = n * 4;
    for (const mesh of [baseMesh, railMesh]) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.boundingSphere = null;
    }
    for (const id of disp.current.keys()) if (!seen.has(id)) disp.current.delete(id);
    pruneDisplayed('mold', seen);
  });

  const handlers = pickHandlers((e) => {
    if (e.instanceId === undefined) return null;
    const id = ids.current[e.object === railRef.current ? Math.floor(e.instanceId / 4) : e.instanceId];
    return id ? { kind: 'mold', id } : null;
  });

  return (
    <group>
      <instancedMesh
        ref={(m) => {
          baseRef.current = m;
          if (m && !m.instanceColor) m.setColorAt(0, base.free);
        }}
        args={[geo.boxBase, materials.base, MAX]}
        frustumCulled={false}
        {...handlers}
      />
      <instancedMesh
        ref={(m) => {
          railRef.current = m;
          if (m && !m.instanceColor) m.setColorAt(0, railColor);
        }}
        args={[geo.boxBase, materials.rail, MAX * 4]}
        frustumCulled={false}
        {...handlers}
      />
      {real.shapes.map((r) => {
        const formHandlers = pickHandlers((e) => {
          const id = e.instanceId !== undefined ? formIds.current[r.key]?.[e.instanceId] : undefined;
          return id ? { kind: 'mold', id } : null;
        });
        return (
          <group key={r.key}>
            <instancedMesh
              ref={(m) => {
                if (!m) return;
                plateRefs.current[r.key] = m;
                formIds.current[r.key] ??= [];
                if (!m.instanceColor) m.setColorAt(0, base.working);
              }}
              args={[r.form.plate, materials.base, r.count]}
              frustumCulled={false}
              {...formHandlers}
            />
            <instancedMesh
              ref={(m) => {
                if (!m) return;
                wallRefs.current[r.key] = m;
                if (!m.instanceColor) m.setColorAt(0, railColor);
              }}
              args={[r.form.walls, materials.rail, r.count]}
              frustumCulled={false}
              {...formHandlers}
            />
          </group>
        );
      })}
    </group>
  );
}
