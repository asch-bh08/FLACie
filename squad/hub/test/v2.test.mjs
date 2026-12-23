// Version 2: Jarvis, screens, mockups, written notes, finished items and phone pictures for any PC.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { MIN, PUBLIC, T0, TAIL, TOKENS, tmp, web } from './helpers.mjs';
import { account, order } from '../lib/orders.mjs';
import { firstLine, hash, mine } from '../lib/notes.mjs';
import { bySubject, halves, program, programs, short } from '../public/links.js';
import { ask as knows, match, whereWords } from '../lib/know.mjs';

const JPG = Buffer.concat([Buffer.from([255, 216, 255, 224]), Buffer.from('LIVE-PICTURE-BYTES'), Buffer.alloc(80)]);
const acc = (id, state = 'idle', item = null, more = {}) => ({ id, label: `Account ${id.slice(1)}`, state, item, usage: {}, ...more });
const ALL = ['claude', 'board', 'phone', 'screens'], N = 'docs/private/notes/Idea.md';
const item = (id, name = id) => ({ id, name, when: '', started: false }), list = (ids, recent, done = 5) => ({ open: ids.length, done, groups: [{ name: 'One', items: ids.map((i) => item(i, `Thing ${i}`)) }], ...(recent && { recent }) });
async function ready(t, more) {
  const w = await web(t, { more }), sid = await w.signIn(), put = (host, p, raw) => w.call('PUT', `/agent/${p}`, { raw, headers: { Authorization: `Bearer ${TOKENS[host]}`, 'Content-Type': 'image/jpeg' } });
  const st = { a1: acc('a1'), b1: acc('b2') };
  const sync = async (host, x = {}) => (await w.agent(host, 'sync', { accounts: [host === 'pc1' ? st.a1 : st.b1], can: host === 'pc1' ? ALL : ['claude'], results: [], ...x })).json;
  await sync('pc1'); await sync('pc2');
  return { ...w, sid, put, st, sync, get: (p, h = TAIL, c = sid) => w.call('GET', `/hub/api/${p}`, { headers: { ...h, ...(c && { Cookie: c }) } }), do: (p, b, h = TAIL, c = sid) => w.post(p, b, h, c), talk: () => w.hub.jarvis.d.talk };
}
const files = (d) => fs.readdirSync(d, { recursive: true }).map(String).filter((f) => fs.statSync(path.join(d, f)).isFile());
const onDisk = (d, words) => files(d).filter((f) => fs.readFileSync(path.join(d, f)).includes(words));

test('every new control needs Tailscale, a full sign-in and our own page', async (t) => {
  const w = await ready(t); await w.agent('pc1', 'mockups', { files: [{ path: 'docs/m/a.html', title: 'A', html: '<b>x' }] });
  const id = w.hub.jarvis.d.seq, was = JSON.stringify([w.hub.squad.d.commands, w.talk(), w.hub.notes.full.index.notes, w.hub.screens.watched]);
  const all = { 'note-save': { path: N, text: 'x', base: '' }, 'note-forget': { path: N }, ask: { text: 'stop all' }, order: { id, n: 0 }, forget: {}, watch: { on: true }, say: { id }, hear: { audio: 'x' }, shot: { account: 'a1', kind: 'phone', page: 'home' } };
  for (const [name, body] of Object.entries(all)) for (const [why, h, c] of [['signed out', TAIL, ''], ['public', PUBLIC, w.sid], ['public with a made-up login', { ...TAIL, ...PUBLIC }, w.sid], ['no proxy', {}, w.sid], ['other page', { ...TAIL, Origin: 'https://evil.example' }, w.sid], ['no header', { ...TAIL, 'X-Hub': '' }, w.sid], ['cross-site', { ...TAIL, 'Sec-Fetch-Site': 'cross-site' }, w.sid]]) assert.ok([401, 403].includes((await w.do(name, body, h, c)).status), `${name}: ${why}`);
  assert.equal(JSON.stringify([w.hub.squad.d.commands, w.talk(), w.hub.notes.full.index.notes, w.hub.screens.watched]), was, 'nothing changed');
  for (const p of ['mockups', `mockup/${w.hub.squad.d.board ?? 'x'}`, 'screen/pc1/pc', 'screen/pc1/emulator']) { for (const h of [PUBLIC, {}, { ...TAIL, ...PUBLIC }]) assert.equal((await w.get(p, h)).status, 403, p); assert.equal((await w.get(p, TAIL, '')).status, 401, p); }
});
test('the public side never hears about Jarvis, screens, mockups or unsaved notes', async (t) => {
  const w = await ready(t); await w.do('ask', { text: 'sit rep' }); await w.do('watch', { on: true }); await w.do('note-save', { path: N, text: 'HALF-DONE', base: '' });
  const a = (await w.get('state')).json; assert.ok(a.jarvis.talk.length === 2 && a.screens.watched && 'mockups' in a);
  const p = await w.get('state', PUBLIC); assert.ok(!('jarvis' in p.json) && !('screens' in p.json) && !('mockups' in p.json));
  assert.ok(!(await w.get('notes', PUBLIC)).txt.includes('Idea')); assert.equal((await w.get(`note?path=${N}`, PUBLIC)).status, 404); assert.equal((await w.get('notes/search?q=half', PUBLIC)).json.hits.length, 0); assert.equal((await w.get('notes/search?q=half')).json.hits.length, 1);
});

