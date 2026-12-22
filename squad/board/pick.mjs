// The owner's picks, for the accounts. A question lives in docs/picks/<id>.json, the owner's answer beside it in <id>.answer.json (the Hub writes that).
//   pick.mjs list            every pick with its state and answer, fresh from the shared branch
//   pick.mjs check <file>    is this question file right? Then commit it with its mockups and land it: it shows on the Hub by itself
//   pick.mjs built <id> <commit>    the picked one is built (writes "built" into the question file in this folder: commit and land it)
// {"id":"song-menu","item":"3u4","title":"Song menu","question":"Which menu?","options":[{"key":"A","name":"Sheet","what":"how it differs, one line","mockup":"docs/mockups/song-menu/a.html"}],"recommend":"A"}
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { BRANCH, ID, REPO, Refused, clean, cli, gitIn } from './lib.mjs';

export const PICK = /^[a-z0-9][a-z0-9-]{1,40}$/;
const MOCK = /^(docs|design)\/(?!private\/)(?!.*\.\.)[\w./-]{1,150}\.html$/;
export function checkPick(p) {
  if (!p || !PICK.test(p.id ?? '')) throw new Refused('bad pick id');
  if (p.item != null && !ID.test(p.item)) throw new Refused('item must be a board id');
  if (!Array.isArray(p.options) || p.options.length < 2 || p.options.length > 12) throw new Refused('2 to 12 options');
  const options = p.options.map((o) => {
    if (!/^[A-Z0-9]{1,3}$/.test(o?.key ?? '')) throw new Refused('option keys are A, B, C...');
    if (o.mockup != null && !MOCK.test(o.mockup)) throw new Refused(`bad mockup path: ${o.mockup}`);
    return { key: o.key, name: clean(o.name, 80), what: clean(o.what, 300), ...(o.mockup ? { mockup: o.mockup } : {}) };
  });
  if (new Set(options.map((o) => o.key)).size !== options.length) throw new Refused('two options share a key');
  if (p.recommend != null && !options.some((o) => o.key === p.recommend)) throw new Refused('recommend is not an option');
  return { id: p.id, ...(p.item ? { item: p.item } : {}), title: clean(p.title, 80), question: clean(p.question, 300), options, ...(p.recommend ? { recommend: p.recommend } : {}) };
}
/** names + read(name) -> the list the Hub shows. A broken file is left out, never fatal. */
export function picksFrom(names, read) {
  return names.filter((n) => n.endsWith('.json') && !n.endsWith('.answer.json')).sort().map((n) => {
    try {
      const raw = JSON.parse(read(n)), p = checkPick(raw); if (`${p.id}.json` !== n) return null;
      let a = null; try { const x = JSON.parse(read(`${p.id}.answer.json`)); if (x.choice && !isNaN(Date.parse(x.at))) a = { choice: String(x.choice), note: String(x.note ?? '').slice(0, 1000), at: x.at }; } catch { /* not picked yet */ }
      return { ...p, ...(a ? { answer: a } : {}), state: !a ? 'waiting' : Date.parse(raw.built?.at ?? 0) >= Date.parse(a.at) ? 'built' : 'picked' };   // a change of mind after building = to do again
    } catch { return null; }
  }).filter(Boolean);
}
export const readPicks = (repo) => { const d = path.join(repo, 'docs', 'picks'); return fs.existsSync(d) ? picksFrom(fs.readdirSync(d), (n) => fs.readFileSync(path.join(d, n), 'utf8')) : []; };

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) await cli(async () => {
  const [cmd, x, commit] = process.argv.slice(2);
  if (cmd === 'list') {
    const git = gitIn(REPO); git(['fetch', '-q', 'origin', BRANCH]); const names = git(['ls-tree', '--name-only', 'FETCH_HEAD', 'docs/picks/']).out.split('\n').filter(Boolean).map((n) => path.posix.basename(n));
    const all = picksFrom(names, (n) => { const r = git(['show', `FETCH_HEAD:docs/picks/${n}`], { must: false }); if (!r.ok) throw new Error('none'); return r.out; });
    for (const p of all) console.log(`${p.state.toUpperCase()} ${p.id}${p.item ? ` (${p.item})` : ''}: ${p.title}${p.answer ? ` -> ${p.answer.choice}${p.answer.note ? ` | owner's note: ${p.answer.note}` : ''}` : ''}`);
    if (!all.length) console.log('no picks yet'); return 0;
  }
  if (cmd === 'check') { const p = checkPick(JSON.parse(fs.readFileSync(x, 'utf8'))); if (path.basename(x) !== `${p.id}.json`) throw new Refused(`name it docs/picks/${p.id}.json`); for (const o of p.options) if (o.mockup && !fs.existsSync(path.join(REPO, o.mockup))) throw new Refused(`missing ${o.mockup}`); console.log('good: commit it with its mockups and land it'); return 0; }
  if (cmd === 'built' && PICK.test(x ?? '') && commit) { const f = path.join(REPO, 'docs', 'picks', `${x}.json`), p = JSON.parse(fs.readFileSync(f, 'utf8')); p.built = { at: new Date().toISOString(), commit: clean(commit, 80) }; fs.writeFileSync(f, JSON.stringify(p, null, 1) + '\n'); console.log(`${x} marked built: commit and land docs/picks/${x}.json`); return 0; }
  throw new Refused('use: pick.mjs list | check <file> | built <id> <commit>');
});
