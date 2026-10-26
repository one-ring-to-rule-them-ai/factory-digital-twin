/**
 * Shared materials and geometries (created once, reused everywhere) so the scene stays cheap.
 */
import * as THREE from 'three';
import { palette } from '@/lib/theme';

const std = (color: string, extra: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.75, metalness: 0, ...extra });

export const mat = {
  white: std('#fbfcfe'),
  wall: std(palette.hallWall),
  wallDark: std('#cfd6e2'),
  trim: std(palette.hallTrim),
  accent: std(palette.accent),
  steel: std(palette.steel, { roughness: 0.55, metalness: 0.2 }),
  steelLight: std('#b8c0cd', { roughness: 0.6, metalness: 0.15 }),
  dark: std('#334155'),
  tyre: std('#1f2937', { roughness: 0.9 }),
  glass: std('#9cc0ff', { transparent: true, opacity: 0.45, roughness: 0.2 }),
  windshield: std('#1e293b', { roughness: 0.3 }),
  yellow: std(palette.machineYellow, { roughness: 0.6 }),
  yellowDark: std('#d99a00', { roughness: 0.6 }),
  concrete: std(palette.concrete),
  concreteDark: std(palette.concreteDark),
  timber: std('#c99a62', { roughness: 0.9 }),
  rebar: std('#b0603a', { roughness: 0.7, metalness: 0.1 }),
  sand: std('#e5c88f', { roughness: 1, flatShading: true }),
  gravel: std('#a8a29e', { roughness: 1, flatShading: true }),
  fence: std('#cbd5e1', { transparent: true, opacity: 0.35, side: THREE.DoubleSide }),
  tree: std(palette.tree, { flatShading: true, roughness: 0.9 }),
  treeDark: std('#3fae76', { flatShading: true, roughness: 0.9 }),
  trunk: std('#a47551'),
  red: std('#ef4444'),
  green: std('#22c55e'),
};

export const geo = {
  box: new THREE.BoxGeometry(1, 1, 1),
  /** Unit box with its base at y = 0. */
  boxBase: new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0),
  cylinder: new THREE.CylinderGeometry(0.5, 0.5, 1, 16),
  cylinderBase: new THREE.CylinderGeometry(0.5, 0.5, 1, 16).translate(0, 0.5, 0),
  sphere: new THREE.SphereGeometry(0.5, 16, 12),
};
