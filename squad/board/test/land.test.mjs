import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { execFileSync } from 'node:child_process';
process.env.SQUAD_BRANCH = 'shared'; process.env.SQUAD_SIGN = ''; const { land, pick } = await import('../land.mjs');
const git = (cwd, ...a) => execFileSync('git', a, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim(), put = (d, f, t) => { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), t); };
function two(t) { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'land-')); t.after(() => fs.rmSync(d, { recursive: true, force: true })); git(d, 'init', '-q', '--bare', 'o.git');
  for (const n of ['a', 'b']) { if (n === 'b') git(d, '-c', 'core.autocrlf=false', 'clone', '-q', '-b', 'shared', 'o.git', 'b'); else { git(d, 'clone', '-q', 'o.git', 'a'); git(`${d}/a`, 'checkout', '-q', '-b', 'shared'); }
    for (const [k, v] of [['user.name', 't'], ['user.email', 't@example.com'], ['core.autocrlf', 'false']]) git(`${d}/${n}`, 'config', k, v); if (n === 'a') { put(`${d}/a`, 'docs/x.md', 'one\n'); git(`${d}/a`, 'add', '.'); git(`${d}/a`, 'commit', '-qm', 'first'); git(`${d}/a`, 'push', '-q', 'origin', 'shared'); } } return { a: `${d}/a`, b: `${d}/b`, o: `${d}/o.git` }; }
const TEST = (ok) => `import test from 'node:test'; test('t', () => { if (!${ok}) throw new Error('broken'); });\n`;

test('what changed picks its own tests', () => {
  const has = (f) => ['squad/hub/test/review.test.mjs', 'squad/test/a.test.mjs', 'android/app/src/test/java/app/x/DialTest.kt'].includes(f), p = (f, o = {}) => pick(f, o, has);
  assert.deepEqual(p(['squad/hub/lib/review.mjs', 'squad/test/a.mjs']).node, ['squad/hub/test/review.test.mjs', 'squad/test/a.test.mjs']);
  assert.deepEqual(p(['android/app/src/main/java/app/x/Dial.kt']).gradle, ['app.x.DialTest']); assert.equal(p(['docs/x.md']).no, '');
  assert.match(p(['ipodsync/src/A/Home.razor']).no, /name the test/); assert.equal(p(['ipodsync/src/A/Home.razor'], { look: 'three sizes' }).no, ''); assert.equal(p(['ipodsync/src/A/Home.razor'], { spec: 'home.spec.ts' }).no, '');
  assert.match(p(['ipodsync/src/A/LoginPage.razor'], { look: 'fine' }).no, /look is not enough/); assert.match(p(['android/app/src/main/java/app/x/PlayerService.kt'], { look: 'fine' }).no, /look is not enough/);
});
test('commits only the named files, on top of what others landed, and leaves the rest alone', async (t) => {
  const { a, b, o } = two(t); put(b, 'docs/y.md', 'theirs\n'); git(b, 'add', '.'); git(b, 'commit', '-qm', 'theirs'); git(b, 'push', '-q', 'origin', 'shared');
  put(a, 'docs/z.md', 'mine\n'); put(a, 'docs/x.md', 'not finished\n'); assert.equal(await land(['Mine', 'docs/z.md'], a), 0);
  assert.equal(git(o, 'log', '--format=%s', 'shared').replaceAll('\n', '|'), 'Mine|theirs|first'); assert.equal(fs.readFileSync(`${a}/docs/x.md`, 'utf8'), 'not finished\n'); assert.equal(git(o, 'show', 'shared:docs/x.md'), 'one');
});
test('a red test pushes nothing, a green one does', async (t) => {
  const { a, o } = two(t); put(a, 'squad/t/q.mjs', '1\n'); put(a, 'squad/t/q.test.mjs', TEST(false)); await assert.rejects(land(['Q', 'squad/t/q.mjs', 'squad/t/q.test.mjs'], a), /RED node/); assert.equal(git(o, 'log', '--format=%s', 'shared'), 'first');
  put(a, 'squad/t/q.test.mjs', TEST(true)); assert.equal(await land(['Q again', 'squad/t/q.test.mjs'], a), 0); assert.equal(git(o, 'log', '--format=%s', 'shared').split('\n')[0], 'Q again');
});
test('private files and keys never leave this PC', async (t) => {
  const { a, o } = two(t); put(a, 'docs/private/n.md', 'x'); await assert.rejects(land(['n', 'docs/private/n.md'], a), /never goes/); put(a, 'k.txt', `ghp_${'a1'.repeat(18)}`); await assert.rejects(land(['k', 'k.txt'], a), /key or token/); assert.equal(git(o, 'log', '--format=%s', 'shared'), 'first'); assert.equal(git(a, 'log', '--format=%s'), 'first');
});
test('a change that does not fit is said, and the work stays as it was', async (t) => {
  const { a, b, o } = two(t); put(b, 'docs/x.md', 'theirs\n'); git(b, 'commit', '-qam', 'theirs'); git(b, 'push', '-q', 'origin', 'shared'); put(a, 'docs/x.md', 'mine\n'); await assert.rejects(land(['Mine', 'docs/x.md'], a), /does not fit/); assert.equal(fs.readFileSync(`${a}/docs/x.md`, 'utf8'), 'mine\n'); assert.equal(git(o, 'log', '--format=%s', 'shared').split('\n')[0], 'theirs');
});
test('an unfinished file that others changed too is never touched', async (t) => {
  const { a, b, o } = two(t); put(b, 'docs/x.md', 'theirs\n'); git(b, 'commit', '-qam', 'theirs'); git(b, 'push', '-q', 'origin', 'shared'); put(a, 'docs/x.md', 'half\n'); put(a, 'docs/z.md', 'mine\n');
  await assert.rejects(land(['Mine', 'docs/z.md'], a), /unfinished here/); assert.equal(fs.readFileSync(`${a}/docs/x.md`, 'utf8'), 'half\n'); assert.equal(git(o, 'log', '--format=%s', 'shared').split('\n')[0], 'theirs');
});
test('others land while the tests run, and another folder has fetched that already: still lands', async (t) => {
  const { a, b, o } = two(t); put(b, 'docs/y.md', 'theirs\n'); git(b, 'add', '.'); git(b, 'commit', '-qm', 'theirs');
  put(a, 'squad/t/q.test.mjs', `import test from 'node:test'; import { execFileSync as x } from 'node:child_process'; test('t', () => { x('git', ['push', '-q', 'origin', 'shared'], { cwd: ${JSON.stringify(b)} }); x('git', ['fetch', '-q', 'origin'], { cwd: ${JSON.stringify(a)} }); });\n`);
  assert.equal(await land(['Mine', 'squad/t/q.test.mjs'], a), 0); assert.equal(git(o, 'log', '--format=%s', 'shared').replaceAll('\n', '|'), 'Mine|theirs|first');
});
