/**
 * The part of the canvas that HUD panels do not cover. Panels mark themselves with
 * `data-occlude="top" | "right" | "bottom" | "left"`; the camera frames the plant inside what is left.
 * Panels re-used inside a container marked `data-occlude-ignore` (the mobile bottom sheet, which
 * reports its own visible height) do not count.
 */

/** Canvas-relative pixels. */
export interface FreeRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const PAD = 10;

export function freeRect(canvas: HTMLElement | null, width: number, height: number): FreeRect {
  const out: FreeRect = { left: 0, top: 0, right: width, bottom: height };
  if (!canvas || typeof document === 'undefined') return out;
  const c = canvas.getBoundingClientRect();
  document.querySelectorAll<HTMLElement>('[data-occlude]').forEach((el) => {
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return;
    if (el.parentElement?.closest('[data-occlude-ignore]')) return;
    switch (el.dataset.occlude) {
      case 'top':
        out.top = Math.max(out.top, r.bottom - c.top + PAD);
        break;
      case 'bottom':
        out.bottom = Math.min(out.bottom, r.top - c.top - PAD);
        break;
      case 'right':
        out.right = Math.min(out.right, r.left - c.left - PAD);
        break;
      case 'left':
        out.left = Math.max(out.left, r.right - c.left + PAD);
        break;
    }
  });
  // Tiny windows: never frame into a sliver, fall back to the whole canvas on that axis.
  if (out.right - out.left < Math.min(320, width * 0.4)) {
    out.left = 0;
    out.right = width;
  }
  if (out.bottom - out.top < Math.min(220, height * 0.35)) {
    out.top = 0;
    out.bottom = height;
  }
  return out;
}

export const sameRect = (a: FreeRect | null, b: FreeRect, tol = 8) =>
  !!a &&
  Math.abs(a.left - b.left) < tol &&
  Math.abs(a.top - b.top) < tol &&
  Math.abs(a.right - b.right) < tol &&
  Math.abs(a.bottom - b.bottom) < tol;
