// Two watchers on two machines, a pretend home server, a pretend phone and a pretend clock: one alert per outage whoever dies (4i9).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import dgram from 'node:dgram';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { answer, look, mateOf, reach, round, tells } from '../watch.mjs';

const MIN = 60_000;
const DISK = { name: 'The music disk', life: 'ok', space: 'ok', freeGB: 300, health: { state: 'ok' } };

/** w: what is broken now. Each watcher looks every half minute, the spare 10 seconds after the first. */
function world(extra = {}) {
  const w = { down: new Set(), off: new Set(), cut: new Set(), link: { a: true, b: true }, mute: false, disk: DISK, got: [], beats: [], now: 0, state: { a: {}, b: {} }, at: {} };
  const checks = [
    { name: 'Internet', self: true, url: 'http://net/' }, { name: 'The home server', url: 'http://home/' }, { name: 'The music server', url: 'http://music/', needs: 'The home server' },
    { name: 'The look at the disks', url: 'http://disks/', disks: true, needs: 'The home server', afterMin: 5 },
  ];
  const send = [{ name: 'own', url: 'http://own/', topic: 't', on: 'The home server' }, { name: 'elsewhere', url: 'http://elsewhere/', topic: 't' }];
  const cfg = { a: { checks, send, pair: { name: 'The spare watcher', url: 'http://b/', token: 'x' }, ...extra }, b: { checks, send, pair: { name: 'The first watcher', url: 'http://a/', token: 'x', spare: true } } };
  const fetchFor = me => async (url, o) => {
    const to = new URL(url).hostname;
    if (to === 'a' || to === 'b') { if (w.off.has(to) || !w.link[me] || !w.at[to]) throw new Error('no'); return new Response(JSON.stringify(tells(w.state[to], w.at[to], w.now))); }
    if (w.cut.has(me)) throw new Error('no internet');
    if (to === 'beat') { w.beats.push(w.now / MIN); return new Response(''); }
    if (o.method === 'POST') { if ((to === 'own' && w.down.has('home')) || w.mute === me) throw new Error('no'); w.got.push({ by: me, via: to, min: w.now / MIN, ...JSON.parse(o.body) }); return new Response('{}'); }
    if (to !== 'net' && (w.down.has('home') || w.down.has(to))) throw new Error('no');
    return new Response(to === 'disks' ? JSON.stringify({ age: 1, disks: [w.disk] }) : 'ok');
  };
  const one = async me => { if (w.off.has(me)) return; ({ state: w.state[me] } = await round(cfg[me], JSON.parse(JSON.stringify(w.state[me])), { now: w.now, fetchIt: fetchFor(me) })); w.at[me] = w.now; };
  w.go = async minutes => { for (let i = 0; i < minutes * 2; i++) { await one('a'); w.now += 10_000; await one('b'); w.now += 20_000; } };
  w.said = () => w.got.map(g => `${g.by}: ${g.title}`);
  return w;
}