test('plain orders, and the things that must not become one', () => {
  const A = [{ id: 'main', label: 'Account 1' }, { id: 'a2', label: 'Account 2' }, { id: 'x', label: 'Night' }], o = (s) => { const r = order(s, A); return r && [r.kind, r.to, r.text].filter(Boolean).join('|'); };
  for (const [s, want] of Object.entries({
    'sit rep': 'sitrep', 'Sitrep.': 'sitrep', 'Hey Jarvis, give me a sit rep please': 'sitrep', "what's going on?": 'sitrep', 'how is everyone doing?': 'sitrep', 'status': 'sitrep',
    'Stop all.': 'stop|all', 'start everyone': 'start|all', 'stop account 1': 'stop|main', 'Stop account one.': 'stop|main', 'please start Night': 'start|x', 'jarvis, pause a2': 'stop|a2', 'resume account two': 'start|a2', 'can you stop account 2?': 'stop|a2',
    'hand over account 1': 'handover|main', "hand account 2's work over": 'handover|a2', 'handover Night': 'handover|x',
    'tell account 1 to fix the radio, then test it': 'tell|main|Fix the radio, then test it', 'Tell everyone to wrap up': 'tell|all|Wrap up', 'ask Night to check the car page?': 'tell|x|Check the car page?', 'tell account 2: carry on': 'tell|a2|Carry on', 'Tell account 1 to stop.': 'stop|main', 'tell them to stop': 'stop|all',
    'tell account 1 to do\n- one\n- two': 'tell|main|Do\n- one\n- two', 'tell account 1 to not stop the build': 'tell|main|Not stop the build', 'stop account 9': 'who', 'tell account 9 to stop': 'who', stop: 'which',
  })) assert.equal(o(s), want, s);
  for (const s of ['stop all?', 'should I stop account 1?', "don't stop account 1", 'do not start all', 'why did account 1 stop', 'did you stop all', 'stop account 1 from touching the list', 'start account 1 and stop account 2', 'what happens if I stop all', 'he said stop all', '"stop all"', 'when it is done stop all', 'stop the music', 'start working on the radio page', 'I told account 1 to stop', 'what did you tell account 1 to do', 'tell me about account 1', 'tell me to stop', 'hand over everything', 'never stop', 'stopping all', 'account 1 stop', 'should we tell account 1 to stop?', 'stop all accounts that are idle', '']) assert.equal(o(s), null, s);
  assert.equal(account('account 3', A), 'x'); assert.equal(account('account 12', A), null); assert.equal(account('constructor', A), null);
  const long = `tell account 1 to ${'a '.repeat(1000)}`, at = performance.now(); order(long, A); order(' '.repeat(5000), A); order(`tell ${'x '.repeat(3000)}`, A); assert.ok(performance.now() - at < 300);
});
test('orders go out at once, a sit rep needs nobody, both without a model', async (t) => {
  const w = await ready(t); w.st.a1 = acc('a1', 'working', '3a1'); await w.sync('pc1'); await w.agent('pc1', 'board', list(['3a1', '3a2']));
  await w.do('ask', { text: 'tell account 1 to test the radio page' }); assert.deepEqual((await w.sync('pc1')).commands.map((c) => [c.type, c.text]), [['prompt', 'Test the radio page']]); assert.deepEqual(w.talk().at(-1).did, { kind: 'tell', to: 'a1', text: 'Test the radio page' });
  await w.do('ask', { text: 'sit rep' }); const s = w.talk().at(-1); assert.equal(s.show, 'sitrep'); assert.match(s.text, /^Right now Account 1 is working on "Thing 3a1"\. Account 2 is free\. In all, 5 of your asks are finished so far, and 2 are still open\.$/);
  await w.do('ask', { text: 'hand over account 2' }); assert.match(w.talk().at(-1).text, /no task/); assert.ok(!w.talk().at(-1).did);
  assert.ok(!w.hub.squad.d.commands.some((p) => p.c.type === 'ask')); assert.equal(w.hub.jarvis.d.asked.length, 0);
});
test('a question goes to one free account; its orders wait for the Send button', async (t) => {
  const w = await ready(t); w.st.a1 = acc('a1', 'working', '3a1'); await w.sync('pc1');
  const r = await w.do('ask', { text: 'What should we do next?' }); assert.equal(r.status, 200);
  assert.ok(!(await w.sync('pc1')).commands.length, 'the free one is asked, not the busy one'); const [c] = (await w.sync('pc2')).commands; assert.equal(c.type, 'ask'); assert.equal(c.account, 'b2'); assert.equal(c.text, 'What should we do next?');
  assert.ok(JSON.stringify(c.context).length < 6000 && c.context.accounts.length === 2 && !JSON.stringify(c.context).includes('pc1')); assert.ok(Array.isArray(c.history));
  assert.equal((await w.do('ask', { text: 'and then?' })).status, 409, 'one at a time'); assert.equal((await w.do('ask', { text: 'sit rep' })).status, 200, 'the plain ones still work');
  const say = 'x'.repeat(1200); await w.sync('pc2', { results: [{ id: c.id, ok: true, out: JSON.stringify({ say, orders: [{ to: 'a1', text: 'Fix <b>it</b>' }, { to: 'nobody', text: 'x' }, { to: '__proto__', text: 'x' }, { to: 'all', text: 'Test it' }, 7] }) }] });
  const e = w.talk().find((x) => x.id === r.json.id); assert.equal(e.text, say); assert.deepEqual(e.orders.map((o) => [o.to, o.sent]), [['a1', false], ['all', false]]);
  assert.ok(!(await w.sync('pc1')).commands.length, 'nothing left by itself');
  assert.equal((await w.do('order', { id: e.id, n: 5 })).status, 409); assert.equal((await w.do('order', { id: e.id, n: 0, text: 'something else' })).status, 200);
  assert.equal((await w.sync('pc1')).commands[0].text, 'Fix <b>it</b>'); assert.equal((await w.do('order', { id: e.id, n: 0 })).status, 409, 'only once');
});
test('questions: thirty an hour, a second account after a failure, and plain words when nobody can', async (t) => {
  const w = await ready(t), ask = () => w.do('ask', { text: 'hello there' }), beat = async (ok, out = '{"say":"Hi"}') => { for (const p of ['pc1', 'pc2']) { const c = (await w.sync(p)).commands.find((x) => x.type === 'ask'); if (c) { await w.sync(p, { results: [{ id: c.id, ok, out }] }); return p; } } return null; };
  await ask(); const first = await beat(false, 'at its limit'), second = await beat(true); assert.ok(first && second && first !== second); assert.equal(w.talk().at(-1).text, 'Hi');
  await ask(); assert.ok(await beat(true, '{"say":"cut sho')); assert.ok(await beat(true, 'no')); assert.match(w.talk().at(-1).text, /did not work/);
  for (let i = 2; i < 30; i++) { assert.equal((await ask()).status, 200, String(i)); await beat(true); }
  const r = await ask(); assert.equal(r.status, 409); assert.match(r.json.error, /30 questions/); w.clock.t += 61 * MIN; await w.sync('pc1'); await w.sync('pc2'); assert.equal((await ask()).status, 200);
  w.clock.t += 2 * MIN + 1; w.hub.tick(); assert.match(w.talk().at(-1).text, /No answer came/); assert.ok(!w.hub.squad.d.commands.some((p) => p.c.type === 'ask' && !p.sent));
  w.st.a1 = acc('a1', 'limit', null, { usage: { resetsAt: new Date(w.clock.t + 40 * MIN).toISOString() } }); w.st.b1 = acc('b2', 'signed-out'); await w.sync('pc1'); await w.sync('pc2');
  await ask(); assert.match(w.talk().at(-1).text, /No account can answer right now\. Account 1 is back in 40 minutes/);
});
async function voices(t, { slow = 0 } = {}) {
  const seen = []; const s = http.createServer(async (q, r) => { const c = []; for await (const x of q) c.push(x); seen.push([q.method, q.url, Buffer.concat(c).toString('latin1')]); if (slow) await new Promise((z) => setTimeout(z, slow)); if (q.url.startsWith('/asr')) return r.end('{"text":" sit rep "}'); r.end('MP3'); });
  await new Promise((r) => s.listen(0, '127.0.0.1', r)); t.after(() => { s.close(); s.closeAllConnections(); }); const u = `http://127.0.0.1:${s.address().port}`; return { seen, more: { whisperUrl: u, kokoroUrl: `${u}/`, jarvisVoice: 'am_test' } };
}
test('voice: sound in, words out, nothing kept, one at a time', async (t) => {
  const v = await voices(t, { slow: 150 }), w = await ready(t, v.more), hear = (raw, type = 'audio/webm') => w.call('POST', '/hub/api/hear', { raw, headers: { ...TAIL, Cookie: w.sid, Origin: 'https://hub.example', 'X-Hub': '1', 'Content-Type': type } });
  const [a, b] = await Promise.all([hear(Buffer.from('RECORDED-SOUND')), hear(Buffer.from('SECOND'))]); assert.deepEqual([a.status, b.status].sort(), [200, 409]); assert.equal((a.json.text ?? b.json.text), 'sit rep');
  assert.equal(v.seen[0][1], '/asr?task=transcribe&language=en&output=json&encode=true'); assert.match(v.seen[0][2], /name="audio_file"/);
  assert.equal((await hear(Buffer.alloc(2 * 1024 * 1024 + 1))).status, 413); for (const type of ['text/html', 'application/json', 'video/mp4']) assert.equal((await hear(Buffer.from('x'), type)).status, 415);
  w.hub.tick(); assert.deepEqual(onDisk(w.dir, 'RECORDED-SOUND'), []); assert.ok(!w.logs.join().includes('sit rep'));
  await w.do('ask', { text: 'sit rep' }); const r = await w.do('say', { id: w.talk().at(-1).id }); assert.equal(r.status, 200); assert.equal(r.headers.get('content-type'), 'audio/mpeg'); assert.equal(r.txt, 'MP3');
  const j = JSON.parse(v.seen.at(-1)[2]); assert.equal(j.text, w.talk().at(-1).text); assert.equal(j.voice, 'am_test'); const all = w.talk().at(-1), cut = halves(all.text); assert.equal(cut.length, 2); for (const part of [0, 1]) { await w.do('say', { id: all.id, part }); assert.equal(JSON.parse(v.seen.at(-1)[2]).text, cut[part]); } assert.equal((await w.do('say', { id: w.talk()[0].id })).status, 409, "only Jarvis's own words"); assert.equal((await w.do('say', { id: 999 })).status, 409);
});
test('voice: off or broken says so; only this computer is called', async (t) => {
  const w = await ready(t); assert.deepEqual([(await w.get('state')).json.jarvis.listen, (await w.get('state')).json.jarvis.speak], [false, false]);
  const jelly = { url: 'http://127.0.0.1:1', close: async () => {} }; await assert.rejects(web(t, { jelly, more: { whisperUrl: 'https://elsewhere.example' } }), /must be on this computer/);
  const x = await ready(t, { kokoroUrl: 'http://127.0.0.1:1' }); await x.do('ask', { text: 'sit rep' }); const r = await x.do('say', { id: x.talk().at(-1).id }); assert.equal(r.status, 409); assert.match(r.json.error, /in writing/);
});

test('screens: only while watched, from one PC, in memory only', async (t) => {
  const w = await ready(t), show = (host = 'pc1', kind = 'pc', img = JPG) => w.put(host, `screen?kind=${kind}`, img);
  assert.ok(!('watch' in await w.sync('pc1'))); assert.equal((await show()).status, 409);
  await w.do('watch', { on: true }); assert.deepEqual((await w.sync('pc1')).watch, ['pc', 'emulator']); assert.ok(!('watch' in await w.sync('pc2')), 'a PC that cannot is not asked');
  assert.equal((await show('pc2')).status, 409); assert.equal((await show('pc1', 'secrets')).status, 409); assert.equal((await show('pc1', 'pc', Buffer.from('<svg>'))).status, 415); assert.equal((await show('pc1', 'pc', Buffer.concat([JPG, Buffer.alloc(1024 * 1024)]))).status, 413);
  assert.equal((await show()).status, 200); const r = await w.get('screen/pc1/pc'); assert.equal(r.status, 200); assert.equal(r.headers.get('content-type'), 'image/jpeg'); assert.equal(r.headers.get('cache-control'), 'no-store'); assert.equal((await w.get('screen/pc1/emulator')).status, 404);
  w.hub.tick(); assert.deepEqual(onDisk(w.dir, 'LIVE-PICTURE-BYTES'), []);
  await w.do('watch', { on: false }); assert.equal((await w.get('screen/pc1/pc')).status, 404, 'gone the moment nobody watches'); assert.ok(!('watch' in await w.sync('pc1'))); assert.equal((await show()).status, 409);
  await w.do('watch', { on: true }); await show(); w.clock.t += 13_000; assert.equal((await w.get('screen/pc1/pc')).status, 404, 'a page that went quiet does not count');
  await w.do('watch', { on: true }); await show(); for (let i = 0; i < 4; i++) { w.clock.t += 8000; await w.do('watch', { on: true }); } assert.equal((await w.get('screen/pc1/pc')).status, 404, 'old after 30 seconds');
  await show(); await w.do('logout', {}); assert.equal(w.hub.screens.watched, false); assert.equal(w.hub.screens.pics.size, 0);
});

