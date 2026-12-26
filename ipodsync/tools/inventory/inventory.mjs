#!/usr/bin/env node
// docs/FEATURES.md (every feature, web and phone) and docs/ACTIONS.md (every control), made from the code.
//   node ipodsync/tools/inventory/inventory.mjs           writes both
//   node ipodsync/tools/inventory/inventory.mjs --check   only says what is wrong; exit 1 if a page, screen, job or address is in no feature, or a proof is gone
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, files, hidden, phoneHidden, web, phone, server, tests } from './scan.mjs';
import { FEATURES, PARTS } from './features.mjs';

const w = web(), p = phone(), s = server(), t = tests();
const src = [...files('ipodsync/src', ['.razor', '.cs', '.js']), ...files('android/app/src/main/java/com/ipodemu', ['.kt'])];
const byName = {}; for (const f of src) (byName[path.basename(f).replace(/\.\w+$/, '')] ??= []).push(f);
const text = {}, read = (f) => (text[f] ??= fs.readFileSync(path.join(ROOT, f), 'utf8'));
const bad = [], used = new Set(), proofFiles = {};

function proven(one, side, name) {
  const i = one.indexOf(':'), kind = one.slice(0, i), what = one.slice(i + 1).trim();
  if (kind === 'page') { const x = w.pages.find((y) => y.route === what); used.add(one); return x?.file; }
  if (kind === 'screen') { used.add(one); return p.screens.find((y) => y.name === what)?.file; }
  if (kind === 'job') { used.add(one); return s.jobs.find((y) => y.name === what)?.file; }
  if (kind === 'api') { const x = s.endpoints.filter((y) => y.url === what || y.url.startsWith(what + '/')); x.forEach((y) => used.add('api:' + y.url)); return x[0]?.file; }
  return (byName[kind] ?? []).filter((f) => (side === 'phone') === f.endsWith('.kt')).find((f) => new RegExp(what, 'i').test(read(f)));
}
const rows = [];
for (const [cat, list] of Object.entries(FEATURES)) for (const [name, what, onWeb, onPhone, note = ''] of list) {
  const side = (e, which) => {
    if (e === null || e === 'by-design') return false;
    for (const one of e.split(' + ')) { const f = proven(one, which, name); if (!f) bad.push(`${name} (${which}): "${one}" is not in the code any more`); else (proofFiles[f] ??= new Set()).add(name); }
    return true;
  };
  const a = side(onWeb, 'web'), b = side(onPhone, 'phone');
  if ((!a || !b) && !note) bad.push(`${name}: not on the ${a ? 'phone' : 'web'} and no note why`);
  rows.push({ cat, name, what, web: a, phone: b, note });
}
for (const x of w.pages) if (!used.has('page:' + x.route)) bad.push(`page ${x.route} is in no feature`);
for (const x of p.screens) if (!used.has('screen:' + x.name)) bad.push(`phone screen ${x.name} is in no feature`);
for (const x of s.jobs) if (!used.has('job:' + x.name)) bad.push(`background job ${x.name} is in no feature`);
for (const u of new Set(s.endpoints.map((x) => x.url))) if (!used.has('api:' + u)) bad.push(`server address ${u} is in no feature`);

for (const f of new Set([...w.actions, ...p.actions].map((a) => a.file))) {
  const base = path.basename(f).replace(/\.\w+$/, ''), part = PARTS[base];
  if (part) {
    if (part !== 'shared' && !rows.some((r) => r.name === part)) bad.push(`PARTS: ${base} points at "${part}", which is no feature`);
    (proofFiles[f] ??= new Set()).add(part === 'shared' ? 'many pages (a shared piece)' : part);
  } else if (!proofFiles[f]) bad.push(`${path.basename(f)} has controls but is in no feature (add it there, or to PARTS)`);
}

if (process.argv.includes('--check')) {
  console.log(bad.length ? `${bad.length} wrong. Fix ipodsync/tools/inventory/features.mjs:\n` + bad.join('\n') : `ok: ${rows.length} features, ${w.actions.length} web and ${p.actions.length} phone controls`);
  process.exit(bad.length ? 1 : 0);
}

// ---------- which tests name a control ----------
const generic = new Set(['play', 'pause', 'next', 'close', 'back', 'cancel', 'save', 'on', 'off', 'done', 'add', 'all', 'more', 'open', 'remove', 'previous', 'music', 'web', 'phone', 'songs', 'song', 'settings', 'search']);
function tested(a) {
  const base = path.basename(a.file).replace(/\.\w+$/, ''), pool = t[a.on];
  const keys = [a.testid, ...(a.named ? a.say : []).map((x) => x.split('…')[0].trim())].filter((x) => x && x.length > 3);
  const plain = keys.filter((k) => !generic.has(k.toLowerCase()));
  const hit = pool.filter((x) => plain.some((k) => x.text.includes(k)));
  const best = hit.find((x) => x.name.toLowerCase().includes(base.toLowerCase().replace(/ui$/, ''))) ?? hit[0];
  return { name: best?.name, only: a.named && !plain.length };
}
const md = (x) => String(x).replace(/\|/g, '\\|').replace(/</g, '&lt;').slice(0, 110);
const all = [...w.actions, ...p.actions].map((a) => ({ ...a, ...{ test: tested(a) } }));
const n = (on, f) => all.filter((a) => a.on === on && f(a)).length, pct = (on) => Math.round(100 * n(on, (a) => a.test.name) / n(on, (a) => a.named && !a.test.only));

