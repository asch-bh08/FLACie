// 4h1: what the Hub may start on this PC. A fixed list, arguments from this PC's own lists, one at a time. 24 Dec.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { TOOLS, checked, choices, cleanEnv, compared, results, toolOp } from '../tools.mjs';

const make = (t) => { const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'tools-')); t.after(() => fs.rmSync(repo, { recursive: true, force: true })); const put = (f, x = '') => { fs.mkdirSync(path.dirname(path.join(repo, f)), { recursive: true }); fs.writeFileSync(path.join(repo, f), x); }; put('ipodsync/tests/web-smoke/1a-home.spec.ts'); put('ipodsync/tools/loadtest/radio-android.mjs'); put('ipodsync/tools/loadtest/run-android.mjs'); return { repo, put }; };
const state = (repo, tool, s) => { const d = path.join(repo, 'squad/test/.run/hub-tools', tool); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, 'run.json'), JSON.stringify(s)); return d; };

test('only what is on the list, with choices from this PC', (t) => {
  const { repo } = make(t); assert.deepEqual(choices(repo).specs, ['1a-home']); assert.deepEqual(choices(repo).walks, ['radio-android.mjs']);
  assert.ok(checked('page-test', { spec: '1a-home' }, repo)); assert.ok(checked('web-picture', { page: '/songs', size: 'phone' }, repo)); assert.ok(checked('versions', {}, repo));
  for (const x of ['deploy', 'release', 'beta', '', null, 1, '__proto__', 'constructor', ['page-test']]) assert.throws(() => checked(x, {}, repo), /not on the list/, String(x));
  for (const a of [null, [], {}, { spec: '../../x' }, { spec: '1a-home; rm -rf /' }, { spec: '1a-home && x' }, { spec: ['1a-home'] }, { spec: '1a-home', more: 'x' }, { other: '1a-home' }, { spec: '--help' }]) assert.throws(() => checked('page-test', a, repo), /choice/, JSON.stringify(a));
  assert.throws(() => checked('web-picture', { page: '/songs', size: '9999' }, repo)); assert.throws(() => checked('phone-walk', { walk: 'run-android.mjs' }, repo));
});

test('no tool releases anything, and none goes through a shell', () => {
  const src = fs.readFileSync(new URL('../tools.mjs', import.meta.url), 'utf8'); assert.ok(!/\bshell:/.test(src)); assert.equal(/import \{([^}]*)\} from 'node:child_process'/.exec(src)[1].trim(), 'spawn, spawnSync');
  for (const [name, x] of Object.entries(TOOLS)) { const a = x.run({ spec: 's', page: 'p', size: 'z', walk: 'w' }, 'D'); assert.ok(a.every((v) => typeof v === 'string'), name); assert.ok(!/deploy|release|beta/i.test(a.join(' ')), name); assert.ok(x.minutes > 0 && x.minutes <= 120); }
});

test('one at a time, a bad order starts nothing', (t) => {
  const { repo } = make(t), run = randomUUID(); state(repo, 'page-test', { run, tool: 'page-test', args: { spec: '1a-home' }, at: Date.now(), state: 'running', pid: process.pid });
  assert.throws(() => toolOp({ do: 'start', run: randomUUID(), tool: 'page-test', args: { spec: '1a-home' } }, repo), /running already/); assert.equal(toolOp({ do: 'start', run, tool: 'page-test', args: { spec: '1a-home' } }, repo).state, 'running'); // the same order twice is one run
  assert.throws(() => toolOp({ do: 'start', run: 'x', tool: 'page-test', args: {} }, repo), /bad run/); assert.throws(() => toolOp({ do: 'start', run: randomUUID(), tool: 'nope', args: {} }, repo), /not on the list/); assert.throws(() => toolOp({ do: 'erase', run }, repo), /start, look or stop/); assert.throws(() => toolOp({ do: 'look', run: randomUUID() }, repo), /not on this PC/);
});