test('mockups: a page without rights, kept inside its limits', async (t) => {
  const w = await ready(t), page = '<script>document.title=1</script>PAGE', F = (p, html = page) => ({ path: p, title: 'T <b>', html });
  assert.equal((await w.agent('pc2', 'mockups', { files: [] })).status, 403); assert.equal((await w.agent('pc1', 'mockups', { files: 'x' })).status, 400);
  const r = await w.agent('pc1', 'mockups', { files: [F('docs/m/a.html'), F('design/b.html'), F('docs/private/c.html'), F('docs/../x.html'), F('src/d.html'), F('docs/e.js'), F('/docs/f.html'), F('docs/.git/g.html'), F('docs/m/a.html'), F('docs/big.html', 'x'.repeat(2 * 1024 * 1024 + 1)), null, { path: 'docs/n.html' }] });
  assert.equal(r.json.kept, 2); const l = (await w.get('mockups')).json; assert.deepEqual(l.files.map((f) => f.path), ['docs/m/a.html', 'design/b.html']); assert.equal(l.left, 1);
  const m = await w.get(`mockup/${l.files[0].id}`); assert.equal(m.status, 200); assert.equal(m.txt, page); const csp = m.headers.get('content-security-policy');
  assert.ok(csp.startsWith("sandbox allow-scripts; default-src 'unsafe-inline' data: blob:; connect-src 'none'; form-action 'none'")); assert.ok(!csp.includes('allow-same-origin') && !csp.includes("script-src 'self'")); assert.match(csp, /frame-ancestors 'self'/); assert.equal(m.headers.get('x-content-type-options'), 'nosniff');
  for (const p of ['..%2findex.json', 'index', 'index.json', '../auth.json', 'x', '__proto__']) assert.equal((await w.get(`mockup/${p}`)).status, 404, p);
  await w.agent('pc1', 'mockups', { files: [F('docs/z.html', 'new')] }); assert.equal((await w.get(`mockup/${l.files[0].id}`)).status, 404); assert.equal(files(path.join(w.dir, 'mockups')).length, 2, 'old ones are cleaned up');
  const big = 'y'.repeat(1.9 * 1024 * 1024); assert.equal((await w.agent('pc1', 'mockups', { files: Array.from({ length: 12 }, (_, i) => F(`docs/${i}.html`, big)) })).json.kept, 10, '20 MB in all');
  assert.match((await w.call('GET', '/hub')).headers.get('permissions-policy'), /microphone=\(self\)/); assert.match((await w.call('GET', '/hub')).headers.get('content-security-policy'), /default-src 'none'; script-src 'self';.*media-src 'self' blob:; frame-src 'self'/);
});

test('notes: names that lead elsewhere are refused before they leave', async (t) => {
  const w = await ready(t);
  for (const p of ['docs/PLAN.md', 'docs/notes/a.md', 'docs/private/a.md', 'docs/private/notes/../PLAN.md', '../x.md', '/docs/private/notes/a.md', 'C:/a.md', 'docs\\private\\notes\\a.md', 'docs/private/notes/a/b.md', 'docs/private/notes/.git.md', 'docs/private/notes/.md', 'docs/private/notes/a.txt', 'docs/private/notes/a.md\n', 'docs/private/notes/a%2f.md', 'docs/private/notes/a.md:x', 'docs/private/notes/con.md', 'docs/private/notes/LPT1.md', 'docs/private/notes/a .md', `docs/private/notes/${'a'.repeat(81)}.md`, 'Docs/notes/a.md', 'docs/private/notes/a.MD', '', null, 5, ['docs/private/notes/a.md'], { path: 1 }]) { assert.equal(mine(p), false, String(p)); assert.equal((await w.do('note-save', { path: p, text: 'x', base: '' })).status, 409, String(p)); }
  const key = ['-----BEGIN', 'PRIVATE KEY-----'].join(' '); for (const b of [{ text: '' }, { text: 7 }, { text: 'x'.repeat(200 * 1024 + 1) }, { text: key }, { text: `gh${'p_'}${'a1'.repeat(15)}` }, { base: 'nope' }, { base: undefined }]) assert.equal((await w.do('note-save', { path: N, text: 'x', base: '', ...b })).status, 409, JSON.stringify(b).slice(0, 50));
  assert.equal(w.hub.squad.d.commands.length, 0); assert.equal((await w.do('note-save', { path: N, text: '\n'.repeat(1) + 'é"\\'.repeat(40000), base: '' })).status, 200);
});
test('notes: on the map at once, confirmed by the PC, never lost when refused', async (t) => {
  const w = await ready(t), save = (text, base, p = N) => w.do('note-save', { path: p, text, base }), note = async (h) => (await w.get(`note?path=${encodeURIComponent(N)}`, h)).json, answer = async (ok, out = '') => { const c = (await w.sync('pc1')).commands.find((x) => x.type === 'note'); await w.sync('pc1', { results: [{ id: c.id, ok, out: ok ? '' : JSON.stringify({ ok: false, error: out }) }] }); return c; };
  await w.agent('pc1', 'notes', { notes: [{ path: 'docs/PLAN.md', title: 'Plan', md: '# Plan' }] });
  await save('# Idea\nsee [[PLAN]]', ''); const at = (await w.get('state')).json.state.notesAt; let i = (await w.get('notes')).json; assert.equal(i.at, at); const mineNow = i.notes.find((x) => x.path === N); assert.equal(mineNow.saving, 'pending'); assert.deepEqual(mineNow.links, ['docs/PLAN.md']);
  const c = await answer(true); assert.deepEqual(c.edit, { op: 'save', path: N, text: '# Idea\nsee [[PLAN]]\n', base: '' }); assert.ok(!('path' in c) && !c.account); assert.notEqual((await w.get('state')).json.state.notesAt, at);
  assert.ok(!('title' in await note(PUBLIC)), 'never on the public side'); assert.ok(!(await w.get('notes', PUBLIC)).txt.includes('Idea')); assert.ok(!(await w.get('notes/search?q=idea', PUBLIC)).txt.includes('Idea')); assert.equal((await w.get('notes')).json.notes.find((x) => x.path === N).private, true);
  let n = await note(); assert.equal(n.base, hash('# Idea\nsee [[PLAN]]\n')); assert.equal((await save('again', '')).status, 409, 'there already'); assert.equal((await save('again', '', 'docs/private/notes/idea.md')).status, 409);
  await save('MY WORDS', n.base); await w.agent('pc1', 'notes', { notes: [{ path: N, title: 'Idea', md: 'theirs\n' }] }); await answer(false, 'the note was changed by someone else since you opened it');
  n = await note(); assert.equal(n.md, 'MY WORDS\n'); assert.equal(n.saving, 'failed'); assert.match(n.out, /someone else/); assert.equal(n.moved, true); assert.equal(n.base, hash('theirs\n')); assert.ok(!('md' in await note(PUBLIC)));
  assert.equal((await w.do('note-forget', { path: N })).status, 200); assert.equal((await note()).md, 'theirs\n'); assert.equal((await w.do('note-forget', { path: N })).status, 409);
  await save('new one', '', 'docs/private/notes/B.md'); await answer(false, 'busy'); assert.equal((await save('new one', '', 'docs/private/notes/B.md')).status, 200, 'a refused new note can be tried again');
  assert.equal(JSON.parse(fs.readFileSync(path.join(w.dir, 'notes-own.json'))).length, 1);
});

