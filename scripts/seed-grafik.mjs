// Puts a working plant on a dev server: Nikora, Maxima and Movie Studio from Buildable, with days
// already closed (one with something not done), so every screen has something to show.
//
//   node scripts/seed-grafik.mjs http://localhost:5196 [start date] [days to close]
//
// It starts the calendar again on the server it talks to: run it against a dev server, never the
// live one.
const base = (process.argv[2] ?? 'http://localhost:5196').replace(/\/$/, '');
const start = process.argv[3] ?? '2026-10-12';
const closeDays = Number(process.argv[4] ?? 18);
const api = async (path, body) => {
  const r = await fetch(`${base}/api/company/grafik${path}`, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : undefined);
  if (!r.ok) throw new Error(`${path}: ${r.status} ${await r.text()}`);
  return r.json();
};

await api('/start', { mode: 'zero', date: start });
const events = [];
for (const [ref, due] of [['movie-studio', '2026-12-10'], ['nikora', '2027-08-30'], ['maxima', '2027-05-01']]) {
  const p = await api(`/buildable/${ref}?due=${due}`);
  const r = await api('/events', { who: 'owner', events: [{ type: 'grafik.project', data: p }] });
  events.push(r.state.projects.at(-1).id);
}
const [movie] = events;
for (let k = 0; k < closeDays; k++) {
  const { state } = await api('');
  // Every sixth day the power goes out for the purlins.
  const missed = k % 6 === 5 ? [{ project: movie, type: 'purlin', done: 0, reason: 'power' }] : [];
  await api('/close', { side: 'factory', items: missed, who: 'factory' });
  const after = (await api('')).state;
  // Whatever has been out of the yard goes to the first project's site, and the site works.
  if (k > 3) {
    for (const t of ['socket', 'column', 'truss', 'gutter', 'purlin']) {
      await api('/ship', { project: movie, type: t, n: 8, who: 'factory' }).catch(() => {});
    }
    if (after.today >= start) await api('/close', { side: 'site', project: movie, items: [], who: 'site' }).catch(() => {});
  }
  void state;
}
const { state } = await api('');
console.log(`Today ${state.today}; projects: ${state.projects.map((p) => `${p.name} (${p.lines.reduce((a, l) => a + l.left, 0)} left)`).join(', ')}`);
