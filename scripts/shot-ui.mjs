// UI screenshots for the HUD. Usage: node scripts/shot-ui.mjs [url]
// Needs a running dev server. Saves 1440x900 PNGs to .shots/ui-*.png (plus one 1280x800).
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const url = process.argv[2] ?? 'http://localhost:5183';
const dir = new URL('../.shots/', import.meta.url).pathname;
mkdirSync(dir, { recursive: true });

const browser = await chromium.launch({
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const errors = [];

async function open(width, height) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.waitForTimeout(2500);
  return page;
}

const shot = async (page, name) => {
  await page.screenshot({ path: `${dir}ui-${name}.png` });
  console.log(`saved .shots/ui-${name}.png`);
};

const page = await open(1440, 900);
await shot(page, 'default');

// Station: click the bottleneck KPI.
await page.click('.ui-kpi-bottleneck');
await page.waitForTimeout(400);
await shot(page, 'station');

// Piece: search and press Enter.
await page.click('.ui-search input');
await page.keyboard.type('WP-');
await page.waitForTimeout(200);
await shot(page, 'search');
await page.keyboard.press('Enter');
await page.waitForTimeout(400);
await shot(page, 'piece');

// Crane: Cranes tab, first row.
await page.click('.ui-tabs button:nth-child(2)');
await page.click('.ui-list-body .ui-row:nth-child(2)');
await page.waitForTimeout(400);
await shot(page, 'crane');

// Molds tab with a mold selected.
await page.click('.ui-tabs button:nth-child(3)');
await page.click('.ui-list-body .ui-row:nth-child(1)');
await page.waitForTimeout(400);
await shot(page, 'mold');

// Truck tab, first truck.
await page.click('.ui-tabs button:nth-child(4)');
await page.click('.ui-list-body .ui-row:nth-child(1)');
await page.waitForTimeout(400);
await shot(page, 'truck');

// What-if: steam curing preset, run the test, wait for the verdict.
await page.click('button:has-text("What if?")');
await page.click('.ui-presets button:has-text("Steam curing")');
await page.click('button:has-text("day test")');
await page.waitForSelector('.ui-verdict', { timeout: 60000 });
await page.waitForTimeout(400);
await shot(page, 'whatif');

// Apply it to the live view.
await page.click('button:has-text("Apply this scenario")');
await page.waitForTimeout(1500);
await shot(page, 'applied');
await page.close();

// Smaller laptop screen.
const small = await open(1280, 800);
await small.click('.ui-kpi-bottleneck');
await small.waitForTimeout(400);
await shot(small, '1280');
await small.close();

await browser.close();
if (errors.length) {
  console.log('page errors:\n' + errors.join('\n'));
  process.exitCode = 1;
}
