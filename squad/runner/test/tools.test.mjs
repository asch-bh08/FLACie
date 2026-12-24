// 4h1: what the Hub's Tools room may do on this PC. A repo and a remote of its own, never the real one.
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { execFileSync } from 'node:child_process';
import { run } from '../runner.mjs'; import { tool } from '../tools.mjs';
function setup() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'squad-')), g = (cwd, ...a) => execFileSync('git', a, { cwd, stdio: 'pipe' }).toString().trim(), remote = path.join(d, 'remote'), repo = path.join(d, 'repo');
  g(d, 'init', '-q', '--bare', 'remote'); g(d, 'clone', '-q', 'remote', 'repo'); g(repo, 'config', 'user.email', 't@t'); g(repo, 'config', 'user.name', 't'); fs.mkdirSync(path.join(repo, 'ipodsync/tools/loadtest'), { recursive: true });
  fs.writeFileSync(path.join(repo, 'ipodsync/tools/loadtest/smoke-android.mjs'), ''); g(repo, 'add', '.'); g(repo, 'commit', '-qm', 'one'); g(repo, 'push', '-q', 'origin', 'HEAD:refs/heads/ui/living-sleeve');
  const head = g(repo, 'rev-parse', 'HEAD'); fs.writeFileSync(path.join(d, 'ship-web.last'), `${head}\n`); return { d, g, remote, repo, head, o: { cfg: { mainRepo: repo, stateDir: d, apkDir: d }, run, call: async () => ({ ok: true }) } };
}
test('tests and sizes push the newest shared code to the Hub\'s own branches, the same code once', async () => {
  const { g, remote, head, o } = setup(), s = head.slice(0, 9);
  assert.deepEqual(await tool({ tool: 'tests' }, o), { ok: true, out: `started ${s} test/hub/full` }); assert.equal(g(remote, 'rev-parse', 'test/hub/full'), head); assert.equal((await tool({ tool: 'tests' }, o)).out, `same ${s} test/hub/full`);
  assert.equal((await tool({ tool: 'sizes' }, o)).out, `started ${s} fit/hub/${s}`); assert.equal(g(remote, 'rev-parse', 'ui/living-sleeve'), head, 'the shared branch is left alone');
});
test('a walk goes in the commit message, and only one that exists', async () => {
  const { g, remote, o } = setup(); assert.match((await tool({ tool: 'walk', walk: 'smoke' }, o)).out, /^started \w{9} walk\/hub$/); assert.equal(g(remote, 'log', '-1', '--format=%B', 'walk/hub'), 'WALK\nsmoke-android.mjs');
  await assert.rejects(tool({ tool: 'walk', walk: 'nothing' }, o)); assert.equal((await tool({ tool: 'walk', walk: 'a; b' }, o)).ok, false);
});
test('anything else is refused', async () => {
  const { o } = setup(); for (const c of [{ tool: 'deploy' }, { tool: 'picture', page: '//evil.example', size: 'phone' }, { tool: 'picture', page: '/', size: '--x' }, { tool: 'picture', page: '/', size: 'phone', id: '../x' }]) assert.equal((await tool(c, o)).ok, false);
});