test('finished items: who, where, in the room, and quiet when it is old news', async (t) => {
  const w = await ready(t), room = () => w.hub.squad.d.room.filter((r) => ['done', 'dropped'].includes(r.kind)).map((r) => [r.kind, r.account, r.text]), b = async () => (await w.get('state')).json.board;
  await w.agent('pc1', 'board', list(['3a1', '3a2', '3a3'], [{ id: '2z9', name: 'Old', where: 'live', by: 'a1' }])); assert.deepEqual(room(), [], 'nothing on the first list'); assert.equal((await b()).recent[0].at, null);
  const R = [{ id: '3a1', name: 'raw words', where: 'abc123, live', by: 'a1' }, { id: '2z9', name: 'Old', where: 'live', by: 'a1' }]; w.clock.t += 40_000; await w.sync('pc1'); await w.agent('pc1', 'board', list(['3a2', '3a3'], R, 6));
  assert.deepEqual(room(), [['done', 'a1', 'finished Thing 3a1']]); let x = await b(); assert.equal(x.late, false); assert.deepEqual(x.recent[0], { id: '3a1', name: 'Thing 3a1', where: 'abc123, live', by: 'a1', dropped: false, at: w.clock.t });
  await w.agent('pc1', 'board', list(['3a2', '3a3'], R, 6)); assert.equal(room().length, 1, 'once');
  await w.agent('pc1', 'board', list(['3a3'], [{ id: '3a2', name: 'x', where: 'dropped by the owner', by: null }, ...R])); assert.deepEqual(room()[1], ['dropped', null, 'Dropped: Thing 3a2']); assert.equal((await b()).recent[0].dropped, true);
  w.clock.t += 5 * MIN; await w.sync('pc1'); await w.agent('pc1', 'board', list([], [{ id: '3a3', name: 'x', where: 'live', by: 'nobody-here' }, ...R])); x = await b(); assert.equal(x.late, true, 'the PC was away: shown, not celebrated'); assert.equal(room()[2][1], null);
  await w.agent('pc1', 'board', list(['3a4'])); assert.deepEqual((await b()).recent, []); await w.agent('pc1', 'board', { ...list(['3a4']), recent: [null, { id: '../x' }, 7, { id: '3b1', name: 'n'.repeat(900), where: 'w'.repeat(900), by: '<b>' }] }); x = (await b()).recent; assert.equal(x.length, 1); assert.ok(x[0].name.length <= 300 && x[0].where.length === 200 && x[0].by === null);
});
test('accounts tick items off through another PC', async (t) => {
  const w = await ready(t), q = (more) => ({ type: 'done', account: 'b2', item: '3a1', where: 'abc, beta', ...more }), sent = async () => (await w.sync('pc1')).commands.filter((c) => c.type === 'board');
  await w.agent('pc1', 'board', list(['3a1']));
  await w.sync('pc2', { requests: [q({ account: 'a1' }), q({ account: 'zz' }), q({ item: '../x' }), q({ item: '3a1; rm' }), q({ where: '' }), null, 5, { type: 'stop', account: 'b2' }] }); assert.deepEqual(await sent(), []);
  await w.sync('pc2', { requests: [q({ where: 'x'.repeat(500) }), q(), q()] }); await w.sync('pc2', { requests: [q()] }); const c = await sent(); assert.equal(c.length, 1, 'once while it is on its way'); assert.deepEqual(c[0].edit, { op: 'done', id: '3a1', where: 'x'.repeat(200), by: 'b2' });
  await w.sync('pc1', { results: [{ id: c[0].id, ok: true, out: '' }] }); await w.sync('pc2', { requests: [q()] }); assert.equal((await sent()).length, 1);
  await w.do('board', { op: 'done', id: '3a1' }); assert.ok((await sent()).some((x) => x.edit.where === 'marked done on the Hub' && !x.edit.by));
});
test('phone pictures: made on the PC that can, for the account that asked, only while asked', async (t) => {
  const w = await ready(t), up = (host, id, kind = 'phone') => w.put(host, `shot?account=${id}&kind=${kind}`, JPG), fetchShot = (host, id, since = 0) => w.call('GET', `/agent/shot?account=${id}&kind=phone&since=${since}`, { headers: { Authorization: `Bearer ${TOKENS[host]}` } });
  assert.equal((await up('pc1', 'b2')).status, 403); assert.equal((await w.do('shot', { account: 'b2', kind: 'phone', page: '/etc' })).status, 409);
  await w.sync('pc2', { requests: [{ type: 'shot', account: 'b2', kind: 'phone', page: 'playing' }, { type: 'shot', account: 'b2', kind: 'phone', page: 'playing' }, { type: 'shot', account: 'a1', kind: 'phone', page: 'home' }] });
  assert.equal((await up('pc1', 'b2')).status, 403, 'not before the PC has the order'); assert.ok((await w.get('state')).json.state.accounts.find((a) => a.id === 'b2').waiting.includes('shot'));
  const c = (await w.sync('pc1')).commands; assert.equal(c.length, 1); assert.deepEqual([c[0].type, c[0].kind, c[0].page, c[0].forAccount, c[0].account], ['shot', 'phone', 'playing', 'b2', null]);
  assert.equal((await up('pc1', 'b2', 'web')).status, 403); assert.equal((await up('pc1', 'nobody')).status, 403); const since = w.clock.t; w.clock.t += 1000; assert.equal((await fetchShot('pc2', 'b2', since)).status, 404); assert.equal((await up('pc1', 'b2')).status, 200);
  assert.equal((await fetchShot('pc2', 'b2', since)).status, 200); assert.equal((await fetchShot('pc2', 'b2', w.clock.t)).status, 404); assert.equal((await fetchShot('pc1', 'b2')).status, 403); assert.equal((await fetchShot('pc2', 'a1')).status, 403);
  await w.sync('pc1', { results: [{ id: c[0].id, ok: true, out: 'sent' }] }); assert.equal((await up('pc1', 'b2')).status, 403, 'closed again');
  await w.do('shot', { account: 'a1', kind: 'phone' }); assert.deepEqual((await w.sync('pc1')).commands.map((x) => [x.account, x.page, x.forAccount]), [['a1', 'home', undefined]]);
  w.clock.t += 2 * MIN; await w.sync('pc2'); assert.equal((await w.do('shot', { account: 'b2', kind: 'phone' })).status, 409, 'the emulator PC is off');
});
test('long names get shorter without dots', () => { assert.equal(short('a'.repeat(20), 90), 'a'.repeat(20)); const s = short(`${'word '.repeat(12)}, and ${'more '.repeat(20)}`, 90); assert.ok(s.length <= 90 && !/\u2026|\.\.\./.test(s)); assert.ok(T0 > 0); });

