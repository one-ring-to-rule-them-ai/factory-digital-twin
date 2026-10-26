/**
 * Keeps floating labels (drei <Html>) on screen on phones: a label whose anchor is near or just past
 * an edge of the free area (between the top bar and the bottom sheet) is nudged inside, so it is
 * never cut off. Labels further out are moved right off screen, so none shows half cut. The mobile HUD sets
 * `labelInsets` to the space its bars and sheet take.
 */
import * as THREE from 'three';
import { clamp } from './util';

export const labelInsets = { top: 0, right: 0, bottom: 0, left: 0 };

const v = new THREE.Vector3();
const PAD = 6;

type CalcPosition = (el: THREE.Object3D, camera: THREE.Camera, size: { width: number; height: number }) => number[];

/**
 * A `calculatePosition` for <Html center>: the label element (from `getEl`) is centred on the anchor;
 * `tagAbove` is an element drawn above it, left-aligned with it (the bottleneck tag). `reach` is how far
 * (px) past an edge the anchor may be and still be pulled in.
 */
export function onScreenPosition(getEl: () => HTMLElement | null, tagAbove?: () => HTMLElement | null, reach = 80): CalcPosition {
  return (obj, camera, size) => {
    v.setFromMatrixPosition(obj.matrixWorld).project(camera);
    const x = ((v.x + 1) / 2) * size.width;
    const y = ((1 - v.y) / 2) * size.height;
    const el = getEl();
    if (!el) return [x, y];
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const tag = tagAbove?.();
    const left = w / 2;
    const right = Math.max(w / 2, tag ? tag.offsetWidth - w / 2 : 0);
    const up = h / 2 + (tag ? tag.offsetHeight + 4 : 0);
    const down = h / 2;
    const x0 = labelInsets.left + left + PAD;
    const x1 = size.width - labelInsets.right - right - PAD;
    const y0 = labelInsets.top + up + PAD;
    const y1 = size.height - labelInsets.bottom - down - PAD;
    if (x0 > x1 || y0 > y1) return [x, y];
    if (x < x0 - reach || x > x1 + reach || y < y0 - reach || y > y1 + reach) return [-10000, -10000];
    return [clamp(x, x0, x1), clamp(y, y0, y1)];
  };
}
