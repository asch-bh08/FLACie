import test from 'node:test';
import assert from 'node:assert/strict';
import { ORIGIN, PUBLIC, TAIL, TOKENS, web } from './helpers.mjs';

const acc = (id, state = 'idle', item = null) => ({ id, label: id, state, item, usage: {} });
const board = { groups: [{ name: 'One', items: [{ id: '3a1', name: 'First', when: 'today', started: false }, { id: '3a2', name: '<img src=x>', when: '', started: true }] }], open: 2, done: 5 };
const JPG = Buffer.concat([Buffer.from([255, 216, 255, 224]), Buffer.alloc(100)]);
const shot = (w, host, id, raw = JPG) => w.call('PUT', `/agent/shot?account=${id}&kind=web`, { raw, headers: { Authorization: `Bearer ${TOKENS[host]}`, 'Content-Type': 'image/jpeg' } });
const CONTROLS = { tool: { tool: 'tests' }, 'work-on': { pcs: ['pc1'], count: 1 }, review: { id: '3a1', what: 'good' }, start: { all: true }, stop: { all: true }, handover: { account: 'a1' }, prompt: { all: true, text: 'hi' }, mode: { mode: 'one-at-a-time' }, board: { op: 'add', text: 'x' }, shot: { account: 'a1', kind: 'web', page: '/' } };

async function ready(t) {
  const w = await web(t), sid = await w.signIn();
  await w.agent('pc1', 'sync', { host: 'pc1', accounts: [acc('a1', 'working', '3a1')], results: [], events: [], can: ['claude', 'board', 'phone'] });
  await w.agent('pc1', 'board', board); await shot(w, 'pc1', 'a1');
  await w.call('PUT', '/hub/agent/change?account=a1&item=3a1&kind=web&name=home&side=after', { raw: JPG, headers: { Authorization: `Bearer ${TOKENS.pc1}`, 'Content-Type': 'image/jpeg' } });
  return { ...w, sid };
}

