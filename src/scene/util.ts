/** Small math + interaction helpers shared by the scene modules. */
import type { ThreeEvent } from '@react-three/fiber';
import type { Selection } from '@/types/factory';
import { useTwinStore } from '@/store/useTwinStore';
import { anchorOf } from './anchors';
import { cameraFocus } from './registry';

/** Frame-rate independent smoothing factor for `lerp(target, f)`. */
export const damp = (lambda: number, dt: number) => 1 - Math.exp(-lambda * dt);

/** Smoothly turn `cur` toward `target` along the shortest arc. */
export function dampAngle(cur: number, target: number, lambda: number, dt: number) {
  const twoPi = Math.PI * 2;
  let d = (target - cur) % twoPi;
  if (d > Math.PI) d -= twoPi;
  if (d < -Math.PI) d += twoPi;
  return cur + d * damp(lambda, dt);
}

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export const sameSel = (a: Selection | null, b: Selection | null) => !!a && !!b && a.kind === b.kind && a.id === b.id;

/** Pixels moved between pointer down and up above which a click counts as a drag (camera pan). */
const DRAG_PX = 4;

type AnyEvent = ThreeEvent<MouseEvent> | ThreeEvent<PointerEvent>;

/**
 * Pointer handlers that select / hover a scene object. `resolve` maps the event to a selection
 * (e.g. using `e.instanceId` for instanced meshes); return null to let the event pass through.
 */
export function pickHandlers(resolve: (e: AnyEvent) => Selection | null) {
  return {
    onClick: (e: ThreeEvent<MouseEvent>) => {
      const sel = resolve(e);
      if (!sel) return;
      e.stopPropagation();
      const touch = (e.nativeEvent as Partial<PointerEvent>).pointerType === 'touch';
      if (e.delta > (touch ? DRAG_PX * 3 : DRAG_PX)) return;
      useTwinStore.getState().select(sel);
    },
    onPointerMove: (e: ThreeEvent<PointerEvent>) => {
      const sel = resolve(e);
      if (!sel) return;
      e.stopPropagation();
      // A finger has no hover: dragging across the plant would light up whatever it passes.
      if (e.pointerType === 'touch') return;
      useTwinStore.getState().setHover(sel);
      document.body.style.cursor = 'pointer';
    },
    onDoubleClick: (e: ThreeEvent<MouseEvent>) => {
      const sel = resolve(e);
      if (!sel) return;
      e.stopPropagation();
      const a = anchorOf(sel, useTwinStore.getState().factory);
      if (a) Object.assign(cameraFocus, { x: a.pinX ?? a.x, z: a.pinZ ?? a.z, pending: true });
    },
    onPointerOut: () => {
      useTwinStore.getState().setHover(null);
      document.body.style.cursor = '';
    },
  };
}

/** Handlers for a single fixed selection. */
export const selectHandlers = (sel: Selection) => pickHandlers(() => sel);
