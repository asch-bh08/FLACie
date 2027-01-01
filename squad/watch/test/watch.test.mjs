import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { judge, look, round, span } from '../watch.mjs';

const MIN = 60_000;
const CHECKS = [
  { name: 'Internet', self: true, tcp: 'x:1' },
  { name: 'The home server', tcp: 'x:1' },
  { name: 'The music server', url: 'x', needs: 'The home server' },
  { name: 'The web app', url: 'x', needs: 'The home server', afterMin: 3 },
  { name: 'The disk', url: 'x', disk: true, needs: 'The home server' },
];
const fine = () => Object.fromEntries(CHECKS.map(c => [c.name, { ok: true, why: '' }]));
const down = (...names) => ({ ...fine(), ...Object.fromEntries(names.map(n => [n, { ok: false, why: 'no answer' }])) });
/** rounds every 30 seconds; returns what was said and at which minute */
const play = (rounds, state = {}, from = 0) => { const said = []; rounds.forEach((seen, i) => { const now = from + i * MIN / 2, j = judge(CHECKS, seen, state, now); state = j.state; said.push(...j.say.map(m => ({ ...m, min: now / MIN }))); }); return { said, state }; };
const times = (n, f) => Array.from({ length: n }, f);

test('down for two minutes: one message, one more when it is back', () => {
  const { said } = play([fine(), ...times(20, () => down('The music server')), ...times(3, fine)]);
  assert.deepEqual(said.map(s => s.title), ['The music server is down', 'The music server is back']);
  assert.equal(said[0].min, 2.5); assert.equal(said[0].priority, 5); assert.match(said[1].message, /10 minutes/);
});
test('a short restart of the web app says nothing', () => assert.deepEqual(play([fine(), ...times(5, () => down('The web app')), fine()]).said, []));
test('the whole server down is one message, not four', () => {
  const { said } = play([...times(12, () => down('The home server', 'The music server', 'The web app')), ...times(3, fine)]);
  assert.deepEqual(said.map(s => s.title), ['The home server is down', 'The home server is back']); assert.match(said[0].message, /With it: The music server, The web app, The disk/);
});
test('still down after the server came back: told then', () => {
  const { said } = play([...times(6, () => down('The home server', 'The music server')), ...times(4, () => down('The music server'))]);
  assert.deepEqual(said.map(s => s.title), ['The home server is down', 'The home server is back', 'The music server is down']);
});
test('this machine without internet blames nobody, and starts counting again', () => {
  const { said } = play([...times(20, () => down('Internet', 'The home server', 'The music server')), ...times(3, () => down('The home server')), fine()]);
  assert.deepEqual(said, []);
});
test('a long outage is said again every six hours', () => assert.deepEqual(play(times(2 * 60 * 13, () => down('The music server'))).said.map(s => s.title), ['The music server is down', 'The music server is still down', 'The music server is still down']));
test('one missed look says nothing, and one lucky answer does not end an outage', () => {
  assert.deepEqual(play(times(40, (_, i) => i % 4 ? fine() : down('The home server'))).said, []);
  const { said } = play([...times(60, (_, i) => i % 5 ? down('The home server') : fine()), ...times(4, fine)]); assert.deepEqual(said.map(s => s.title), ['The home server is down', 'The home server is back']);
});
test('spans read well', () => assert.deepEqual([10_000, MIN, 5 * MIN, 125 * MIN].map(span), ['less than a minute', '1 minute', '5 minutes', '2 h 5 min']));

/** a pretend server and two pretend senders on this machine */
async function pretend(run) {
  const s = { web: 200, disk: { state: 'ok', ms: 3 }, first: true, got: [] };
  const srv = http.createServer((q, r) => {
    if (q.method === 'POST') { let b = ''; q.on('data', d => b += d).on('end', () => { const name = q.url.slice(1), ok = name === 'second' || s.first; if (ok) s.got.push({ name, auth: q.headers.authorization, ...JSON.parse(b) }); r.writeHead(ok ? 200 : 503).end(); }); return; }
    if (s.web === 'hang') return;
    if (q.url === '/disk') { r.writeHead(s.disk.state === 'ok' ? 200 : 503).end(JSON.stringify(s.disk)); return; }
    r.writeHead(s.web).end('ok');
  });
  await new Promise(r => srv.listen(0, '127.0.0.1', r)); const at = `http://127.0.0.1:${srv.address().port}`;
  const cfg = { checks: [{ name: 'The web app', url: `${at}/web`, timeoutMs: 5000 }, { name: 'The disk', url: `${at}/disk`, disk: true, timeoutMs: 5000 }], send: [{ name: 'first', url: `${at}/first`, topic: 't', token: 'made-up' }, { name: 'second', url: `${at}/second`, topic: 't2' }] };
  let state = {}, now = 0; const go = async n => { for (let i = 0; i < n; i++, now += MIN / 2) ({ state } = await round(cfg, JSON.parse(JSON.stringify(state)), { now })); };
  try { await run(s, go, cfg); } finally { srv.closeAllConnections(); srv.close(); }
}
test('a pretend outage: the web app hangs, the first sender is gone with it, the second one tells', () => pretend(async (s, go, cfg) => {
  const limit = ms => { for (const c of cfg.checks) c.timeoutMs = ms; };
  await go(2); s.web = 'hang'; s.first = false; limit(100); await go(6); limit(5000);
  assert.deepEqual(s.got.map(g => [g.name, g.topic, g.title, g.auth]), [['second', 't2', 'The web app is down', undefined]]);
  s.web = 200; s.first = true; await go(3);
  assert.deepEqual(s.got.slice(1).map(g => [g.name, g.title, g.auth]), [['first', 'The web app is back', 'Bearer made-up']]);
}));
test('a frozen, read-only, full or slow disk is told while every page still answers', async () => {
  for (const [state, word] of [['stuck', /frozen/], ['read-only', /read-only/], ['full', /full/], ['slow', /took 4 s/], ['failing', /errors/]])
    await pretend(async (s, go) => { s.disk = { state, ms: 4000 }; await go(6); assert.deepEqual(s.got.map(g => g.title), ['The disk is in trouble']); assert.match(s.got[0].message, word); });
});
test('stations that drop and playlists that vanish are told while every page still answers', async () => {
  for (const [state, word] of [['radio', /silent again/], ['playlists', /nobody deleted/]])
    await pretend(async (s, go, cfg) => { cfg.checks[1] = { ...cfg.checks[1], name: 'Radio and playlists', disk: undefined, heard: true }; s.disk = { state }; await go(6); assert.deepEqual(s.got.map(g => g.title), ['Radio and playlists is in trouble']); assert.match(s.got[0].message, word); });
});
test('nobody takes the message: it is kept and sent later, and says so', () => pretend(async (s, go, cfg) => {
  const second = cfg.send.pop(); s.first = false; s.web = 500; await go(12); assert.equal(s.got.length, 0);
  cfg.send.push(second); await go(1); assert.equal(s.got.length, 1); assert.match(s.got[0].message, /Sent late/);
}));
test('an older web app without the disk answer raises no false alarm', async () => {
  const r = await look({ name: 'd', url: 'x', disk: true }, async () => new Response('<html>', { status: 404 })); assert.equal(r.skip, true);
});