for (const [name, body] of Object.entries(CONTROLS)) {
  test(`${name}: needs Tailscale, a full sign-in and our own page`, async (t) => {
    const w = await ready(t), n = () => JSON.stringify([w.hub.squad.d.commands.length, w.hub.squad.d.mode, w.hub.squad.d.edits.length, w.hub.squad.d.on, w.hub.squad.d.seq]), was = n();
    const tries = {
      'not signed in': [TAIL, ''], 'public, signed in': [PUBLIC, w.sid], 'no proxy headers': [{}, w.sid],
      'made-up login on the public side': [{ ...PUBLIC, ...TAIL }, w.sid], 'login with an empty funnel mark': [{ ...TAIL, 'Tailscale-Funnel-Request': '' }, w.sid],
      'empty login': [{ 'Tailscale-User-Login': '' }, w.sid], 'made-up session': [TAIL, '__Secure-hub=abc'],
      'other origin': [{ ...TAIL, Origin: 'https://evil.example' }, w.sid], 'null origin': [{ ...TAIL, Origin: 'null' }, w.sid],
      'no own header': [{ ...TAIL, 'X-Hub': '' }, w.sid], 'cross-site': [{ ...TAIL, 'Sec-Fetch-Site': 'cross-site' }, w.sid], 'form post': [{ ...TAIL, 'Content-Type': 'text/plain' }, w.sid],
    };
    for (const [why, [h, c]] of Object.entries(tries)) assert.ok([401, 403, 415].includes((await w.post(name, body, h, c)).status), why);
    const { Origin, ...rest } = { Origin: 0, 'Content-Type': 'application/json', 'X-Hub': '1', ...TAIL, Cookie: w.sid };
    assert.equal((await w.call('POST', `/hub/api/${name}`, { body, headers: rest })).status, 403, 'no origin');
    assert.equal(n(), was, 'nothing changed');
    assert.equal((await w.post(name, body, TAIL, w.sid)).status, 200); assert.notEqual(n(), was);
  });
}
test('a step 1 ticket alone opens nothing', async (t) => {
  const w = await ready(t), r = await w.post('login', { user: 'owner', password: 'right' }, TAIL), c = w.pick(r, '__Secure-hub-step');
  assert.equal((await w.post('start', { all: true }, TAIL, c)).status, 401); assert.equal((await w.post('start', { all: true }, TAIL, c.replace('-step', ''))).status, 401);
});
test('screenshots: Tailscale only; the public side reads the rest', async (t) => {
  const w = await ready(t), g = (p, h, c = w.sid) => w.call('GET', p, { headers: { ...h, Cookie: c } });
  const ok = await g('/hub/api/shot/a1/web', TAIL); assert.equal(ok.status, 200); assert.equal(ok.headers.get('content-type'), 'image/jpeg'); assert.equal(ok.headers.get('x-content-type-options'), 'nosniff');
  assert.equal((await g('/hub/api/shot/a1/web', PUBLIC)).status, 403); assert.equal((await g('/hub/api/shot/a1/web', { ...PUBLIC, ...TAIL })).status, 403); assert.equal((await g('/hub/api/shot/a1/web', TAIL, '')).status, 401);
  assert.equal((await g('/hub/api/shot/..%2fauth.json/web', TAIL)).status, 404);
  const s = await g('/hub/api/state', PUBLIC); assert.equal(s.status, 200); assert.equal(s.json.board.groups[0].items.length, 2); assert.ok(!s.txt.includes('pc1'), 'no PC names');
  assert.equal((await g('/hub/api/me', PUBLIC)).json.control, false); assert.equal((await g('/hub/api/state', PUBLIC, '')).status, 401); assert.equal((await g('/hub/api/live', PUBLIC, '')).status, 401);
});
test('PCs: token, own accounts only, sizes and pictures', async (t) => {
  const w = await ready(t), b = { accounts: [acc('a1', 'stopped')], results: [], events: [{ account: 'a1', at: new Date().toISOString(), text: 'fake' }] };
  assert.equal((await w.call('POST', '/agent/sync', { body: b, headers: { 'Content-Type': 'application/json' } })).status, 401);
  assert.equal((await w.call('POST', '/agent/sync', { body: b, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer wrong-wrong-wrong-wrong' } })).status, 401);
  assert.equal((await w.agent('pc2', 'sync', { ...b, host: 'pc1' })).status, 403);
  assert.deepEqual((await w.agent('pc2', 'sync', { ...b, host: 'pc2', can: ['claude'] })).json.elsewhere, ['a1']); // a second PC may hold the same account, but it only waits there
  assert.equal(w.hub.squad.d.accounts.a1.state, 'working'); assert.ok(!w.hub.squad.d.room.some((r) => r.text === 'fake'));
  assert.equal((await w.agent('pc2', 'board', board)).status, 409); assert.equal((await shot(w, 'pc2', 'a1')).status, 403);
  assert.equal((await shot(w, 'pc1', 'a1', Buffer.from('<svg onload=x>'))).status, 415); assert.equal((await shot(w, 'pc1', 'a1', Buffer.concat([JPG, Buffer.alloc(1024 * 1024)]))).status, 413);
  for (const id of ['__proto__', 'constructor/..', '', 'x'.repeat(30)]) assert.equal((await w.agent('pc1', 'sync', { accounts: [acc(id)] })).json.rejected.length, 1);
  assert.equal((await w.post('prompt', { all: true, text: 'x'.repeat(20000) }, TAIL, w.sid)).status, 413);
});
test('the reply has the commands and the mode', async (t) => {
  const w = await ready(t); await w.post('prompt', { accounts: ['a1'], text: 'hello' }, TAIL, w.sid);
  const r = (await w.agent('pc1', 'sync', { accounts: [acc('a1', 'working', '3a1')], can: ['claude'] })).json;
  assert.equal(r.mode, 'together'); assert.equal(r.commands[0].text, 'hello'); assert.ok(!('host' in r.commands[0]));
});
test('the demo of FLACie is a page of its own, and every file it asks for is there', async (t) => {
  const w = await web(t), page = (await w.call('GET', '/hub/demo/')).txt; assert.ok(!/<script(?![^>]*src=)|\son\w+=|style=/.test(page));
  const css = (await w.call('GET', '/hub/demo/demo.css')).txt, all = [...page.matchAll(/(?:src|href)="([^"#]+)"/g), ...css.matchAll(/url\(([^)]+)\)/g)].map((m) => m[1]); assert.ok(all.length > 8);
  for (const f of all) assert.equal((await w.call('GET', `/hub/demo/${f}`)).status, 200, f);
});
test('pages work with and without /hub, with a strict policy and no inline code', async (t) => {
  const w = await web(t);
  for (const p of ['/', '/hub', '/hub/', '/hub/app.js', '/app.js', '/hub/app.css', '/hub/logo.png', '/hub/fonts/serif.woff2', '/hub/md.js']) { const r = await w.call('GET', p); assert.equal(r.status, 200, p); assert.match(r.headers.get('content-security-policy'), /default-src 'none'; script-src 'self'/); assert.match(r.headers.get('content-security-policy'), /frame-ancestors 'none'/); }
  const html = (await w.call('GET', '/hub')).txt; assert.ok(!/<script(?![^>]*src=)|\son\w+=|style=/.test(html)); assert.ok(!/innerHTML|insertAdjacentHTML/.test((await w.call('GET', '/app.js')).txt));
  for (const p of ['/hubx', '/hub/lib/auth.mjs', '/hub/../server.mjs', '/constructor']) assert.equal((await w.call('GET', p)).status, 404, p);
});
test('live updates arrive, and stop at sign-out', async (t) => {
  const w = await ready(t), r = await fetch(`${w.base}/hub/api/live`, { headers: { ...TAIL, Cookie: w.sid } }), rd = r.body.getReader(), dec = new TextDecoder();
  let buf = ''; const until = async (s) => { while (!buf.includes(s)) { const { value, done } = await rd.read(); if (done) throw new Error(`ended before ${s}`); buf += dec.decode(value); } };
  await until('"accounts"'); await w.post('prompt', { all: true, text: 'live-hello' }, TAIL, w.sid); await until('live-hello'); await w.post('logout', {}, TAIL, w.sid); await until('event: bye');
  assert.equal(ORIGIN.startsWith('https'), true);
});
test('each open page is told which version of it the Hub has, once (4o3)', async (t) => {
  const w = await ready(t), one = (await w.call('GET', '/hub/api/state?since=0', { headers: { ...TAIL, Cookie: w.sid } })).json;
  assert.match(one.page, /^[0-9a-f]{12}$/);
});