const O = (key, more = {}) => ({ key, name: `Name ${key}`, what: `What ${key}`, ...more }), P = (id, more = {}) => ({ id, item: '3a1', title: `Title ${id}`, question: 'Which?', options: [O('A', { mockup: 'docs/m/a.html#A' }), O('B')], recommend: 'B', state: 'waiting', ...more });
async function picking(t, list2 = [P('radio-look')]) {
  const w = await ready(t), board = (picks) => w.agent('pc1', 'board', { ...list(['3a1']), ...(picks && { picks }) }); await board(list2);
  return { ...w, board, view: async (h) => (await w.get('state', h)).json.picks, pick: (b, ...r) => w.do('pick', { id: 'radio-look', choice: 'A', ...b }, ...r), sent: async () => (await w.sync('pc1')).commands.filter((c) => c.type === 'pick'), ack: (c, ok = true, out = '') => w.sync('pc1', { results: [{ id: c.id, ok, out }] }) };
}
test('picks: Tailscale, sign-in and our own page only', async (t) => {
  const w = await picking(t), was = JSON.stringify([w.hub.picks.d, w.hub.squad.d.commands]);
  for (const [p, b] of [['pick', { id: 'radio-look', choice: 'A' }], ['pick-draft', { id: 'radio-look', notes: { '': 'x' } }]]) for (const [h, c] of [[TAIL, ''], [PUBLIC, w.sid], [{ ...TAIL, ...PUBLIC }, w.sid], [{}, w.sid], [{ ...TAIL, Origin: 'https://evil.example' }, w.sid], [{ ...TAIL, 'X-Hub': '' }, w.sid]]) assert.ok([401, 403].includes((await w.do(p, b, h, c)).status));
  assert.equal(JSON.stringify([w.hub.picks.d, w.hub.squad.d.commands]), was); assert.equal(await w.view(PUBLIC), undefined); assert.equal((await w.view()).length, 1); assert.equal((await w.agent('pc2', 'board', { ...list([]), picks: [] })).status, 409);
});
test('picks: the list is checked and capped; a board without them changes nothing', async (t) => {
  const w = await picking(t, [P('radio-look'), P('radio-look'), P('../x'), P('__proto__'), P('Upper'), P('no-options', { options: [] }), null, 7, P('many', { title: 't'.repeat(900), question: 'q'.repeat(900), recommend: 'Z', state: 'odd', options: [O('A'), O('A'), O('abc'), O('TOOLONG'), null, ...Array.from({ length: 20 }, (_, i) => O(`N${i}`))] }), P('bad-mock', { options: [O('A', { mockup: '../../etc/x.html' }), O('B', { mockup: 'docs/private/x.html' }), O('C', { mockup: 'https://evil.example/a.html' })], answer: { choice: 'nope', note: 5 } })]);
  let v = await w.view(); assert.deepEqual(v.map((p) => p.id), ['radio-look', 'many', 'bad-mock']); assert.ok(v[1].options.length <= 12 && v[1].title.length === 160 && v[1].question.length === 500 && v[1].recommend === null && v[1].state === 'waiting'); assert.ok(v[2].options.every((o) => !o.mock && !o.soon)); assert.equal(v[2].answer, null);
  assert.equal(v[0].options[0].soon, true); await w.agent('pc1', 'mockups', { files: [{ path: 'docs/m/a.html', title: 'A', html: 'x' }] }); v = await w.view(); assert.ok(v[0].options[0].mock); assert.equal(v[0].options[0].part, '#A'); assert.ok(!('mockup' in v[0].options[0]));
  await w.board(); assert.equal((await w.view()).length, 3); await w.board([]); assert.equal((await w.view()).length, 0);
});
test('picks: one answered in a chat is not asked any more, and a tap here still wins', async (t) => {
  const w = await picking(t, [P('radio-look', { answered: { choice: 'B', at: '2026-12-21T10:00:00Z' } }), P('other-look', { answered: { choice: 'Z', at: '2026-12-21T10:00:00Z' } })]), v = await w.view();
  assert.deepEqual(v.map((p) => [p.state, p.answer?.choice]), [['picked', 'B'], ['waiting', undefined]]); await w.pick({ choice: 'A' }); assert.equal((await w.view())[0].answer.choice, 'A');
});
test('picks: two that ask the same thing: an answer to one takes the other away, "none of these" does not (4e5)', async (t) => {
  const w = await picking(t, [P('radio-look', { with: 'other-look' }), P('other-look', { with: 'radio-look' }), P('third-look')]), ids = async () => (await w.view()).map((p) => p.id).join();
  await w.pick({ choice: 'none' }); assert.equal(await ids(), 'radio-look,other-look,third-look'); await w.pick({ choice: 'A' }); assert.equal(await ids(), 'radio-look,third-look');
});
test('picks: bad answers and notes are refused', async (t) => {
  const w = await picking(t); for (const b of [{ id: 'other' }, { id: null }, { id: '__proto__' }, { choice: 'C' }, { choice: 'a' }, { choice: '' }, { choice: ['A'] }, { choice: undefined }, { choice: 'mix' }, { notes: { C: 'x' } }, { notes: { '': 5 } }, { notes: 'x' }, { notes: { '': 'x'.repeat(1001) } }, { notes: { '': 'x'.repeat(600), A: 'y'.repeat(600) } }]) assert.equal((await w.pick(b)).status, 409, JSON.stringify(b).slice(0, 60));
  assert.deepEqual(await w.sent(), []); assert.equal((await w.view())[0].state, 'waiting');
});
test('picks: drafts stay in the Hub, survive a restart and go along with the answer', async (t) => {
  const w = await picking(t); await w.do('pick-draft', { id: 'radio-look', notes: { '': 'smaller text', B: 'more blue' } }); await w.do('pick-draft', { id: 'radio-look', notes: { A: 'x' } }); await w.do('pick-draft', { id: 'radio-look', notes: { A: '' } });
  assert.deepEqual((await w.view())[0].notes, { '': 'smaller text', B: 'more blue' }); assert.deepEqual((await w.sync('pc1')).picks, [], 'a draft goes nowhere'); assert.deepEqual(JSON.parse(fs.readFileSync(path.join(w.dir, 'picks.json'))).drafts['radio-look'].notes, { '': 'smaller text', B: 'more blue' });
  await w.pick({ choice: 'mix', notes: { '': 'smaller text!' } }); const { picks: [c], commands } = await w.sync('pc1'); assert.deepEqual(c, { id: 'radio-look', choice: 'mix', note: 'smaller text!\nOn B: more blue', at: new Date(w.clock.t).toISOString() }); assert.ok(!commands.some((x) => x.type === 'pick')); assert.equal((await w.view())[0].notes[''], 'smaller text!');
});
test('picks: to every PC with each sync; built, changed again, the last answer wins, never lost', async (t) => {
  const w = await picking(t), now = async () => (await w.view())[0]; await w.pick({ choice: 'A' }); let v = await now(); assert.deepEqual([v.state, v.sending, v.answer.choice], ['picked', 'saved', 'A']); w.clock.t += 1000;
  await w.sync('pc1'); assert.equal((await now()).sending, 'saved', 'the other PC has not heard it'); assert.deepEqual((await w.sync('pc2')).picks.map((x) => x.choice), ['A']); assert.equal((await now()).sending, 'sent');
  await w.pick({ choice: 'none' }); assert.equal((await now()).sending, 'saved'); assert.deepEqual((await w.sync('pc1')).picks.map((x) => x.choice), ['none']); assert.deepEqual((await w.sync('pc1')).picks.length, 1, 'with every sync');
  await w.board([P('radio-look', { built: { at: new Date(w.clock.t + 5000).toISOString(), commit: 'abc1234' }, answer: { choice: 'B', note: 'from the repo' } })]); v = await now(); assert.deepEqual([v.state, v.answer.choice], ['built', 'none'], 'the repo holds no answers');
  w.clock.t += 9000; await w.pick({ choice: 'A' }); v = await now(); assert.deepEqual([v.state, v.again], ['picked', true]);
  await w.board([]); w.clock.t += 9 * 60 * MIN; w.hub.tick(); assert.equal((await w.sync('pc1')).picks[0].choice, 'A', 'kept when the question is gone and the PCs were off'); await w.board([P('radio-look', { built: { at: 'soon' } })]); assert.equal((await now()).state, 'picked');
});
test('messages: held while an account cannot listen, taken back, gone once its chat has them', async (t) => {
  const w = await ready(t), q = async () => (await w.get('state')).json.state.accounts.find((a) => a.id === 'a1').queue.map((x) => [x.state, x.text, x.by]), tell = (text, account = 'a1') => w.do('tell', { account, text });
  for (const [h, c] of [[PUBLIC, w.sid], [TAIL, '']]) for (const p of ['tell', 'untell']) assert.ok([401, 403].includes((await w.do(p, { account: 'a1', text: 'x', id: 'x' }, h, c)).status)); for (const b of [['', 'a1'], ['x', 'zz'], ['x', '__proto__']]) assert.equal((await tell(...b)).status, 409);
  w.st.a1 = acc('a1', 'limit'); await w.sync('pc1'); assert.equal((await tell('SECRET-WORDS')).json.held, true); assert.deepEqual(await q(), [['held', 'SECRET-WORDS', 'you']]); assert.ok(!JSON.stringify((await w.get('state', PUBLIC)).json.state).includes('SECRET-WORDS'));
  assert.ok(!(await w.sync('pc1')).commands.some((c) => c.type === 'prompt')); w.st.a1 = acc('a1', 'working'); await w.sync('pc1'); let c = (await w.sync('pc1')).commands.find((x) => x.type === 'prompt'); assert.equal(c.text, 'SECRET-WORDS'); assert.equal((await q())[0][0], 'sending');
  await w.sync('pc1', { results: [{ id: c.id, ok: true }] }); assert.equal((await q())[0][0], 'queued'); const id = w.hub.squad.d.queue[0].id; assert.equal((await w.do('untell', { id })).status, 409);
  await w.do('chat', { account: 'a1' }); await w.agent('pc1', 'chat?account=a1', { total: 1, items: [{ n: 0, who: 'you', at: new Date(w.clock.t).toISOString(), text: ' SECRET-WORDS ' }] }); assert.deepEqual(await q(), []);
  await tell('oops'); assert.equal((await w.do('untell', { id: w.hub.squad.d.queue[0].id })).json.text, 'oops'); assert.deepEqual(await q(), []); assert.ok(!(await w.sync('pc1')).commands.some((x) => x.type === 'prompt'));
  await tell('later'); c = (await w.sync('pc1')).commands.find((x) => x.type === 'prompt'); await w.sync('pc1', { results: [{ id: c.id, ok: false, out: 'no room' }] }); assert.deepEqual((await q())[0][0], 'failed'); await w.do('untell', { id: w.hub.squad.d.queue[0].id });
  for (let i = 0; i < 20; i++) await tell(`m${i}`); assert.equal((await tell('one more')).status, 409);
});
test('Jarvis talks to an account and says what it is doing, without a model', async (t) => {
  const w = await ready(t), ask = async (text) => { await w.do('ask', { text }); return w.talk().at(-1); };
  await w.agent('pc1', 'board', list(['3a1'])); w.st.a1 = acc('a1', 'working', '3a1', { lastText: 'Now the search page.', feed: [{ kind: 'run', text: 'Runs the tests', at: new Date(w.clock.t).toISOString() }], helpers: [{ id: 'h1', name: 'Check the lyrics' }] }); await w.sync('pc1');
  const r = await ask('ask account 1 what it is doing'); assert.match(r.text, /Account 1 is working on "Thing 3a1"\. One helper is busy: Check the lyrics\..*Runs the tests\. It last said: "Now the search page"\./); assert.equal(r.about, 'a1'); assert.equal(w.hub.squad.d.commands.length, 0);
  await ask('tell account 1 fix the radio page'); assert.deepEqual(w.hub.squad.d.queue.map((q) => [q.text, q.by]), [['Fix the radio page', 'jarvis']]); w.st.a1.state = 'limit'; await w.sync('pc1'); assert.match((await ask('tell account 1 to rest')).text, /at its limit, so I kept your message/);
  const L = [{ id: 'a1', label: 'Account 1' }, { id: 'b2', label: 'Account 2' }]; for (const [s, k, to] of [['what is account 2 doing?', 'doing', 'b2'], ['how is account 1 getting on', 'doing', 'a1'], ['tell account 2 stop', 'stop', 'b2'], ['ask account two how long will it take?', 'tell', 'b2'], ['ask everyone what they are doing', 'sitrep'], ['what is the radio page doing', undefined]]) { const o = order(s, L); assert.deepEqual([o?.kind, o?.to], [k, to], s); }
});

