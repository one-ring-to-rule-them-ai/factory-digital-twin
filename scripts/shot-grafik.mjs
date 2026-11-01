// The whole app from zero, as docs/ARCHITECTURE.md goes: the real files, real Claude, the map, the plant,
// the sites, the plan's orders, the phone. It checks each step, fails loudly at the end if any check
// failed, and saves the screenshots (docs/screenshots/grafik/).
//
// It starts everything again on the server it talks to, so give it its own database:
//   POURLINE_DB=/tmp/test.db AGENT_PORT=8797 npm run agent
//   AGENT_PORT=8797 npx vite --port 5197 --strictPort
//   node scripts/shot-grafik.mjs http://localhost:5197 [outDir]
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const base = (process.argv[2] ?? 'http://localhost:5197').replace(/\/$/, '');
const out = (process.argv[3] ?? fileURLToPath(new URL('../docs/screenshots/grafik/', import.meta.url))).replace(/\/?$/, '/');
mkdirSync(out, { recursive: true });

const failed = [];
const check = (ok, what) => {
  console.log(`  ${ok ? '✓' : '✗'} ${what}`);
  if (!ok) failed.push(what);
};
const state = async () => {
  const j = await (await fetch(`${base}/api/company/grafik`)).json();
  return j.state ?? j;
};

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errors = [];
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && !/WebGL|GPU|404|tile|Failed to load resource/i.test(m.text()) && errors.push(m.text()));

