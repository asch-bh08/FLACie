// node --test squad/board/test/     Throwaway repos in the temp folder with a local bare "origin": never the real checkout or GitHub.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readMockups } from '../mockups-read.mjs';
import { readNotes } from '../notes-read.mjs';

const TOOL = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'note-op.mjs'), BR = 'ui/living-sleeve';
const T = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'squad-note-test-')));
after(() => fs.rmSync(T, { recursive: true, force: true }));
const git = (cwd, ...a) => { const r = spawnSync('git', a, { cwd, encoding: 'utf8' }); assert.equal(r.status, 0, `git ${a.join(' ')}: ${r.stderr}`); return r.stdout.trim(); };
const sha = (s) => createHash('sha256').update(s).digest('hex'), N = 'docs/private/notes/Idea one.md';
let n = 0;
function repo() {
  const o = path.join(T, `o${++n}.git`), a = path.join(T, `a${n}`), who = (d) => { git(d, 'config', 'user.name', 'T'); git(d, 'config', 'user.email', 't@example.com'); };
  git(T, 'init', '-q', '--bare', '-b', BR, o); git(T, 'clone', '-q', o, a); who(a); git(a, 'checkout', '-q', '-B', BR);
  fs.mkdirSync(path.join(a, 'docs')); fs.writeFileSync(path.join(a, 'docs/PLAN.md'), '# Plan\n'); fs.writeFileSync(path.join(a, '.gitignore'), 'docs/private\n'); git(a, 'add', '.'); git(a, 'commit', '-qm', 'first'); git(a, 'push', '-q', '-u', 'origin', BR);
  const clone = () => { const b = path.join(T, `b${++n}`); git(T, 'clone', '-q', o, b); who(b); return b; };
  return { o, a, clone };
}
const save = (dir, x, raw) => new Promise((done) => {
  const c = spawn(process.execPath, [TOOL], { env: { ...process.env, SQUAD_REPO: dir, SQUAD_BRANCH: BR } }); let out = ''; c.stdout.on('data', (d) => out += d);
  c.on('close', (code) => done({ code, ...JSON.parse(out) })); c.stdin.on('error', () => {}); c.stdin.end(raw ?? JSON.stringify({ op: 'save', path: N, text: 'hello\n', base: '', ...x }));
});

test('a new note, a change to it, the version before kept, and git never sees any of it', async () => {
  const { a } = repo(); assert.equal((await save(a, {})).ok, true); assert.equal((await save(a, { text: 'two\n', base: sha('hello\n') })).ok, true);
  assert.equal(fs.readFileSync(path.join(a, N), 'utf8'), 'two\n'); assert.equal(fs.readFileSync(path.join(a, 'docs/private/notes/.old/Idea one.md'), 'utf8'), 'hello\n'); assert.equal(git(a, 'status', '--porcelain', '--untracked-files=all'), ''); assert.equal(git(a, 'log', '--oneline').split('\n').length, 1);
  const r = readNotes(a); assert.deepEqual([r.notes[0].path, r.notes[0].private, r.notes[0].md], [N, true, 'two\n']);
});
test('refused when the file changed, exists already or is gone; the file stays', async () => {
  const { a } = repo(); await save(a, {}); assert.match((await save(a, {})).error, /already a note/); assert.match((await save(a, { text: 'x', base: sha('other') })).error, /changed by someone else/); assert.equal(fs.readFileSync(path.join(a, N), 'utf8'), 'hello\n');
  assert.match((await save(a, { path: 'docs/private/notes/Gone.md', base: sha('x') })).error, /gone/);
});
test('names that lead elsewhere and odd input are refused', async () => {
  const { a } = repo(); for (const x of ['../x.md', 'docs/private/notes/../CLAUDE.md', 'docs/private/CLAUDE.md', 'docs/notes/x.md', 'docs/private/notes/a/b.md', 'docs/private/notes/.x.md', 'docs/private/notes/con.md', 'docs/private/notes/x.txt', 'C:/x.md', 5]) assert.equal((await save(a, { path: x })).ok, false, String(x));
  for (const x of [{ op: 'rm' }, { text: '' }, { text: 'a\0b' }, { text: 'x'.repeat(205000) }, { base: 'zz' }, { base: undefined }]) assert.equal((await save(a, x)).ok, false); assert.equal((await save(a, {}, 'nope')).ok, false);
});
test('a folder git would publish, and links, are refused', async (t) => {
  const { a } = repo(); fs.writeFileSync(path.join(a, '.gitignore'), ''); assert.match((await save(a, {})).error, /not private/); fs.writeFileSync(path.join(a, '.gitignore'), 'docs/private\n');
  const out = path.join(T, 'outside'); fs.mkdirSync(out, { recursive: true }); fs.mkdirSync(path.join(a, 'docs/private'), { recursive: true }); try { fs.symlinkSync(out, path.join(a, 'docs/private/notes'), 'junction'); } catch { return t.skip('no links here'); }
  assert.equal((await save(a, {})).ok, false); assert.equal(fs.readdirSync(out).length, 0);
});
test('two saves at once: one wins, the other is told', async () => { const { a } = repo(), r = await Promise.all([save(a, { text: 'a' }), save(a, { text: 'b' })]); assert.equal(r.filter((x) => x.ok).length, 1); });
test('mockups: tracked pages only, never private, sizes kept', () => {
  const { a } = repo(), put = (p, s) => { fs.mkdirSync(path.dirname(path.join(a, p)), { recursive: true }); fs.writeFileSync(path.join(a, p), s); };
  put('docs/mockups/a/index.html', '<title>Dial &amp; bar</title>x'); put('design/b.html', 'no title'); put('docs/private/c.html', 'secret'); put('design/d.tpl.html', '{{x}}'); put('docs/e.html', '<script src="./support.js"></script>'); put('docs/big.html', 'x'.repeat(5000)); put('src/f.html', 'app');
  git(a, 'add', '-f', '.'); git(a, 'commit', '-qm', 'pages'); put('design/untracked.html', 'x');
  const r = readMockups(a, 4000); assert.deepEqual(r.files.map((f) => f.path).sort(), ['design/b.html', 'docs/mockups/a/index.html']); assert.equal(r.left, 2); assert.equal(r.files.find((f) => f.path.includes('index')).title, 'Dial & bar');
  assert.equal(readMockups(a, 4000, 100).files.length, 1);
});
