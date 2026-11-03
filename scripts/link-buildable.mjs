// Connects a twin project to its Buildable project, so its elements show Buildable's drawings.
// We do this, not the plant's people: in Buildable, Share → public link, then
//
//   node scripts/link-buildable.mjs http://localhost:5196 https://app.buildable.to/project-v4/p/<token> [ponichala]
//
// The server reads the link (read-only), finds which project it is, and keeps it.
const [base, url, ref] = process.argv.slice(2);
if (!base || !url) {
  console.error('usage: node scripts/link-buildable.mjs <twin url> <Buildable share link> [project]');
  process.exit(1);
}
const r = await fetch(`${base.replace(/\/$/, '')}/api/company/grafik/links`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url, ...(ref ? { ref } : {}) }) });
const body = await r.json();
if (!r.ok) {
  console.error(body.error ?? r.status);
  process.exit(1);
}
console.log(`${body.ref} → ${body.name} (revision ${body.rev})`);
