// Screenshots of the running app. Needs a dev server (npm run dev -- --port 5186).
// Usage: node scripts/screenshot.mjs [url]
// Saves docs/screenshots/{1440,1280}-{overview,station,crane,whatif}.png and fails on page errors.
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

// Graphics pinned to High: under software GL, Auto would drop to Low (no sun shadows).
const base = process.argv[2] ?? 'http://localhost:5186';
const url = `${base}${base.includes('?') ? '&' : '?'}graphics=high`;
const dir = new URL('../docs/screenshots/', import.meta.url).pathname;
mkdirSync(dir, { recursive: true });

const browser = await chromium.launch({
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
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
  await page.evaluate(() => window.__twin.getState().setSpeed(300));
  await page.waitForTimeout(4000);
  await page.evaluate(() => window.__twin.getState().setSpeed(10));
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

  // Station: click its floating label in the 3D view.
  await page.click('.tw-label:has(.tw-step:text-is("5"))', { timeout: 5000 }).catch(async () => {
    await page.locator('.tw-label').nth(4).click();
  });
  await page.waitForTimeout(800);
  const st = await selection(page);
  if (st?.kind !== 'station') problems.push(`[${tag}] station click selected ${JSON.stringify(st)}`);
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
    problems.push(`[${tag}] canvas click on crane selected ${JSON.stringify(cr)}; using the Cranes list`);
    await page.click('.ui-tabs button:has-text("Cranes")');
    await page.click('.ui-list-body .ui-row:nth-child(1)');
    await page.waitForTimeout(800);
    cr = await selection(page);
  }
  await page.evaluate(() => window.__twin.getState().play());
  await page.waitForTimeout(600);
  await shot('crane');

  // What-if: steam curing preset, run the 5-day test, wait for the verdict.
  await page.keyboard.press('Escape');
  await page.click('button:has-text("What if?")');
  await page.click('.ui-presets button:has-text("Steam curing")');
  await page.click('button:has-text("day test")');
  await page.waitForSelector('.ui-verdict', { timeout: 60000 });
  await page.waitForTimeout(600);
  await shot('whatif');

  await page.close();
}

await run(1440, 900);
await run(1280, 800);
await browser.close();

const uniq = [...new Set(errors)];
if (uniq.length) console.log('page errors:\n' + uniq.join('\n'));
if (problems.length) console.log('problems:\n' + problems.join('\n'));
if (uniq.length || problems.length) process.exitCode = 1;
