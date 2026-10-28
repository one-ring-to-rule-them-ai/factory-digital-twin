// The plant calendar's demo, step by step, with screenshots (docs/screenshots/grafik/). It also
// checks each step: it fails loudly if a screen does not show what it should.
//
//   npm run dev -- --port 5195   and the agent server (npm run agent; AGENT_PORT for both)
//   node scripts/shot-grafik.mjs http://localhost:5195 [outDir]
//
// It starts the calendar again (from zero, Friday 30 October 2026) on the server it talks to:
// run it against a dev server, never the live one.
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const base = (process.argv[2] ?? 'http://localhost:5195').replace(/\/$/, '');
const out = process.argv[3] ?? fileURLToPath(new URL('../docs/screenshots/grafik/', import.meta.url));
const files = fileURLToPath(new URL('../files/', import.meta.url));
mkdirSync(out, { recursive: true });

const api = (path, body) =>
  fetch(`${base}/api/company/grafik${path}`, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : undefined).then(async (r) => {
    if (!r.ok) throw new Error(`${path}: ${r.status} ${await r.text()}`);
    return r.json();
  });
const check = (ok, what) => {
  if (!ok) throw new Error(`Check failed: ${what}`);
  console.log(`  ✓ ${what}`);
};

await api('/start', { mode: 'zero', date: '2026-10-30' });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errors = [];
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && !/WebGL|GPU|404/.test(m.text()) && errors.push(m.text()));