const shot = async (name) => {
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${out}${name}.png` });
  console.log(`${name}.png`);
};
const tab = (label) => page.locator('.gk-tabs button', { hasText: label }).click();
const site = async (n = 0) => {
  await tab('Site');
  await page.locator('.gk-site-card').nth(n).click();
  await page.waitForTimeout(500);
};
const view = (label) => page.locator('.gk-views button', { hasText: label }).click();
const seek = (k) => page.evaluate((d) => globalThis.__grafikTime.getState().seek(d), k);
const canvas = async () => {
  await page.waitForSelector('.gk-world canvas', { timeout: 60000 });
  await page.waitForTimeout(3500);
};
const stat = async (label) => Number((await page.locator('.gk-world-stats > span', { hasText: label }).locator('b').first().innerText()).replace(/,/g, '').split('/')[0].trim());
const noSideways = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

/** One chat turn: says yes to whatever Claude asks, waits for it to finish, gives its last words. */
async function say(text, { approvals = 0 } = {}) {
  const before = await page.locator('.agent-msg.is-bot').count();
  await page.locator('#agent-input').fill(text);
  await page.locator('#agent-input').press('Enter');
  let yes = 0;
  let quiet = 0;
  const end = Date.now() + 6 * 60_000;
  while (quiet < 4 && Date.now() < end) {
    await page.waitForTimeout(1000);
    const ask = page.locator('.agent-approve-btns .ui-btn-primary:enabled').first();
    if (await ask.count()) {
      await ask.click();
      yes++;
      quiet = 0;
      continue;
    }
    quiet = (await page.locator('.agent-doing').count()) || (await page.locator('.agent-msg.is-bot').count()) <= before ? 0 : quiet + 1;
  }
  const reply = (await page.locator('.agent-msg.is-bot').last().innerText()).trim();
  console.log(`  > ${text}\n  < ${reply.replace(/\s+/g, ' ').slice(0, 220)} [${yes} yes]`);
  const latin = (reply.replace(/[A-Za-z0-9_-]*\d[A-Za-z0-9_-]*/g, '').match(/[A-Za-z]{4,}/g) ?? []).length;
  const ka = (reply.match(/[\u10A0-\u10FF]{3,}/g) ?? []).length;
  check(Date.now() < end, 'Claude finished in time');
  check(latin > 3 && ka <= latin / 5, `the reply is in English (${latin} Latin words, ${ka} Georgian)`);
  check(!/\*\*|^\|.*\|$|^#{1,4} /m.test(reply), 'no raw markdown in the reply');
  check(yes >= approvals, `Claude asked first and got a yes (${yes})`);
  return reply;
}

// 1. From zero.
await page.goto(`${base}/`, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('.gk-top');
await page.locator('.gk-top .ui-btn', { hasText: 'Start over' }).click();
await page.locator('.gk-pick-card', { hasText: 'From scratch' }).click();
await shot('01-start-again');
await page.locator('.gk-dlg-foot .ui-btn-primary').click();
await page.waitForTimeout(2000);
check((await state()).projects.length === 0, 'starting again leaves no projects');
check((await page.locator('.agent-msg').count()) === 0, 'and an empty chat');
await shot('02-empty');

// 2-4. The journal and the projects, through the chat.
let r = await say('Look at our journal: how do we work?');
check(/\d/.test(r), 'the journal: an answer in numbers');
await shot('03-chat-journal');
r = await say('Ponichala came in. Take it.', { approvals: 1 });
check((await state()).projects.length === 1, 'Ponichala is in, after a yes');
await say('Keep the default casting and install order.');
r = await say('Nikora came in, due 1 July. Take it?');
check(/2027|Jul/.test(r), 'Nikora: what happens to the date');
await shot('04-chat-nikora');
if ((await state()).projects.length < 2) await say('Yes, take it.', { approvals: 1 });
check((await state()).projects.length === 2, 'Nikora is in, after a yes');
await say('Keep the default order.');

// 5. The two orders, by hand: the plant's on its calendar, the site's on its plan.
await site();
await view('Plan');
await page.waitForSelector('.gk-gantt-row');
await shot('05-order');
await tab('Factory');
await view('Calendar');
await page.waitForSelector('.gk-order-sec');
const first = (await page.locator('.gk-order-sec').first().locator('.gk-step-name').first().innerText()).trim();
await page.locator('.gk-order-sec').first().locator('.gk-step').nth(1).locator('.gk-step-btn').first().click();
await page.waitForTimeout(2500);
const firstNow = (await page.locator('.gk-order-sec').first().locator('.gk-step-name').first().innerText()).trim();
check(first !== firstNow && (await state()).priority.length === 2, 'the casting order moves by hand');
await page.locator('.gk-order-reset').click();
await page.waitForTimeout(2000);
check((await state()).priority.length === 0, '"by date" takes it back');
await site();
await view('Plan');
await page.waitForSelector('.gk-gantt-row');
const rows = await page.locator('.gk-gantt-row').count();
await page.locator('[aria-label="More zones"]').click();
await page.waitForTimeout(2500);
check((await page.locator('.gk-gantt-row').count()) > rows, `one more zone: more rows (${rows} → ${await page.locator('.gk-gantt-row').count()})`);
await page.locator('[aria-label="Fewer zones"]').click();
await page.waitForTimeout(2000);
await page.locator('.gk-seg button', { hasText: 'Step by step' }).click();
await page.waitForTimeout(2500);
await shot('06-order-by-step');
await page.locator('.gk-seg button', { hasText: 'Zone by zone' }).click();
await page.waitForTimeout(2000);

// 6. The calendar and its Excel file.
await tab('Factory');
await view('Calendar');
await page.waitForSelector('.gk-grid');
await shot('07-calendar');
const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('a[href*="export.xlsx"]').click()]);
await dl.saveAs(`${out}gegma-grafiki.xlsx`);
check((await dl.suggestedFilename()).endsWith('.xlsx'), 'the Excel file downloads');
await view('Today');
await page.waitForSelector('.gk-item');
await shot('08-today');

// 7. The map, on one clock.
await tab('Map');
await page.waitForSelector('.gk-pin', { timeout: 30000 });
check((await page.locator('.gk-pin').count()) === 3, 'the map: the plant and two sites');
await seek(40);
await page.waitForTimeout(3000);
await shot('09-map');
const k0 = await page.evaluate(() => globalThis.__grafikTime.getState().k);
await page.locator('.gk-play').click();
await page.waitForTimeout(2500);
await page.locator('.gk-play').click();
check((await page.evaluate(() => globalThis.__grafikTime.getState().k)) > k0, '▶ moves the days on');

// 8. The plant: the same day, the same numbers as the flow.
await tab('Factory');
await canvas();
await seek(40);
await page.waitForTimeout(2000);
check((await stat('In yard')) > 0, `day 41: the yard has ${await stat('In yard')}`);
await shot('10-factory');

// 9. Both sites.
await tab('Site');
await canvas();
await tab('Site');
check((await page.locator('.gk-site-card').count()) === 2, 'two sites to open');
await site();
await view('3D');
await seek(130);
await page.waitForTimeout(3000);
for (const [i, name] of ['11-site-1', '12-site-2'].entries()) {
  await site(i);
  await page.waitForTimeout(3000);
  check((await stat('Installed')) > 0, `site ${i + 1} goes up: ${await stat('Installed')} pieces`);
  await shot(name);
}
await site();
await view('Plan');

// 10-13. The day, through the chat.
r = await say('The power went out today, we could not cast the Purlin. The rest was cast.', { approvals: 1 });
check((await state()).days.length >= 1, 'the day is closed');
await shot('13-chat-day-closed');
const siteEnd = async () => {
  await site(1);
  await view('3D');
  await page.waitForTimeout(3000);
  const end = await page.evaluate(() => {
    const s = [...globalThis.__flows.sites.values()].find((x) => /nikora/i.test(`${x.site.project} ${x.site.def?.name}`)) ?? [...globalThis.__flows.sites.values()][0];
    return Math.max(...s.flow.site.installed);
  });
  await view('Plan');
  return end;
};
const endBefore = await siteEnd();
r = await say('On the Nikora site today we installed 6 of 8, 2 not: it was windy', { approvals: 1 });
const endAfter = await siteEnd();
// The pieces it reports up are a head start if the plan had none up yet, so a little nearer is right.
check(endAfter >= endBefore - 3, `a bad day on site does not bring the end much nearer (day ${endBefore} → ${endAfter})`);
r = await say('Morning review');
await shot('14-chat-review');
r = await say('The Ponichala drawing changed: compare it with the old version (ponichala-a)');
await shot('15-chat-drawing');
r = await say('Give me three options to speed up Nikora.');
check(!/^\s*\|/m.test(r), 'options come as a list');
await shot('16-chat-options');

// ⚙
await page.locator('.gk-top [aria-label="Settings"]').click();
await page.waitForSelector('.gk-project');
await shot('17-settings');
await page.locator('.gk-top [aria-label="Settings"]').click();

// Other widths. On a phone the chat takes the whole screen; its ✕ gives the screen back.
for (const [w, h, tag] of [[1280, 800, '1280'], [390, 844, 'm']]) {
  await page.setViewportSize({ width: w, height: h });
  if (w < 500) {
    await page.waitForTimeout(800);
    await shot('m-chat');
    await page.locator('.agent [aria-label="Close"]').click();
  }
  for (const [label, name] of [['Map', 'map'], ['Factory', 'factory'], ['Site', 'site']]) {
    await tab(label);
    await page.waitForTimeout(label === 'Map' ? 2500 : 5000);
    await shot(`${tag}-${name}`);
    check(await noSideways(), `${w} wide, ${label}: no sideways scroll`);
  }
}
check(errors.length === 0, `no errors in the page${errors.length ? `: ${[...new Set(errors)].join(' | ').slice(0, 600)}` : ''}`);
await browser.close();
writeFileSync(`${out}checks.txt`, failed.length ? failed.join('\n') : 'all passed\n');
console.log(failed.length ? `FAILED ${failed.length}:\n- ${failed.join('\n- ')}` : 'all checks passed');
process.exit(failed.length ? 1 : 0);