test('both well: only the first one tells, once, and once when it is over', async () => {
  const w = world(); await w.go(5); w.down.add('home'); await w.go(60); w.down.clear(); await w.go(10);
  assert.deepEqual(w.said(), ['a: The home server is down', 'a: The home server is back']); assert.equal(w.got[0].via, 'elsewhere'); assert.ok(w.got[0].min - 5 <= 3);
});
test('the first watcher dies: the spare says so within minutes, tells the next outage, and hands back without saying anything twice', async () => {
  const w = world(); await w.go(5); w.off.add('a'); await w.go(10);
  assert.deepEqual(w.said(), ['b: The first watcher is silent']); assert.ok(w.got[0].min - 5 <= 4); assert.match(w.got[0].message, /This one tells from now on/);
  w.down.add('home'); await w.go(10); w.off.clear(); await w.go(10); w.down.clear(); await w.go(10);
  assert.deepEqual(w.said().slice(1), ['b: The home server is down', 'b: The first watcher is watching again', 'a: The home server is back']); assert.match(w.got.at(-1).message, /(19|20|21) minutes/);
});
test('it dies in the middle of an outage: told once, and its end is still told', async () => {
  const w = world(); await w.go(5); w.down.add('home'); await w.go(5); w.off.add('a'); await w.go(10); w.down.clear(); await w.go(5);
  assert.deepEqual(w.said(), ['a: The home server is down', 'b: The first watcher is silent', 'b: The home server is back']);
});
test('it dies together with the home server: both are told within five minutes', async () => {
  const w = world(); await w.go(5); w.down.add('home'); w.off.add('a'); await w.go(10);
  assert.deepEqual(w.said().sort(), ['b: The first watcher is silent', 'b: The home server is down']); assert.ok(w.got.every(g => g.min - 5 <= 5));
});
test('the outage ended while the first one was away: it does not tell an old trouble again', async () => {
  const w = world(); await w.go(5); w.down.add('music'); await w.go(5); w.off.add('a'); await w.go(10); w.down.clear(); await w.go(5); w.off.clear(); await w.go(30);
  assert.deepEqual(w.said(), ['a: The music server is down', 'b: The first watcher is silent', 'b: The music server is back', 'b: The first watcher is watching again']);
});
test('the first one runs but has no internet, or nobody takes its messages: the spare tells, once', async () => {
  for (const broken of [w => w.cut.add('a'), w => { w.mute = 'a'; }]) {
    const w = world(); await w.go(5); broken(w); w.down.add('home'); await w.go(20);
    assert.deepEqual(w.said().sort(), ['b: The first watcher is silent', 'b: The home server is down']); assert.match(w.got.find(g => /watcher/.test(g.title)).message, /no internet or cannot send/);
    w.cut.clear(); w.mute = false; await w.go(10);
    const quiet = w.got.filter(g => g.priority === 1).length; assert.ok(quiet <= 1); assert.deepEqual(w.got.slice(2).filter(g => g.priority > 1).map(g => `${g.by}: ${g.title}`), ['b: The first watcher is watching again']);
    w.down.clear(); await w.go(5); assert.equal(w.said().at(-1), 'a: The home server is back');
  }
});
test('the spare cannot hear the first one, which is fine: still one message per outage', async () => {
  const w = world(); await w.go(5); w.link.b = false; await w.go(10); w.down.add('home'); await w.go(10); w.link.b = true; await w.go(5); w.down.clear(); await w.go(5);
  assert.deepEqual(w.said(), ['b: The first watcher is silent', 'b: The home server is down', 'b: The first watcher is watching again', 'a: The home server is back']);
});
test('the spare dies: the first one says so, and goes on', async () => {
  const w = world(); await w.go(5); w.off.add('b'); await w.go(15); w.down.add('home'); await w.go(5); assert.deepEqual(w.said(), ['a: The spare watcher is silent', 'a: The home server is down']);
});
test('the whole house without internet: no false alarm, by neither', async () => { const w = world(); await w.go(5); w.cut.add('a').add('b'); await w.go(60); w.cut.clear(); await w.go(10); assert.deepEqual(w.said(), []); });
test('a disk in trouble is handed over too: told once by the first, its end by the spare', async () => {
  const w = world(); await w.go(5); w.disk = { ...DISK, life: 'stuck', health: { state: 'failing', why: 'its own health score says it is failing' } }; await w.go(5); w.off.add('a'); await w.go(10); w.disk = DISK; await w.go(20);
  assert.deepEqual(w.said(), ['a: The music disk is wearing out', 'a: The music disk is in trouble', 'b: The first watcher is silent', 'b: The music disk is quiet again', 'b: The music disk has a good health score again']);
});
test('the sign of life: every five minutes, and none while it cannot send', async () => {
  const w = world({ beat: { url: 'http://beat/', everyMin: 5 } }); await w.go(21); assert.deepEqual(w.beats, [0, 5, 10, 15, 20]);
  w.mute = 'a'; w.down.add('music'); await w.go(4); w.beats.length = 0; await w.go(20); assert.deepEqual(w.beats, []); w.mute = false; await w.go(1); assert.equal(w.beats.length, 1);
});

