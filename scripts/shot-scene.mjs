// Scene screenshots for agent B (3D view). Needs a dev server running.
// Usage: node scripts/shot-scene.mjs <name> [--url http://localhost:5182] [--wait 4000]
//          [--select kind:id] [--hover kind:id] [--zoom 14] [--focus x,z] [--pause]
// Saves .shots/scene-<name>.png at 1440x900. Uses window.__twin / __twinCamera (dev only).
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const args = process.argv.slice(2);
const name = args[0] && !args[0].startsWith('--') ? args.shift() : 'main';
const opt = (k, d) => {
  const i = args.indexOf(`--${k}`);
  return i >= 0 ? (args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true) : d;
};
const url = opt('url', 'http://localhost:5182');
const wait = Number(opt('wait', 4000));

mkdirSync('.shots', { recursive: true });
const browser = await chromium.launch({
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
await page.goto(url, { waitUntil: 'networkidle' });
await page.waitForFunction(() => !!window.__twin && !!window.__twinCamera, null, { timeout: 20000 });

const parseSel = (s) => {
  const [kind, ...rest] = String(s).split(':');
  return { kind, id: rest.join(':') };
};
const select = opt('select');
const hover = opt('hover');
const zoom = opt('zoom');
const focus = opt('focus');
await page.evaluate(
  ({ select, hover, zoom, focus, pause }) => {
    const s = window.__twin.getState();
    if (select) s.select(select);
    if (hover) s.setHover(hover);
    if (zoom) window.__twinCamera.setZoom(Number(zoom));
    if (focus) {
      const [x, z] = String(focus).split(',').map(Number);
      window.__twinCamera.focus(x, z);
    }
    if (pause) s.pause();
  },
  {
    select: select ? parseSel(select) : null,
    hover: hover ? parseSel(hover) : null,
    zoom: zoom ?? null,
    focus: focus ?? null,
    pause: !!opt('pause', false),
  },
);
await page.waitForTimeout(wait);
const view = await page.evaluate(() => {
  const t = window.__twinThree;
  const c = t?.controls?.target;
  return c ? `target ${c.x.toFixed(1)},${c.z.toFixed(1)} zoom ${t.camera.zoom.toFixed(1)}` : '';
});
const out = `.shots/scene-${name}.png`;
await page.screenshot({ path: out });
const fps = await page.evaluate(
  () =>
    new Promise((res) => {
      let n = 0;
      const t0 = performance.now();
      const f = () => (++n < 30 ? requestAnimationFrame(f) : res(Math.round((n * 1000) / (performance.now() - t0))));
      requestAnimationFrame(f);
    }),
);
await browser.close();
console.log(`saved ${out} (${view}; software GL ~${fps} fps)`);
if (errors.length) {
  console.log('page errors:\n' + [...new Set(errors)].slice(0, 10).join('\n'));
  process.exitCode = 1;
}
