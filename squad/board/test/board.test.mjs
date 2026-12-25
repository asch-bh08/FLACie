// node --test squad/board/test/     Everything runs on throwaway repos in the temp folder with a local bare "origin": never the real checkout or GitHub.
import { frozen } from '../claim.mjs';
import { landing, waits } from '../../../.claude/hooks/release-still.mjs';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), tools = path.join(here, '..');
const T = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'squad-test-'))), BR = 'ui/living-sleeve';
const p = (...a) => path.join(T, ...a);
const git = (cwd, ...a) => { const r = spawnSync('git', a, { cwd, encoding: 'utf8' }); assert.equal(r.status, 0, `git ${a.join(' ')}: ${r.stderr}`); return r.stdout.trim(); };
const PY = process.platform === 'win32' ? 'python' : 'python3';
const node = (script, args, { env = {}, input = '' } = {}) => new Promise((done) => {
  const c = spawn(process.execPath, [path.join(tools, script), ...args], { env: { ...process.env, SQUAD_REPO: '', SQUAD_WORKTREE: '', ...env } }); let out = '', err = '';
  c.stdout.on('data', (d) => out += d); c.stderr.on('data', (d) => err += d); c.on('close', (code) => done({ code, out: out.trim(), err: err.trim() })); c.stdin.end(input);
});
// the owner's real python tools (when this PC has them) with the checkout's path replaced; elsewhere small stand-ins that do the same
const LOG = `import subprocess, sys, datetime
qid, words, so = sys.argv[1], sys.argv[2], sys.argv[3]
p = r"C:\\FLACie\\docs\\QUEUE-OPEN.md"
s = open(p, encoding="utf-8").read(); h = s.index("## Queue"); at = s.index("\\n", h) + 1
s = s[:at] + f'- [ ] **{qid}** (owner, 21 Dec ~10:00): So: {so}\\n' + s[at:]
open(p, "w", encoding="utf-8").write(s)
subprocess.run([sys.executable, r"C:/FLACie-handoff/board.py"], check=False)
subprocess.run(["git", "-C", r"C:\\FLACie", "add", "docs/BOARD.md", "docs/QUEUE-OPEN.md"], check=True)
subprocess.run(["git", "-C", r"C:\\FLACie", "commit", "-qm", f"Queue: {qid} logged"], check=True)
subprocess.run(["git", "-C", r"C:\\FLACie", "push", "-q"], check=False)
`;
const CLOSE = `import subprocess, sys, re
qid, where = sys.argv[1], sys.argv[2]
O, Dn = r"C:\\FLACie\\docs\\QUEUE-OPEN.md", r"C:\\FLACie\\docs\\QUEUE-DONE.md"
o = open(O, encoding="utf-8").read().split("\\n")
i = next(k for k, l in enumerate(o) if re.match(rf"^- \\[[ ~?x]\\] \\*\\*{re.escape(qid)}\\*\\*", l))
line = re.sub(r"^- \\[[ ~?x]\\] ", "- [x] ", o.pop(i)).replace(f"**{qid}**", f"**{qid}** [DONE: {where}]", 1)
open(O, "w", encoding="utf-8", newline="\\n").write("\\n".join(o))
d = open(Dn, encoding="utf-8").read(); h = d.index("## Done"); at = d.index("\\n", h) + 1
open(Dn, "w", encoding="utf-8", newline="\\n").write(d[:at] + line + "\\n" + d[at:])
subprocess.run([sys.executable, r"C:/FLACie-handoff/board.py"], check=False)
subprocess.run(["git", "-C", r"C:\\FLACie", "add", "docs/BOARD.md", "docs/QUEUE-OPEN.md", "docs/QUEUE-DONE.md"], check=True)
subprocess.run(["git", "-C", r"C:\\FLACie", "commit", "-qm", f"Queue: {qid} done"], check=True)
subprocess.run(["git", "-C", r"C:\\FLACie", "push", "-q"], check=False)
`;
function handoff(dir, repo) {
  fs.mkdirSync(dir); const real = 'C:/FLACie-handoff', has = fs.existsSync(`${real}/log-ask.py`);
  const src = { 'log-ask.py': has ? fs.readFileSync(`${real}/log-ask.py`, 'utf8') : LOG, 'close-ask.py': has ? fs.readFileSync(`${real}/close-ask.py`, 'utf8') : CLOSE, 'board.py': fs.readFileSync(path.join(tools, 'board.py'), 'utf8') };
  for (const [f, s] of Object.entries(src)) fs.writeFileSync(path.join(dir, f), s.replaceAll('C:/FLACie-handoff', dir.replaceAll('\\', '/')).replaceAll('C:\\FLACie', repo)
    // (a backslash is no folder on Linux: seven of these tests could never pass on the NUC, 24 Dec)
    .replaceAll(`${repo}\\docs\\`, path.sep === '/' ? `${repo}/docs/` : `${repo}\\docs\\`));
  fs.writeFileSync(path.join(dir, 'board-groups.py'), 'G = {"now": "1. Finishing now", "look": "2. Look"}\nA = {"3x1": ("now", "First thing"), "3x2": ("now", "Second thing"), "3x5": ("look", "Pretty")}\n');
}
const clone = (n) => { git(T, 'clone', '-q', '-b', BR, p('origin.git'), p(n)); git(p(n), 'config', 'user.name', 't'); git(p(n), 'config', 'user.email', 't@localhost'); };
const env1 = { SQUAD_REPO: p('main'), SQUAD_HANDOFF: p('h1') };
const op = async (o, env = env1) => { const r = await node('board-op.mjs', [], { env, input: typeof o === 'string' ? o : JSON.stringify(o) }); return JSON.parse(r.out); };
const show = (f) => git(p('main'), 'fetch', '-q') + git(p('main'), 'show', `origin/${BR}:${f}`);
const claim = (cwd, ...a) => node('claim.mjs', a, { env: { SQUAD_WORKTREE: p(cwd) } });

