import test from 'node:test'; import assert from 'node:assert'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { fileURLToPath } from 'node:url'; import { execFileSync } from 'node:child_process';
import { Account, Runner, readEvent } from '../runner.mjs';
const FAKE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fake-claude.mjs');
const until = async (f, ms = 15000) => { const t = Date.now(); while (!f()) { if (Date.now() - t > ms) throw new Error('timed out: ' + f); await new Promise(r => setTimeout(r, 25)); } };
function setup() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'squad-')); const g = (cwd, ...a) => execFileSync('git', a, { cwd, stdio: 'pipe' }).toString().trim();
  g(d, 'init', '-q', '--bare', 'remote'); g(d, 'clone', '-q', 'remote', 'wt'); const wt = path.join(d, 'wt');
  g(wt, 'config', 'user.email', 't@t'); g(wt, 'config', 'user.name', 't'); fs.mkdirSync(path.join(wt, 'docs')); fs.writeFileSync(path.join(wt, 'docs/PROMPT-flacie-1.5.md'), 'intro\n---\nwork the board'); fs.writeFileSync(path.join(wt, 'a.txt'), '1');
  g(wt, 'checkout', '-qb', 'squad/a1'); g(wt, 'add', '.'); g(wt, 'commit', '-qm', 'one');
  // the fake is a node script, so node is the "claude" and the script its first argument
  const cfg = { stateDir: path.join(d, 'state'), claude: process.execPath, claudeArgs: [FAKE], accounts: [{ id: 'a1', configDir: path.join(d, 'cfg'), worktree: wt }] };
  return { d, wt, g, cfg };
}
const mk = (cfg, o) => { const a = new Account(cfg, cfg.accounts[0], o); a.checkLogin = async () => { if (a.st.state === 'signed-out') a.st.state = 'stopped'; return true; }; return a; };

