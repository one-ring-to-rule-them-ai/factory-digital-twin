/**
 * Small tags on the real pieces being made in the plant: "C1 · Maxima" and what is happening to it
 * ("pouring 60%", "curing 40%"), with the building's colour. Shown only close up (into the mold,
 * pouring and demolding from TAG_ZOOM, the crowded curing rack from CURING_ZOOM); the selected or
 * hovered piece always has its tag.
 */
import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import { useShallow } from 'zustand/react/shallow';
import { useTwinStore } from '@/store/useTwinStore';
import type { Piece } from '@/types/factory';
import { siteColor } from '@/plan/planLook';
import { peekDisplayed } from './registry';
import { isInMold } from './Pieces';
import './scene.css';

const MAX = 40;
const TAG_ZOOM = 24;
const CURING_ZOOM = 36;
const AT_WORK = new Set(['intoMold', 'pouring', 'curing', 'stacking']);

function doing(p: Piece): string {
  const pct = `${Math.round(Math.max(0, Math.min(1, p.progress)) * 100)}%`;
  switch (p.stage) {
    case 'intoMold':
      return 'into the mold';
    case 'pouring':
      return p.status === 'inProcess' ? `pouring ${pct}` : 'waiting to pour';
    case 'curing':
      return p.progress >= 1 ? 'cured, ready' : `curing ${pct}`;
    case 'stacking':
      return 'demolding';
    default:
      return '';
  }
}

export default function PieceLabels() {
  const sites = useTwinStore((s) => s.factory.sites ?? []);
  // The real pieces at work in molds, plus the selected / hovered one (refreshed with the HUD).
  const items = useTwinStore(
    useShallow((s) => {
      const focus = new Set([s.selection, s.hover].filter((x) => x?.kind === 'piece').map((x) => x!.id));
      return s.snapshot.pieces
        // In a mold (not cages still waiting in line), or the one you point at.
        .filter((p) => p.site && ((AT_WORK.has(p.stage) && isInMold(p, s.snapshot)) || focus.has(p.id)))
        .slice(0, MAX)
        .map((p) => `${p.id}|${p.mark}|${p.site!.siteId}|${doing(p)}|${focus.has(p.id) ? 1 : 0}|${p.stage === 'curing' ? 1 : 0}`);
    }),
  );
  const groups = useRef<(THREE.Group | null)[]>([]);
  const boxes = useRef<(HTMLDivElement | null)[]>([]);

  useFrame(({ camera }) => {
    const zoom = (camera as THREE.OrthographicCamera).zoom || 1;
    items.forEach((it, i) => {
      const [id, , , , focus, curing] = it.split('|');
      const near = zoom >= (curing === '1' ? CURING_ZOOM : TAG_ZOOM);
      const d = peekDisplayed('piece', id!);
      const g = groups.current[i];
      const box = boxes.current[i];
      if (!g || !box) return;
      const show = !!d?.visible && (near || focus === '1');
      box.style.display = show ? '' : 'none';
      if (d) g.position.set(d.x, d.top + 0.2, d.z);
    });
  });

  return (
    <group>
      {items.map((it, i) => {
        const [id, mark, siteId, what] = it.split('|');
        const name = sites.find((s) => s.id === siteId)?.name ?? '';
        return (
          <group key={id} ref={(g) => void (groups.current[i] = g)}>
            <Html center zIndexRange={[18, 0]} style={{ pointerEvents: 'none' }}>
              <div className="piece-tag" ref={(b) => void (boxes.current[i] = b)} style={{ display: 'none' }}>
                <i style={{ background: siteColor(siteId!) }} />
                <b>{mark}</b>
                <span>{name}</span>
                {what && <em>{what}</em>}
              </div>
            </Html>
          </group>
        );
      })}
    </group>
  );
}