const say = (n, who = 'claude', more = {}) => ({ n, at: new Date(T0 + n * 1000).toISOString(), who, text: `text ${n}`, ...more });
test('chats: only on Tailscale, only from the PC that has the account, only while somebody reads', async (t) => {
  const w = await ready(t), look = (b = {}, h, c) => w.do('chat', { account: 'a1', ...b }, h, c), send = (items, total = items.at(-1).n + 1, host = 'pc1', id = 'a1') => w.agent(host, `chat?account=${id}`, { total, items });
  for (const [h, c] of [[TAIL, ''], [PUBLIC, w.sid], [{}, w.sid], [{ ...TAIL, ...PUBLIC }, w.sid], [{ ...TAIL, Origin: 'https://evil.example' }, w.sid], [{ ...TAIL, 'X-Hub': '' }, w.sid]]) assert.ok([401, 403].includes((await look({}, h, c)).status));
  assert.equal(w.hub.chats.open.size, 0); assert.equal((await send([say(0)])).status, 409); assert.ok(!('chats' in await w.sync('pc1')));
  for (const account of ['zz', '__proto__', null, 5]) assert.equal((await look({ account })).status, 409); await look();
  assert.deepEqual((await w.sync('pc1')).chats, [{ account: 'a1' }]); assert.ok(!('chats' in await w.sync('pc2'))); assert.equal((await send([say(0)], 1, 'pc2')).status, 403); assert.equal((await send([say(0)], 1, 'pc1', 'b2')).status, 403); assert.equal((await w.agent('pc1', 'chat?account=a1', { items: 5 })).status, 400);
  await send([say(5, 'claude', { text: 'SECRET-CHAT-WORDS', more: 'x'.repeat(5000), sub: '../x' }), say(6, 'tool', { sub: 'h1' }), say(7, 'nobody'), null, { n: -1, who: 'you' }]); const r = (await look()).json;
  assert.deepEqual(r.items.map((x) => [x.n, x.sub]), [[5, undefined], [6, 'h1']]); assert.equal(r.items[0].more.length, 1500);
  for (const h of [PUBLIC, TAIL]) assert.ok(!JSON.stringify((await w.get('state', h)).json).includes('SECRET-CHAT')); assert.equal((await w.get('state', PUBLIC)).json.chats, undefined);
  w.hub.tick(); assert.deepEqual(onDisk(w.dir, 'SECRET-CHAT'), []); assert.ok(!w.logs.join().includes('SECRET-CHAT'));
});
test('chats: pages, new messages, a new chat, the cap and the drop', async (t) => {
  const w = await ready(t), look = async (b = {}) => (await w.do('chat', { account: 'a1', ...b })).json, send = (from, to, total) => w.agent('pc1', 'chat?account=a1', { total, items: Array.from({ length: to - from }, (_, i) => say(from + i)) }), asks = async () => (await w.sync('pc1')).chats, ns = (r) => [r.items[0]?.n, r.items.at(-1)?.n];
  await look(); await send(200, 300, 300); assert.deepEqual(ns(await look()), [200, 299]); assert.deepEqual(await asks(), [{ account: 'a1', after: 299 }]); assert.equal((await look({ after: 299 })).items.length, 0);
  assert.equal((await look({ before: 200 })).items.length, 0); assert.deepEqual(await asks(), [{ account: 'a1', after: 299 }, { account: 'a1', before: 200 }]); await send(50, 60, 300); assert.deepEqual(await asks(), [{ account: 'a1', after: 299 }], 'a page that does not join is left out');
  await look({ before: 200 }); await send(100, 200, 300); assert.deepEqual(ns(await look({ before: 200 })), [100, 199]); assert.deepEqual(await asks(), [{ account: 'a1', after: 299 }]);
  await send(295, 305, 305); assert.deepEqual(ns(await look({ after: 299 })), [300, 304]); const g = (await look()).gen; await send(0, 3, 3); const r = await look(); assert.notEqual(r.gen, g); assert.deepEqual(ns(r), [0, 2]);
  for (let n = 3; n < 2303; n += 100) await send(n, n + 100, n + 100); const c = w.hub.chats.open.get('a1'); assert.equal(c.items.length, 2000); assert.equal((await look({ before: c.items[0].n })).full, true); assert.equal((await asks()).length, 1);
  await look({ on: false }); assert.ok(!(await asks())); w.clock.t += 9 * MIN; w.hub.tick(); assert.equal(w.hub.chats.open.size, 1); w.clock.t += 61_000; w.hub.tick(); assert.equal(w.hub.chats.open.size, 0); await w.sync('pc1'); await look(); await w.do('logout', {}); assert.ok(!(await asks()));
});
test('machines: checked, names only, last half hour in memory, never public', async (t) => {
  const w = await ready(t), M = (x = {}) => ({ name: 'Desk <b>', cpu: { pct: 45.4, cores: 4, model: 'Some CPU' }, mem: { usedMb: 15500, totalMb: 16000 }, gpu: null, disks: [{ name: 'C:', usedGb: 235, totalGb: 240 }, { name: 'D:', usedGb: 'x' }], top: [{ name: 'C:\\Users\\me\\app.exe --token abc', cpu: 12, memMb: 900, account: 'a1' }, { name: 'other', cpu: 3, memMb: 20, account: 'b2' }], accounts: [{ id: 'a1', cpu: 20, memMb: 2048, procs: 7 }, { id: 'b2', cpu: 1 }], ...x }), view = async (h) => (await w.get('state', h)).json.machines;
  await w.sync('pc1', { machine: M() }); let [v] = await view(); assert.equal(await view(PUBLIC), undefined); assert.equal(v.cpu.pct, 45); assert.deepEqual(v.top.map((p) => [p.name, p.account]), [['app.exe', 'a1'], ['other', null]]); assert.deepEqual(v.accounts.map((a) => a.id), ['a1']); assert.equal(v.disks.length, 1); assert.equal(v.warn.length, 2); assert.match(v.warn.join(), /Memory is nearly full: 0\.5 GB left.*C: is nearly full: 5 GB left/);
  await w.do('ask', { text: 'sit rep' }); assert.match(w.talk().at(-1).text, /Memory is nearly full/);
  for (const m of [null, 'x', [], {}, { cpu: { pct: -5 }, mem: { usedMb: NaN }, disks: 'x', top: [null, 5], accounts: {} }, M({ top: Array(90).fill({ name: 'p'.repeat(900) }) })]) await w.sync('pc1', { machine: m }); [v] = await view(); assert.ok(v.top.length === 8 && v.top[0].name.length === 40);
  for (let i = 0; i < 200; i++) { w.clock.t += 15_000; w.hub.machines.put('pc1', M({ at: i })); } assert.ok(w.hub.machines.view()[0].past.length <= 121); w.hub.tick(); assert.deepEqual(onDisk(w.dir, 'Some CPU'), []); w.clock.t += 31 * MIN; w.hub.tick(); assert.equal(w.hub.machines.all.size, 0);
});
test('the report: finished items with pictures, Seen starts the next one', async (t) => {
  const w = await ready(t), rep = async (q = '', h) => w.get(`report${q}`, h), pic = (host, q, img = JPG) => w.put(host, `change?${new URLSearchParams({ account: 'a1', item: '3a1', kind: 'web', name: 'radio-page', side: 'before', ...q })}`, img);
  await w.agent('pc1', 'board', list(['3a1', '3a2'])); w.clock.t += 40_000; await w.sync('pc1');
  assert.equal((await pic('pc2')).status, 403); assert.equal((await pic('pc1', { account: 'b2' })).status, 403); assert.equal((await pic('pc1', {}, Buffer.from('<svg>'))).status, 415); for (const q of [{ item: '../x' }, { kind: 'x' }, { name: 'A b' }, { side: 'x' }, { name: 'a'.repeat(41) }]) assert.equal((await pic('pc1', q)).status, 409);
  await pic('pc1'); await pic('pc1', { side: 'after' }); await pic('pc1', { side: 'after' }); assert.equal(files(path.join(w.dir, 'changes')).length, 2, 'a newer one replaces it');
  await w.agent('pc1', 'board', list(['3a2'], [{ id: '3a1', name: 'x', where: 'abc1234, live, beta b149.105', by: 'a1' }], 6)); w.st.a1 = acc('a1', 'working', '3a2', { usage: { fiveHour: 10, weekly: 20 } }); await w.sync('pc1'); w.hub.tick(); w.clock.t += 5000; w.hub.tick(); w.st.a1.usage.weekly = 26; await w.sync('pc1'); w.hub.tick();
  const r = (await rep()).json; assert.deepEqual([r.done.length, r.done[0].name, r.done[0].by, r.betas, r.live, r.now], [1, 'Thing 3a1', 'a1', ['b149.105'], 1, true]); const p = r.done[0].pics[0]; assert.ok(p.before && p.after); assert.equal(r.use.find((u) => u.id === 'a1').week, 6);
  assert.equal((await w.get(`change/${p.after}`)).headers.get('content-type'), 'image/jpeg'); for (const u of ['report', `change/${p.after}`]) { assert.equal((await w.get(u, PUBLIC)).status, 403); assert.equal((await w.get(u, TAIL, '')).status, 401); } for (const u of ['x', '..%2freport.json', '__proto__']) assert.equal((await w.get(`change/${u}`)).status, 404); assert.equal((await w.get('state', PUBLIC)).json.report, undefined);
  await w.do('ask', { text: 'sit rep' }); assert.match(w.talk().at(-1).text, /^Since you last looked, one thing was finished\. Account 1 finished "Thing 3a1"\. Beta b149\.105 came out\. Right now /);
  for (const [h, c] of [[PUBLIC, w.sid], [TAIL, '']]) assert.ok([401, 403].includes((await w.do('seen', { at: r.to }, h, c)).status)); for (const at of [undefined, 'x', 0, w.clock.t + 1e6]) assert.equal((await w.do('seen', { at })).status, 409);
  w.clock.t += 1000; assert.equal((await w.do('seen', { at: r.to })).status, 200); assert.equal((await rep()).json.done.length, 0); assert.equal((await rep('?back=1')).json.done.length, 1); assert.equal((await rep('?back=9')).status, 404);
  w.clock.t += 15 * 1440 * MIN; w.hub.tick(); assert.equal(files(path.join(w.dir, 'changes')).length, 0); assert.equal(w.hub.report.d.log.length, 0);
  for (let i = 0; i < 305; i++) w.hub.report.put({ account: 'a1', item: '3a1', kind: 'web', name: `n${i}`, side: 'after', type: 'image/jpeg', img: JPG }); assert.equal(w.hub.report.d.pics.length, 300); assert.equal(files(path.join(w.dir, 'changes')).length, 300);
});
test('every file the page asks for is there', async (t) => {
  const w = await ready(t), page = (await w.call('GET', '/hub/')).txt, seen = new Set(), todo = [...page.matchAll(/(?:src|href)="\/hub\/([\w./-]+\.(?:js|css|png|woff2))"/g)].map((m) => m[1]); if (fs.existsSync(new URL('../public/brain3d.js', import.meta.url))) todo.push('brain3d.js', 'brain3d.css', 'vendor/brain.bin');
  while (todo.length) { const f = todo.pop(); if (seen.has(f)) continue; seen.add(f); const r = await w.call('GET', `/hub/${f}`); assert.equal(r.status, 200, f); if (f.endsWith('.js')) for (const m of r.txt.matchAll(/^(?:import|export|\})[^;]*?from '\.\/([\w./-]+)'/gm)) todo.push(path.posix.join(path.posix.dirname(f), m[1])); }
  assert.ok(seen.size > 14);
});

