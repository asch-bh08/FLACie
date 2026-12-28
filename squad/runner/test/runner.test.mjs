import test from 'node:test'; import assert from 'node:assert'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { fileURLToPath } from 'node:url'; import { execFileSync } from 'node:child_process';
import { summary } from '../machine.mjs'; import { chatItems, Account, Runner, readEvent } from '../runner.mjs';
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
test('a message in the middle of a turn goes in at once, and a turn that starts by itself counts as working', async () => {
  const { cfg } = setup(); const a = mk(cfg), sent = []; a.child = { stdin: { write: t => sent.push(JSON.parse(t).message.content) } }; a.busy = true; a.prompt('look here first');
  assert.deepEqual(sent, ['look here first']); assert.equal(a.queue.length, 0); assert.equal(a.chatAll().at(-1).text, 'look here first');
  a.line(JSON.stringify({ type: 'result', is_error: false, result: 'ok' })); assert.equal(a.busy, false); a.line(JSON.stringify({ type: 'assistant', message: { content: [{ type: 'text', text: 'and this' }] } })); assert.equal(a.busy, true); assert.equal(a.st.state, 'working'); a.child = null;
});
test('an item id has no leftovers of the command around it', () => {
  const st = { usage: {} }; readEvent(st, { type: 'assistant', message: { content: [{ type: 'tool_use', id: 'c', name: 'Bash', input: { command: 'node squad/board/claim.mjs takeover a1 a3 3l3; git fetch' } }] } }); readEvent(st, { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'c', is_error: false }] } }); assert.equal(st.item, '3l3');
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
  assert.equal(await a.start(), false); assert.equal(a.child, null);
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
  assert.equal(readEvent(st, { type: 'rate_limit_event', rate_limit_info: { status: 'rejected', rateLimitType: 'seven_day', resetsAt: 1798167600, unifiedWindows: w } }), 'limit'); assert.equal(st.usage.weekly, 100); assert.equal(st.usage.resetsAt, '2026-12-25T03:00:00.000Z'); assert.equal(st.usage.weekResetsAt, '2026-12-25T03:00:00.000Z');
});
test('with a hub: a finished item is asked for, a phone picture comes back, the list goes out when its file changes', async () => {
  const { cfg, d } = setup(); const got = []; let shot = 204;
  const http = await import('node:http'); const hub = http.createServer((q, r) => { let b = ''; q.on('data', x => b += x).on('end', () => { got.push([q.method, q.url, b]); if (q.url.startsWith('/agent/shot?account=a1&kind=phone&since')) { r.writeHead(shot); return r.end(shot === 200 ? 'JPEG' : undefined); } r.end(JSON.stringify({ commands: [], mode: 'together', watch: [] })); }); });
  await new Promise(ok => hub.listen(0, '127.0.0.1', ok)); cfg.hub = `http://127.0.0.1:${hub.address().port}`; cfg.token = 't'; cfg.host = 'h'; cfg.mainRepo = d; fs.mkdirSync(path.join(d, 'docs')); fs.writeFileSync(path.join(d, 'docs/BOARD.md'), 'x');
  const r = new Runner(cfg), q = path.join(cfg.stateDir, 'a1', 'requests'); fs.mkdirSync(q, { recursive: true }); fs.mkdirSync(path.join(cfg.stateDir, 'a1', 'shots'), { recursive: true });
  fs.writeFileSync(path.join(q, '1.json'), JSON.stringify({ type: 'done', item: '3u7', where: 'abc live' })); fs.writeFileSync(path.join(q, '2.json'), JSON.stringify({ type: 'shot', kind: 'phone', page: 'home', file: 'phone-2-shot.jpg' })); fs.writeFileSync(path.join(q, '3.json'), 'broken');
  await r.sync(); const sent = JSON.parse(got.find(g => g[1] === '/agent/sync')[2]).requests; assert.deepEqual(sent.map(x => [x.type, x.account, x.item ?? x.page]), [['done', 'a1', '3u7'], ['shot', 'a1', 'home']]); assert.equal(fs.readdirSync(q).length, 0);
  await r.sync(); assert.equal(got.filter(g => g[1] === '/agent/sync').length, 2); assert.equal(JSON.parse(got.filter(g => g[1] === '/agent/sync')[1][2]).requests, undefined);   // asked once only
  shot = 200; r.waiting[0].at = 0; await r.sync(); assert.equal(fs.readFileSync(path.join(cfg.stateDir, 'a1/shots/phone-2-shot.jpg'), 'utf8'), 'JPEG'); assert.equal(r.waiting.length, 0);
  assert.equal(r.boardMoved(), true); r.boardAt = Date.now(); assert.equal(r.boardMoved(), false); fs.utimesSync(path.join(d, 'docs/BOARD.md'), 1, 1); assert.equal(r.boardMoved(), true); hub.close(); hub.closeAllConnections();
});
test('requests are kept while the hub is away', async () => {
  const { cfg } = setup(); cfg.hub = 'http://127.0.0.1:9'; cfg.token = 't'; const r = new Runner(cfg), q = path.join(cfg.stateDir, 'a1', 'requests'); fs.mkdirSync(q, { recursive: true }); fs.writeFileSync(path.join(q, '1.json'), JSON.stringify({ type: 'done', item: '3u7', where: 'x' })); await r.sync(); await r.sync(); assert.equal(fs.readdirSync(q).length, 1); assert.equal(r.collect().length, 1);
});
test('a weekly pace holds new turns only while ahead of the line', async () => {
  const { cfg } = setup(); const t0 = Date.parse('2026-12-22T00:00:00Z'), h = 3600000; cfg.accounts[0].pace = { from: '2026-12-22T00:00:00Z', until: '2026-12-22T10:00:00Z', start: 0 };
  const r = new Runner(cfg), a = r.accounts.get(cfg.accounts[0].id); let now = t0 + 2 * h; a.now = () => now; const sent = []; a.prompt = t => sent.push(t); Object.assign(a.st, { state: 'idle', wanted: true }); a.idleAt = t0; a.short = 0;
  a.st.usage.weekly = null; assert.equal(a.ahead(), false);
  a.st.usage.weekly = 40; await a.tick(); assert.equal(sent.length, 0); assert.equal((await r.command({ type: 'nudge', account: a.a.id, text: 'go' })).ok, true); assert.equal(sent.length, 0);
  now = t0 + 4 * h; await a.tick(); assert.equal(sent.length, 1); now = t0 + 11 * h; a.st.usage.weekly = 99; assert.equal(a.ahead(), false);
});
test('an account that hangs for an hour is restarted, a slow build is left alone', async () => {
  const { cfg } = setup(); const r = new Runner(cfg), a = r.accounts.get(cfg.accounts[0].id), t0 = Date.parse('2026-12-22T00:00:00Z'); let now = t0, killed = 0; a.now = () => now; const sent = [];
  a.prompt = t => sent.push(t); a.kill = async () => { killed++; a.child = null; a.busy = false; }; a.child = {}; a.busy = true; a.turnAt = t0; a.st.wanted = true; a.st.state = 'working'; a.st.lastActivity = new Date(t0).toISOString();
  now = t0 + 55 * 60000; await a.tick(); assert.equal(killed, 0); now = t0 + 61 * 60000; await a.tick(); assert.equal(killed, 1); assert.match(sent[0], /nothing happened for an hour/);
});
test('the chat: says and tools kept in order with numbers, secrets hidden, pages by number', async () => {
  const { cfg } = setup(); const r = new Runner(cfg), a = r.accounts.get(cfg.accounts[0].id), id = a.a.id; const say = t => ({ type: 'assistant', message: { content: [{ type: 'text', text: t }] } });
  fs.mkdirSync(a.dir, { recursive: true }); fs.writeFileSync(path.join(a.dir, 'log.jsonl'), JSON.stringify(say('from before')) + '\nbroken\n');
  a.chat(chatItems(say('hello'))); a.chat(chatItems({ type: 'assistant', message: { content: [{ type: 'thinking', thinking: 'x' }, { type: 'tool_use', name: 'Bash', input: { command: 'dotnet test', description: 'Run the tests' } }] } })); a.chat(chatItems(say('key sk-ant-abcdefghijklmnopqrstuvwxyz0123')));
  const all = a.chatAll(); assert.deepEqual(all.map(x => [x.n, x.who, x.text]), [[0, 'claude', 'from before'], [1, 'claude', 'hello'], [2, 'tool', 'Run the tests'], [3, 'claude', '(hidden: looks like a secret)']]);
  const sent = []; r.call = async (m, u, b) => { sent.push(JSON.parse(b)); return { ok: true }; };
  await r.sendChats([{ account: id }]); assert.equal(sent[0].items.length, 4); await r.sendChats([{ account: id, after: 3 }]); assert.equal(sent.length, 1);   // nothing new: nothing sent
  await r.sendChats([{ account: id, before: 2 }]); assert.deepEqual(sent[1].items.map(x => x.n), [0, 1]); await r.sendChats([{ account: 'nope' }]); assert.equal(sent.length, 2);
});
test('helpers and pictures of changes', async () => {
  const { cfg } = setup(); const r = new Runner(cfg), a = r.accounts.get(cfg.accounts[0].id), st = a.st;
  readEvent(st, { type: 'assistant', message: { content: [{ type: 'tool_use', id: 't1', name: 'Task', input: { description: 'Look at Radio' } }] } }); readEvent(st, { type: 'assistant', parent_tool_use_id: 't1', message: { content: [{ type: 'text', text: 'reading' }] } });
  assert.equal(st.helpers[0].last, 'reading'); assert.equal(st.helpers[0].done, false); readEvent(st, { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 't1' }] } }); assert.equal(st.helpers[0].done, true);
  const d = path.join(a.dir, 'changes'); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, '3u7.web.home.before.jpg'), 'x'); fs.writeFileSync(path.join(d, 'evil..jpg'), 'x'); const urls = []; let ok = false; r.call = async (m, u) => { urls.push(u); return { ok }; };
  await r.sendChanges(); ok = true; await r.sendChanges(); await r.sendChanges(); assert.equal(urls.length, 2); assert.match(urls[0], /item=3u7&kind=web&name=home&side=before/); assert.ok(fs.existsSync(path.join(d, 'sent', '3u7.web.home.before.jpg')));
});
test('machine: each account gets its own programs, names only', () => {
  const a = [[1, 0, 'init', 5, 10], [10, 1, 'claude', 100, 300], [11, 10, 'java', 50, 2000], [12, 1, 'java', 50, 100]], b = a.map(p => [...p]); b[2][3] = 80;
  const s = summary(b, a, 10, [['a2', 10]]); assert.deepEqual([s.accounts[0].id, s.accounts[0].memMb, s.accounts[0].procs], ['a2', 2300, 2]); assert.ok(s.accounts[0].cpu > 0); assert.equal(s.top[0].name, 'java'); assert.equal(s.top[0].account, 'a2'); assert.ok(s.top.some(t => t.name === 'java' && t.account === null));
});
test('a long chat is closed between items, a short one kept', async () => {
  const { cfg } = setup(); const r = new Runner(cfg), a = r.accounts.get(cfg.accounts[0].id), sent = []; a.prompt = t => sent.push(t); a.kill = async () => {}; a.firstPrompt = () => 'FULL PROMPT'; Object.assign(a.st, { state: 'idle', wanted: true, sessionId: 's', context: 50000, item: null }); a.idleAt = 1; a.short = 0;
  await a.tick(); assert.match(sent[0], /^Carry on/); a.st.context = 120000; await a.tick(); assert.match(sent[1], /^FULL PROMPT/); assert.equal(a.st.sessionId, null);
  Object.assign(a.st, { sessionId: 's2', context: 120000, item: '3u7' }); await a.tick(); assert.match(sent[2], /^Carry on/); assert.equal(a.st.sessionId, 's2');
});
const perTask = (st, o = {}) => { const { cfg } = setup(); Object.assign(cfg.accounts[0], { chatPerTask: true }); const a = mk(cfg, { continueAfter: 0 }), sent = [], live = []; a.kill = async () => { a.child = null; }; a.firstPrompt = () => 'FULL PROMPT'; a.prompt = t => sent.push(t); a.send = t => live.push(t); Object.assign(a.st, { state: 'idle', wanted: true, sessionId: 's', ...st }); a.idleAt = Date.now() - 1000; Object.assign(a, o); return { a, sent, live, cfg }; };
test('chatPerTask: a finished task closes its chat, a short or unfinished one goes on', async () => {
  let x = perTask({ context: 90000, item: null, chatItem: '3u7' }); await x.a.tick(); assert.match(x.sent[0], /^FULL PROMPT/); assert.equal(x.a.st.sessionId, null);
  x = perTask({ context: 40000, item: null, chatItem: '3u7' }); await x.a.tick(); assert.match(x.sent[0], /^Carry on/); assert.equal(x.a.st.sessionId, 's');
  x = perTask({ context: 120000, item: '3u7', chatItem: '3u7' }); await x.a.tick(); assert.match(x.sent[0], /^Carry on/);
});
test('chatPerTask: a long unfinished task gives its note first, and the new chat gets it', async () => {
  const { a, sent } = perTask({ context: 160000, item: '3u7', chatItem: '3u7' }); await a.tick(); assert.match(sent[0], /Before anything else, write everything .*notes\/3u7\.md/); assert.equal(a.st.sessionId, 's', 'not closed without it');
  fs.writeFileSync(a.noteFile(), 'Decided: blue. '.repeat(30)); await a.tick(); assert.equal(a.st.sessionId, null); assert.match(sent[1], /you hold item 3u7/); assert.doesNotMatch(sent[1], /FULL PROMPT/, 'the board is not read again in the middle of a task'); assert.ok(a.st.note);
  delete a.prompt; delete a.send; a.short = 0; a.prompt(sent[1]); await until(() => a.st.state === 'idle'); const got = a.chatAll().find(c => c.who === 'you').text; assert.match(got, /note your last chat left/); assert.match(got, /Decided: blue/); assert.equal(a.st.note, undefined); assert.equal(a.st.chatItem, '3u7'); await Account.prototype.kill.call(a);
});
test('chatPerTask: no note after asking once does not hang it', async () => { const { a, sent } = perTask({ context: 160000, item: '3u7', chatItem: '3u7' }); await a.tick(); await a.tick(); assert.match(sent[1], /^FULL PROMPT/); assert.equal(a.st.note, undefined); });
test('chatPerTask: waits for its helpers, 45 minutes at most', async () => {
  const { a, sent } = perTask({ context: 90000, item: null, chatItem: '3u7' }, { child: {} }); readEvent(a.st, { type: 'system', subtype: 'background_tasks_changed', tasks: [{ task_type: 'local_agent' }, { task_type: 'local_bash' }] }); assert.deepEqual(a.st.background, { agents: 1, other: 1 });
  await a.tick(); assert.equal(sent.length, 0); assert.equal(a.st.sessionId, 's'); a.idleAt = Date.now() - 46 * 60000; await a.tick(); assert.match(sent[0], /^FULL PROMPT/);
});
test('chatPerTask: told in the middle of a turn, once, when it gets long or another task is claimed', () => {
  let x = perTask({ context: 151000, item: '3u7', chatItem: '3u7' }, { busy: true, child: {} }); x.a.chatCheck(); x.a.chatCheck(); assert.equal(x.live.length, 1); assert.match(x.live[0], /This chat is long/); x.a.st.context = 212000; x.a.chatCheck(); assert.equal(x.live.length, 2);
  x = perTask({ context: 80000, item: '4a1', chatItem: '3u7' }, { busy: true, child: {} }); x.a.chatCheck(); assert.match(x.live[0], /You claimed 4a1: a new task gets a new chat.*4a1\.md/);
  x = perTask({ context: 80000, item: '3u7', chatItem: '3u7' }, { busy: true, child: {} }); x.a.chatCheck(); assert.equal(x.live.length, 0); delete x.a.a.chatPerTask; x.a.st.context = 300000; x.a.chatCheck(); assert.equal(x.live.length, 0, 'only where it is switched on');
});
test('chatPerTask: an account that comes from another PC does not open the old chat there', async () => {
  const x = perTask({ state: 'stopped', context: 366000, item: null }); await x.a.start('You carry on here from another PC; your work is on squad/a1.'); assert.equal(x.a.st.sessionId, null); assert.match(x.sent[0], /^FULL PROMPT\n\nYou carry on here/);
  const y = perTask({ state: 'stopped', context: 366000, item: null }); await y.a.start('Look at this'); assert.equal(y.a.st.sessionId, 's', 'any other message goes to its chat');
});
test('keepFree: the account stops as at a limit with that much of the 5 hours left, and only then', async () => {
  const { cfg } = setup(); cfg.accounts[0].keepFree = 20; const r = new Runner(cfg), a = r.accounts.get(cfg.accounts[0].id), now = Date.parse('2026-12-22T00:00:00Z'); a.now = () => now; a.child = {};
  a.st.usage = { fiveHour: 79, weekly: 99, resetsAt: '2026-12-22T02:00:00Z' }; assert.equal(a.kept(), false); a.st.usage.fiveHour = 80; assert.equal(a.kept(), true);
  a.st.usage.resetsAt = '2026-12-21T23:00:00Z'; assert.equal(a.kept(), true, 'an old reset time does not switch it off'); a.st.usage.resetsAt = '2026-12-22T02:00:00Z';
  a.kill = async () => { a.child = null; }; a.saveWork = async () => true; await a.hitLimit(); assert.equal(a.st.state, 'limit'); assert.equal(a.kept(), false);
  delete a.a.keepFree; a.child = {}; assert.equal(a.kept(), false);
});
test('keepFreeNight and keepWeek: a night block may be used up, the morning one and the last part of the week are kept', async () => {
  const { cfg } = setup(); Object.assign(cfg.accounts[0], { keepFree: 20, keepFreeNight: { free: 5, until: '2026-12-25T06:00:00Z' }, keepWeek: { free: 10, until: '2026-12-27T06:00:00Z' } });
  const a = new Runner(cfg).accounts.get(cfg.accounts[0].id); let now = Date.parse('2026-12-25T00:00:00Z'); a.now = () => now; a.child = {};
  a.st.usage = { fiveHour: 90, weekly: 70, resetsAt: '2026-12-25T04:10:00Z' }; assert.equal(a.kept(), false); a.st.usage.fiveHour = 95; assert.equal(a.kept(), true);
  a.st.usage = { fiveHour: 80, weekly: 70, resetsAt: '2026-12-25T09:10:00Z' }; assert.equal(a.kept(), true, 'the block the owner wakes up in'); a.st.usage.fiveHour = 10; assert.equal(a.kept(), false);
  a.st.usage.weekly = 90; assert.equal(a.kept(), true); a.kill = async () => { a.child = null; }; a.saveWork = async () => true; await a.hitLimit(); now += 6 * 3600000; await a.tick(); assert.equal(a.st.state, 'limit', 'no new try every hour');
  now = Date.parse('2026-12-27T06:01:00Z'); assert.equal(a.weekKept(), false);
});
test("the owner's screenshots are saved beside the account's own and the message says where", async () => {
  const { cfg, d } = setup(), r = new Runner({ ...cfg, hub: 'http://hub.test', token: 'x', host: 'pc1' }), a = r.accounts.get('a1'), id = '0b8f5a52-1111-4222-8333-123456789abc', gone = id.replace('0b8f', 'dead'), asked = [];
  r.call = async (m, u) => { asked.push(u); return u.includes(gone) ? { ok: false } : { ok: true, headers: new Map([['content-type', 'image/png']]), arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer }; };
  const t = await r.ownerPics(`Look:\n- {owner-pic:${id}}\n- {owner-pic:${gone}}\n- {owner-pic:../../x}`, a), f = /- (\S+\.png)/.exec(t)[1];
  assert.deepEqual([...fs.readFileSync(f)], [1, 2, 3]); assert.ok(path.resolve(f).startsWith(path.resolve(d))); assert.match(t, /could not be fetched/); assert.match(t, /\{owner-pic:\.\.\/\.\.\/x\}/); assert.equal(asked.length, 2);
});

