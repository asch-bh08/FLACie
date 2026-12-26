// The night jobs against a pretend model server, in a repo of their own.  node --test squad/night/test/night.test.mjs
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import http from 'node:http'; import os from 'node:os'; import path from 'node:path'; import { execFileSync, spawnSync } from 'node:child_process';
import { claude, jobs, night, report, run, settings, source, worth } from '../night.mjs'; import { allowed, put, read } from '../guard.mjs'; import { local } from '../model.mjs';

const TOOL = path.join(import.meta.dirname, '..'), FILE = 'app/half.test.mjs', LATE = new Date(2026, 0, 10, 2, 0).getTime();
const SRC = '/** Half of n, never under 0. */\nexport function half(n) {\n  return Math.max(0, n / 2);\n}\n';
const T = (body, more = '') => `import test from 'node:test';\nimport assert from 'node:assert/strict';\nimport { half } from './half.mjs';\n${more}test('half', () => { ${body} });\n`;
const GOOD = T('assert.equal(half(8), 4); assert.equal(half(-8), 0);'), WEAK = T('assert.equal(half(8), 4);'), say = (code, file = FILE) => `FILE: ${file}\n\`\`\`js\n${code}\`\`\`\n`;
const JOB = { prompt: 'A unit test for half.', file: FILE, tests: 'app/half.mjs', read: ['app/half.mjs#half'], check: ['node', 'squad/night/check-test.mjs'], breaks: [['Math.max(0, n / 2)', 'n / 2'], ['n / 2', 'n / 3']] };

/** answers: what the model says in turn (a function gets the response itself). */
async function world(t, answers, { job = {}, v1 = false, before } = {}) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'night-')), repo = path.join(d, 'repo'), g = (...a) => execFileSync('git', a, { cwd: repo, encoding: 'utf8', stdio: 'pipe' }).trim(), asked = [], unloaded = [];
  for (const x of ['app', 'squad/night']) fs.mkdirSync(path.join(repo, x), { recursive: true }); fs.writeFileSync(path.join(repo, 'app/half.mjs'), SRC); fs.copyFileSync(path.join(TOOL, 'check-test.mjs'), path.join(repo, 'squad/night/check-test.mjs')); before?.(repo, d);
  execFileSync('git', ['init', '-q', repo]); g('config', 'user.email', 't@t'); g('config', 'user.name', 't'); g('add', '.'); g('commit', '-qm', 'one');
  fs.mkdirSync(path.join(d, 'defs')); fs.writeFileSync(path.join(d, 'defs/half.json'), JSON.stringify({ ...JOB, ...job }));
  const s = http.createServer(async (q, r) => {
    let b = ''; for await (const c of q) b += c; b = JSON.parse(b); if (q.url === '/api/generate') { unloaded.push(b); return void r.end('{}'); }
    asked.push({ url: q.url, ...b }); const a = answers[asked.length - 1]; if (typeof a === 'function') return void a(r); if (a === undefined) { r.statusCode = 500; return void r.end('nothing left to say'); }
    const two = [a.slice(0, 20), a.slice(20)];
    if (v1) r.end(`${two.map((x) => `data: ${JSON.stringify({ choices: [{ delta: { content: x } }] })}\n\n`).join('')}data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: 'stop' }] })}\n\ndata: ${JSON.stringify({ choices: [], usage: { prompt_tokens: 100, completion_tokens: 50 } })}\n\ndata: [DONE]\n\n`);
    else r.end(`${two.map((x) => `${JSON.stringify({ message: { content: x }, done: false })}\n`).join('')}${JSON.stringify({ message: { content: '' }, done: true, done_reason: 'stop', prompt_eval_count: 100, eval_count: 50 })}\n`);
  });
  await new Promise((ok) => s.listen(0, '127.0.0.1', ok)); t.after(() => { s.closeAllConnections(); s.close(); fs.rmSync(d, { recursive: true, force: true }); });
  const cfg = { ...settings(undefined, {}), repo, jobs: path.join(d, 'defs'), stateDir: path.join(d, 'state'), url: `http://127.0.0.1:${s.address().port}${v1 ? '/v1' : ''}`, model: 'pretend' }, said = [], person = { idle: 9999, away() { return this.idle; }, load: () => ({ cpu: 1, gpu: 0 }) };
  const head = g('rev-parse', 'HEAD'), refs = g('for-each-ref'), same = () => { assert.equal(g('rev-parse', 'HEAD'), head); assert.equal(g('for-each-ref'), refs); assert.equal(g('status', '--porcelain', '-uall'), ''); assert.equal(g('worktree', 'list').split('\n').length, 1, 'the throw-away copy is gone'); assert.ok(!fs.existsSync(path.join(d, 'state/work'))); };
  return { d, repo, cfg, asked, unloaded, said, person, same, job: () => jobs(cfg)[0], go: (o) => run(cfg, { person, now: () => LATE, say: (x) => said.push(x), poll: 10, ...o }) };
}