test('what "is X done?" means, and which item it is', () => {
  const L = [{ id: 'a1', label: 'Account 1' }, { id: 'b2', label: 'Account 2' }], k = (s) => { const r = knows(s, (x) => account(x, L)); return r && [r.kind, r.account, r.event, r.what].filter((x) => x !== undefined).map((x) => x ?? 'it').join('|'); };
  for (const [s, want] of Object.entries({
    'Is the radio page done?': 'isdone|radio page', 'jarvis, is it done yet': 'isdone|it', 'has the lyrics nudge been fixed?': 'isdone|lyrics nudge', "how's the hub going": 'isdone|hub', 'who is doing the web buttons': 'isdone|web buttons', 'is that one live?': 'isdone|it', 'is 3u7 done': 'isdone|3u7',
    'tell me when it is': 'watch|it', "let me know when it's done": 'watch|it', 'tell me when the 3D brain is done': 'watch|3D brain', 'ping me when someone finishes the tinted buttons': 'watch|tinted buttons', 'tell me when account 2 is free': 'watch|b2|free', 'let me know when account one hits its limit': 'watch|a1|limit', 'tell me when the beta is out': 'watch|beta', 'tell me when the next web deploy is live': 'watch|live',
    'is the beta out?': 'isout|beta', 'yes please': 'yes', 'what are you watching?': 'watches', 'never mind': 'unwatch|it', 'stop watching the 3d brain': 'unwatch|3d brain',
  })) assert.equal(k(s), want, s);
  for (const s of ['tell me a joke', 'is it raining', 'what should we do next', 'tell account 1 to fix the radio page', 'stop all', 'sit rep', 'what is account 2 doing?']) assert.equal(k(s), null, s);
  const I = [['3u7', 'Web page buttons still tinted (removed on phone)'], ['3w8', 'Listening history in one place'], ['3x7', 'Accounts show their email on the Hub'], ['3b1', 'Phone lyrics nudge'], ['3b2', 'Web lyrics nudge']].map(([id, name]) => ({ id, name })), m = (s) => match(s, I).map((x) => x.id);
  assert.deepEqual(m('3u7'), ['3u7']); assert.deepEqual(m('the tinted buttons'), ['3u7']); assert.deepEqual(m('listening histories'), ['3w8']); assert.deepEqual(m('emails'), ['3x7']); assert.deepEqual(m('phone lyrics'), ['3b1']); assert.deepEqual(m('lyrics nudge').sort(), ['3b1', '3b2']); for (const s of ['the car', '', 'constructor', 'the thing']) assert.deepEqual(m(s), [], s);
  assert.equal(whereWords('abc1234, live, beta b149.105'), 'It is live on the web and in beta b149.105 on the phone.'); assert.equal(whereWords('abc1234'), 'It is in the code, not released yet.'); assert.equal(whereWords('abc1234, not live yet'), 'It says: not live yet.'); assert.equal(whereWords(null), '');
  const at = performance.now(); for (const s of [' '.repeat(5000), `is ${'a '.repeat(3000)}`, `tell me when ${'is '.repeat(2000)}`]) knows(s, () => null); assert.ok(performance.now() - at < 500);
});
test('Jarvis: is it done, tell me when it is, and he says so by himself', async (t) => {
  const w = await ready(t), ask = async (text) => { const r = await w.do('ask', { text }); assert.equal(r.status, 200, `${text}: ${r.txt}`); return w.talk().at(-1); }, B = (ids, recent) => w.agent('pc1', 'board', { open: ids.length, done: 5, recent, groups: [{ name: 'One', items: ids.map((i) => item(i, { '3a1': 'Radio page on tablets', '3a2': 'Lyrics nudge on the phone', '3a3': 'Lyrics nudge on the web' }[i])) }] });
  await B(['3a1', '3a2', '3a3']); w.clock.t += 40_000; w.st.a1 = acc('a1', 'working', '3a1', { feed: [{ kind: 'run', text: 'Runs the tests', at: new Date(w.clock.t).toISOString() }] }); await w.sync('pc1');
  let e = await ask('is the radio page done?'); assert.match(e.text, /^Not yet\. Account 1 is working on "Radio page on tablets" now\. Its last step: Runs the tests\. Shall I tell you when it is done\?$/); assert.deepEqual(e.offer, { item: '3a1' });
  assert.match((await ask('yes')).text, /I will tell you when "Radio page on tablets" is done/); assert.match((await ask('tell me when it is')).text, /on it already/); assert.equal(w.hub.jarvis.d.watches.length, 1);
  e = await ask('is the lyrics nudge done?'); assert.deepEqual(e.which.map((x) => x.id).sort(), ['3a2', '3a3']); assert.equal((await w.do('tap', { id: e.id, item: '3a1' })).status, 409); assert.equal((await w.do('tap', { id: e.id, item: '3a2' })).status, 200); assert.match(w.talk().at(-1).text, /Nobody has started "Lyrics nudge on the phone" yet/); assert.equal((await w.do('tap', { id: w.talk().at(-1).id })).status, 200); assert.equal((await w.do('tap', { id: e.id, item: '3a2' })).status, 409);
  await ask('tell me when account 2 hits its limit'); assert.match((await ask('what are you watching?')).text, /"Radio page on tablets" is done, "Lyrics nudge on the phone" is done and Account 2 hits its limit/); assert.match((await ask('tell me when account 2 is free')).text, /^Account 2 is free now\./);
  await ask('ask account 1 what it is doing'); await ask('tell it to test on a narrow phone'); assert.deepEqual(w.hub.squad.d.queue.map((q) => [q.account, q.text]), [['a1', 'Test on a narrow phone']], '"it" is the account we talked about');
  assert.equal(w.hub.jarvis.d.asked.length, 0, 'no model was asked');
  const n = w.talk().length; await B(['3a2', '3a3'], [{ id: '3a1', name: 'x', where: 'abc1234, live, beta b149.105', by: 'a1' }]); w.hub.tick(); w.hub.tick(); assert.equal(w.talk().length, n + 1, 'said once'); e = w.talk().at(-1); assert.equal(e.text, 'Account 1 finished "Radio page on tablets". It is live on the web and in beta b149.105 on the phone.'); assert.equal(e.news, 'new'); assert.equal(e.item, '3a1');
  assert.match((await ask('is it done?')).text, /^Yes, "Radio page on tablets" is finished\. Account 1 did it/); await w.do('heard', { id: e.id }); assert.equal(e.news, 'heard');
  w.st.b1 = acc('b2', 'limit'); await w.sync('pc2'); w.hub.tick(); assert.match(w.talk().at(-1).text, /^Account 2 is at its limit/);
  assert.match((await ask('stop watching the lyrics nudge')).text, /will not tell you/); assert.equal(w.hub.jarvis.d.watches.length, 0);
  for (const p of ['tap', 'unwatch', 'heard']) for (const [h, c] of [[TAIL, ''], [PUBLIC, w.sid], [{}, w.sid], [{ ...TAIL, 'X-Hub': '' }, w.sid]]) assert.ok([401, 403].includes((await w.do(p, { id: e.id }, h, c)).status), p);
});
test('Jarvis: watches are capped, survive a restart, and never reach the public side', async (t) => {
  const dir = tmp(), clock = { t: T0 }, ids = Array.from({ length: 22 }, (_, i) => `4${String.fromCharCode(97 + i)}1`), A = { accounts: [acc('a1')], can: ALL, results: [] }, B = (l, recent) => ({ open: l.length, done: 5, recent, groups: [{ name: 'One', items: l.map((i) => item(i, `Job ${i}`)) }] });
  const one = await web(t, { dir, clock }), sid = await one.signIn(); await one.agent('pc1', 'sync', A); await one.agent('pc1', 'board', B(ids)); clock.t += 40_000; await one.agent('pc1', 'sync', A);
  for (const i of ids) await one.post('ask', { text: `tell me when ${i} is done` }, TAIL, sid); assert.equal(one.hub.jarvis.d.watches.length, 20); assert.match(one.hub.jarvis.d.talk.at(-1).text, /20 things already/); assert.equal((await one.post('unwatch', { id: one.hub.jarvis.d.watches[1].id }, TAIL, sid)).status, 200);
  assert.ok(!(await one.call('GET', '/hub/api/state', { headers: { ...PUBLIC, Cookie: sid } })).txt.includes('watches')); await one.hub.close();
  const two = await web(t, { dir, clock }); assert.equal(two.hub.jarvis.d.watches.length, 19); await two.agent('pc1', 'sync', A); await two.agent('pc1', 'board', B(ids.slice(1), [{ id: ids[0], name: 'x', where: 'abc1234', by: 'a1' }])); two.hub.tick();
  assert.equal(two.hub.jarvis.d.talk.at(-1).text, `Account 1 finished "Job ${ids[0]}". It is in the code, not released yet.`); assert.equal(two.hub.jarvis.d.watches.length, 18);
});
test('the first line of a note says what it is', () => {
  for (const [md, want] of [['# Title\n\nWhat it **is** about.\nMore', 'What it is about.'], ['---\na: 1\n---\n# T\n- [ ] do [this](x.md)', 'do this'], ['```\ncode\n```\n> said', 'said'], ['# Only a title', ''], ['| a | b |\n|---|---|\nafter [[x|the list]]', 'after the list'], ['', '']]) assert.equal(firstLine(md), want, md);
  const l = firstLine('word '.repeat(100)); assert.ok(l.length <= 160 && l.endsWith('word'));
});

