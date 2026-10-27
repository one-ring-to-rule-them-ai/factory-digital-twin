/**
 * Where moving things are drawn *right now* (after smoothing). Animated subsystems write here each
 * frame; markers, workers and attached items read it. Plain module state: no React re-renders.
 */
import type { Selection, SelectionKind } from '@/types/factory';

export interface Displayed {
  x: number;
  /** Base height (where a hover outline is drawn). */
  y: number;
  z: number;
  /** Outline size in local axes (w along local x, d along local z). */
  w: number;
  d: number;
  rotY: number;
  /** Height where a selection pin should sit. */
  top: number;
  visible: boolean;
  /** Optional pin location when it differs from the outline centre (e.g. a crane's trolley). */
  pinX?: number;
  pinZ?: number;
}

const entries = new Map<string, Displayed>();

const keyOf = (kind: SelectionKind, id: string) => `${kind}:${id}`;

/** Get or create the mutable entry for an entity. */
export function displayed(kind: SelectionKind, id: string): Displayed {
  const k = keyOf(kind, id);
  let e = entries.get(k);
  if (!e) {
    e = { x: 0, y: 0, z: 0, w: 1, d: 1, rotY: 0, top: 1, visible: false };
    entries.set(k, e);
  }
  return e;
}

export const peekDisplayed = (kind: SelectionKind, id: string) => entries.get(keyOf(kind, id));

/** Visit every entity drawn right now. */
export function eachDisplayed(fn: (kind: SelectionKind, id: string, d: Displayed) => void) {
  for (const [k, d] of entries) {
    const i = k.indexOf(':');
    fn(k.slice(0, i) as SelectionKind, k.slice(i + 1), d);
  }
}

/** Drop entries of `kind` whose id is not in `keep`. */
export function pruneDisplayed(kind: SelectionKind, keep: Set<string>) {
  const prefix = `${kind}:`;
  for (const k of entries.keys()) {
    if (k.startsWith(prefix) && !keep.has(k.slice(prefix.length))) entries.delete(k);
  }
}

/** Like pruneDisplayed, but only for ids starting with `idPrefix` (two scenes can share a kind). */
export function pruneDisplayedWithin(kind: SelectionKind, idPrefix: string, keep: Set<string>) {
  const prefix = `${kind}:${idPrefix}`;
  for (const k of entries.keys()) {
    if (k.startsWith(prefix) && !keep.has(k.slice(kind.length + 1))) entries.delete(k);
  }
}

/** Current hook position of each crane (smoothed), for pieces hanging from it. */
export const hookPos = new Map<string, { x: number; y: number; z: number }>();

/** Requested camera focus (e.g. after a double-click): the rig eases until this point sits in the middle of the free screen area. */
export const cameraFocus: { x: number; z: number; pending: boolean } = { x: 0, z: 0, pending: false };

/** Camera state shared with dev hooks: once the user has moved the camera, resizes no longer refit it. */
export const cameraState: { userMoved: boolean } = { userMoved: false };

/** Requests from HUD buttons and keys, picked up by the camera rig on its next frame. */
export const cameraRequest: { home: boolean; zoom: number } = { home: false, zoom: 1 };

/**
 * Hooks into the running canvas for code outside it (the HUD): `invalidate` asks for a frame when
 * the scene only renders on demand (paused).
 */
export const sceneHooks: {
  invalidate: () => void;
  /** The selectable thing drawn nearest a screen point (client px) within `radius` px, if any. */
  pickNear: (clientX: number, clientY: number, radius: number) => Selection | null;
} = { invalidate: () => {}, pickNear: () => null };