test('progress: the last own commit and the proven parts; automatic saves and claims do not count', async () => {
  const { cfg, wt, g } = setup(), r = new Runner(cfg), a = r.accounts.get('a1'); a.st.item = '3u7'; const at = Number(g(wt, 'log', '-1', '--format=%ct')) * 1000;
  fs.mkdirSync(path.join(wt, 'docs/tasks'), { recursive: true }); fs.writeFileSync(path.join(wt, 'docs/tasks/3u7.json'), JSON.stringify({ parts: [{ name: 'x', web: 'seen' }, { name: 'y' }] }));
  for (const m of ['WIP a1: stopped', 'NOW: a1 claim 3u7']) execFileSync('git', ['commit', '-q', '--allow-empty', '-m', m], { cwd: wt, env: { ...process.env, GIT_COMMITTER_DATE: '2030-01-01T00:00:00Z' } });
  await r.progress(); assert.deepEqual(a.work, { at, item: '3u7', of: 2, web: 1, phone: 0 });
});
test('GitHub runs: only the PC with the list reads them, and what failed is named, without line numbers or noise', async () => {
  const { cfg } = setup(); const plain = new Runner(cfg); await plain.readRuns(); assert.equal(plain.runs, undefined);
  const gh = async (...a) => ({ ok: true, out: a[0] === 'run' ? JSON.stringify({ jobs: [{ databaseId: 5, name: 'browser 7', conclusion: 'failure' }, { databaseId: 6, name: 'build', conclusion: 'success' }, { databaseId: 7, name: 'walk', conclusion: 'failure' }] }) : JSON.stringify(a[1].includes('/5/') ? [{ annotation_level: 'failure', title: '', message: 'Process completed with exit code 1.' }, { annotation_level: 'warning', title: 'w', message: 'old node' }, { annotation_level: 'failure', title: 'a.spec.ts:91:5 › opens', message: 'Error' }, { annotation_level: 'failure', title: 'a.spec.ts:91:5 › opens', message: 'Retry' }] : []) });
  assert.deepEqual(await plain.failedNames(gh, 1), ['a.spec.ts › opens', 'the job "walk"']);
});