let out = `# Every action in FLACie\n\nMade from the code by \`node ipodsync/tools/inventory/inventory.mjs\`: do not edit by hand, run it again.\n\n` +
  `**${n('web', () => true)} controls on the web, ${n('phone', () => true)} on the phone.** "Test" is a test that names the control: a lead, not proof that it presses it. "-" = no test names it. "no words" = the control has no label of its own in the code (its words come from data, or it is a shared piece). "common word" = a word like Play, too common to look up.\n\n` +
  `Named in a test: ${pct('web')} % on the web, ${pct('phone')} % on the phone.\n\nAt the end: gestures and keys in the web's scripts, the phone's gestures, its home-screen widget, Alexa, the car. Not in here: what the system itself draws, such as the lock screen.\n`;
for (const on of ['web', 'phone']) {
  out += `\n# ${on === 'web' ? 'Web' : 'Phone'}\n`;
  for (const f of [...new Set(all.filter((a) => a.on === on).map((a) => a.file))]) {
    const group = {};
    for (const a of all.filter((x) => x.file === f)) { const label = a.named ? a.say.join(' / ') : `no words: ${a.say[0] ?? a.hand}`; const g = (group[label + a.how] ??= { label, how: a.how, n: 0, test: a.test }); g.n++; }
    const inn = [...(proofFiles[f] ?? [])];
    out += `\n## ${path.basename(f)}\n\n${inn.length ? `Part of: ${inn.slice(0, 8).join(', ')}\n\n` : ''}| Control | How | Test |\n|---|---|---|\n`;
    for (const g of Object.values(group)) out += `| ${md(g.label)}${g.n > 1 ? ` (${g.n} places)` : ''} | ${g.how} | ${g.test.name ?? (g.test.only ? 'common word' : '-')} |\n`;
  }
}
const h = hidden();
out += `\n# Gestures and keys in the web's scripts\n\n${h.scripts.length} places. "What" is the note the code has above it, cut short.\n`;
for (const f of new Set(h.scripts.map((x) => x.file))) {
  out += `\n## ${path.basename(f)}\n\n| How | What |\n|---|---|\n`;
  for (const l of new Set(h.scripts.filter((x) => x.file === f).map((x) => `| ${x.how}${x.keys.length ? ` (${x.keys.join(', ')})` : ''} | ${md(x.about) || '-'} |`))) out += l + '\n';
}
const ph = phoneHidden();
out += `\n# Gestures on the phone\n\n${ph.gestures.length} places. "What" is the note the code has near it, cut short.\n`;
for (const f of new Set(ph.gestures.map((x) => x.file))) {
  out += `\n## ${path.basename(f)}\n\n| How | In | What |\n|---|---|---|\n`;
  for (const l of new Set(ph.gestures.filter((x) => x.file === f).map((x) => `| ${x.how} | ${x.where || '-'} | ${md(x.about) || '-'} |`))) out += l + '\n';
}
out += `\n# On the phone's home-screen widget\n\n${ph.widget.map(md).join(', ')}\n`;
out += `\n# Alexa understands\n\n${h.alexa.join(', ')}\n\n# On the car's screen (Android Auto)\n\n${h.car.map(md).join(', ')}\n`;
fs.writeFileSync(path.join(ROOT, 'docs/ACTIONS.md'), out);

const gap = rows.filter((r) => r.note.startsWith('partly: ') || ((!r.web || !r.phone) && !r.note.startsWith('by design')));
let fe = `# What FLACie can do\n\nMade from the code by \`node ipodsync/tools/inventory/inventory.mjs\`; the words are in \`ipodsync/tools/inventory/features.mjs\`. ${rows.length} features. Every control: [ACTIONS.md](ACTIONS.md).\n`;
for (const cat of Object.keys(FEATURES)) { fe += `\n## ${cat}\n\n| Feature | What it does | Web | Phone | Note |\n|---|---|---|---|---|\n`; for (const r of rows.filter((x) => x.cat === cat)) fe += `| ${md(r.name)} | ${md(r.what)} | ${r.web ? 'yes' : 'no'} | ${r.phone ? (r.note.startsWith('partly: ') ? 'partly' : 'yes') : 'no'} | ${r.note.slice(0, 160)} |\n`; }
fe += `\n## On one side only, and not by design\n\n${gap.map((r) => `- **${r.name}**: ${r.web && r.phone ? '' : r.web ? 'web only. ' : 'phone only. '}${r.note}`).join('\n') || 'None.'}\n`;
fs.writeFileSync(path.join(ROOT, 'docs/FEATURES.md'), fe);
console.log(`${rows.length} features, ${w.actions.length} web and ${p.actions.length} phone controls, named in a test: web ${pct('web')} %, phone ${pct('phone')} %`);
if (bad.length) { console.log(bad.join('\n')); process.exitCode = 1; }
