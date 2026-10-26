/**
 * Paints the ground once onto a canvas: roads, the concrete hall slab, painted station bays with
 * stencilled step numbers, flow arrows, yard slots, parking bays and floor text. One texture = one
 * draw call for all the markings.
 */
import * as THREE from 'three';
import type { FactoryDef, Footprint, Vec2 } from '@/types/factory';

export interface FloorArea {
  texture: THREE.CanvasTexture;
  /** World rectangle the texture covers. */
  area: Footprint;
}

const PPM = 10; // pixels per metre
const MARGIN = 34; // metres of painted ground around the site bounds

export const floorColors = {
  // The outside ground is a step darker than the hall slab, so the hall reads as one bright slab.
  outside: '#d9d4cc',
  hallFloor: '#ebe7e0',
  hallGrid: 'rgba(120, 110, 95, 0.12)',
  yard: '#e2ded6',
  road: '#bdb8b0',
  roadEdge: '#f4f1ea',
  zoneLine: '#e3ac16',
  arrow: 'rgba(238, 106, 31, 0.6)',
  returnArrow: 'rgba(90, 84, 76, 0.35)',
  text: 'rgba(80, 74, 66, 0.5)',
  stencil: 'rgba(58, 56, 53, 0.13)',
} as const;

export function createFloorTexture(factory: FactoryDef): FloorArea {
  const { bounds, hall, yard, moldStore, yardSlots, truckBay, truckParking, roads, flowPath, moldReturnPath } =
    factory.layout;
  const area: Footprint = { x: bounds.x, z: bounds.z, w: bounds.w + MARGIN * 2, d: bounds.d + MARGIN * 2 };
  const minX = area.x - area.w / 2;
  const minZ = area.z - area.d / 2;

  const canvas = document.createElement('canvas');
  canvas.width = Math.round(area.w * PPM);
  canvas.height = Math.round(area.d * PPM);
  const ctx = canvas.getContext('2d')!;

  // World metres -> canvas pixels. Canvas row 0 is world z = minZ (see Ground plane rotation).
  const px = (x: number) => (x - minX) * PPM;
  const pz = (z: number) => (z - minZ) * PPM;
  const m = (v: number) => v * PPM;

  const rect = (fp: Footprint, fill: string) => {
    ctx.fillStyle = fill;
    ctx.fillRect(px(fp.x - fp.w / 2), pz(fp.z - fp.d / 2), m(fp.w), m(fp.d));
  };
  const roundRect = (fp: Footprint, r: number) => {
    ctx.beginPath();
    ctx.roundRect(px(fp.x - fp.w / 2), pz(fp.z - fp.d / 2), m(fp.w), m(fp.d), m(r));
  };
  const polyline = (pts: Vec2[]) => {
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(px(p.x), pz(p.z)) : ctx.moveTo(px(p.x), pz(p.z))));
  };
  const text = (s: string, at: Vec2, size: number, color: string = floorColors.text, rot = 0) => {
    ctx.save();
    ctx.translate(px(at.x), pz(at.z));
    ctx.rotate(rot);
    ctx.font = `700 ${m(size)}px Inter, system-ui, sans-serif`;
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.letterSpacing = `${m(size * 0.12)}px`;
    ctx.fillText(s, 0, 0);
    ctx.restore();
  };
  /** Chevrons every `step` metres along a polyline. */
  const chevrons = (pts: Vec2[], color: string, step = 5, size = 0.9) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = m(0.35);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i]!;
      const b = pts[i + 1]!;
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      if (len < 0.01) continue;
      const ux = (b.x - a.x) / len;
      const uz = (b.z - a.z) / len;
      for (let s = step / 2; s < len; s += step) {
        const cx = a.x + ux * s;
        const cz = a.z + uz * s;
        ctx.beginPath();
        ctx.moveTo(px(cx - ux * size - uz * size), pz(cz - uz * size + ux * size));
        ctx.lineTo(px(cx), pz(cz));
        ctx.lineTo(px(cx - ux * size + uz * size), pz(cz - uz * size - ux * size));
        ctx.stroke();
      }
    }
  };

  // Base ground with a faint large grid.
  ctx.fillStyle = floorColors.outside;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = 'rgba(120, 110, 95, 0.08)';
  ctx.lineWidth = 1;
  for (let x = Math.ceil(minX / 10) * 10; x < minX + area.w; x += 10) {
    ctx.beginPath();
    ctx.moveTo(px(x), 0);
    ctx.lineTo(px(x), canvas.height);
    ctx.stroke();
  }
  for (let z = Math.ceil(minZ / 10) * 10; z < minZ + area.d; z += 10) {
    ctx.beginPath();
    ctx.moveTo(0, pz(z));
    ctx.lineTo(canvas.width, pz(z));
    ctx.stroke();
  }

  // Roads: light asphalt, white edges, dashed centre line.
  const ROAD_W = 7;
  for (const road of roads) {
    polyline(road);
    ctx.strokeStyle = floorColors.road;
    ctx.lineWidth = m(ROAD_W);
    ctx.lineCap = 'butt';
    ctx.stroke();
  }
  for (const road of roads) {
    polyline(road);
    ctx.strokeStyle = floorColors.roadEdge;
    ctx.lineWidth = m(0.25);
    ctx.setLineDash([m(3), m(3)]);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Yard paving + stack slots.
  rect(yard, floorColors.yard);
  ctx.strokeStyle = 'rgba(120, 110, 95, 0.3)';
  ctx.lineWidth = m(0.12);
  for (const s of yardSlots) {
    ctx.strokeRect(px(s.x - 2.6), pz(s.z - 1.6), m(5.2), m(3.2));
  }

  // Hall floor with the column grid.
  rect(hall, floorColors.hallFloor);
  ctx.strokeStyle = floorColors.hallGrid;
  ctx.lineWidth = m(0.1);
  for (let x = hall.x - hall.w / 2; x <= hall.x + hall.w / 2 + 0.01; x += 8) {
    ctx.beginPath();
    ctx.moveTo(px(x), pz(hall.z - hall.d / 2));
    ctx.lineTo(px(x), pz(hall.z + hall.d / 2));
    ctx.stroke();
  }

  // Central aisle (mold return lane): yellow edge lines.
  const aisleZ = moldReturnPath[0]?.z ?? hall.z;
  ctx.strokeStyle = floorColors.zoneLine;
  ctx.lineWidth = m(0.18);
  for (const dz of [-2.4, 2.4]) {
    ctx.beginPath();
    ctx.moveTo(px(hall.x - hall.w / 2 + 2), pz(aisleZ + dz));
    ctx.lineTo(px(hall.x + hall.w / 2 - 2), pz(aisleZ + dz));
    ctx.stroke();
  }

  // Pedestrian walkway along the open south side: green painted strip with white edges.
  {
    const zw = hall.z + hall.d / 2 - 2.2;
    ctx.fillStyle = 'rgba(63, 138, 87, 0.16)';
    ctx.fillRect(px(hall.x - hall.w / 2 + 1.5), pz(zw - 0.8), m(hall.w - 3), m(1.6));
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.lineWidth = m(0.12);
    for (const dz of [-0.8, 0.8]) {
      ctx.beginPath();
      ctx.moveTo(px(hall.x - hall.w / 2 + 1.5), pz(zw + dz));
      ctx.lineTo(px(hall.x + hall.w / 2 - 1.5), pz(zw + dz));
      ctx.stroke();
    }
  }

  // Painted bays: dashed safety-yellow outline, and the step number stencilled big in a corner.
  const bays = [...factory.stations.map((s) => ({ fp: s.footprint, step: s.step })), { fp: moldStore, step: 0 }];
  for (const { fp, step } of bays) {
    roundRect({ ...fp, w: fp.w - 0.8, d: fp.d - 0.8 }, 0.4);
    ctx.fillStyle = 'rgba(58, 56, 53, 0.035)';
    ctx.fill();
    ctx.strokeStyle = floorColors.zoneLine;
    ctx.lineWidth = m(0.2);
    ctx.setLineDash([m(1.2), m(0.7)]);
    ctx.stroke();
    ctx.setLineDash([]);
    if (step > 0) {
      const size = Math.min(5, fp.d * 0.42, fp.w * 0.42);
      ctx.save();
      ctx.font = `900 ${m(size)}px Inter, system-ui, sans-serif`;
      ctx.fillStyle = floorColors.stencil;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(String(step), px(fp.x - fp.w / 2 + 1.2), pz(fp.z - fp.d / 2 + 1));
      ctx.restore();
    }
  }

  // Truck bay: hatched box.
  const bay: Footprint = { x: truckBay.x, z: truckBay.z, w: 14, d: 5 };
  ctx.save();
  roundRect(bay, 0.3);
  ctx.clip();
  ctx.strokeStyle = 'rgba(227, 172, 22, 0.55)';
  ctx.lineWidth = m(0.3);
  for (let x = bay.x - bay.w; x < bay.x + bay.w; x += 1.4) {
    ctx.beginPath();
    ctx.moveTo(px(x), pz(bay.z + bay.d / 2));
    ctx.lineTo(px(x + bay.d), pz(bay.z - bay.d / 2));
    ctx.stroke();
  }
  ctx.restore();
  roundRect(bay, 0.3);
  ctx.strokeStyle = floorColors.zoneLine;
  ctx.lineWidth = m(0.25);
  ctx.stroke();

  // Truck parking bays.
  ctx.strokeStyle = floorColors.zoneLine;
  ctx.lineWidth = m(0.2);
  for (const p of truckParking) {
    ctx.strokeRect(px(p.x - 3.2), pz(p.z - 2.5), m(6.4), m(5));
  }

  // Flow arrows (main route) and mold return arrows.
  chevrons(flowPath, floorColors.arrow, 4.5, 0.8);
  chevrons(moldReturnPath, floorColors.returnArrow, 5, 0.7);

  // Floor text.
  text('MOLD STORE', { x: moldStore.x, z: moldStore.z + moldStore.d / 2 + 1.6 }, 1.3);
  text('MOLD RETURN', { x: hall.x + 6, z: aisleZ }, 1.1);
  // Kept clear of the floating station labels (which sit at the south edge of each zone).
  text('STACKING YARD', { x: yard.x, z: yard.z - yard.d / 2 + 2.4 }, 2.2);
  if (factory.layout.rebarDock) {
    const d = factory.layout.rebarDock.at;
    text('REBAR DELIVERIES', { x: d.x - 6.5, z: d.z + 1 }, 1.0, floorColors.text, -Math.PI / 2);
  }
  text('LOADING BAY', { x: truckBay.x, z: truckBay.z - bay.d / 2 - 1.3 }, 1.2);
  if (truckParking.length) {
    const xs = truckParking.map((p) => p.x);
    text('TRUCK PARKING', { x: (Math.min(...xs) + Math.max(...xs)) / 2, z: truckParking[0]!.z + 4 }, 1.2);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  return { texture, area };
}

