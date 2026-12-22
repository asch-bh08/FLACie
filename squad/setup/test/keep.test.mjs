import test from 'node:test'; import assert from 'node:assert'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { execFileSync } from 'node:child_process';
import { made, oldReleases, removable } from '../keep.mjs';
const repo = () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'keep-')), g = (...a) => execFileSync('git', a, { cwd: d, stdio: 'ignore' }), put = (f) => { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), 'x'); };
  g('init', '-q'); fs.writeFileSync(path.join(d, '.gitignore'), 'build/\nbin/\nobj/\n.pub-smoke/\n');
  for (const f of ['android/app/build/a.apk', 'ipodsync/src/One/bin/a.dll', 'ipodsync/src/One/Code.cs', 'ipodsync/tests/web-smoke/.pub-smoke/x', 'ipodsync/tests/web-smoke/test-results/mine.png', 'ipodsync/src/Two/bin/kept.txt', 'docs/private/key']) put(f);
  g('add', '-f', 'ipodsync/src/Two/bin/kept.txt', 'ipodsync/src/One/Code.cs', '.gitignore'); return d;
};
test('only ignored build folders with no tracked file go, and only after two quiet days', () => {
  const d = repo(), later = Date.now() + 3 * 864e5;
  assert.deepEqual(removable(d, Date.now(), 2), [], 'in use');
  assert.deepEqual(removable(d, later, 2).sort(), ['android/app/build', 'ipodsync/src/One/bin', 'ipodsync/tests/web-smoke/.pub-smoke']);
  assert.ok(made(d).includes('ipodsync/tests/web-smoke/test-results'), 'seen, but git does not ignore it: somebody may want it');
  fs.rmSync(d, { recursive: true, force: true });
});
test('a folder that is no working copy is left alone', () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'keep-')); fs.mkdirSync(path.join(d, 'android/build'), { recursive: true }); assert.deepEqual(removable(d, Date.now() + 9e9, 2), []); fs.rmSync(d, { recursive: true, force: true }); });
test('releases: the newest three stay, and any that GitHub does not have', () => {
  assert.deepEqual(oldReleases(['release-b149.9', 'release-b149.110', 'release-b149.111', 'release-b149.109', 'release-b149.108', 'msi-trial'], ['v1.0.0-b149.108', 'v1.0.0-b149.110']), ['release-b149.108']);
});
