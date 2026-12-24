// 4h9: a release opens only on code whose every test passed, and the yes counts for that code only. Own repo, stand-in gh and scripts: nothing is ever released here.
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { execFileSync } from 'node:child_process';
import { run as real } from '../runner.mjs'; import { ready, release } from '../release.mjs';
function setup() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'squad-')), g = (...a) => execFileSync('git', a, { cwd: repo, stdio: 'pipe' }).toString().trim(), repo = path.join(d, 'repo'); fs.mkdirSync(repo); g('init', '-q', '--bare', '../remote'); g('init', '-q', '-b', 'ui/living-sleeve'); g('remote', 'add', 'origin', '../remote'); g('config', 'user.email', 't@t'); g('config', 'user.name', 't');
  const put = (f, t) => { fs.mkdirSync(path.dirname(path.join(repo, f)), { recursive: true }); fs.writeFileSync(path.join(repo, f), t); }, commit = (m) => { g('add', 'ipodsync', 'android', '.github'); g('commit', '-qm', m); g('push', '-q', '-u', 'origin', 'HEAD:ui/living-sleeve'); return g('rev-parse', 'HEAD'); };
  put('ipodsync/src/a', '1'); put('android/a', '1'); put('.github/workflows/a', '1'); const live = commit('live'); put('ipodsync/src/a', '2'); const head = commit('new'); put('docs/private/release-bodies/v1.0.0-b149.8.md', 'x');
  for (const f of ['ship-web.sh', 'ship-beta.ps1']) fs.writeFileSync(path.join(d, f), ''); fs.writeFileSync(path.join(d, 'ship-web.last'), live + '\n');
  const w = { put, commit, head, live, ran: [], tests: [], fits: [], says: 'LIVE 12:00 abc (hub): tell', cfg: { mainRepo: repo, apkDir: d } };
  w.run = async (cmd, a, o) => { if (cmd === 'git') return real(cmd, a, o); if (cmd === 'gh') return w.down ? { ok: false, out: '', err: 'no' } : { ok: true, out: JSON.stringify(a[0] === 'release' ? [{ tagName: 'v1.0.0-b149.7' }, { tagName: 'v1.0.0-b149.30x' }, { tagName: 'v9' }] : a.includes('fit.yml') ? w.fits : w.tests), err: '' }; w.ran.push([path.basename(cmd), a, o.env]); return { ok: true, out: `noise\n${w.says}\n`, err: '' }; };
  return w;
}
const full = (headSha) => ({ headSha, headBranch: 'test/a1/full' });
test('closed until every test passed on this very code; a part of the tests or other code does not count', async () => {
  const w = setup(); let r = await ready(w); assert.equal(r.web.ok, false); assert.equal(r.beta.ok, false); assert.match(r.beta.why, /Not every test/);
  w.tests = [{ headSha: w.head, headBranch: 'test/a1/touched' }, full(w.live)]; assert.equal((await ready(w)).beta.ok, false);
  w.tests = [full(w.head)]; r = await ready(w); assert.equal(r.beta.ok, true); assert.equal(r.beta.n, 8); assert.match(r.beta.key, /^b149\.8 /); assert.match(r.web.why, /every size/);
  w.fits = [{ headSha: w.head, headBranch: 'fit/a1/0000000' }]; assert.equal((await ready(w)).web.ok, false, 'measured against another live version'); w.fits = [{ headSha: w.head, headBranch: `fit/a1/${w.live.slice(0, 9)}` }]; assert.equal((await ready(w)).web.ok, true);
  w.put('ipodsync/src/a', 'typing'); assert.match((await ready(w)).web.why, /unsaved/); w.put('ipodsync/src/a', '2'); w.down = true; await assert.rejects(ready(w));
});
test('no notes for the next beta, or the website has it already: no', async () => {
  const w = setup(); w.tests = [full(w.head)]; fs.rmSync(path.join(w.cfg.mainRepo, 'docs/private/release-bodies/v1.0.0-b149.8.md')); assert.match((await ready(w)).beta.why, /notes for beta b149\.8/); fs.writeFileSync(path.join(w.cfg.apkDir, 'ship-web.last'), w.head); assert.match((await ready(w)).web.why, /already/);
});
test('the yes is for one code: new code, a missing yes or a red test start nothing; the script gets the tested code and its answer is passed on', async () => {
  const w = setup(); w.tests = [full(w.head)]; w.fits = [{ headSha: w.head, headBranch: `fit/a1/${w.live.slice(0, 9)}` }]; const r = await ready(w);
  assert.equal((await release({ tool: 'beta' }, w)).ok, false); assert.equal((await release({ tool: 'beta', key: 'b149.8 000000000' }, w)).ok, false); assert.equal((await release({ tool: 'b150', key: 'x' }, w)).ok, false); assert.equal(w.ran.length, 0);
  assert.deepEqual(await release({ tool: 'web', key: r.web.key }, w), { ok: true, out: `released ${r.code}` }); assert.equal(w.ran[0][0], 'bash.exe'); assert.equal(w.ran[0][2].SHIP_CODE, r.trees);
  w.says = 'FAILED: smoke (all): 28 passed (log: C:\\x)'; assert.deepEqual(await release({ tool: 'beta', key: r.beta.key }, w), { ok: false, out: 'FAILED: smoke (all): 28 passed' }); assert.deepEqual(w.ran[1][1].slice(-3), ['-N', '8', '-Full']);
  w.put('ipodsync/src/a', '3'); w.commit('newer'); assert.equal((await release({ tool: 'beta', key: r.beta.key }, w)).ok, false); assert.equal(w.ran.length, 2);
});