test('screens: every PC, or only the one that is looked at', async (t) => {
  const w = await ready(t), both = { can: ['claude', 'screens'] }, show = (host, img = JPG) => w.put(host, 'screen?kind=pc', img), view = async () => (await w.get('state')).json.screens.pcs;
  await w.sync('pc2'); assert.deepEqual((await view()).map((p) => [p.host, p.on, p.share, p.phone, p.pc]), [['pc1', true, true, true, null], ['pc2', true, false, false, null]], 'a PC that shares nothing is named, so the page can say so');
  await w.do('watch', { on: true }); assert.ok((await w.sync('pc1')).watch && (await w.sync('pc2', both)).watch); assert.equal((await show('pc1')).status, 200); assert.equal((await show('pc2', Buffer.concat([JPG, Buffer.from('TWO')]))).status, 200);
  assert.equal((await w.get('screen/pc2/pc')).status, 200); assert.ok((await view()).every((p) => p.pc));
  await w.do('watch', { on: true, host: 'pc2' }); assert.ok(!('watch' in await w.sync('pc1')), 'the other PC stops sending'); assert.ok((await w.sync('pc2', both)).watch); assert.equal((await show('pc1')).status, 409); assert.equal((await w.get('screen/pc1/pc')).status, 404); assert.equal((await w.get('screen/nobody/pc')).status, 404); assert.equal((await w.get('screen/pc2/pc', PUBLIC)).status, 403);
  w.clock.t += 61_000; assert.equal((await view()).find((p) => p.host === 'pc2').on, false);
});
test('a phone picture the whole way: two PCs, one with an emulator', async (t) => {
  const w = await ready(t), mine = Buffer.concat([JPG, Buffer.from('PHONE-OF-B2')]), at = w.clock.t, get = () => fetch(`${w.base}/agent/shot?account=b2&kind=phone&since=${at}`, { headers: { Authorization: `Bearer ${TOKENS.pc2}` } });
  await w.sync('pc2', { requests: [{ type: 'shot', account: 'b2', kind: 'phone', page: 'library' }] }); assert.equal((await get()).status, 404, 'not made yet');
  const [c] = (await w.sync('pc1')).commands; assert.deepEqual([c.kind, c.page, c.forAccount], ['phone', 'library', 'b2']); assert.equal((await w.sync('pc2')).commands.length, 0, 'the PC without an emulator is not asked');
  w.clock.t += 3 * MIN; await w.sync('pc1'); assert.equal((await w.put('pc1', 'shot?account=b2&kind=phone', mine)).status, 200); await w.sync('pc1', { results: [{ id: c.id, ok: true, out: 'sent' }] });
  const r = await get(); assert.equal(r.status, 200); assert.ok(Buffer.from(await r.arrayBuffer()).equals(mine), 'the asker gets that very picture'); await w.sync('pc2');
  const a = (await w.get('state')).json.state.accounts.find((x) => x.id === 'b2'); assert.ok(a.shots.phone && !a.waiting.includes('shot')); assert.equal((await w.get('shot/b2/phone')).status, 200, 'and the page shows it');
  await w.sync('pc2', { requests: [{ type: 'shot', account: 'b2', kind: 'phone', page: 'home' }] }); const d = (await w.sync('pc1')).commands.at(-1); await w.sync('pc1', { results: [{ id: d.id, ok: false, out: 'no app built here yet' }] });
  assert.ok(!(await w.get('state')).json.state.accounts.find((x) => x.id === 'b2').waiting.includes('shot'), 'one that failed does not hang'); assert.ok(w.hub.squad.d.room.some((x) => /A screenshot did not go through/.test(x.text)));
});
test('mockups stand together by subject; programs have plain names; the first sentence comes first', () => {
  const f = (path, title) => ({ id: path, path, title }), g = bySubject([f('docs/m/playlist-page/b.html', 'Playlist B: Centred cover'), f('docs/m/playlist-page/a.html', 'Playlist A: Cover first'), f('docs/m/dj-button/a.html', 'DJ button A: Edge tab'), f('docs/m/dj-button/b.html', 'DJ button B: A dot'), f('docs/m/x/index.html', 'FLACie: hold the bar (1z1)'), f('docs/m/alone/a.html', 'Alone A: Just one')]);
  assert.deepEqual(g.map((s) => [s.subject, s.files.map((x) => x.name)]), [['Playlist page', ['A: Cover first', 'B: Centred cover']], ['DJ button', ['A: Edge tab', 'B: A dot']], ['Other pages', ['Hold the bar', 'Alone A: Just one']]]);
  assert.deepEqual(['claude.exe', 'MsMpEng', 'qemu-system-x86_64', 'java', 'headless_shell', 'SomeTool.exe'].map(program), ['Claude', 'Windows Defender', 'Emulator', 'Phone build', 'Tests', 'SomeTool']);
  assert.deepEqual(programs([{ name: 'claude', cpu: 2, memMb: 10, account: 'a' }, { name: 'claude.exe', cpu: null, memMb: 5, account: 'a' }, { name: 'claude', cpu: 1, memMb: 1, account: 'b' }]).map((p) => [p.name, p.cpu, p.memMb, p.account]), [['Claude', 2, 15, 'a'], ['Claude', 1, 1, 'b']]);
  assert.deepEqual(halves('All three are working. Two items are done. One waits.'), ['All three are working.', 'Two items are done. One waits.']); assert.deepEqual(halves('Yes. It is done.'), ['Yes. It is done.']); assert.deepEqual(halves('No dot at all'), ['No dot at all']);
});
test('a voice that is missing is logged once, with the real reason', async (t) => {
  const w = await ready(t, { kokoroUrl: 'http://127.0.0.1:1' }), said = []; w.hub.jarvis.log = (m) => said.push(m); await w.do('ask', { text: 'sit rep' }); const id = w.talk().at(-1).id;
  for (let i = 0; i < 3; i++) assert.equal((await w.do('say', { id, part: 0 })).status, 409);
  assert.equal(said.length, 1); assert.match(said[0], /voice does not work: .*(ECONNREFUSED|bad port)/); assert.ok(!said[0].includes('TypeError'));
});