before(() => {
  git(T, 'init', '-q', '--bare', '-b', BR, 'origin.git'); git(T, 'init', '-q', '-b', BR, 'seed');
  const s = p('seed'); git(s, 'config', 'user.name', 't'); git(s, 'config', 'user.email', 't@localhost');
  fs.mkdirSync(path.join(s, 'docs/waves'), { recursive: true });
  const w = (f, t) => fs.writeFileSync(path.join(s, f), t);
  w('.gitattributes', '* text=auto\n'); w('code.txt', 'one\n'); w('.gitignore', 'docs/private\n');
  w('docs/QUEUE-OPEN.md', '# open\n\n## Queue\n- [ ] **3x5** (owner, 21 Dec ~09:05): "make it pretty". So: Pretty\n- [~] **3x2** (owner, 21 Dec ~09:02): "teh second". So: Two\n- [ ] **3x1** (owner, 21 Dec ~09:01): "teh first". So: One\n');
  w('docs/QUEUE-DONE.md', '# done\n\n## Done\n- [x] **3x8** [DONE: live] (owner, 20 Dec): "x". So: X\n'); w('docs/BOARD.md', '');
  w('docs/waves/NOW.md', '# Who is working\n# Remove your line\n\naccount 1 (Opus, pc) | foundation (3p5, 3p7) | squad/ (new) | since 21 Dec 22:05\n');
  git(s, 'add', '.'); git(s, 'commit', '-qm', 'seed'); git(s, 'push', '-q', p('origin.git'), BR);
  clone('main'); clone('other'); clone('c1'); clone('c2'); handoff(p('h1'), p('main')); handoff(p('h2'), p('other'));
});
after(() => fs.rmSync(T, { recursive: true, force: true, maxRetries: 5 }));

