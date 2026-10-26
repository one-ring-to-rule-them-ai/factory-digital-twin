// Screenshots of the running app, and a smoke test of the main interactions.
// Needs a dev server (npm run dev -- --port 5186).
// Usage: node scripts/screenshot.mjs [url]       (SHOT_GPU=1 uses the real GPU instead of SwiftShader)
// Saves docs/screenshots/{1440,1280}-{map,overview,station,crane,piece,whatif,plan,plan-calendar,site-movie-studio,site-maxima,site-piece,site-crane}.png
// and, on an emulated Pixel 7 (touch), mobile-{map,factory,process,details,whatif,site}.png, plus
// mobile-iphone13.png, mobile-landscape.png and mobile-tablet.png; also smoke-tests touch (tap select, sheet drag, pinch)
// and the phone layout (no text under 12px, tap targets of 40px, no sideways scroll on iPhone 13,
// landscape and a 768px tablet). Fails on page errors.
// SHOT_ONLY=desktop|mobile runs one half; SHOT_DIR=/some/dir/ writes the images there instead.
import { mkdirSync } from 'node:fs';
import { chromium, devices } from 'playwright';

// Graphics pinned to High: under software GL, Auto would drop to a lower pixel ratio.
const base = process.argv[2] ?? 'http://localhost:5186';
const url = `${base}${base.includes('?') ? '&' : '?'}graphics=high`;
const dir = process.env.SHOT_DIR ?? new URL('../docs/screenshots/', import.meta.url).pathname;
const only = process.env.SHOT_ONLY ?? '';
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
const warnings = [];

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
  // The app opens on the map: wait for its tiles, then click the plant pin and fly into the 3D view.
  await page.waitForSelector('.map-pin[data-pin="plant"]', { timeout: 20000 });
  await page.waitForFunction(() => window.__twinMap?.loaded() && window.__twinMap.areTilesLoaded(), null, { timeout: 20000 });
  await page.waitForTimeout(500);
  await shot('map');
  await page.click('.map-pin[data-pin="plant"]');
  await page.waitForFunction(() => !window.__twin.getState().mapOpen, null, { timeout: 10000 });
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

  // The production plan: the planner works in the background, then the answer, and the mold calendar.
  await page.click('.ui-plan-btn');
  await page.waitForSelector('.plan-answer', { timeout: 120000 });
  await page.waitForFunction(() => !document.querySelector('.plan-sugg .plan-spin'), null, { timeout: 120000 });
  await page.waitForTimeout(500);
  await shot('plan');
  await page.evaluate(() => document.querySelector('.plan-cal').scrollIntoView({ block: 'start' }));
  await page.waitForTimeout(400);
  await shot('plan-calendar');
  await page.click('.plan-close');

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