const open = srv => new Promise(r => srv.listen(0, '127.0.0.1', () => r(srv.address().port)));
test('over the network: an answer with the token only, old or wrong answers are no answer', async () => {
  let at = Date.now(); const srv = answer('made-up', () => ({ at, state: { active: true, on: { x: { told: true } } } })), url = `http://127.0.0.1:${await open(srv)}/`;
  try {
    const m = await mateOf({ url, token: 'made-up' }); assert.deepEqual([m.ok, m.active, m.on.x.told], [true, true, true]); assert.match((await mateOf({ url, token: 'wrong' })).why, /401/);
    at -= 5 * MIN; assert.match((await mateOf({ url, token: 'made-up' })).why, /stopped looking/); assert.equal(await mateOf(undefined), null);
  } finally { srv.closeAllConnections(); srv.close(); }
});
test('a server that never stops talking is cut short', async () => {
  let sent = 0; const body = () => new ReadableStream({ pull(c) { sent++; c.enqueue(new Uint8Array(65536).fill(97)); } });
  const r = await look({ url: 'x', word: 'Healthy' }, async () => new Response(body())); assert.equal(r.ok, false); assert.ok(sent < 5);
});
test("this machine's own name lookup does not work, as when it was the dead server's job: the message still finds its way", async () => {
  let took = 0; const phone = http.createServer((q, r) => { took++; r.writeHead(q.headers.host.startsWith('alerts.invalid') ? 200 : 500).end(); }), port = await open(phone), names = dgram.createSocket('udp4');
  names.on('message', (q, from) => {   // answers every question with 127.0.0.1
    const end = q.indexOf(0, 12) + 5, head = Buffer.from(q.subarray(0, 12)); head.writeUInt16BE(0x8180, 2); head.writeUInt16BE(1, 6); head.writeUInt16BE(0, 8); head.writeUInt16BE(0, 10);
    names.send(Buffer.concat([head, q.subarray(12, end), Buffer.from([0xc0, 12, 0, 1, 0, 1, 0, 0, 0, 1, 0, 4, 127, 0, 0, 1])]), from.port, from.address);
  });
  await new Promise(r => names.bind(0, '127.0.0.1', r));
  try {
    const t = { url: `http://alerts.invalid:${port}/` }, o = { method: 'POST', body: '{}' };
    assert.equal(await reach(t, o), false); assert.equal(await reach({ ...t, dns: `127.0.0.1:${names.address().port}` }, o), true); assert.equal(took, 1);
  } finally { phone.closeAllConnections(); phone.close(); names.close(); }
});

test('the real programs: the home server stops, then the first watcher is killed; the phone hears each once', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'watch-')), prog = fileURLToPath(new URL('../watch.mjs', import.meta.url)), got = [], kids = []; let wake = () => {};
  const phone = http.createServer((q, r) => { let b = ''; q.on('data', d => b += d).on('end', () => { got.push(JSON.parse(b).title); r.end('{}'); wake(); }); }), home = http.createServer((q, r) => r.end('ok'));
  const P = await open(phone), H = await open(home), free = [http.createServer(), http.createServer()], [A, B] = await Promise.all(free.map(open)); await Promise.all(free.map(s => new Promise(r => s.close(r))));
  const go = (me, mine, other, name, spare) => {
    const file = path.join(dir, `${me}.json`), at = p => `http://127.0.0.1:${p}/`;
    fs.writeFileSync(file, JSON.stringify({ everySeconds: 0.1, listen: `127.0.0.1:${mine}`, checks: [{ name: 'The home server', url: at(H), afterMin: 0.01, calmMin: 0.005 }], send: [{ name: 'phone', url: at(P), topic: 't' }], pair: { name, url: at(other), token: 'made-up', spare, afterMin: spare ? 0.02 : 1, staleSeconds: 5 } }));
    const p = spawn(process.execPath, [prog, file], { stdio: 'ignore' }); kids.push(p); return p;
  };
  const until = n => new Promise((ok, no) => { const late = setTimeout(() => no(new Error(`only heard: ${got}`)), 20_000); wake = () => { if (got.length >= n) { clearTimeout(late); ok(); } }; wake(); });
  const ready = async p => { for (let i = 0; i < 200 && !(await mateOf({ url: `http://127.0.0.1:${p}/`, token: 'made-up' })).ok; i++) await new Promise(r => setTimeout(r, 50)); };
  try {
    const a = go('a', A, B, 'The spare watcher', false); await ready(A); go('b', B, A, 'The first watcher', true); await ready(B);
    home.closeAllConnections(); await new Promise(r => home.close(r)); await until(1); assert.deepEqual(got, ['The home server is down']);
    await new Promise(r => setTimeout(r, 300)); a.kill('SIGKILL'); await until(2); await new Promise(r => home.listen(H, '127.0.0.1', r)); await until(3); await new Promise(r => setTimeout(r, 500));
    assert.deepEqual(got, ['The home server is down', 'The first watcher is silent', 'The home server is back']);
  } finally { for (const k of kids) k.kill('SIGKILL'); for (const s of [phone, home]) { s.closeAllConnections(); s.close(); } await new Promise(r => setTimeout(r, 200)); fs.rmSync(dir, { recursive: true, force: true }); }
});
