/**
 * Shared materials, textures and geometries (created once, reused everywhere).
 *
 * The look is flat-shaded low-poly with cheap Lambert lighting and no real-time shadows: soft
 * contact shading is baked once into the floor (see BakedShadows.tsx), moving things carry a
 * blob shadow. Concrete gets a tiny tileable speckle texture; crane ends get hazard stripes.
 */
import * as THREE from 'three';
import { palette } from '@/lib/theme';

function canvasTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, repeat = true) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

/** Light speckle on white, multiplied with a colour: cast concrete. 64 px, seeded, tileable. */
export const speckleTexture = canvasTexture(64, 64, (g) => {
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, 64, 64);
  let s = 11;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 260; i++) {
    const v = 200 + Math.floor(rnd() * 45);
    g.fillStyle = `rgb(${v},${v - 2},${v - 6})`;
    g.fillRect(Math.floor(rnd() * 64), Math.floor(rnd() * 64), 1 + Math.floor(rnd() * 2), 1);
  }
});

/** Yellow / black diagonal hazard stripes; one tile is one stripe pair. */
export const hazardTexture = canvasTexture(32, 32, (g) => {
  g.fillStyle = palette.safetyYellow;
  g.fillRect(0, 0, 32, 32);
  g.fillStyle = '#26241f';
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(16, 0);
  g.lineTo(0, 16);
  g.closePath();
  g.moveTo(32, 0);
  g.lineTo(32, 16);
  g.lineTo(16, 32);
  g.lineTo(0, 32);
  g.closePath();
  g.fill();
});

/** A row of precast wall panels: speckled concrete with a dark joint at the left edge. One tile = one panel. */
export const wallPanelTexture = canvasTexture(64, 64, (g) => {
  g.drawImage(speckleTexture.image as HTMLCanvasElement, 0, 0);
  g.fillStyle = 'rgba(60, 55, 48, 0.45)';
  g.fillRect(0, 0, 2, 64);
  g.fillStyle = 'rgba(255, 255, 255, 0.5)';
  g.fillRect(2, 0, 1, 64);
});

const lambert = (color: string, extra: THREE.MeshLambertMaterialParameters = {}) =>
  new THREE.MeshLambertMaterial({ color, flatShading: true, ...extra });

/** A material whose map repeats `rx` x `ry` times over a unit box face. */
export function texturedMaterial(base: THREE.Texture, color: string, rx: number, ry = 1) {
  const map = base.clone();
  map.repeat.set(rx, ry);
  map.needsUpdate = true;
  return lambert(color, { map });
}

export const mat = {
  paper: lambert('#f1eee8'),
  concrete: lambert(palette.concrete, { map: speckleTexture }),
  concreteLight: lambert(palette.concreteLight, { map: speckleTexture }),
  concreteDark: lambert(palette.concreteDark, { map: speckleTexture }),
  charcoal: lambert(palette.charcoal),
  steel: lambert(palette.steel),
  steelLight: lambert(palette.steelLight),
  tyre: lambert('#2a2825'),
  windshield: lambert('#3b4652'),
  orange: lambert(palette.orange),
  orangeDark: lambert('#c9561a'),
  yellow: lambert(palette.safetyYellow),
  yellowDark: lambert('#cf9c10'),
  hazard: lambert('#ffffff', { map: hazardTexture }),
  timber: lambert('#b98f5f'),
  rebar: lambert('#9a5a3c'),
  sand: lambert('#dcc391'),
  gravel: lambert('#a29d95'),
  fence: lambert('#b9b4ac', { transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false }),
  tree: lambert(palette.tree),
  treeDark: lambert(palette.treeDark),
  trunk: lambert('#8c6a4c'),
  red: lambert('#d0303c'),
  slate: lambert('#465664'),
};

export const geo = {
  box: new THREE.BoxGeometry(1, 1, 1),
  /** Unit box with its base at y = 0. */
  boxBase: new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0),
  cylinder: new THREE.CylinderGeometry(0.5, 0.5, 1, 12),
  cylinderBase: new THREE.CylinderGeometry(0.5, 0.5, 1, 12).translate(0, 0.5, 0),
  sphere: new THREE.SphereGeometry(0.5, 12, 8),
};

/** Soft round blob (white centre fading out) used as an alpha map for fake shadows. */
export const blobTexture = canvasTexture(
  64,
  64,
  (g) => {
    const grad = g.createRadialGradient(32, 32, 4, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.55, 'rgba(255,255,255,0.6)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
  },
  false,
);

/** Material for blob shadows: dark, see-through, never writes depth. */
export const blobMaterial = new THREE.MeshBasicMaterial({
  color: '#2b2620',
  alphaMap: blobTexture,
  transparent: true,
  opacity: 0.32,
  depthWrite: false,
});