const shot = async (name, opts = {}) => {
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${out}${name}.png`, ...opts });
  console.log(`${name}.png`);
};
const tab = (label) => page.locator('.gk-tabs button', { hasText: label }).click();
const text = () => page.locator('.gk-layer').innerText();

await page.goto(`${base}/?view=grafik`, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('.gk-empty');
check((await text()).includes('საწარმო ჯერ ცარიელია'), 'starts with an empty plant');
await shot('01-empty');

await tab('საწარმო');
await page.waitForSelector('.gk-rates');
check((await page.locator('.gk-rates-r').count()) === 9, 'the plant shows the nine types it makes');
await shot('02-plant');

// Nikora comes in from Buildable.
await page.locator('.gk-add').click();
await page.waitForSelector('.gk-pick-card');
await page.locator('.gk-pick-card', { hasText: 'ნიკორა' }).click();
await page.locator('.gk-due input').fill('2027-07-01');
await shot('03-add-nikora');
await page.locator('.gk-dlg-foot .ui-btn-primary').click();
await page.waitForSelector('.gk-answer');
const nikoraFinish = await page.locator('.gk-answer > b').innerText();
check(/2027/.test(nikoraFinish), `what if we take Nikora: done ${nikoraFinish}`);
await shot('04-whatif-nikora');
await page.locator('.gk-dlg-foot .ui-btn-primary', { hasText: 'მივიღოთ' }).click();
await page.waitForSelector('.gk-grid');
await shot('05-calendar-nikora');

// KMC comes in by quantities, with a nearer date: it goes first and Nikora moves.
await page.locator('.gk-add').click();
await page.locator('.gk-seg button', { hasText: 'რაოდენობებით' }).click();
await page.locator('.gk-manual input').first().fill('KMC');
const rows = [
  ['სვეტი', '60x60', '24'],
  ['სვეტი', '70x60', '23'],
  ['სოკეტი', '', '47'],
  ['ფერმა', '', '29'],
  ['წყალმიმღები', '', '32'],
  ['გრძივი', '', '288'],
  ['ფახვერკი', '', '45'],
];
for (const [k, [type, mark, n]] of rows.entries()) {
  if (k > 0) await page.locator('.gk-rows-add button', { hasText: type }).click();
  const row = page.locator('.gk-rows-r').last();
  await row.locator('select').selectOption({ label: type });
  if (mark) await row.locator('input').nth(0).fill(mark);
  await row.locator('input').nth(1).fill(n);
}
await page.locator('.gk-due input').fill('2026-11-30');
await shot('06-add-kmc');
await page.locator('.gk-dlg-foot .ui-btn-primary').click();
await page.waitForSelector('.gk-answer');
check((await page.locator('.gk-move', { hasText: 'ნიკორა' }).count()) === 1, 'taking KMC shows what happens to Nikora');
await shot('07-whatif-kmc');
await page.locator('.gk-dlg-foot .ui-btn-primary', { hasText: 'მივიღოთ' }).click();
await page.waitForSelector('.gk-finish-row >> nth=1');
await shot('08-calendar');
await page.locator('.gk-chip', { hasText: 'KMC' }).click();
await shot('09-calendar-kmc');
await page.locator('.gk-chip', { hasText: 'KMC' }).click();

// The day: the morning list, then the evening with the purlins not cast (power cut).
await tab('დღეს');
await page.waitForSelector('.gk-item');
const items = await page.locator('.gk-item').count();
check(items >= 6, `today's list has ${items} lines`);
await shot('10-today');
const purlins = page.locator('.gk-item', { hasText: 'გრძივი' }).filter({ hasText: 'KMC' });
await purlins.locator('.gk-check').click();
await purlins.locator('.gk-reasons button', { hasText: 'დენი' }).click();
await shot('11-evening');
await page.locator('.gk-head-actions .ui-btn-primary', { hasText: 'დღის დახურვა' }).click();
await page.waitForSelector('.gk-closed');
const closed = await page.locator('.gk-closed').innerText();
check(closed.includes('შაბ, 31 ოქტ'), 'the day is closed and the plan goes on from Saturday');
check(closed.includes('შეთავაზება'), 'a way to catch up is offered');
await shot('12-closed');
await page.locator('.gk-suggest .ui-btn-primary').click();
await page.waitForSelector('.gk-suggest-done');
await shot('13-caught-up');
await tab('კალენდარი');
await page.waitForSelector('.gk-grid thead th.is-past');
check((await page.locator('.gk-grid td.is-missed').count()) > 0, 'the calendar shows the closed day with what was not cast');
await shot('14-calendar-fact');

// The Excel file, in the plant's format.
const xlsx = await fetch(`${base}/api/company/grafik/export.xlsx`);
check(xlsx.ok && (xlsx.headers.get('content-type') ?? '').includes('spreadsheetml'), 'the calendar downloads as an Excel file');
writeFileSync(`${out}gegma-grafiki.xlsx`, Buffer.from(await xlsx.arrayBuffer()));

await tab('პროექტები');
await page.waitForSelector('.gk-project');
await shot('15-projects');

// The whole process in 3D: their hall, the yard, the trucks, Nikora going up.
await tab('დღეს');
await page.waitForSelector('.gk-item');
const todayPieces = Number((await page.locator('.gk-today .gk-sub').innerText()).replace(/,/g, '').match(/(\d+) ელემენტი/)[1]);
await tab('3D');
await page.waitForSelector('.gk-world canvas', { timeout: 60000 });
await page.waitForTimeout(6000);
const stat = async (label) => Number((await page.locator('.gk-world-stats > span', { hasText: label }).locator('b').first().innerText()).replace(/,/g, '').split('/')[0].trim());
check((await stat('დღეს ჩამოისხა')) === todayPieces, `3D casts today what the day's list says (${todayPieces})`);
await page.locator('.gk-world-side .gk-seg button', { hasText: 'ქარხანა' }).click();
await page.waitForTimeout(2500);
await shot('16-3d-factory');
await page.locator('.gk-world-slider input').fill('120');
await page.locator('.gk-world-side .gk-seg button', { hasText: 'ორივე' }).click();
await page.waitForTimeout(3000);
const up120 = await stat('აწყობილია');
check(up120 > 100, `Nikora goes up: ${up120} pieces by day 121`);
await shot('17-3d-all');
await page.locator('.gk-world-side .gk-seg button', { hasText: 'ობიექტი' }).click();
await page.waitForTimeout(3000);
await shot('18-3d-site');
const before = (await page.locator('.gk-world-date span').innerText()).match(/(\d+)/)[1];
await page.locator('.gk-play').click();
await page.waitForTimeout(2500);
await page.locator('.gk-play').click();
const after = (await page.locator('.gk-world-date span').innerText()).match(/(\d+)/)[1];
check(Number(after) > Number(before), `▶ moves the days on (${before} → ${after})`);
await page.locator('.gk-world-info').click();
await shot('19-3d-site-clean');
await page.locator('.gk-world-info').click();

// The assumptions change in the app, and the 3D follows: with one truck, the site waits for it.
await tab('საწარმო');
await page.locator('#gk-assumptions').scrollIntoViewIfNeeded();
await shot('20-assumptions');
const trucks = page.locator('#gk-assumptions .gk-assume-row', { hasText: 'რამდენი' }).locator('input');
await trucks.fill('1');
await trucks.press('Enter');
await page.waitForTimeout(800);
await tab('3D');
await page.waitForSelector('.gk-world canvas');
await page.locator('.gk-world-slider input').fill('120');
await page.waitForTimeout(2500);
const up120less = await stat('აწყობილია');
check(up120less < up120, `with one truck less is up by day 121 (${up120} → ${up120less})`);
await tab('საწარმო');
await page.locator('#gk-assumptions .ui-btn', { hasText: 'საწყისზე' }).click();
await page.waitForTimeout(800);

// Phones: the day and the calendar.
await page.setViewportSize({ width: 390, height: 844 });
await tab('დღეს');
await page.waitForSelector('.gk-item');
await shot('m1-today', { fullPage: false });
await tab('კალენდარი');
await page.waitForSelector('.gk-grid');
await shot('m2-calendar', { fullPage: false });
await tab('3D');
await page.waitForSelector('.gk-world canvas');
await page.waitForTimeout(4000);
await shot('m3-3d', { fullPage: false });
const wide = await page.evaluate(() => document.querySelector('.gk-body').scrollWidth > window.innerWidth + 1);
check(!wide, 'no sideways scroll on a phone (the calendar scrolls inside its box)');
await page.setViewportSize({ width: 1440, height: 900 });

// From today's state: start again and read the plant's journal.
await tab('პროექტები');
await page.locator('.gk-head-actions .ui-btn', { hasText: 'თავიდან' }).click();
await page.locator('.gk-pick-card', { hasText: 'დღევანდელი' }).click();
await page.locator('.gk-dlg-foot .ui-btn-primary').click();
await page.waitForSelector('.gk-drop');
await page.locator('.gk-drop input[type=file]').setInputFiles(`${files}ჩასხმები.xlsx`);
await page.waitForSelector('.gk-preview');
const preview = await page.locator('.gk-preview').innerText();
check(preview.includes('4,038') && preview.includes('ფონიჭალა') && preview.includes('696'), 'the journal: 4,038 cast; ფონიჭალა has 696 left');
await shot('21-journal');
await page.locator('.gk-dlg-foot .ui-btn-primary').click();
await page.waitForSelector('.gk-grid');
check((await page.locator('.gk-chip').count()) === 6, 'six projects from the journal on the calendar');
await shot('22-calendar-journal');

// The quantities file: ფონიჭალა I adds what the journal does not list yet; KMC is gamarjveba.
await tab('პროექტები');
await page.locator('.gk-head-actions .ui-btn', { hasText: 'რაოდენობები' }).click();
await page.locator('.gk-drop input[type=file]').setInputFiles(`${files}2025 chamosaskhmeli (1).xlsx`);
await page.waitForSelector('.gk-preview-list.is-pick');
await page.locator('.gk-preview-list li', { hasText: 'gamarjveba' }).locator('input[type=checkbox]').uncheck();
await shot('23-quantities');
await page.locator('.gk-dlg-foot .ui-btn-primary').click();
await page.waitForSelector('.gk-grid');
await tab('პროექტები');
await page.waitForSelector('.gk-project');
await shot('24-projects-all');
await tab('კალენდარი');
await page.locator('.gk-seg button', { hasText: '6 კვირა' }).click();
await shot('25-calendar-6-weeks');

// 1280 wide.
await page.setViewportSize({ width: 1280, height: 800 });
await shot('26-calendar-1280');
await tab('დღეს');
await shot('27-today-1280');
await tab('3D');
await page.waitForSelector('.gk-world canvas');
await page.waitForTimeout(5000);
await shot('28-3d-journal-1280');

check(errors.length === 0, `no errors in the page${errors.length ? `: ${errors.join(' | ')}` : ''}`);
await browser.close();
console.log('done');