if (only !== 'mobile') {
  await run(1440, 900);
  await run(1280, 800);
}
if (only !== 'desktop') {
  await runMobile('Pixel 7', 'mobile', { full: true });
  await runMobile('iPhone 13', 'iphone13', { shotAs: 'mobile-iphone13' });
  await runMobile('Pixel 7', 'landscape', { landscape: true, shotAs: 'mobile-landscape' });
  await runMobile({ viewport: { width: 768, height: 1024 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, 'tablet', { shotAs: 'mobile-tablet' });
}
await browser.close();

const uniq = [...new Set(errors)];
if (warnings.length) console.log('warnings:\n' + [...new Set(warnings)].join('\n'));
if (uniq.length) console.log('page errors:\n' + uniq.join('\n'));
if (problems.length) console.log('problems:\n' + problems.join('\n'));
if (uniq.length || problems.length) process.exitCode = 1;

/** Jump the sim to mid-morning of the current day (on shift and busy). */
async function midMorning(page) {
  await page.evaluate(() => {
    const { sim } = window.__twin.getState();
    const now = sim.snapshot().t;
    const target = Math.ceil((now - 10.5 * 60) / 1440) * 1440 + 10.5 * 60;
    sim.step(target - now);
    window.__twin.setState({ snapshot: sim.snapshot() });
  });
}

/**
 * Phone layout checks: no sideways page scroll, nothing in the HUD under 12px, buttons at least
 * 40px (inline text links excepted), the top bar's contents inside the bar.
 */
async function checkLayout(page, tag) {
  const r = await page.evaluate(() => {
    const out = { scroll: document.documentElement.scrollWidth - document.documentElement.clientWidth, small: [], targets: [], bar: [] };
    const visible = (el) => {
      const b = el.getBoundingClientRect();
      if (b.width < 1 || b.height < 1) return null;
      if (b.bottom <= 0 || b.top >= innerHeight || b.right <= 0 || b.left >= innerWidth) return null;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none' || +cs.opacity === 0) return null;
      return b;
    };
    const name = (el) => `${el.tagName.toLowerCase()}.${[...el.classList].join('.')}`;
    const hud = document.querySelector('.ui-hud');
    // Text: every element with its own visible text.
    for (const el of [...hud.querySelectorAll('*'), ...document.querySelectorAll('.tw-label, .tw-label *')]) {
      const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
      if (!own || !visible(el)) continue;
      const fs = parseFloat(getComputedStyle(el).fontSize);
      if (fs < 12) out.small.push(`${name(el)} ${fs}px "${el.textContent.trim().slice(0, 24)}"`);
    }
    // Tap targets (in the visible part of the screen; under the sheet does not count).
    const sheet = document.querySelector('.m-sheet')?.getBoundingClientRect();
    for (const el of hud.querySelectorAll('button, input, [role=tab]')) {
      const b = visible(el);
      // Inline text links and the sheet's grab strip (the whole sheet head drags) are exempt.
      if (!b || el.disabled || el.closest('.ui-kv-v, p, .ui-chips-inline, .m-follow, .m-handle')) continue;
      if (sheet && !el.closest('.m-sheet') && b.top >= sheet.top) continue;
      if (sheet && el.closest('.m-sheet') && b.top >= innerHeight - 1) continue;
      if (b.height < 39.5 || b.width < 39.5) out.targets.push(`${name(el)} ${Math.round(b.width)}x${Math.round(b.height)} "${el.textContent.trim().slice(0, 20)}"`);
    }
    const bar = document.querySelector('.m-top')?.getBoundingClientRect();
    if (bar)
      for (const el of document.querySelectorAll('.m-top > *')) {
        const b = el.getBoundingClientRect();
        if (b.right > bar.right + 0.5 || b.left < bar.left - 0.5) out.bar.push(name(el));
      }
    return out;
  });
  if (r.scroll > 0) problems.push(`[${tag}] page scrolls sideways by ${r.scroll}px`);
  if (r.bar.length) problems.push(`[${tag}] top bar overflows: ${r.bar.join(', ')}`);
  for (const t of [...new Set(r.small)].slice(0, 12)) problems.push(`[${tag}] text under 12px: ${t}`);
  for (const t of [...new Set(r.targets)].slice(0, 12)) warnings.push(`[${tag}] small tap target: ${t}`);
}

async function runMobile(device, tag, { landscape = false, full = false, shotAs = '' } = {}) {
  let opts = typeof device === 'string' ? { ...devices[device] } : device;
  if (landscape) opts = { ...opts, viewport: { width: opts.viewport.height, height: opts.viewport.width } };
  const ctx = await browser.newContext(opts);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`[${tag}] ${e}`));
  page.on('console', (m) => m.type() === 'error' && errors.push(`[${tag}] ${m.text()}`));
  const shot = async (name) => {
    const file = shotAs || `${tag}-${name}`;
    await page.screenshot({ path: `${dir}${file}.png` });
    console.log(`saved ${file}.png`);
  };
  const cdp = await ctx.newCDPSession(page);
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
  /** One or more fingers moving from `a` to `b` (arrays of [x, y]). */
  const gesture = async (a, b, steps = 12) => {
    await touch('touchStart', a);
    for (let i = 1; i <= steps; i++) {
      const k = i / steps;
      await touch('touchMove', a.map(([x, y], j) => [x + (b[j][0] - x) * k, y + (b[j][1] - y) * k]));
      await page.waitForTimeout(16);
    }
    await touch('touchEnd', []);
  };
  const state = () => page.evaluate(() => window.__twin.getState());
  const sheetTop = () => page.evaluate(() => document.querySelector('.m-sheet-head').getBoundingClientRect().top);

  await page.goto(url, { waitUntil: 'networkidle' });
  await page.waitForSelector('canvas', { timeout: 20000 });
  await page.waitForFunction(() => !!window.__twin && !!window.__twinThree, null, { timeout: 20000 });
  if (!(await page.locator('.ui-hud.is-mobile').count())) problems.push(`[${tag}] mobile layout not used`);
  // The app opens on the map; the full run checks and shoots it, then every run goes to the plant.
  await page.waitForSelector('.map-pin[data-pin="plant"]', { timeout: 20000 });
  if (full) {
    await page.waitForFunction(() => window.__twinMap?.loaded() && window.__twinMap.areTilesLoaded(), null, { timeout: 20000 });
    await page.waitForTimeout(500);
    await checkLayout(page, `${tag}-map`);
    await shot('map');
  }
  await page.evaluate(() => window.__twin.getState().setPlace('factory'));
  // Phones render at a pixel ratio of 1.5 at most, even on High.
  const pr = await page.evaluate(() => window.__twinThree.gl.getPixelRatio());
  if (pr > 1.5) problems.push(`[${tag}] canvas pixel ratio ${pr} on a phone`);
  await midMorning(page);
  await page.waitForTimeout(2500);
  await checkLayout(page, tag);
  if (!full) {
    await shot('factory');
    await ctx.close();
    return;
  }
  await shot('factory');
  const { w, h } = await page.evaluate(() => ({ w: innerWidth, h: innerHeight }));

  // Pinch: two fingers apart zoom in (on open ground above the plant, not on a label).
  const z0 = await page.evaluate(() => window.__twinThree.camera.zoom);
  const py = (await page.evaluate(() => document.querySelector('.m-chips').getBoundingClientRect().bottom)) + 50;
  await gesture(
    [
      [w / 2 - 40, py],
      [w / 2 + 40, py],
    ],
    [
      [w / 2 - 110, py],
      [w / 2 + 110, py],
    ],
  );
  await page.waitForTimeout(600);
  const z1 = await page.evaluate(() => window.__twinThree.camera.zoom);
  if (!(z1 > z0 * 1.2)) problems.push(`[${tag}] pinch did not zoom in (${z0.toFixed(2)} -> ${z1.toFixed(2)})`);
  // One-finger pan moves the view and does not scroll the page.
  const t0 = await page.evaluate(() => window.__twinThree.camera.position.toArray());
  await gesture([[w * 0.6, h * 0.35]], [[w * 0.35, h * 0.45]]);
  await page.waitForTimeout(400);
  const t1 = await page.evaluate(() => window.__twinThree.camera.position.toArray());
  if (Math.hypot(t1[0] - t0[0], t1[2] - t0[2]) < 1) problems.push(`[${tag}] one-finger drag did not pan`);
  if (await page.evaluate(() => scrollX || scrollY)) problems.push(`[${tag}] the page scrolled`);
  // Back home.
  await page.tap('.m-fab');
  await page.waitForTimeout(1500);

  // Sheet: drag the handle up to half, then flick to full and back down to peek.
  const peekTop = await sheetTop();
  await gesture([[w / 2, peekTop + 10]], [[w / 2, h * 0.45]], 14);
  await page.waitForTimeout(600);
  const halfTop = await sheetTop();
  if (!(halfTop < peekTop - 100)) problems.push(`[${tag}] dragging the sheet up did not open it (${peekTop} -> ${halfTop})`);
  await gesture([[w / 2, halfTop + 10]], [[w / 2, h + 40]], 8);
  await page.waitForTimeout(600);
  if (Math.abs((await sheetTop()) - peekTop) > 4) problems.push(`[${tag}] dragging the sheet down did not close it`);

  // Process tab at half: the process line.
  await page.tap('.m-tabs button:has-text("Process")');
  await page.waitForTimeout(700);
  await shot('process');

  // Tap a step's badge in 3D: it selects the step and the sheet shows its details.
  await page.tap('.m-handle');
  await page.waitForTimeout(600);
  const badge = page.locator('.tw-label[aria-label^="5."]');
  await badge.tap();
  await page.waitForTimeout(900);
  let sel = (await state()).selection;
  if (sel?.kind !== 'station' || sel.id !== 'pouring') problems.push(`[${tag}] tapping step 5 selected ${JSON.stringify(sel)}`);
  if (!(await page.locator('.m-tabs button.is-on:has-text("Details")').count())) problems.push(`[${tag}] selection did not open Details`);
  await page.waitForTimeout(600);
  await checkLayout(page, `${tag} details`);
  await shot('details');

  // Tap a truck in the canvas (generous hit area): pause so it holds still.
  await page.evaluate(() => window.__twin.getState().pause());
  await page.tap('.m-handle');
  await page.waitForTimeout(1500);
  const truck = await page.evaluate(() => {
    const s = window.__twin.getState();
    const { camera } = window.__twinThree;
    const sheet = document.querySelector('.m-sheet-head').getBoundingClientRect().top;
    const chips = document.querySelector('.m-chips')?.getBoundingClientRect().bottom ?? 60;
    // Prefer a truck out on the road, where a near miss lands on open ground (the tap assist).
    const trucks = Object.entries(s.snapshot.trucks).sort(([, a], [, b]) => (a.status === 'parked') - (b.status === 'parked'));
    for (const [id, t] of trucks) {
      const v = new camera.position.constructor(t.pos.x, 1.5, t.pos.z).project(camera);
      const x = ((v.x + 1) / 2) * innerWidth;
      const y = ((1 - v.y) / 2) * innerHeight;
      if (x > 30 && x < innerWidth - 30 && y > chips + 20 && y < sheet - 20) return { id, x, y, road: t.status !== 'parked' };
    }
    return null;
  });
  if (truck) {
    await page.touchscreen.tap(truck.x + (truck.road ? 10 : 0), truck.y - (truck.road ? 10 : 0));
    await page.waitForTimeout(800);
    sel = (await state()).selection;
    if (sel?.kind !== 'truck') warnings.push(`[${tag}] tapping near truck ${truck.id} selected ${JSON.stringify(sel)}`);
  } else warnings.push(`[${tag}] no truck on screen to tap`);
  await page.evaluate(() => window.__twin.getState().select(null));
  await page.evaluate(() => window.__twin.getState().play());

  // What if: steam curing, run, wait for the verdict.
  await page.tap('.m-tabs button:has-text("What if")');
  await page.waitForTimeout(400);
  await page.tap('.ui-presets button:has-text("Steam curing")');
  await page.tap('button:has-text("day test")');
  await page.waitForSelector('.ui-verdict', { timeout: 60000 });
  await page.waitForTimeout(600);
  await checkLayout(page, `${tag} what-if`);
  await shot('whatif');

  // A building site, from the place menu.
  await page.tap('.m-tabs button:has-text("Process")');
  await page.tap('.m-handle');
  await page.waitForTimeout(400);
  await page.tap('.m-place-btn');
  await page.tap('.m-place-menu button:has-text("Movie Studio")');
  await page.waitForTimeout(2500);
  if ((await state()).place !== 'movie-studio') problems.push(`[${tag}] place menu did not switch to Movie Studio`);
  await checkLayout(page, `${tag} site`);
  await shot('site');
  await ctx.close();
}