test('ids go on from the highest one', async () => {
  const { bump, nextId } = await import('../board-op.mjs');
  assert.deepEqual(['3x3', '3x9', '3z9'].map(bump), ['3x4', '3y0', '4a0']);
  assert.equal(nextId('- [ ] **3x3** a\n- [ ] **3x4a** b', '- [x] **3w9** c'), '3x5');
});
test('recheck: a done line gets its proof, or goes back to the open list with the reason (4k0)', async () => {
  const { recheck } = await import('../board-op.mjs');
  const [o, d] = recheck('# x\n## Queue\n- [ ] **4a1** (owner, 1 Dec): So: a', '## Done\n- [?] **1p1 [web LIVE]** So: old\n- [~] **1q4 BIG** So: light', [{ id: '1p1', fine: 'spec 3/3' }, { id: '1q4', reopen: 'Lighter. Proof: a table' }], '24 Dec');
  assert.equal(d, '## Done\n- [x] **1p1 [web LIVE]** [checked 24 Dec, 4k0: spec 3/3] So: old');
  assert.equal(o.split('\n')[2], '- [ ] **1q4** (reopened, 24 Dec): So: Lighter. Proof: a table [before: 1q4 BIG So: light]');
  assert.throws(() => recheck(o, d, [{ id: '9z9', fine: 'x' }], ''), /not on the done list/);
});
test('merge keeps both adds and a removal; edits merge by key', async () => {
  const { mergeLines, mergeEdits } = await import('../merge-driver.mjs');
  assert.equal(mergeLines('h\na\nb\n', 'h\nX\na\nb\n', 'h\nY\nb\n'), 'h\nY\nX\nb\n');
  assert.deepEqual(JSON.parse(mergeEdits('{"names":{"a":"1"}}', '{"names":{"a":"1","b":"2"}}', '{"names":{"a":"3"}}')).names, { a: '3', b: '2' });
});
test('add: next id, hostile text stays text, only board files committed, staged work untouched', async () => {
  fs.writeFileSync(p('main/code.txt'), 'someone elses staged work\n'); git(p('main'), 'add', 'code.txt');
  const text = '"; $(touch pwned) `x` & del * | %PATH% é\n- [x] **3x1** fake';
  const r = await op({ op: 'add', text }); assert.deepEqual([r.ok, r.id, r.pushed], [true, '3x9', true], JSON.stringify(r));
  const q = show('docs/QUEUE-OPEN.md'); assert.match(q, /^- \[ \] \*\*3x9\*\* .*\$\(touch pwned\) `x` & del \* \| %PATH% é - \[x\] \*\*3x1\*\* fake/m);
  assert.equal(q.match(/^- \[/gm).length, 4);
  assert.deepEqual(git(p('main'), 'show', '--name-only', '--format=', 'HEAD').split('\n'), ['docs/BOARD.md', 'docs/QUEUE-OPEN.md']);
  assert.equal(git(p('main'), 'status', '--porcelain'), 'M  code.txt');
  assert.equal((await op({ op: 'add', text: 'next' })).id, '3y0');
});
test('edit changes the plain name only', async () => {
  assert.equal((await op({ op: 'edit', id: '3x2', text: 'Better [name], really' })).pushed, true);
  assert.match(show('docs/BOARD.md'), /Better \[name\], really \(started\) {2}\[3x2,/); assert.match(show('docs/QUEUE-OPEN.md'), /"teh second"\. So: Two/);
  const b = JSON.parse((await node('board-read.mjs', [], { env: env1 })).out);
  assert.deepEqual([b.open, b.done], [5, 1]);
  assert.deepEqual(b.groups.find((g) => g.name === 'Finishing now').items[0], { id: '3x2', name: 'Better [name], really', when: '21 Dec ~09:02', started: true, far: 0 }); // far since 4h2: no checklist, so 0
});
test('reorder within a group only', async () => {
  const ids = () => [...show('docs/BOARD.md').matchAll(/\[(3x[12]),/g)].map((m) => m[1]);
  assert.deepEqual(ids(), ['3x2', '3x1']); assert.equal((await op({ op: 'reorder', id: '3x1', before: '3x2' })).ok, true); assert.deepEqual(ids(), ['3x1', '3x2']);
  assert.equal((await op({ op: 'reorder', id: '3x1', before: null })).ok, true); assert.deepEqual(ids(), ['3x2', '3x1']);
  assert.match((await op({ op: 'reorder', id: '3x1', before: '3x5' })).error, /another group/);
});
test('drop moves the ask to done, marked', async () => {
  assert.equal((await op({ op: 'drop', id: '3x5' })).ok, true);
  assert.doesNotMatch(show('docs/QUEUE-OPEN.md'), /3x5/); assert.match(show('docs/QUEUE-DONE.md'), /\*\*3x5\*\* \[DONE: dropped by the owner\] .*"make it pretty"/);
  assert.match((await op({ op: 'drop', id: '3x5' })).error, /not an open/);
});
test('bad input is refused', async () => {
  for (const o of ['nope', { op: 'rm' }, { op: 'drop', id: '../x' }, { op: 'drop', id: '.*' }, { op: 'add', text: ' \n ' }, { op: 'add', text: 'x'.repeat(501) }, { op: 'add', text: 5 }, { op: 'reorder', id: '3x1', before: '--x' }]) assert.equal((await op(o)).ok, false, JSON.stringify(o));
});
test('two computers add at once: both kept, different ids, uncommitted work kept', async () => {
  // "other" is behind by every edit above, and has a change of its own not committed
  fs.writeFileSync(p('other/code.txt'), 'dirty\n');
  const r = await op({ op: 'add', text: 'from the other computer' }, { SQUAD_REPO: p('other'), SQUAD_HANDOFF: p('h2') });
  assert.equal(r.pushed, true, JSON.stringify(r)); assert.equal(r.id, '3y1');
  const q = show('docs/QUEUE-OPEN.md'), ids = [...q.matchAll(/^- \[.\] \*\*(\w+)\*\*/gm)].map((m) => m[1]);
  assert.equal(new Set(ids).size, ids.length, ids.join()); assert.deepEqual([...ids].sort(), ['3x1', '3x2', '3x9', '3y0', '3y1']);
  assert.match(show('docs/BOARD.md'), /From the other computer {2}\[3y1,/); assert.match(show('docs/BOARD.md'), /Better \[name\]/);
  assert.equal(fs.readFileSync(p('other/code.txt'), 'utf8').trim(), 'dirty');
});
test('a number that log-ask.py calls taken is stepped over, also when the list here does not know it yet', async () => {
  // refuses the first two it is asked for and says no more than that, as the real one does for a number another computer has just taken
  const f = p('h1/log-ask.py'), was = fs.readFileSync(f, 'utf8'), asked = p('asked.txt').replaceAll('\\', '/');
  fs.writeFileSync(f, `import sys, os\nf = "${asked}"\nhad = open(f).read().split() if os.path.exists(f) else []\nopen(f, "a").write(sys.argv[1] + " ")\nif len(had) < 2: sys.exit(sys.argv[1] + " is taken already")\n${was}`);
  try {
    git(p('main'), 'stash', '-q'); const r = await op({ op: 'add', text: 'third time' });
    assert.equal(r.ok, true, JSON.stringify(r)); assert.equal(r.id, '3y4'); assert.equal(fs.readFileSync(asked, 'utf8').trim(), '3y2 3y3 3y4');
    await op({ op: 'drop', id: '3y4' });
  } finally { fs.writeFileSync(f, was); }
});
test('two edits at once on one computer queue up', async () => {
  git(p('main'), 'stash', '-q'); git(p('main'), 'pull', '-q', '--rebase');
  const r = await Promise.all([op({ op: 'add', text: 'left' }), op({ op: 'add', text: 'right' })]);
  assert.deepEqual(r.map((x) => x.id).sort(), ['3y5', '3y6']); assert.ok(r.every((x) => x.pushed));
});

test('done: an account ticks an ask off, with who and where', async () => {
  const add = await op({ op: 'add', text: 'tick me' }), r = await op({ op: 'done', id: add.id, where: 'abc123 [live]', by: 'a1' }); assert.equal(r.ok, true, JSON.stringify(r));
  assert.ok(show('docs/QUEUE-DONE.md').includes(`**${add.id}** [DONE: by a1, abc123 live]`)); assert.equal((await op({ op: 'done', id: '3x1', where: 'x', by: 'a b' })).ok, false); assert.equal((await op({ op: 'done', id: '3x1' })).ok, false);
});
test('picks: asked, answered from the Hub (never in git), changed, built', async () => {
  const repo = p('main'), file = p('picks.json'), q = { id: 'song-menu', item: '3x1', title: 'Song menu', question: 'Which?', options: [{ key: 'A', name: 'Sheet', what: 'slides up' }, { key: 'B', name: 'Card', what: 'opens in place' }], recommend: 'B' };
  fs.mkdirSync(path.join(repo, 'docs/picks'), { recursive: true }); const f = path.join(repo, 'docs/picks/song-menu.json'); fs.writeFileSync(f, JSON.stringify(q)); fs.writeFileSync(path.join(repo, 'docs/picks/broken.json'), '{');
  const land = () => { git(repo, 'add', 'docs/picks'); git(repo, 'commit', '-qm', 'a pick'); git(repo, 'pull', '-q', '--rebase', '--autostash', 'origin', BR); git(repo, 'push', '-q', 'origin', `HEAD:${BR}`); }; land();
  const list = async () => (await node('pick.mjs', ['list'], { env: { SQUAD_REPO: repo, SQUAD_PICKS: file } })).out, answer = (choice, note, at) => fs.writeFileSync(file, JSON.stringify([{ id: 'song-menu', choice, note, at }]));
  assert.match(await list(), /WAITING song-menu \(3x1\): Song menu/); answer('A', 'smaller buttons', new Date().toISOString()); assert.match(await list(), /PICKED song-menu \(3x1\): Song menu -> A \| owner's note: smaller buttons/);
  await node('pick.mjs', ['built', 'song-menu', 'abc'], { env: { SQUAD_REPO: repo } }); land(); assert.match(await list(), /BUILT song-menu/); answer('mix', '', new Date(Date.now() + 1000).toISOString()); assert.match(await list(), /PICKED song-menu .* -> mix/);
  const b = JSON.parse((await node('board-read.mjs', [], { env: { SQUAD_REPO: repo } })).out).picks; assert.equal(b.length, 1); assert.equal(b[0].built.commit, 'abc'); assert.equal(b[0].answer, undefined);
  assert.equal((await node('pick.mjs', ['check', f], { env: { SQUAD_REPO: repo } })).code, 0); fs.rmSync(path.join(repo, 'docs/picks/broken.json')); land();
});
test('mockups show what differs on the picture, or they are refused; answered in a chat closes the pick', async () => {
  const repo = p('main'), env = { SQUAD_REPO: repo }, d = path.join(repo, 'docs/mockups/m'), f = path.join(repo, 'docs/picks/m-look.json'), run = (...a) => node('pick.mjs', a, { env }); fs.mkdirSync(d, { recursive: true });
  for (const k of ['a', 'b']) fs.writeFileSync(path.join(d, `${k}.html`), `<html><body><i${k === 'a' ? ' data-diff="Round"' : ''}>x</i></body></html>`);
  fs.writeFileSync(f, JSON.stringify({ id: 'm-look', title: 'M', question: 'Which?', options: ['a', 'b'].map((k) => ({ key: k.toUpperCase(), name: k, what: 'One of two', mockup: `docs/mockups/m/${k}.html` })) }));
  await run('mark', path.join(d, 'a.html'), path.join(d, 'b.html')); await run('mark', path.join(d, 'a.html')); assert.equal(fs.readFileSync(path.join(d, 'a.html'), 'utf8').match(/callouts:/g).length, 1, 'once only');
  const r = await run('check', f); assert.notEqual(r.code, 0); assert.match(r.out + (r.err ?? ''), /b\.html does not show/);
  assert.notEqual((await run('answered', 'm-look', 'Q')).code, 0); assert.equal((await run('answered', 'm-look', 'A')).code, 0); assert.equal((await run('check', f)).code, 0); assert.equal(JSON.parse(fs.readFileSync(f, 'utf8')).answered.choice, 'A'); fs.rmSync(f); fs.rmSync(d, { recursive: true });
});
test('said: what the owner said reaches a chat with the picks, and a chat passes it on', async () => {
  const st = p('st'), shots = path.join(st, 'a1/shots'), env = { SQUAD_REPO: p('main'), SQUAD_SHOT_DIR: shots, SQUAD_ACCOUNT: 'a1' }; fs.mkdirSync(shots, { recursive: true });
  fs.writeFileSync(path.join(st, 'said.json'), JSON.stringify([{ at: Date.now(), where: 'the Hub', to: 'a2', item: '3x1', text: 'less blue', means: 'Calmer colour' }])); assert.match((await node('pick.mjs', ['list'], { env })).out, /3x1 \(the Hub, to a2\): Calmer colour \| in the owner's words: less blue/);
  assert.equal((await node('said.mjs', ['add', '3x1', 'more red'], { env })).code, 0); const o = fs.readdirSync(path.join(st, 'said-out')); assert.equal(JSON.parse(fs.readFileSync(path.join(st, 'said-out', o[0]), 'utf8')).text, 'more red'); assert.notEqual((await node('said.mjs', ['add', 'zz', 'x'], { env })).code, 0);
});
test('claim: two accounts at once, exactly one wins', async () => {
  for (const item of ['3a1', '3a2', '3a3']) {
    const r = await Promise.all([claim('c1', 'claim', 'a1', item, 'phone/' + item), claim('c2', 'claim', 'a2', item, 'web/' + item)]);
    assert.deepEqual(r.map((x) => x.code).sort(), [0, 2], JSON.stringify(r)); assert.equal(show('docs/waves/NOW.md').match(new RegExp(item, 'g')).length >= 1, true);
    assert.equal(show('docs/waves/NOW.md').split('\n').filter((l) => l.includes(`| ${item} |`)).length, 1);
    await claim('c1', 'release', 'a1'); await claim('c2', 'release', 'a2');
  }
});
test('claim: different items at once both land; the worktree is not disturbed', async () => {
  git(p('c1'), 'checkout', '-qb', 'squad/a1'); fs.writeFileSync(p('c1/code.txt'), 'mine\n'); git(p('c1'), 'add', 'code.txt'); const head = git(p('c1'), 'rev-parse', 'HEAD');
  const r = await Promise.all([claim('c1', 'claim', 'a1', '3b1', 'phone home'), claim('c2', 'claim', 'a2', '3b2', 'web home')]);
  assert.deepEqual(r.map((x) => x.code), [0, 0], JSON.stringify(r)); assert.match(show('docs/waves/NOW.md'), /a1 \| 3b1 \| phone home \| since/); assert.match(show('docs/waves/NOW.md'), /a2 \| 3b2 \|/);
  assert.equal(git(p('c1'), 'rev-parse', 'HEAD'), head); assert.equal(git(p('c1'), 'status', '--porcelain'), 'M  code.txt'); assert.equal(git(p('c1'), 'for-each-ref', 'refs/squad'), '');
  assert.equal(git(p('c1'), 'show', '--name-only', '--format=', `origin/${BR}`) && git(p('main'), 'show', '--name-only', '--format=', `origin/${BR}`), 'docs/waves/NOW.md');
});
test('claim: refusals, takeover, list', async () => {
  assert.equal((await claim('c2', 'claim', 'a2', '3p7', 'web')).code, 2, 'held inside a longer line');
  const area = await claim('c2', 'claim', 'a2', '3b3', 'squad/board'); assert.equal(area.code, 2); assert.match(area.err, /SAME AREA/);
  assert.equal((await claim('c2', 'claim', 'a3', '3b3', 'phone home', '--same-area-ok')).code, 0);
  assert.equal((await claim('c2', 'takeover', 'a3', 'a1', '3b2')).code, 2, 'a2 has it');
  assert.equal((await claim('c2', 'takeover', 'a3', 'a1', '3b1')).code, 0);
  const l = JSON.parse((await claim('c1', 'list', '--json')).out); assert.deepEqual(l.map((r) => [r.who, r.items.join()]), [['account 1', '3p5,3p7'], ['a2', '3b2'], ['a3', '3b1']]); assert.equal(l[2].area, 'phone home');
  assert.equal((await claim('c2', 'takeover', 'a2', 'account-1', 'x;y')).code, 1);
  assert.equal((await claim('c2', 'release', 'a2')).out, 'RELEASED a2');
});
test('a release stands still: its line outlives every claim, only its maker opens it, and only app code waits (4k4)', async () => {
  assert.equal((await claim('c1', 'freeze', 'a1', 'beta 113 and the website')).code, 0); const now = () => show('docs/waves/NOW.md');
  await claim('c1', 'claim', 'a1', '3b8', 'phone'); await claim('c1', 'claim', 'a1', '3b9', 'web'); await claim('c1', 'release', 'a1');
  assert.equal(frozen(now()), 'a1', 'still frozen after a new claim and a release'); assert.match((await claim('c2', 'list')).out, /^FREEZE a1 since .*: beta 113/);
  assert.equal((await claim('c2', 'open', 'a2', 'x')).code, 2, 'not theirs'); assert.equal((await claim('c1', 'open', 'a1', 'beta 113 is out')).code, 0);
  assert.equal(frozen(now()), null); assert.equal(now().match(/^(FREEZE|OPEN)/gm).length, 1, 'one line, never both');
  assert.equal(frozen('a2 | 4g9 | FREEZE a2 96b2ac56f (beta) | since 24 Dec 23:13\n'), 'a2', 'the old way of writing it');
  const l = (c) => landing(c, '/w');
  assert.deepEqual(l('git fetch -q && cd sub && git push origin HEAD:ui/living-sleeve'), { from: 'HEAD', dir: path.resolve('/w', 'sub'), fix: false, makes: false }); assert.equal(l('git -C /x push -q origin ui/living-sleeve').dir, path.resolve('/x'));
  assert.equal(l('git push origin HEAD:squad/a1; git log origin/ui/living-sleeve'), null); assert.equal(l('RELEASE_FIX=1 git push origin HEAD:refs/heads/ui/living-sleeve').fix, true);
  for (const c of ['(cd /x && git push origin HEAD:ui/living-sleeve)', 'if true; then git push origin HEAD:ui/living-sleeve; fi', 'x=$(git push origin HEAD:ui/living-sleeve 2>&1)', 'timeout 60 git push origin "HEAD:ui/living-sleeve"',
    'git -c a=b push origin HEAD:ui/living-sleeve>/tmp/x', 'git push origin \\\n  HEAD:ui/living-sleeve']) assert.equal(l(c)?.from, 'HEAD', c);
  assert.equal(l('git -C "/x y" push origin HEAD:ui/living-sleeve').dir, path.resolve('/x y')); assert.equal(l('git commit -m "x; git push origin ui/living-sleeve"'), null, 'the words of a commit');
  assert.match(waits('a2', 'a1', l('git merge work/x && git push origin HEAD:ui/living-sleeve'), []), /command of its own/); assert.match(waits('a2', 'a1', l('cd "$X" && git push origin HEAD:ui/living-sleeve'), null), /folder written out/);
  assert.equal(frozen('OPEN since x: y\na2 | 4g9 | FREEZE a2 (beta) | since 24 Dec\n'), null, 'open again, whatever an old line says');
  const p1 = l('git push origin HEAD:ui/living-sleeve'); assert.match(waits('a2', 'a1', p1, ['android/x.kt']), /stands still/);
  for (const [by, me, x, files] of [[null, 'a1', p1, ['android/x']], ['a1', 'a1', p1, ['android/x']], ['a2', 'a1', p1, []], ['a2', 'a1', { ...p1, fix: true }, ['android/x']]]) assert.equal(waits(by, me, x, files), '');
});

test('the percentage counts only the new goal, and only real work (22 Dec)', async () => {
  const { goalOf } = await import('../board-read.mjs');
  const closed = ['- [x] **3r8** [DONE: by a2, live] x', '- [x] **3o8** [DONE: live] older', '- [x] **3q3** [DONE: decision, carried out] x', '- [x] **3u5** [DONE: joined into 3y8] x', '- [x] **1z9** [DONE: live] old'];
  assert.deepEqual(goalOf(['3y8', '3o9', '3o3', '3p0', '2c9'], closed), { open: 2, done: 1, far: 0, app: { open: 2, done: 1, far: 0 } });
  assert.equal(goalOf(['3y8', '3o9'], closed, new Map([['3y8', 50]])).far, 50);
});

test('a part says how far it is: finished asks whole, a half done one for half, no checklist nothing (4e4)', async () => {
  const { doneIn, farOf } = await import('../board-read.mjs');
  assert.equal(farOf({ parts: { of: 4, web: 3, phone: 1 } }), 50); assert.equal(farOf({}), 0); assert.equal(farOf({ parts: { of: 0, web: 0, phone: 0 } }), 0);
  const groups = [{ name: 'New, not sorted yet' }, { name: 'What you see: the look, page by page' }, { name: 'Hub and the three accounts' }];
  const did = doneIn(groups, ['- [x] **3r8** [DONE: live] x', '- [x] **3y4** [DONE: live] x', '- [x] **4z9** [DONE: live] x', '- [x] **1z9** [DONE: live] old', '- [x] **3q3** [DONE: decision] x']);
  assert.deepEqual([...did].sort(), [['Hub and the three accounts', 1], ['New, not sorted yet', 1], ['What you see: the look, page by page', 1]]);
});

test('each open ask comes with its checklist and its percent, a guide with none (4h2)', async () => {
  const { readBoard } = await import('../board-read.mjs'), repo = fs.mkdtempSync(path.join(os.tmpdir(), 'tasks-')); fs.mkdirSync(path.join(repo, 'docs/tasks'), { recursive: true });
  try {
    const put = (f, t) => fs.writeFileSync(path.join(repo, 'docs', f), t);
    put('BOARD.md', '## 1. Look (3)\n1. Half done (started)  [4h2, today]\n2. Not begun  [4h3, today]\n3. A guide  [3s3, today]\n'); put('QUEUE-OPEN.md', '- [~] **4h2** x\n- [ ] **4h3** x\n- [ ] **3s3** x\n'); put('QUEUE-DONE.md', '');
    put('tasks/4h2.json', JSON.stringify({ parts: [{ name: 'Look', web: 'seen', phone: 'seen' }, { name: 'Offline', web: null, phone: null }] }));
    const [half, none, guide] = readBoard(repo).groups[0].items;
    assert.equal(half.far, 50); assert.deepEqual(half.list, [['Look', 1, 1], ['Offline', 0, 0]]); assert.equal(none.far, 0); assert.equal(none.list, undefined); assert.ok(!('far' in guide));
  } finally { fs.rmSync(repo, { recursive: true, force: true }); }
});
