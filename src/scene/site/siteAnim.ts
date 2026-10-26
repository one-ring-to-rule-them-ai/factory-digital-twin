/**
 * Shared per-frame state of a site's moving parts (plain module state, no React re-renders):
 * the last laydown place of each piece (a piece on the hook keeps the place it was picked from),
 * and where the crane's load is now (workers walk to it).
 */
export interface Slot {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

const slots = new Map<string, Map<number, Slot>>();

export const siteAnim = {
  slot(siteId: string, i: number, s: Slot) {
    let m = slots.get(siteId);
    if (!m) slots.set(siteId, (m = new Map()));
    m.set(i, s);
  },
  getSlot(siteId: string, i: number): Slot | undefined {
    return slots.get(siteId)?.get(i);
  },
  /** Where the crane's load is (scene), and where it is going; null when the hook is empty. */
  load: new Map<string, { x: number; y: number; z: number; tx: number; ty: number; tz: number; phase: string } | null>(),
};
