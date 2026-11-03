/**
 * How much the 3D can afford on this machine, from its graphics: a strong card gets the full look
 * (soft shadows, shading in the corners); built-in or software graphics get a light one that stays
 * smooth (simple shadows, no shading pass, fewer trees, one pixel per pixel).
 */
export type Quality = 'high' | 'low';

let cached: Quality | null = null;

export function quality(): Quality {
  if (cached) return cached;
  let q: Quality = 'low';
  try {
    const forced = new URLSearchParams(window.location.search).get('quality');
    if (forced === 'high' || forced === 'low') return (cached = forced);
    if (window.matchMedia('(pointer: coarse)').matches) return (cached = 'low');
    const gl = document.createElement('canvas').getContext('webgl2');
    const ext = gl?.getExtension('WEBGL_debug_renderer_info');
    const name = String((ext && gl?.getParameter(ext.UNMASKED_RENDERER_WEBGL)) ?? '');
    // Discrete cards, and Apple's chips, which are strong enough.
    if (/nvidia|geforce|rtx|quadro|radeon (rx|pro)|\barc\b|apple m\d|apple gpu/i.test(name) && !/swiftshader|llvmpipe|software/i.test(name)) q = 'high';
  } catch {
    q = 'low';
  }
  return (cached = q);
}
