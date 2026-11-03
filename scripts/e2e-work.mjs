// The work screens, used as a person uses them: only what is on screen, in Georgian. Runs the five
// test tasks, plus corrections, drafts and a reload, on a laptop, and takes screenshots at laptop,
// tablet and phone sizes. It fails loudly at the first thing a person could not do.
//
//   npm run dev -- --port 5196   and the agent server (npm run agent; AGENT_PORT for both)
//   node scripts/seed-grafik.mjs http://localhost:5196
//   node scripts/e2e-work.mjs http://localhost:5196 [outDir]
//
// Run it against a dev server, never the live one: it changes the calendar.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const base = (process.argv[2] ?? 'http://localhost:5196').replace(/\/$/, '');
const out = process.argv[3] ?? fileURLToPath(new URL('../docs/screenshots/work/', import.meta.url));
mkdirSync(out, { recursive: true });
const state = async () => (await (await fetch(`${base}/api/company/grafik`)).json()).state;
const check = (ok, what) => {
  if (!ok) throw new Error(`Check failed: ${what}`);
  console.log(`  ✓ ${what}`);
};
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mNk+M/wn4EIwDiqEF8AAH0mCfnGOFtkAAAAAElFTkSuQmCC', 'base64');

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errors = [];
const open = async (viewport, touch = false) => {
  const ctx = await browser.newContext({ viewport, hasTouch: touch, isMobile: touch });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && !/WebGL|GPU|404/.test(m.text()) && errors.push(m.text()));
  await page.goto(`${base}/?view=factory`);
  await page.waitForSelector('.gw-top');
  await page.waitForTimeout(2500);
  return page;
};
const shot = async (page, name) => {
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${out}${name}.png` });
  console.log(`    ${name}.png`);
};
const tab = (page, label) => page.locator('.gk-views button', { hasText: label }).click();
const side = (page, label) => page.locator('.gw-places button', { hasText: label }).click();
/** Open a project from the list, as a person does; `who` picks whose work the 3D shows. */
const openSite = async (page, name, who = 'ობიექტი') => {
  await side(page, 'პროექტები');
  await page.locator('.gk-site-card', { hasText: name }).click();
  await page.waitForTimeout(1500);
  await page.locator('.gw-pbar-side button', { hasText: who }).click();
  await page.waitForTimeout(800);
};
const pickType = (page, label) => page.locator('.gw-type select').selectOption(label ? { label } : '');
const say = (page) => page.locator('.gw-toast span').first().textContent();
const count = async (page, label) => {
  const b = page.locator('.gw-legend button', { hasText: label });
  return (await b.count()) ? Number((await b.locator('em').textContent()).replace(/,/g, '')) : 0;
};

/** Click around in the 3D until an element is selected, as a person would. */
async function clickInModel(page) {
  const box = await page.locator('.gw-canvas canvas').boundingBox();
  for (let y = 0.28; y < 0.8; y += 0.06) {
    for (let x = 0.2; x < 0.95; x += 0.012) {
      await page.mouse.click(box.x + box.width * x, box.y + box.height * y);
      await page.waitForTimeout(12);
      if (await page.locator('.gw-selected').count()) return true;
    }
  }
  return false;
}

const page = await open({ width: 1440, height: 900 });

console.log('Task 1: the factory manager closes today, one element not done because of a power cut');
{
  const before = await state();
  await shot(page, 'laptop-1-today');
  check(await page.getByRole('heading', { name: 'დღეს ჩამოსასხმელი' }).isVisible(), "today's list is the first thing on screen");
  const row = page.locator('.gw-row').filter({ has: page.locator('.gw-stepper') }).first();
  const what = await row.locator('.gw-row-name b').textContent();
  await row.getByRole('button', { name: 'ერთით ნაკლები' }).click();
  check(await page.getByRole('button', { name: /დღის დახურვა: 1 არ შესრულდა/ }).isDisabled(), 'closing waits for the reason, so nothing false is recorded');
  await row.getByRole('radio', { name: 'დენი' }).click();
  await shot(page, 'laptop-2-not-done');
  await page.getByRole('button', { name: /დღის დახურვა: 1 არ შესრულდა/ }).click();
  await page.waitForSelector('.gw-closed');
  await shot(page, 'laptop-3-closed');
  const after = await state();
  const day = after.days.find((d) => d.date === before.today);
  check(after.today > before.today, 'the plan moved on to the next working day');
  check(day.items.filter((x) => x.reason === 'power').length === 1, `one item not done, reason power (${what})`);
  check(/არ გაკეთდა/.test(await page.locator('.gw-closed').textContent()), 'the screen says what was not done');
  await page.locator('.gw-closed .gw-x').click();
}

console.log("Task 2: the factory manager moves Nikora's columns a week later and sees what that changes");
{
  await tab(page, 'კალენდარი');
  await page.waitForTimeout(2000);
  await page.locator('.gk-chip', { hasText: 'ნიკორა' }).click();
  await page.waitForTimeout(1500);
  const before = await state();
  // A column cell of Nikora: its tooltip names the project.
  const cell = page.locator('.gk-row-n td.has-cast:not(.is-past)[title*="ნიკორა"]').filter({ hasNotText: '+' }).first();
  await cell.scrollIntoViewIfNeeded();
  await cell.click();
  await page.waitForTimeout(1200);
  check(await page.locator('.gw-block').isVisible(), 'the block is picked, with its moves and a way into its project');
  await shot(page, 'laptop-4-block');
  await page.getByRole('button', { name: '1 კვირით გვიან' }).click();
  await page.waitForSelector('.gw-notice.is-draft');
  await shot(page, 'laptop-5-draft');
  check(/გეგმა ჯერ არ შეცვლილა/.test(await page.locator('.gw-notice.is-draft').textContent()), 'the draft says nothing changed yet');
  check(/ხდება/.test(await page.locator('.gw-notice.is-draft').textContent()), 'and says what really moves, from when to when');
  check(!Object.keys((await state()).moves.factory).length, 'nothing moved on the server before someone decides');
  await page.locator('.gw-notice.is-draft').getByRole('button', { name: 'გაუქმება', exact: true }).click();
  await page.waitForTimeout(500);
  check(!(await state()).draft, 'discarding leaves the plan as it was');
  // Drag: the same thing with the mouse.
  const c2 = page.locator('.gk-row-n td.has-cast:not(.is-past)[title*="ნიკორა"]').filter({ hasNotText: '+' }).nth(2);
  await c2.scrollIntoViewIfNeeded();
  const b = await c2.boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2 + b.width * 7, b.y + b.height / 2, { steps: 6 });
  check(/\+7/.test(await page.locator('.gw-drag-tip').textContent()), 'dragging shows how many days');
  await page.mouse.up();
  await page.waitForSelector('.gw-notice.is-draft');
  check(!!(await state()).draft, 'dragging makes a draft');
  await page.getByRole('button', { name: 'ცვლილების დადასტურება' }).click();
  await page.waitForTimeout(600);
  const used = await state();
  check(!used.draft && Object.keys(used.moves.factory).length === 1, 'using the draft changes the plan');
  await page.locator('.gw-toast').getByRole('button', { name: 'გაუქმება' }).click();
  await page.waitForTimeout(600);
  check(!Object.keys((await state()).moves.factory).length, 'undo puts the plan back');
  // Undo goes back one step: to the draft, for someone to decide again.
  check(!!(await state()).draft, 'and the draft is back to decide on');
  await page.locator('.gw-notice.is-draft').getByRole('button', { name: 'გაუქმება', exact: true }).click();
  await page.waitForTimeout(400);
  void before;
}

console.log('Task 3: the site manager finds a column, marks it defective, then undoes it');
{
  await openSite(page, 'ფონიჭალა');
  await page.waitForTimeout(1500);
  await pickType(page, 'სვეტი');
  await page.waitForTimeout(400);
  await shot(page, 'laptop-6-site-columns');
  check(await clickInModel(page), 'a column can be clicked in the 3D');
  await shot(page, 'laptop-7-column');
  const title = await page.locator('.gw-selected h3').textContent();
  check(/სვეტი/.test(title), `the card says what it is: ${title}`);
  const def0 = await count(page, 'დეფექტური');
  await page.locator('.gw-selected').getByRole('button', { name: 'დეფექტურად მონიშვნა' }).click();
  await page.waitForTimeout(500);
  check((await count(page, 'დეფექტური')) === def0 + 1, 'it counts as defective');
  check(await page.locator('.gw-defect').isVisible(), 'its card says defective, when and who');
  await shot(page, 'laptop-8-defect');
  await page.locator('.gw-toast').getByRole('button', { name: 'გაუქმება' }).click();
  await page.waitForTimeout(500);
  check((await count(page, 'დეფექტური')) === def0, 'undo clears it');
}

console.log('Task 4: say what the site looked like last Friday');
{
  const now = await count(page, 'დამონტაჟებული') + await count(page, 'დამაგრებული');
  await pickType(page, null);
  await page.keyboard.press('Escape');
  const all = await count(page, 'დამონტაჟებული') + await count(page, 'დამაგრებული');
  await page.locator('.gw-date-main').click();
  await shot(page, 'laptop-9-calendar');
  await page.locator('.gw-cal-day[aria-label^="პარასკევი, 30 ოქტომბერი"]').click();
  await page.waitForTimeout(500);
  check(await page.locator('.gw-notice.is-past').isVisible(), 'a past day is plain to see');
  const then = await count(page, 'დამონტაჟებული') + await count(page, 'დამაგრებული');
  check(then < all, `the 3D goes back: ${then} up then, ${all} now`);
  await shot(page, 'laptop-10-friday');
  await page.locator('.gw-notice.is-past').getByRole('button', { name: 'დღევანდელზე დაბრუნება' }).click();
  await page.waitForTimeout(400);
  check(!(await page.locator('.gw-notice.is-past').count()), 'back to today in one click');
  void now;
}

console.log('Either: add a photo to an element, then find it again');
{
  await clickInModel(page);
  const title = await page.locator('.gw-selected h3').textContent();
  await page.locator('.gw-ctabs-bar').getByRole('tab', { name: /ფაილები/ }).click();
  await page.locator('.gw-selected').getByLabel('დამატება: ფოტო').setInputFiles({ name: 'ბზარი.png', mimeType: 'image/png', buffer: PNG });
  await page.waitForSelector('.gw-doc');
  check(/ბზარი\.png/.test(await page.locator('.gw-doc').textContent()), 'the photo is on the element');
  await page.locator('.gw-selected').getByLabel('დამატება: პასპორტი').setInputFiles({ name: 'პასპორტი.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') });
  await page.waitForFunction(() => document.querySelectorAll('.gw-doc').length === 2);
  await shot(page, 'laptop-11-documents');
  await page.locator('.gw-thumb').first().click();
  check(await page.locator('.gw-lightbox img').isVisible(), 'the photo opens large');
  await page.locator('.gw-lightbox').getByRole('button', { name: 'დახურვა' }).click();
  await page.locator('.gw-selected .gw-card-head .gw-x').click();
  await page.locator('.gw-legend button', { hasText: 'ფაილებით' }).click();
  await page.waitForTimeout(400);
  check(await clickInModel(page), 'with only documented elements on screen, it can be found');
  check((await page.locator('.gw-selected h3').textContent()) === title, `it is the same element: ${title}`);
  await page.locator('.gw-ctabs-bar').getByRole('tab', { name: /ფაილები/ }).click();
  check(await page.locator('.gw-thumb img').evaluate((i) => i.complete && i.naturalWidth > 0), 'its photo comes from the server');
  await page.locator('.gw-legend button', { hasText: 'ფაილებით' }).click();
}

console.log('A past day can be corrected, and says who did it; the future cannot be written');
{
  const s = await state();
  await page.keyboard.press('Escape');
  await page.locator('.gw-pbar-side button', { hasText: 'საწარმო' }).click();
  await page.waitForTimeout(1000);
  await page.locator('.gw-date-main').click();
  await page.locator('.gw-cal-quick').getByRole('button', { name: 'გუშინ' }).click();
  await page.waitForTimeout(500);
  await page.locator('.gw-sched-name').first().click();
  await page.waitForTimeout(800);
  await page.locator('.gw-steps').getByRole('button', { name: 'ყალიბში' }).click();
  await page.waitForTimeout(600);
  const after = await state();
  const fixes = Object.values(after.elements[Object.keys(after.elements).find((k) => after.projects.find((p) => p.id === k)?.name === 'ფონიჭალა')]).flatMap((r) => r.fixes);
  check(fixes.some((f) => f.who === 'factory' && f.status === 1), 'the correction records the day, the status and who');
  await page.locator('.gw-toast').getByRole('button', { name: 'გაუქმება' }).click();
  await page.waitForTimeout(400);
  await page.locator('.gw-date-main').click();
  await page.locator('.gw-cal-quick').getByRole('button', { name: 'ხვალ' }).click();
  await page.waitForTimeout(600);
  check(await page.locator('.gw-notice.is-future').isVisible(), 'a coming day says it is the plan');
  await page.keyboard.press('Escape');
  await page.locator('.gw-sched-name').first().click();
  await page.waitForTimeout(500);
  check(await page.locator('.gw-steps button').first().isDisabled(), 'statuses cannot be written on a coming day');
  await shot(page, 'laptop-12-tomorrow');
  await page.locator('.gw-notice.is-future').getByRole('button', { name: 'დღევანდელზე დაბრუნება' }).click();
  void s;
}

console.log('With the chat open, nothing the work needs is covered');
{
  await page.locator('.gw-claude').click();
  await page.waitForTimeout(500);
  await page.locator('.gw-date-main').click();
  await page.locator('.gw-cal-quick').getByRole('button', { name: 'გუშინ' }).click({ timeout: 4000 });
  await page.waitForTimeout(400);
  await page.locator('.gw-notice.is-past').getByRole('button', { name: 'დღევანდელზე დაბრუნება' }).click({ timeout: 4000 });
  check(!(await page.locator('.gw-notice.is-past').count()), 'the calendar and the way back can be pressed');
  await page.locator('.agent-attach input').setInputFiles({ name: 'ჩატი.png', mimeType: 'image/png', buffer: PNG });
  await page.waitForSelector('.agent-files span');
  check(/ჩატი\.png/.test(await page.locator('.agent-files').textContent()) && !(await page.locator('#agent-input').inputValue()), 'an attached file shows as a chip, not as text in the message');
  await page.locator('.agent-files button').click();
  await side(page, 'საწარმო');
  await tab(page, 'კალენდარი');
  await page.waitForTimeout(1500);
  await page.locator('.gk-row-n td.has-cast:not(.is-past)[title*="ნიკორა"]').filter({ hasNotText: '+' }).first().click();
  await page.getByRole('button', { name: '1 კვირით გვიან' }).click();
  await page.waitForSelector('.gw-notice.is-draft');
  await shot(page, 'laptop-chat-draft');
  await page.locator('.gw-notice.is-draft').getByRole('button', { name: 'გაუქმება', exact: true }).click({ timeout: 4000 });
  await page.waitForTimeout(400);
  check(!(await state()).draft, 'the draft can be decided');
  await page.locator('.agent').getByRole('button', { name: 'დახურვა' }).click();
}

console.log('Everything is still there after a reload');
{
  const before = await state();
  await page.reload();
  await page.waitForSelector('.gw-top');
  await page.waitForTimeout(1500);
  const after = await state();
  check(JSON.stringify(before.elements) === JSON.stringify(after.elements) && before.today === after.today, 'the server kept every element');
  check(/view=factory-all/.test(page.url()) && (await page.locator('.gk-grid').isVisible()), 'the same screen comes back: the address follows it');
}

console.log('Tablet and phone');
for (const [name, viewport, touch] of [['tablet', { width: 820, height: 1180 }, true], ['phone', { width: 390, height: 844 }, true]]) {
  const p = await open(viewport, touch);
  const wide = () => p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  await shot(p, `${name}-1-today`);
  check(!(await wide()), `${name}: nothing runs off the side`);
  check(await p.getByRole('button', { name: /ყველაფერი შესრულდა/ }).isVisible(), `${name}: "all done" is in reach`);
  const ids = await p.locator('.gw-stepper button').first().boundingBox();
  check(ids.width >= 44 && ids.height >= 44, `${name}: the buttons are big enough for a finger (${ids.width}×${ids.height})`);
  await p.locator('.gw-date-main').click();
  await shot(p, `${name}-2-calendar`);
  await p.keyboard.press('Escape');
  await tab(p, 'კალენდარი');
  await p.waitForTimeout(1500);
  await shot(p, `${name}-3-all`);
  check(!(await wide()), `${name}: the calendar scrolls inside itself`);
  await openSite(p, 'ფონიჭალა');
  await p.waitForTimeout(2000);
  await shot(p, `${name}-4-site`);
  check(!(await wide()), `${name}: the site's plan fits`);
  if (name === 'phone') {
    await p.locator('.gw-find input').fill('C3');
    await p.keyboard.press('Enter');
    await p.waitForTimeout(900);
    const card = await p.locator('.gw-selected').boundingBox();
    check(card && card.y + 80 < 844, 'phone: what is selected shows at once, over the 3D');
    await shot(p, 'phone-5-selected');
  }
  await p.context().close();
}

