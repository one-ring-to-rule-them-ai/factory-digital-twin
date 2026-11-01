/**
 * The client's plant hall as they laid it out themselves: files/საწარმო • 3D განლაგება.html, the
 * JSON in `window.__FACTORY_INITIAL__` (version 2, millimetres). x runs across the hall (0 to its
 * width), y along it (0 to its length); x, y are each object's centre. A mold ("frame") lies along
 * its own x before turning by `angle` degrees (90: along the hall); every other object has its
 * width across and its length along the hall before turning. Copied as it is (rounded to the mm), the
 * names in English; src/data/realHall.test.ts checks it against the file.
 */

export type HallObjectType = 'frame' | 'fachwerk' | 'socket' | 'core' | 'road' | 'zone' | 'rails';

export interface HallObject {
  id: string;
  type: HallObjectType;
  name: string;
  x: number;
  y: number;
  angle: number;
  /** Molds (frame): the column section (core) inside the frame, and its length. */
  params?: { frame_width: number; frame_height: number; core_width: number; core_height: number; length: number };
  width?: number;
  length?: number;
  height?: number;
  /** Roads with a bend: points relative to (x, y). */
  path?: [number, number][];
}

export const REAL_HALL: { building: { width: number; length: number }; objects: HallObject[] } = {
  building: { width: 18000, length: 108000 },
  objects: [
    { id: 'M1', type: 'frame', name: 'Column 80×80 — 20 m · #1', x: -21190, y: 10032, angle: 90, params: { frame_width: 965, frame_height: 1330, core_width: 800, core_height: 800, length: 20000 } },
    { id: 'M2', type: 'frame', name: 'Column 80×80 — 20 m · #2', x: -15477, y: 9337, angle: 90, params: { frame_width: 965, frame_height: 1330, core_width: 800, core_height: 800, length: 20000 } },
    { id: 'M3', type: 'frame', name: 'Column 60×60 — 14 m · #1', x: 1300, y: 22296, angle: 90, params: { frame_width: 765, frame_height: 1130, core_width: 600, core_height: 600, length: 14000 } },
    { id: 'M4', type: 'frame', name: 'Column 60×60 — 14 m · #2', x: 1300, y: 7296, angle: 90, params: { frame_width: 765, frame_height: 1130, core_width: 600, core_height: 600, length: 14000 } },
    { id: 'M5', type: 'frame', name: 'Column 70×70 — 14 m · #1', x: 10000, y: 38336, angle: 90, params: { frame_width: 865, frame_height: 1230, core_width: 700, core_height: 700, length: 14000 } },
    { id: 'M6', type: 'frame', name: 'Column 70×70 — 14 m · #2', x: 7600, y: 23336, angle: 90, params: { frame_width: 865, frame_height: 1230, core_width: 700, core_height: 700, length: 14000 } },
    { id: 'M7', type: 'frame', name: 'Column 60×50 — 14 m · #1', x: 7600, y: 38336, angle: 90, params: { frame_width: 665, frame_height: 1130, core_width: 500, core_height: 600, length: 14000 } },
    { id: 'M8', type: 'frame', name: 'Column 60×50 — 14 m · #2', x: 10000, y: 23336, angle: 270, params: { frame_width: 665, frame_height: 1130, core_width: 500, core_height: 600, length: 14000 } },
    { id: 'M9', type: 'frame', name: 'Column 60×60 — 18 m · #1', x: 16700, y: 46090, angle: 90, params: { frame_width: 765, frame_height: 1130, core_width: 600, core_height: 600, length: 18000 } },
    { id: 'M10', type: 'frame', name: 'Column 60×60 — 18 m · #2', x: 16725, y: 27090, angle: 90, params: { frame_width: 765, frame_height: 1130, core_width: 600, core_height: 600, length: 18000 } },
    { id: 'M11', type: 'frame', name: 'Column 60×60 — 16 m · #1', x: 1358, y: 54824, angle: 90, params: { frame_width: 765, frame_height: 1130, core_width: 600, core_height: 600, length: 16000 } },
    { id: 'M12', type: 'frame', name: 'Column 60×60 — 16 m · #2', x: 1300, y: 38296, angle: 90, params: { frame_width: 765, frame_height: 1130, core_width: 600, core_height: 600, length: 16000 } },
    { id: 'F1', type: 'fachwerk', name: 'Fachwerk · 4 grooves', x: 8401, y: 53864, angle: 0, width: 2000, length: 14000, height: 600 },
    { id: 'S1', type: 'socket', name: 'Socket 1', x: 14800, y: 3200, angle: 0, width: 1400, length: 1400, height: 1300 },
    { id: 'S2', type: 'socket', name: 'Socket 2', x: 14800, y: 7100, angle: 0, width: 1400, length: 1400, height: 1300 },
    { id: 'S3', type: 'socket', name: 'Socket 3', x: 14800, y: 11000, angle: 0, width: 1400, length: 1400, height: 1300 },
    { id: 'S4', type: 'socket', name: 'Socket 4', x: 16400, y: 14900, angle: 0, width: 1400, length: 1400, height: 1300 },
    { id: 'C1', type: 'core', name: 'Socket core 1', x: 17134, y: 5436, angle: 0, width: 1000, length: 1000, height: 1300 },
    { id: 'C2', type: 'core', name: 'Socket core 2', x: 16919, y: 12852, angle: 0, width: 1000, length: 1000, height: 1300 },
    { id: 'C3', type: 'core', name: 'Socket core 3', x: 17021, y: 1644, angle: 0, width: 1000, length: 1000, height: 1300 },
    { id: 'C4', type: 'core', name: 'Socket core 4', x: 17014, y: 8661, angle: 0, width: 1000, length: 1000, height: 1300 },
    { id: 'R1', type: 'road', name: 'Road 1 · door 6 m', x: 4590, y: 54049, angle: 0, width: 4000, length: 108000, height: 0 },
    {
      id: 'R2',
      type: 'road',
      name: 'Road 2 · with a bend',
      x: 10881,
      y: 54000,
      angle: 0,
      width: 4000,
      length: 108000,
      height: 0,
      path: [
        [-2481, -54000],
        [-2481, -44962],
        [2481, -40000],
        [2481, 54000],
      ],
    },
    { id: 'W1', type: 'zone', name: 'Work zone · 30 m', x: 9000, y: 76426, angle: 0, width: 18000, length: 30000, height: 0 },
    { id: 'T1', type: 'rails', name: 'Rails · pair', x: 4585, y: 54187, angle: 0, width: 1600, length: 108000, height: 0 },
  ],
};
