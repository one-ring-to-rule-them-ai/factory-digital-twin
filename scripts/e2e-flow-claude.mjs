// Claude on the flow screen, through the real chat: it proposes dates, nothing changes, a person
// approves on screen. Needs a Claude login in the agent server's HOME, and a project already on the
// dev server (run e2e-flow.mjs first). Never against the live server.
//   node scripts/e2e-flow-claude.mjs http://localhost:5198 [outDir]
import { chromium } from 'playwright';
const base = (process.argv[2] ?? 'http://localhost:5198').replace(/\/$/, '');
const out = process.argv[3] ?? 'flow-shots';
const state = async () => (await (await fetch(`${base}/api/company/grafik`)).json()).state;
const check = (ok, what) => {
  if (!ok) throw new Error(`Check failed: ${what}`);
  console.log(`  ✓ ${what}`);
};
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
p.setDefaultTimeout(60000);
const s0 = await state();
const P = s0.projects.find((x) => x.ref === 'ponichala');
await p.goto(`${base}/?flow&step=assembly&project=${encodeURIComponent(P.id)}`);
await p.waitForSelector('.gbar');
await p.waitForTimeout(2500);
await p.locator('.ask').click();
await p.waitForSelector('.agent');
const say = async (text) => {
  await p.locator('.agent textarea').fill(text);
  await p.keyboard.press('Enter');
};
await say(`${P.name}: P2 მარკის ელემენტებს მონტაჟის თარიღად შესთავაზე 2027-11-01. გააკეთე წინადადება (draft) grafik-dates-ით.`);
let draft = null;
for (let t = Date.now(), asked = false; Date.now() - t < 240000 && !draft; ) {
  await p.waitForTimeout(4000);
  draft = (await state()).draft;
  if (!draft && !asked && Date.now() - t > 90000 && !(await p.locator('.agent textarea').isDisabled())) {
    asked = true;
    await say('კი, გააკეთე წინადადება.');
  }
}
check(!!draft, `Claude made a draft in the chat: ${draft?.notes?.join('; ')}`);
await p.waitForTimeout(4000);
const panel = await p.locator('.panel').innerText();
check(/გეგმა ჯერ არ შეცვლილა/.test(panel), 'the screen shows it and says nothing changed yet');
const dates = (s) => Object.values(s.planDates.site[P.id] ?? {}).filter((d) => d === '2027-11-01').length;
check(dates(await state()) === 0, 'the plan has not changed');
await p.screenshot({ path: `${out}/23-claude-draft.png` });
await p.locator('.panel .banner .primary').click();
await p.waitForTimeout(2000);
const n = dates(await state());
check(n > 0, `a person approves on screen and ${n} elements get the date`);
await b.close();
console.log('Claude path passed.');