console.log('The other screens open, and a project with no 3D model works');
{
  const q = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  q.on('pageerror', (e) => errors.push(e.message));
  q.on('console', (m) => m.type() === 'error' && !/WebGL|GPU|404/.test(m.text()) && errors.push(m.text()));
  for (const [view, sees] of [['map', '.gw-top'], ['factory-3d', '.gk-world-bar'], ['factory-yard', '.gk-yard'], ['sites', '.gk-site-card'], ['settings', '.gw-reset']]) {
    await q.goto(`${base}/?view=${view}`);
    await q.waitForSelector(sees, { timeout: 30000 });
    check(true, `${view} opens`);
  }
  await q.goto(`${base}/?site=ponichala&view=order`);
  await q.waitForSelector('.gk-order', { timeout: 30000 });
  check(true, 'a site opens by its link');
  await q.goto(`${base}/?factory`);
  await q.waitForSelector('.fx-top', { timeout: 30000 });
  check(true, "the plant head's screen opens");
  // The replay follows the calendar.
  await q.goto(`${base}/?view=factory-3d`);
  await q.waitForSelector('.gk-world-bar');
  await q.waitForTimeout(1500);
  await q.locator('.gw-date-step').last().click();
  await q.waitForTimeout(600);
  check((await q.locator('.gw-replay-day').textContent()).includes((await q.locator('.gw-date-main b').textContent()).split(', ')[1].split(' ')[0]), 'the replay goes to the day picked on the calendar');
  // A project by quantities: no 3D, but the factory still works with it.
  const r = await fetch(`${base}/api/company/grafik/events`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ who: 'owner', events: [{ type: 'grafik.project', data: { id: 'kmc', name: 'KMC', due: null, color: '#FFD966', source: 'manual', lines: [{ type: 'column', mark: '60X60', total: 6, left: 6 }] } }] }) });
  check(r.ok, 'a project by quantities comes in');
  await q.goto(`${base}/?site=kmc`);
  await q.waitForSelector('.gw-no3d');
  check(await q.locator('.gw-no3d').isVisible(), 'it says plainly it has no 3D');
  await shot(q, 'laptop-13-no-3d');
  // From empty: the first thing on screen says what to do.
  await fetch(`${base}/api/company/grafik/start`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ mode: 'zero', date: '2026-11-02' }) });
  await q.goto(`${base}/?view=factory`);
  await q.waitForSelector('.gk-empty');
  await q.getByRole('button', { name: 'პროექტის დამატება' }).click();
  await q.waitForTimeout(800);
  await shot(q, 'laptop-14-empty');
  await q.close();
}

check(!errors.length, `no errors in the browser${errors.length ? `: ${errors.slice(0, 4).join(' | ')}` : ''}`);
await browser.close();
console.log('All done.');
