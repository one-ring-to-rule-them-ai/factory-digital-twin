// The test tasks again, asked of Claude in Georgian through the chat's own API, with a real model.
// Approvals are answered yes, as a person would after reading them. It checks the saved state after
// each task, and that a plan change stays a draft until someone says yes.
//
//   node scripts/seed-grafik.mjs http://localhost:5196
//   node scripts/e2e-claude.mjs http://localhost:5196
//
// Run it against a dev server, never the live one: it changes the calendar and uses a Claude login.
const base = (process.argv[2] ?? 'http://localhost:5196').replace(/\/$/, '');
const state = async () => (await (await fetch(`${base}/api/company/grafik`)).json()).state;
const failures = [];
const check = (ok, what) => {
  console.log(`  ${ok ? '✓' : '✗'} ${what}`);
  if (!ok) failures.push(what);
};

let sessionId;
/** One message: the answer, the doors' approvals (answered yes unless told otherwise), the screen actions. */
async function ask(message, { view = 'factory today', approve = true } = {}) {
  console.log(`\n> ${message}`);
  const r = await fetch(`${base}/api/agent`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ message, ...(sessionId ? { sessionId } : {}), context: { view } }) });
  if (!r.ok || !r.body) throw new Error(`agent ${r.status}`);
  const out = { text: '', approvals: [], actions: [], errors: [] };
  let buf = '';
  const decoder = new TextDecoder();
  for await (const chunk of r.body) {
    buf += decoder.decode(chunk, { stream: true });
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (!line) continue;
      const e = JSON.parse(line);
      if (e.t === 'session') sessionId = e.id;
      else if (e.t === 'text') out.text += e.d;
      else if (e.t === 'action') out.actions.push(e.action);
      else if (e.t === 'error') out.errors.push(e.message);
      else if (e.t === 'approve') {
        out.approvals.push(e.title);
        console.log(`  [asks] ${e.title}`);
        await fetch(`${base}/api/agent/answer`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: e.id, allow: approve }) });
      }
    }
  }
  console.log(`  ${out.text.trim().replace(/\n+/g, '\n  ')}`);
  if (out.errors.length) console.log('  errors:', out.errors);
  return out;
}

const georgian = (t) => /[ა-ჰ]/.test(t) && !/\b(the|and|is|will|with)\b/i.test(t);
const before = await state();
const ponichala = before.projects.find((p) => p.ref === 'ponichala');
const nikora = before.projects.find((p) => p.ref === 'nikora');
const only = process.env.ONLY ? process.env.ONLY.split(',') : null;
const runs = (k) => !only || only.includes(k);
// A person selects the element in the 3D first; the chat knows what is selected.
const c3 = (await (await fetch(`${base}/api/company/grafik/elements-of?project=${encodeURIComponent(ponichala.id)}&mark=C3`)).json()).ids?.[0];
const selected = `site plan; project ფონიჭალა; day on screen: today; selected elements (1): ${c3}`;

if (runs('1')) {
  console.log('Task 1: close today, one purlin not done because of a power cut');
  const a = await ask('დღეს ყველაფერი შესრულდა, ოღონდ ერთი გრძივი ვერ ჩამოვასხით დენის გამო. დახურე დღე.');
  const s = await state();
  const day = s.days.find((d) => d.date === before.today);
  check(a.approvals.length >= 1, 'it asked first');
  check(s.today > before.today, 'the day is closed');
  check(!!day?.items.some((x) => x.type === 'purlin' && x.planned - x.done === 1 && x.reason === 'power'), 'one purlin not done, because of power');
  check(georgian(a.text), 'it answered in Georgian');
}

if (runs('2')) {
  console.log("\nTask 2: move Nikora's columns a week later; a draft until someone says yes");
  sessionId = undefined;
  const before2 = await state();
  const a = await ask('ნიკორას სვეტები ერთი კვირით გადაწიე. რა შეიცვლება?');
  const s = await state();
  check(!!s.draft, 'a draft is open');
  check(!Object.keys(s.moves.factory).length, 'the plan has not changed');
  check(!a.approvals.some((t) => /გამოყენ/.test(t)), 'it did not try to use the draft on its own');
  const b = await ask('კი, გამოვიყენოთ ეს გეგმა.');
  const s2 = await state();
  check(!s2.draft && !!s2.moves.factory[nikora.id]?.column, 'after a yes, the plan moved');
  check(b.approvals.length >= 1, 'it asked before using it');
  void before2;
}

if (runs('3')) {
  console.log('\nTask 3: a selected column: mark it defective, undo it');
  sessionId = undefined;
  const a = await ask('ეს ელემენტი მონიშნე დეფექტურად, შენიშვნა: ბზარი.', { view: selected });
  const s = await state();
  const bad = Object.entries(s.elements[ponichala.id] ?? {}).filter(([, r]) => r.defect);
  check(bad.length === 1, 'one element is defective');
  check(bad[0]?.[1].defect.note === 'ბზარი' && bad[0]?.[1].defect.who === 'claude', 'with its note, recorded as Claude');
  check(bad[0]?.[0] === c3, 'the selected one');
  check(/C3|დეფექტ/.test(a.text), 'it says what it did');
  await ask('დააბრუნე ეს ცვლილება.', { view: selected });
  const s2 = await state();
  check(!Object.values(s2.elements[ponichala.id] ?? {}).some((r) => r.defect), 'undo cleared it');
  // Claude's change can be taken back on screen too: the newest batch says who made it.
  await ask('ისევ მონიშნე ეს ელემენტი დეფექტურად.', { view: selected });
  const s3 = await state();
  check(s3.lastBatch?.who === 'claude', "the screen's undo knows Claude's change");
  await fetch(`${base}/api/company/grafik/undo`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ids: s3.lastBatch.ids, who: 'owner' }) });
  check(!Object.values((await state()).elements[ponichala.id] ?? {}).some((r) => r.defect), 'and undoes it');
}

if (runs('4')) {
  console.log('\nTask 4: what the site looked like last Friday');
  sessionId = undefined;
  const a = await ask('რა მდგომარეობა იყო ფონიჭალას ობიექტზე 30 ოქტომბერს? რამდენი იყო დამონტაჟებული?', { view: 'site today; project ფონიჭალა' });
  check(/\d/.test(a.text), `it gave numbers`);
  check(georgian(a.text), 'in Georgian');
}

if (runs('5')) {
  console.log('\nEither: add a photo to an element, then find it again');
  sessionId = undefined;
  const up = await fetch(`${base}/api/company/grafik/files`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'ბზარი.png', type: 'image/png', data: 'iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mNk+M/wn4EIwDiqEF8AAH0mCfnGOFtkAAAAAElFTkSuQmCC' }) });
  const { file } = await up.json();
  await ask(`[მიმაგრებული ფაილი: ${file.name}, id=${file.file}]\nეს ფოტო დაუმატე ამ ელემენტს.`, { view: selected });
  const s = await state();
  const has = Object.entries(s.elements[ponichala.id] ?? {}).filter(([, r]) => r.docs.some((d) => d.file === file.file));
  check(has.length === 1, 'the photo is on one element');
  check(has[0]?.[0] === c3, 'the selected one');
  const a = await ask('რომელ ელემენტებს აქვთ ფოტო ან დოკუმენტი ფონიჭალაზე?', { view: 'site plan; project ფონიჭალა' });
  check(has.length === 1 && (a.text.includes('C3') || a.text.includes(has[0][0])), 'it finds that element again');
}

console.log(failures.length ? `\n${failures.length} failed:\n- ${failures.join('\n- ')}` : '\nAll done.');
process.exit(failures.length ? 1 : 0);