test('a message to a chat at its limit is kept over a restart of the runner and comes first after the reset', async () => {
  const { cfg } = setup(); let now = Date.now(); const a = mk(cfg, { now: () => now }); a.st.state = 'limit'; a.st.wanted = true; a.st.usage.resetsAt = new Date(now + 3600e3).toISOString();
  assert.equal(await a.start('build 4b1'), true); assert.equal(await a.start('and 4b2'), true); assert.equal(await a.start('Carry on with the board.'), false); assert.equal(a.child, null);
  const b = mk(cfg, { now: () => now }), got = []; assert.equal(b.st.state, 'limit'); b.prompt = t => got.push(t); await b.tick(); assert.equal(got.length, 0); now += 2 * 3600e3; await b.tick();
  assert.equal(got.length, 1); assert.match(got[0], /build 4b1[^]*and 4b2/); assert.equal(b.st.later, undefined); await b.tick(); assert.equal(got.filter(t => /4b1/.test(t)).length, 1);
});
test('the daily time check is asked for once a day, only where the config says so; a chat far behind is told to merge', () => {
  const { cfg } = setup(); let now = Date.parse('2026-12-23T08:00:00Z'); assert.equal(mk(cfg, { now: () => now }).timeCheck(), '');
  cfg.accounts[0].daily = true; const a = mk(cfg, { now: () => now }); assert.match(a.timeCheck(), /save-time\/SKILL\.md/); assert.equal(a.timeCheck(), ''); now += 21 * 36e5; assert.equal(a.timeCheck(), ''); now += 2 * 36e5; assert.match(a.timeCheck(), /due/);
  assert.equal(a.behind(), ''); a.work = { behind: 3 }; assert.equal(a.behind(), ''); a.work = { behind: 40 }; assert.match(a.behind(), /40 commits behind/);
});
test('a limit the owner resets early is noticed: the week is looked at again every hour, and "reset" goes on at once', async () => {
  const { cfg } = setup(); const a = mk(cfg, { now: () => 1e12 }); a.kill = async () => { a.child = null; }; a.saveWork = async () => true;
  const week = new Date(1e12 + 4 * 86400000).toISOString(); a.st.usage = { fiveHour: 50, weekly: 100, resetsAt: week, weekResetsAt: week }; await a.hitLimit(); assert.equal(Date.parse(a.st.usage.resetsAt), 1e12 + 3600000); assert.equal(a.st.usage.weekResetsAt, week, 'the Hub still knows the real day (4t0)');
  const r = new Runner(cfg), b = r.accounts.get('a1'), said = []; b.checkLogin = async () => true; b.prompt = t => said.push(t); Object.assign(b.st, { state: 'limit', wanted: true, item: null, later: ['the new Home'] }); b.st.usage.resetsAt = new Date(Date.now() + 7200000).toISOString();
  await b.tick(); assert.equal(said.length, 0); assert.equal((await r.command({ type: 'reset', account: 'a1' })).ok, true); assert.match(said[0], /the new Home/); assert.notEqual(b.st.state, 'limit');
});
test('the night walks: once a night, between one and six, and not when the app is the one that walked last', async () => {
  const { cfg, wt, g } = setup(); for (const d of ['android', 'ipodsync']) { fs.mkdirSync(path.join(wt, d)); fs.writeFileSync(path.join(wt, d, 'x'), '1'); }
  const land = (m) => { g(wt, 'add', '.'); g(wt, 'commit', '-qm', m); g(wt, 'push', '-q', 'origin', 'HEAD:ui/living-sleeve'); return g(wt, 'rev-parse', 'HEAD'); }, at = () => g(wt, 'ls-remote', 'origin', 'refs/heads/night/walks').split(/\s/)[0], first = land('app');
  await new Runner({ ...cfg, mainRepo: wt }).nightWalks(new Date(2026, 11, 25, 2)); assert.equal(at(), '', 'a PC without the list starts none');
  const r = new Runner({ ...cfg, mainRepo: wt, can: ['board'] }); await r.nightWalks(new Date(2026, 11, 25, 0, 59)); await r.nightWalks(new Date(2026, 11, 25, 6)); assert.equal(at(), '');
  await r.nightWalks(new Date(2026, 11, 25, 1)); assert.equal(at(), first); fs.writeFileSync(path.join(wt, 'android/x'), '2'); const second = land('phone'); await r.nightWalks(new Date(2026, 11, 25, 3)); assert.equal(at(), first, 'once a night');
  await r.nightWalks(new Date(2026, 11, 26, 1)); assert.equal(at(), second); fs.writeFileSync(path.join(wt, 'docs/x'), '1'); land('words'); await r.nightWalks(new Date(2026, 11, 27, 1)); assert.equal(at(), second, 'the same app is not walked again');
});
