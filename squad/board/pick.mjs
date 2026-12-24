// The owner's picks, for the accounts. A question lives in docs/picks/<id>.json. The answer never goes to the public repo: the Hub hands it to each PC's runner,
// which keeps it in its state folder (picks.json), and `list` shows it.
//   pick.mjs list            every pick with its state and answer, questions fresh from the shared branch
//   pick.mjs check <file>    is this question file right? Then commit it with its mockups and land it: it shows on the Hub by itself
//   pick.mjs mark <mockup.html> ...    puts the labels and arrows in: data-diff="Two or three words" on each thing that differs (a page drawn by a script: window.DIFFS = {'.css': 'Two or three words'}), and this draws them (4c2)
//   pick.mjs answered <id> <choice>    the owner answered it in a chat: it leaves the pick page (their words go in with said.mjs, never in here)
//   pick.mjs built <id> <commit>    the picked one is built (writes "built" into the question file in this folder: commit and land it)
//   A new round is a new file with the next number: library.json, library-2.json. The Hub shows only the newest one; the older leaves by itself (4h0)
//   Two files that ask the same thing name each other in "with": an answer to one takes the other off the page (4e5)
// {"id":"song-menu","item":"3u4","title":"Song menu","question":"Which menu?","options":[{"key":"A","name":"Sheet","what":"how it differs, one line","mockup":"docs/mockups/song-menu/a.html"}],"recommend":"A"}
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { BRANCH, ID, REPO, Refused, clean, cli, gitIn } from './lib.mjs';
import { said } from './said.mjs';
import { newestPicks } from '../hub/public/links.js';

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
  const said = p.answered && !isNaN(Date.parse(p.answered.at)) && (options.some((o) => o.key === p.answered.choice) || ['none', 'mix'].includes(p.answered.choice)) ? { choice: p.answered.choice, at: p.answered.at } : null;
  if (p.with != null && (!PICK.test(p.with) || p.with === p.id)) throw new Refused('with names another pick');
  return { id: p.id, ...(p.with ? { with: p.with } : {}), ...(said ? { answered: said } : {}), ...(p.item ? { item: p.item } : {}), title: clean(p.title, 80), question: clean(p.question, 300), options, ...(p.recommend ? { recommend: p.recommend } : {}) };
}
/** names + read(name) + answers {id: {choice, note, at}} -> the list the Hub shows. A broken file is left out, never fatal. */
export function picksFrom(names, read, answers = {}) {
  return names.filter((n) => n.endsWith('.json')).sort().map((n) => {
    try {
      const raw = JSON.parse(read(n)), p = checkPick(raw); if (`${p.id}.json` !== n) return null;
      const x = answers[p.id] ?? p.answered, a = x?.choice && !isNaN(Date.parse(x.at)) ? x : null, built = isNaN(Date.parse(raw.built?.at)) ? null : { at: raw.built.at, commit: String(raw.built.commit ?? '').slice(0, 80) };
      return { ...p, ...(built ? { built } : {}), ...(a ? { answer: a } : {}), state: !a ? 'waiting' : Date.parse(raw.built?.at ?? 0) >= Date.parse(a.at) ? 'built' : 'picked' };   // a change of mind after building = to do again
    } catch { return null; }
  }).filter(Boolean);
}
export const readPicks = (repo) => { const d = path.join(repo, 'docs', 'picks'); return fs.existsSync(d) ? picksFrom(fs.readdirSync(d), (n) => fs.readFileSync(path.join(d, n), 'utf8')) : []; };

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) await cli(async () => {
  const [cmd, x, commit] = process.argv.slice(2);
  if (cmd === 'list') {
    const git = gitIn(REPO); git(['fetch', '-q', 'origin', BRANCH]); const names = git(['ls-tree', '--name-only', 'FETCH_HEAD', 'docs/picks/']).out.split('\n').filter(Boolean).map((n) => path.posix.basename(n));
    const file = process.env.SQUAD_PICKS || path.join(process.env.SQUAD_SHOT_DIR || '.', '..', '..', 'picks.json'); let answers = {}; try { answers = Object.fromEntries(JSON.parse(fs.readFileSync(file, 'utf8')).map((a) => [a.id, a])); } catch { console.log('(no answers from the Hub on this PC yet)'); }
    const all = picksFrom(names, (n) => { const r = git(['show', `FETCH_HEAD:docs/picks/${n}`], { must: false }); if (!r.ok) throw new Error('none'); return r.out; }, answers);
    const now = newestPicks(all);
    for (const p of all) console.log(`${now.includes(p) ? p.state.toUpperCase() : 'REPLACED (a newer round is up)'} ${p.id}${p.item ? ` (${p.item})` : ''}: ${p.title}${p.answer ? ` -> ${p.answer.choice}${p.answer.note ? ` | owner's note: ${p.answer.note}` : ''}` : ''}`);
    if (!all.length) console.log('no picks yet'); const l = said(12); if (l.length) console.log(`\nWhat the owner said lately, to anyone (said.mjs list has more):\n${l.join('\n')}`); return 0;
  }
  if (cmd === 'check') { const p = checkPick(JSON.parse(fs.readFileSync(x, 'utf8'))); if (path.basename(x) !== `${p.id}.json`) throw new Refused(`name it docs/picks/${p.id}.json`); for (const o of p.options) if (o.mockup && !fs.existsSync(path.join(REPO, o.mockup))) throw new Refused(`missing ${o.mockup}`); if (!p.answered) for (const o of p.options) if (o.mockup) { const h = fs.readFileSync(path.join(REPO, o.mockup.replace(/#.*$/, '')), 'utf8'); if (!/data-diff=|window\.DIFFS ?=/.test(h.replace(/<script>\/\* callouts:[\s\S]*?<\/script>/, '')) || !h.includes('/* callouts:')) throw new Refused(`${o.mockup} does not show what is different: put data-diff="Two or three words" on each thing that differs, then pick.mjs mark it`); } console.log('good: commit it with its mockups and land it'); return 0; }
  if (cmd === 'mark' && x) {
    const js = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'callouts.js'), 'utf8').trim();
    for (const f of process.argv.slice(3)) { const h = fs.readFileSync(f, 'utf8').replace(/\n?<script>\/\* callouts:[\s\S]*?<\/script>/, ''), at = h.lastIndexOf('</body>'), tag = `\n<script>${js}</script>`; fs.writeFileSync(f, at < 0 ? h + tag : h.slice(0, at) + tag + h.slice(at)); console.log(`${f}: ${(h.match(/data-diff=/g) ?? []).length} labels`); } return 0;
  }
  if (cmd === 'answered' && PICK.test(x ?? '') && commit) { const f = path.join(REPO, 'docs', 'picks', `${x}.json`), p = JSON.parse(fs.readFileSync(f, 'utf8')); p.answered = { choice: commit, at: new Date().toISOString() }; if (!checkPick(p).answered) throw new Refused('that is not one of its options'); fs.writeFileSync(f, JSON.stringify(p, null, 1) + '\n'); console.log(`${x} answered ${commit}: commit and land docs/picks/${x}.json`); return 0; }
  if (cmd === 'built' && PICK.test(x ?? '') && commit) { const f = path.join(REPO, 'docs', 'picks', `${x}.json`), p = JSON.parse(fs.readFileSync(f, 'utf8')); p.built = { at: new Date().toISOString(), commit: clean(commit, 80) }; fs.writeFileSync(f, JSON.stringify(p, null, 1) + '\n'); console.log(`${x} marked built: commit and land docs/picks/${x}.json`); return 0; }
  throw new Refused('use: pick.mjs list | check <file> | mark <mockup.html> | answered <id> <choice> | built <id> <commit>');
});