test('how it stands, and the whole result once somebody asked; no path of this PC in it', (t) => {
  const { repo } = make(t), run = randomUUID(), d = state(repo, 'web-picture', { run, tool: 'web-picture', args: { page: '/', size: 'phone' }, at: Date.now() - 60_000, end: Date.now(), state: 'done' });
  fs.writeFileSync(path.join(d, 'out.txt'), `one\n\u001b[32mSaved ${path.join(d, 'pic.jpg')} and C:\\Users\\some-one\\file.txt\u001b[0m\n`); fs.writeFileSync(path.join(d, 'pic.jpg'), Buffer.from([255, 216, 255, 224]));
  assert.deepEqual(results(repo), []); const a = toolOp({ do: 'look', run }, repo); assert.equal(a.state, 'done'); assert.ok(a.secs >= 60); assert.ok(JSON.stringify(a).length < 500);
  const [r] = results(repo); assert.equal(r.run, run); assert.equal(Buffer.from(r.jpg, 'base64').length, 4); assert.ok(!/some-one|C:/.test(r.text + a.line), r.text); assert.match(r.text, /one\n/);
  state(repo, 'page-test', { run: randomUUID(), tool: 'page-test', args: { spec: '1a-home' }, at: Date.now() - 120_000, state: 'running', pid: 2 ** 30 }); const gone = JSON.parse(fs.readFileSync(path.join(repo, 'squad/test/.run/hub-tools/page-test/run.json'), 'utf8')); assert.equal(toolOp({ do: 'look', run: gone.run }, repo).state, 'failed'); // its program is gone
});

test('no sign-in and no key goes along to a tool', () => {
  const e = cleanEnv('R', { PATH: 'p', CLAUDE_CONFIG_DIR: 'x', ANTHROPIC_API_KEY: 'x', SQUAD_RUNNER_CONFIG: 'x', SQUAD_MAIN: 'x' }); assert.deepEqual(Object.keys(e).sort(), ['FORCE_COLOR', 'PATH', 'SQUAD_ACCOUNT', 'SQUAD_REPO']);
});

test('two versions: better or worse only when the spreads do not touch', () => {
  assert.deepEqual(compared({ before: { start: [900, 1000, 1100], open: [100, 200], scroll: [1, 2], gone: [1] }, after: { start: [400, 500], open: [150, 250], scroll: [5, 6] } }), ['start: 1000 before, 450 after, better', 'open: 150 before, 200 after, no clear difference', 'scroll: 1.5 before, 5.5 after, worse']); assert.deepEqual(compared({}), []);
});

test('it really starts, says how it goes, ends with the script\'s own result, and stops when told', async (t) => {
  const { repo, put } = make(t); put('squad/test/check.mjs', "console.log(process.argv.slice(2).join(' ')); if (process.argv[3] === '1b-long') setInterval(() => {}, 1000); else process.exitCode = process.argv[3] === '1c-red' ? 1 : 0;"); put('ipodsync/tests/web-smoke/1b-long.spec.ts'); put('ipodsync/tests/web-smoke/1c-red.spec.ts');
  const start = (spec) => { const run = randomUUID(); toolOp({ do: 'start', run, tool: 'page-test', args: { spec } }, repo); return run; }, until = async (run, ok) => { let s; for (let i = 0; i < 900; i++) { s = toolOp({ do: 'look', run }, repo); if (ok(s)) return s; await new Promise((r) => setTimeout(r, 100)); } assert.fail(JSON.stringify(s)); };
  const a = await until(start('1a-home'), (s) => s.state !== 'running'); assert.equal(a.state, 'done'); assert.equal(a.line, '--here 1a-home'); assert.equal((await until(start('1c-red'), (s) => s.state !== 'running')).state, 'failed');
  const run = start('1b-long'); await until(run, (s) => s.line === '--here 1b-long'); const { child } = JSON.parse(fs.readFileSync(path.join(repo, 'squad/test/.run/hub-tools/page-test/run.json'), 'utf8')); assert.ok(child);
  assert.equal(toolOp({ do: 'stop', run }, repo).state, 'stopped'); const gone = async () => { for (let i = 0; i < 100; i++) { try { process.kill(child, 0); } catch { return true; } await new Promise((r) => setTimeout(r, 100)); } return false; }; assert.ok(await gone()); assert.equal(toolOp({ do: 'look', run }, repo).state, 'stopped');
});