test('passes the first time: only then Claude can read it, and nothing in the repo moved', async (t) => {
  const w = await world(t, [`<think>FILE: x</think>${say(GOOD)}`]); assert.throws(() => claude(w.cfg, 'read', 'half'), /no passed answer/); await w.go();
  const j = w.job(); assert.equal(j.state, 'passed', JSON.stringify(j)); assert.equal(j.tries.length, 1); const { in: i, out, answer, night: n } = j.tries[0]; assert.deepEqual([i, out, n], [100, 50, '2026-01-09']); assert.equal(answer, Math.ceil(GOOD.length / 4));
  assert.equal(w.asked[0].think, true); assert.match(w.asked[0].messages[0].content, /never under 0/); assert.equal(w.unloaded.length, 1, 'the graphics memory is given back'); w.same();
  assert.equal(claude(w.cfg, 'read', 'half'), `${FILE}\n${GOOD}`); claude(w.cfg, 'keep', 'half'); assert.equal(fs.readFileSync(path.join(w.repo, FILE), 'utf8'), GOOD);
});
test('passes the second time, told what was wrong (and the OpenAI way of asking)', async (t) => {
  const w = await world(t, [say(WEAK), say(GOOD)], { v1: true }); await w.go(); const j = w.job(); assert.equal(j.state, 'passed', JSON.stringify(j)); assert.equal(j.tries.length, 2);
  assert.equal(w.asked[0].url, '/v1/chat/completions'); assert.equal(w.asked[0].reasoning_effort, 'high'); assert.equal(w.asked[1].messages.length, 3); assert.match(w.asked[1].messages[2].content, /stays green when the code is broken[\s\S]*Math\.max\(0, n \/ 2\)/); assert.equal(j.tries[1].in, 100); w.same();
});
test('fails twice: the job goes to Claude and is not asked again', async (t) => {
  const w = await world(t, [say(T('assert.equal(half(8), 5);')), 'I cannot do this.', say(GOOD)]); await w.go(); await w.go();
  const j = w.job(); assert.equal(j.state, 'to Claude'); assert.equal(w.asked.length, 2); assert.match(j.tries[0].error, /red on the code as it is/); assert.match(j.tries[1].error, /must begin with the line/); assert.match(report([j]), /to Claude: half \(two tries did not pass\)/); assert.throws(() => claude(w.cfg, 'read', 'half'), /to Claude/); w.same();
});
test('somebody comes back while the model thinks: it stops at once, no try is lost, and it goes on later', async (t) => {
  let cut; const gone = new Promise((ok) => { cut = ok; }), w = await world(t, [(r) => { r.write(`${JSON.stringify({ message: { content: 'FILE' }, done: false })}\n`); r.on('close', cut); w.person.idle = 0; }, say(GOOD)]);
  const end = new AbortController(), t0 = Date.now(), first = w.go({ signal: end.signal }); await gone; assert.ok(Date.now() - t0 < 5000); await new Promise((r) => setTimeout(r, 150)); end.abort(); await first;
  let j = w.job(); assert.equal(j.state, 'new'); assert.deepEqual([j.tries.length, j.stops, w.asked.length, w.unloaded.length], [0, 1, 1, 1]); assert.ok(w.said.includes('Somebody uses this PC: waiting.'), w.said.join()); w.same();
  w.person.idle = 9999; await w.go(); j = w.job(); assert.equal(j.state, 'passed'); assert.equal(j.stops, 1);
});
test('somebody comes back while the check runs: the check is killed', async (t) => {
  const w = await world(t, [say(GOOD)], { job: { check: ['node', '-e', 'setTimeout(() => {}, 60000)'] } }), end = new AbortController(); let n = 0; w.person.away = () => { if (fs.existsSync(path.join(w.d, 'state/work', FILE)) && ++n > 5) w.person.idle = 0; return w.person.idle; };
  const t0 = Date.now(); await w.go({ signal: end.signal, say: (x) => { if (/waiting/.test(x)) end.abort(); } }); assert.ok(Date.now() - t0 < 10000); assert.equal(w.job().stops, 1); assert.equal(w.job().tries.length, 0); w.same();
});
test('an answer that names another file is refused, and nothing is written', async (t) => {
  const w = await world(t, [say(GOOD, '.github/workflows/x.yml'), say(GOOD) + say('x\n', '../out.txt')]); await w.go(); const j = w.job(); assert.equal(j.state, 'to Claude'); for (const x of j.tries) assert.match(x.error, /^Refused: the answer names/);
  assert.ok(!fs.existsSync(path.join(w.d, 'out.txt'))); assert.ok(!fs.existsSync(path.join(w.repo, '.github'))); w.same();
});
test('a test that writes, starts a program or reads elsewhere is refused before it runs; one that gets past the words still cannot', async (t) => {
  const w = await world(t, [say(T('fs.writeFileSync("../../../out.txt", "x");', "import fs from 'node:fs';\n")), say(T('process.exit(0);'))]); await w.go(); const j = w.job(); assert.match(j.tries[0].error, /may import only/); assert.match(j.tries[1].error, /may not use process/); w.same();
  const out = path.join(w.d, 'out.txt'), f = path.join(w.repo, 'x.mjs'), node = (code) => { fs.writeFileSync(f, code); return spawnSync(process.execPath, ['--permission', `--allow-fs-read=${w.repo}${path.sep}*`, f], { encoding: 'utf8' }); };
  for (const c of [`import fs from 'node:fs'; fs.writeFileSync(${JSON.stringify(out)}, 'x')`, `import fs from 'node:fs'; fs.readFileSync(${JSON.stringify(path.join(w.d, 'defs/half.json'))})`, "import c from 'node:child_process'; c.execFileSync('git')"]) assert.match(node(c).stderr, /ERR_ACCESS_DENIED/); assert.ok(!fs.existsSync(out));
});
test('a check that changes more than the one file fails the try', async (t) => {
  const w = await world(t, [say(GOOD), say(GOOD)], { job: { check: ['node', '-e', 'require("fs").writeFileSync("app/more.txt", "x")'] } }); await w.go(); assert.equal(w.job().state, 'to Claude'); assert.match(w.job().tries[1].error, /more than app\/half\.test\.mjs/); w.same();
});
test('paths: only plain ones inside the repo, never squad, dot folders or through a link', async (t) => {
  for (const p of ['../a/b.mjs', '/etc/x', 'C:/x/y', 'a\\b.mjs', 'a/../b', '.git/config', 'a/.git/x', '.github/x.yml', 'squad/x.mjs', 'SQUAD/x.mjs', 'squad./x', 'SQUAD~1/x', 'a//b', 'a/b:c', 'a/b ', 'a/nul.txt', 'x.mjs', '', null]) assert.throws(() => allowed(p), undefined, String(p));
  assert.equal(allowed('ipodsync/tools/a-b_c.test.mjs'), 'ipodsync/tools/a-b_c.test.mjs');
  if (process.platform !== 'win32') {
    const w = await world(t, [say(GOOD, 'link/a.mjs')], { job: { file: 'link/a.mjs' }, before: (repo, d) => { fs.mkdirSync(path.join(d, 'else')); fs.symlinkSync(path.join(d, 'else'), path.join(repo, 'link')); } });
    await w.go(); assert.match(w.job().why, /link or a file is in the way/); assert.deepEqual(fs.readdirSync(path.join(w.d, 'else')), []); w.same();
    fs.symlinkSync(path.join(w.d, 'else/new'), path.join(w.repo, 'app/l.mjs')); assert.throws(() => put(w.repo, 'app/l.mjs', 'x'), /link/);
  }
  assert.throws(() => read(`FILE: ${FILE}\n\`\`\`js\nhalf`, FILE), /no complete block/); assert.throws(() => read(say('a\u202eb\n'), FILE), /cannot be seen/);
});
test('it runs only at night, on a PC nobody uses and that is not busy, and only with a model on this PC', async (t) => {
  const w = await world(t, [say(GOOD)]); const tryIt = async (o, want) => { const c = new AbortController(); await w.go({ signal: c.signal, say: (x) => { assert.match(x, want); c.abort(); }, ...o }); assert.equal(w.asked.length, 0); };
  await tryIt({ now: () => new Date(2026, 0, 10, 15, 0).getTime() }, /Waiting for 01:00/); w.person.idle = 60; await tryIt({}, /Somebody uses/); w.person.idle = null; await tryIt({}, /cannot be told/); w.person.idle = 9999; w.person.load = () => ({ cpu: 5, gpu: 80 }); await tryIt({}, /busy with something else/);
  assert.throws(() => local('http://192.0.2.1:1234'), /on this PC/); assert.throws(() => local(undefined), /No address/); await assert.rejects(run({ ...w.cfg, stateDir: path.join(w.repo, 'state') }, { person: w.person }), /outside the repo/);
  const c = { from: '23:00', to: '07:00' }; assert.equal(night(c, new Date(2026, 0, 9, 23, 0)), '2026-01-09'); assert.equal(night(c, new Date(2026, 0, 10, 6, 59)), '2026-01-09'); assert.equal(night(c, new Date(2026, 0, 10, 7, 0)), null);
});
test('a server that is not there costs no try', async (t) => { const w = await world(t, []); await assert.rejects(w.go(), /said 500/); assert.equal(w.job().state, 'new'); assert.equal(w.job().tries.length, 0); w.same(); });
test('the verdict: after three nights, on answers that were read, and only what was kept saves', () => {
  const j = (n, o = {}) => ({ id: `j${n}`, state: 'passed', verdict: 'kept', written: 200, context: 500, stops: 0, tries: [{ night: `2026-01-0${n}`, seconds: 60, in: 900, out: 4000, answer: 800, ok: true }], ...o }), three = [j(1), j(2), j(3)];
  assert.match(worth(three.slice(1)).verdict, /too early: 2 of 3/); const w = worth(three); assert.deepEqual([w.saved, w.wrote, w.reading, w.verdict], [3 * (500 + 4000 + 3000), 3000, 3 * 2800, 'keep']);
  assert.match(worth([...three, j(3, { verdict: undefined })]).verdict, /1 passed answer waits/); assert.equal(worth(three.map((x) => ({ ...x, verdict: 'dropped' }))).verdict, 'drop'); assert.equal(worth(three.map((x) => ({ ...x, state: 'to Claude', verdict: undefined }))).verdict, 'drop'); assert.match(report(three), /Night of 2026-01-01: 1 passed/);
});
test('the jobs in the repo: each writes a new test beside its source, and every break still fits the code', () => {
  const cfg = settings(undefined, {}), list = fs.readdirSync(cfg.jobs); assert.ok(list.length >= 5);
  for (const f of list) { const j = JSON.parse(fs.readFileSync(path.join(cfg.jobs, f), 'utf8')), src = fs.readFileSync(path.join(cfg.repo, j.tests), 'utf8'); allowed(j.file); assert.equal(path.dirname(j.file), path.dirname(j.tests)); for (const r of j.read) assert.ok(source(cfg.repo, r).length > 20); for (const [a, b] of j.breaks) { assert.equal(src.split(a).length, 2, `${f}: ${a}`); assert.notEqual(a, b); } }
});
