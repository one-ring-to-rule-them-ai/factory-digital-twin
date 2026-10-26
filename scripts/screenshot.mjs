// Screenshots of the running app, and a smoke test of the main interactions.
// Needs a dev server (npm run dev -- --port 5186).
// Usage: node scripts/screenshot.mjs [url]       (SHOT_GPU=1 uses the real GPU instead of SwiftShader)
// Saves docs/screenshots/{1440,1280}-{overview,station,crane,piece,whatif,site-movie-studio,site-maxima,site-piece,site-crane}.png
// and fails on page errors.
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

// Graphics pinned to High: under software GL, Auto would drop to a lower pixel ratio.
const base = process.argv[2] ?? 'http://localhost:5186';
const url = `${base}${base.includes('?') ? '&' : '?'}graphics=high`;
const dir = new URL('../docs/screenshots/', import.meta.url).pathname;
mkdirSync(dir, { recursive: true });

const gpu = process.env.SHOT_GPU === '1';
const browser = await chromium.launch({
  ...(gpu ? { channel: 'chrome' } : {}),
  args: gpu
    ? ['--ignore-gpu-blocklist', '--enable-gpu', '--use-gl=angle', '--use-angle=gl']
    : ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const errors = [];
const problems = [];

/** Screen position of a world point, using the scene's camera (dev hook). */
const toScreen = (page, x, y, z) =>
  page.evaluate(
    ([x, y, z]) => {
      const { camera, size } = window.__twinThree;
      const v = new camera.position.constructor(x, y, z).project(camera);
      const rect = document.querySelector('canvas').getBoundingClientRect();
      return { x: rect.left + ((v.x + 1) / 2) * size.width, y: rect.top + ((1 - v.y) / 2) * size.height };
    },
    [x, y, z],
  );

const selection = (page) => page.evaluate(() => window.__twin.getState().selection);

async function run(width, height) {
  const tag = String(width);
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  page.on('pageerror', (e) => errors.push(`[${tag}] ${e}`));
  page.on('console', (m) => m.type() === 'error' && errors.push(`[${tag}] ${m.text()}`));
  const shot = async (name) => {
    await page.screenshot({ path: `${dir}${tag}-${name}.png` });
    console.log(`saved docs/screenshots/${tag}-${name}.png`);
  };

  await page.goto(url, { waitUntil: 'networkidle' });
  await page.waitForSelector('canvas', { timeout: 20000 });
  await page.waitForFunction(() => !!window.__twin && !!window.__twinThree, null, { timeout: 20000 });

  // Let the sim run for a while at top speed, then drop back to a watchable speed.
  const t0 = await page.evaluate(() => window.__twin.getState().snapshot.t);
  await page.click('.ui-seg button:has-text("300×")');
  await page.waitForTimeout(4000);
  await page.click('.ui-seg button:has-text("10×")');
  // Then jump ahead to mid-morning so the plant is on shift and busy.
  await page.evaluate(() => {
    const { sim } = window.__twin.getState();
    const now = sim.snapshot().t;
    const target = Math.ceil((now - 10.5 * 60) / 1440) * 1440 + 10.5 * 60;
    sim.step(target - now);
    window.__twin.setState({ snapshot: sim.snapshot() });
  });
  const t1 = await page.evaluate(() => window.__twin.getState().snapshot.t);
  if (!(t1 > t0)) problems.push(`[${tag}] sim clock did not advance (${t0} -> ${t1})`);
  await page.waitForTimeout(2500);
  await shot('overview');

  // Station: click step 5 on the process rail; its details slide in.
  await page.click('.ui-step:has(.ui-step-no:text-is("5")) .ui-step-btn');
  await page.waitForSelector('.ui-details');
  await page.waitForTimeout(800);
  const st = await selection(page);
  if (st?.kind !== 'station' || st.id !== 'pouring') problems.push(`[${tag}] rail click selected ${JSON.stringify(st)}`);
  await shot('station');

  // Crane: pause so it holds still, then click the bridge of hall crane OC-1 in the canvas.
  await page.keyboard.press('Escape');
  await page.evaluate(() => window.__twin.getState().pause());
  await page.waitForTimeout(1200);
  const crane = await page.evaluate(() => {
    const s = window.__twin.getState();
    const c = s.snapshot.cranes.oc1;
    const def = s.factory.cranes.find((d) => d.id === 'oc1');
    return { x: c.x, z: c.z, y: def.runway.height + 0.6 };
  });
  const p = await toScreen(page, crane.x, crane.y, crane.z);
  await page.mouse.click(p.x, p.y);
  await page.waitForTimeout(800);
  let cr = await selection(page);
  if (cr?.kind !== 'crane') {
    problems.push(`[${tag}] canvas click on crane selected ${JSON.stringify(cr)}; using the Cranes tab`);
    await page.click('.ui-tabs button:has-text("Cranes")');
    await page.click('.ui-equip-body .ui-row:nth-child(1)');
    await page.waitForTimeout(800);
    cr = await selection(page);
  }
  await page.evaluate(() => window.__twin.getState().play());
  await page.waitForTimeout(600);
  await shot('crane');

  // Piece: search for the followed piece's mark and open it; its journey shows in the panel.
  const mark = await page.locator('.ui-follow b').innerText();
  await page.click('.ui-search input');
  await page.keyboard.type(mark);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(900);
  const pc = await selection(page);
  if (pc?.kind !== 'piece') problems.push(`[${tag}] search for ${mark} selected ${JSON.stringify(pc)}`);
  if (!(await page.locator('.ui-journey').count())) problems.push(`[${tag}] piece journey not shown`);
  await page.click('.ui-log-btn');
  await page.waitForTimeout(300);
  await shot('piece');
  await page.keyboard.press('Escape');

  // What-if: steam curing preset, run the 5-day test, wait for the verdict.
  await page.keyboard.press('Escape');
  await page.click('button:has-text("What if?")');
  await page.click('.ui-presets button:has-text("Steam curing")');
  await page.click('button:has-text("day test")');
  await page.waitForSelector('.ui-verdict', { timeout: 60000 });
  await page.waitForTimeout(600);
  await shot('whatif');
  await page.click('button:has-text("What if?")');

  // Building sites: switch with the place switcher in the top bar; the scene and the rail change.
  for (const [name, id] of [
    ['Movie Studio', 'movie-studio'],
    ['Maxima', 'maxima'],
  ]) {
    await page.click(`.ui-places button:has-text("${name}")`);
    await page.waitForTimeout(2500);
    const place = await page.evaluate(() => window.__twin.getState().place);
    if (place !== id) problems.push(`[${tag}] place switch to ${name} gave ${place}`);
    if (!(await page.locator('.ui-rail[aria-label$="site"]').count())) problems.push(`[${tag}] ${name}: site rail not shown`);
    await shot(`site-${id}`);
  }

  // A site piece: search its mark (Maxima's pocket footings are F-2/1) and open its card.
  await page.click('.ui-search input');
  await page.keyboard.type('F-2/1');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(900);
  const sp = await selection(page);
  if (sp?.kind !== 'sitePiece') problems.push(`[${tag}] search for a site piece selected ${JSON.stringify(sp)}`);
  await shot('site-piece');

  // The site crane: click the Lifting step on the site rail.
  await page.keyboard.press('Escape');
  await page.click('.ui-step-btn[aria-label="3. Lifting"]');
  await page.waitForTimeout(800);
  const sc = await selection(page);
  if (sc?.kind !== 'siteCrane') problems.push(`[${tag}] Lifting step selected ${JSON.stringify(sc)}`);
  await shot('site-crane');

  // Back to the plant.
  await page.click('.ui-places button:has-text("Factory")');
  await page.waitForTimeout(800);
  if ((await page.evaluate(() => window.__twin.getState().place)) !== 'factory') problems.push(`[${tag}] could not switch back to the plant`);

  await page.close();
}

await run(1440, 900);
await run(1280, 800);
await browser.close();

const uniq = [...new Set(errors)];
if (uniq.length) console.log('page errors:\n' + uniq.join('\n'));
if (problems.length) console.log('problems:\n' + problems.join('\n'));
if (uniq.length || problems.length) process.exitCode = 1;
