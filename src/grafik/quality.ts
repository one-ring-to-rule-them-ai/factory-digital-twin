/**
 * How much the 3D can afford on this machine, from its graphics. A strong card: everything, soft
 * shadows and shading in the corners. Built-in graphics ('mid'): the same look with one-sample shadows
 * and no corner shading, so it stays smooth. Phones and software drawing ('low'): lighter still
 * (simpler materials, fewer trees).
 */
export type Quality = 'high' | 'mid' | 'low';

let cached: Quality | null = null;

export function quality(): Quality {
  if (cached) return cached;
  let q: Quality = 'low';
  try {
    const forced = new URLSearchParams(window.location.search).get('quality');
    if (forced === 'high' || forced === 'mid' || forced === 'low') return (cached = forced);
    if (window.matchMedia('(pointer: coarse)').matches) return (cached = 'low');
    q = 'mid';
    const gl = document.createElement('canvas').getContext('webgl2');
    const ext = gl?.getExtension('WEBGL_debug_renderer_info');
    const name = String((ext && gl?.getParameter(ext.UNMASKED_RENDERER_WEBGL)) ?? '');
    // Discrete cards, and Apple's chips, which are strong enough.
    if (/nvidia|geforce|rtx|quadro|radeon (rx|pro)|\barc\b|apple m\d|apple gpu/i.test(name) && !/swiftshader|llvmpipe|software/i.test(name)) q = 'high';
    if (/swiftshader|llvmpipe|software/i.test(name)) q = 'low';
  } catch {
    q = 'low';
  }
  return (cached = q);
}