test('first start sends the 1.5 prompt, then a prompt, and keeps the chat', async () => {
  const { cfg } = setup(); const a = mk(cfg); await a.start(); await until(() => a.st.state === 'idle');
  assert.match(a.st.lastText, /did: work the board/); assert.equal(a.st.sessionId, 's-1'); assert.equal(a.st.usage.fiveHour, 40);
  a.prompt('hello'); a.prompt('second'); await until(() => /second/.test(a.st.lastText)); await a.stop(); assert.equal(a.st.state, 'stopped'); assert.equal(a.firstPrompt(), 'Carry on with the board.');
});
test('an item counts only when the claim worked', async () => {
  const { cfg } = setup(); const a = mk(cfg); await a.start('CLAIM 3u7 BAD'); await until(() => a.st.state === 'idle'); assert.equal(a.st.item, null);
  a.prompt('CLAIM 3u7'); await until(() => a.st.item === '3u7'); await a.stop();
});
test('at a limit: tracked work is pushed before "limit" is reported, new files are left, and it carries on after the reset', async () => {
  const { cfg, wt, g, d } = setup(); let skew = 0; const ev = []; const a = mk(cfg, { events: ev, now: () => Date.now() + skew });
  fs.writeFileSync(path.join(wt, 'a.txt'), 'changed'); fs.writeFileSync(path.join(wt, 'new.txt'), 'x'); a.st.item = '3u7';
  await a.start('LIMIT'); await until(() => a.st.state === 'limit');
  assert.equal(g(path.join(d, 'remote'), 'show', 'squad/a1:a.txt'), 'changed'); assert.throws(() => g(path.join(d, 'remote'), 'show', 'squad/a1:new.txt')); assert.ok(ev.some(e => /1 new files/.test(e.text)));
  assert.equal(await a.start('go'), false); assert.equal(a.child, null);
  skew = 3 * 3600e3; await a.tick(); await until(() => a.st.state === 'idle' && /limit has reset/.test(a.st.lastText)); assert.equal(a.st.item, null); await a.stop();
});
test('one at a time: a reset account waits for the hub', async () => {
  const { cfg } = setup(); let skew = 0; const a = mk(cfg, { now: () => Date.now() + skew }); a.oneAtATime = true; await a.start('LIMIT'); await until(() => a.st.state === 'limit'); skew = 3 * 3600e3; await a.tick(); assert.equal(a.child, null); assert.equal(a.st.state, 'idle');
});
test('a secret in the changes is never pushed', async () => {
  const { cfg, wt, g, d } = setup(); const a = mk(cfg); fs.writeFileSync(path.join(wt, 'a.txt'), '-----BEGIN PRIVATE' + ' KEY-----'); assert.equal(await a.saveWork('t'), false); assert.throws(() => g(path.join(d, 'remote'), 'rev-parse', 'squad/a1'));
});
test('a crash is tried again; three quick turns stop the carry-on', async () => {
  const { cfg } = setup(); let skew = 0; const a = mk(cfg, { now: () => Date.now() + skew }); await a.start('CRASH'); await until(() => a.st.state === 'error'); skew = 120000; await a.tick(); await until(() => a.st.state === 'idle');
  for (let i = 0; i < 5; i++) { skew += 120000; await a.tick(); await until(() => a.st.state === 'idle'); } assert.equal(a.short, 3); await a.stop();
});
test('a command runs once, and bad takeovers are refused', async () => {
  const { cfg } = setup(); const r = new Runner(cfg); let n = 0; const real = r.command.bind(r); r.command = c => { n++; return real(c); };
  const c = { id: 'c1', type: 'takeover', account: 'a1', from: 'a2', item: '3u7', branch: 'x; rm -rf /' }; r.take(c); r.take(c); await until(() => r.results.length === 1); assert.equal(n, 1); assert.equal(r.results[0].ok, false);
});
test('env never carries another login or the hub token', () => {
  const { cfg } = setup(); process.env.ANTHROPIC_API_KEY = 'x'; process.env.CLAUDE_X = 'y'; process.env.SQUAD_RUNNER_CONFIG = 'z'; const e = mk(cfg).env(); assert.ok(!e.ANTHROPIC_API_KEY && !e.CLAUDE_X && !e.SQUAD_RUNNER_CONFIG); assert.ok(e.CLAUDE_CONFIG_DIR);
  assert.equal(readEvent({ usage: {} }, { type: 'result', is_error: true, result: "You've hit your limit" }), 'limit');
});
test('the live feed names steps, keeps 12 and hides secrets', () => {
  const st = { usage: {} }; for (let i = 0; i < 20; i++) readEvent(st, { type: 'assistant', message: { content: [{ type: 'tool_use', id: 'x', name: 'Read', input: { file_path: `/a/b/f${i}.cs` } }] } });
  assert.equal(st.feed.length, 12); assert.deepEqual([st.feed[11].kind, st.feed[11].text], ['read', 'f19.cs']);
  readEvent(st, { type: 'assistant', message: { content: [{ type: 'text', text: 'key ghp_' + 'a'.repeat(30) }] } }); assert.equal(st.feed[11].text, '(hidden)');
});
test('both limits are read from one message, and the one that is full gives the reset', () => {
  const st = { usage: {} }, w = { five_hour: { utilization: 0.01, resetsAt: 1797910800 }, seven_day: { utilization: 0.92, resetsAt: 1798167600 } };
  assert.equal(readEvent(st, { type: 'rate_limit_event', rate_limit_info: { status: 'allowed_warning', rateLimitType: 'seven_day', utilization: 0.92, resetsAt: 1798167600, unifiedWindows: w } }), null); assert.deepEqual([st.usage.fiveHour, st.usage.weekly], [1, 92]);
  assert.equal(readEvent(st, { type: 'rate_limit_event', rate_limit_info: { status: 'rejected', rateLimitType: 'seven_day', resetsAt: 1798167600, unifiedWindows: w } }), 'limit'); assert.equal(st.usage.weekly, 100); assert.equal(st.usage.resetsAt, '2026-12-25T03:00:00.000Z');
});
