import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { hotp, unbase32, base32, verify, STEP } from '../lib/totp.mjs';
import { qr } from '../lib/qr.mjs';
import { clientOf, isTailnet } from '../lib/auth.mjs';
import { MIN, PUBLIC, TAIL, codeAt, fakeJellyfin, tmp, web, T0 } from './helpers.mjs';

test('TOTP matches the RFC 6238 vectors', () => {
  const key = { sha1: '12345678901234567890', sha256: '12345678901234567890123456789012', sha512: '1234567890123456789012345678901234567890123456789012345678901234' };
  const want = { 59: ['94287082', '46119246', '90693936'], 1111111109: ['07081804', '68084774', '25091201'], 1111111111: ['14050471', '67062674', '99943326'], 1234567890: ['89005924', '91819424', '93441116'], 2000000000: ['69279037', '90698825', '38618901'], 20000000000: ['65353130', '77737706', '47863826'] };
  for (const [t, codes] of Object.entries(want)) ['sha1', 'sha256', 'sha512'].forEach((a, i) => assert.equal(hotp(Buffer.from(key[a]), Math.floor(t / 30), 8, a), codes[i]));
});
test('base32 goes there and back', () => { for (const s of ['f', 'fo', 'foobar', '12345678901234567890']) assert.equal(unbase32(base32(Buffer.from(s))).toString(), s); assert.equal(base32(Buffer.from('foobar')), 'MZXW6YTBOI'); });
test('a code works one step either side, never twice, never older', () => {
  const s = base32(Buffer.from('12345678901234567890')), now = 1e12, at = Math.floor(now / STEP);
  assert.equal(verify(s, codeAt(s, now - STEP), now), at - 1); assert.equal(verify(s, codeAt(s, now + STEP), now), at + 1);
  assert.equal(verify(s, codeAt(s, now - 2 * STEP), now), null); assert.equal(verify(s, codeAt(s, now + 2 * STEP), now), null);
  assert.equal(verify(s, codeAt(s, now), now, at), null); assert.equal(verify(s, codeAt(s, now - STEP), now, at), null);
  for (const bad of ['', '12345', 'abcdef', '1234567']) assert.equal(verify(s, bad, now), null);
});
test('the QR code has the right shape and says no to long text', () => {
  const q = qr('x'.repeat(100)); assert.equal(q.length, 37); assert.ok(q.every((r) => r.length === 37)); assert.equal(q[0].slice(0, 7), '1111111'); assert.equal(qr('x'.repeat(200)), null);
});
test('which requests count as Tailscale', () => {
  const y = (h) => isTailnet(h);
  assert.equal(y({ 'tailscale-user-login': 'a' }), true);
  assert.equal(y({}), false); assert.equal(y({ 'tailscale-user-login': '' }), false);
  assert.equal(y({ 'tailscale-user-login': 'a', 'tailscale-funnel-request': '?1' }), false);
  assert.equal(y({ 'tailscale-user-login': 'a', 'tailscale-funnel-request': '' }), false);
  assert.equal(y({ 'tailscale-funnel-request': '?1' }), false);
  assert.equal(y({ 'tailscale-user-name': 'a' }), false);
});
test('only the last forwarded address counts, and IPv6 counts by /64', () => {
  const ip = (x) => clientOf({ headers: { 'x-forwarded-for': x }, socket: {} });
  assert.equal(ip('1.1.1.1, 2.2.2.2'), '2.2.2.2');
  assert.equal(ip('2001:db8:1:2:3:4:5:6'), ip('2001:db8:1:2::9')); assert.notEqual(ip('2001:db8:1:2::9'), ip('2001:db8:1:3::9'));
});

test('sign-in from start to finish: set up on Tailscale, then a code each time', async (t) => {
  const w = await web(t);
  let r = await w.post('login', { user: 'owner', password: 'right' }, PUBLIC);
  assert.equal(r.status, 401); assert.ok(!r.txt.includes('secret') && !r.txt.includes('otpauth'));
  r = await w.post('login', { user: 'OWNER', password: 'right' }, TAIL);
  assert.equal(r.json.step, 'enrol'); assert.match(r.json.link, /^otpauth:\/\/totp\//); assert.ok(r.json.qr);
  const step = w.pick(r, '__Secure-hub-step');
  // the same ticket used from the public side shows and does nothing
  assert.ok(!(await w.call('GET', '/hub/api/me', { headers: { ...PUBLIC, Cookie: step } })).txt.includes('secret'));
  assert.equal((await w.post('code', { code: codeAt(r.json.secret, w.clock.t) }, PUBLIC, step)).status, 401);
  const code = codeAt(r.json.secret, w.clock.t);
  const ok = await w.post('code', { code }, TAIL, step);
  assert.equal(ok.status, 200);
  const c = ok.cookies.find((x) => x.startsWith('__Secure-hub='));
  for (const flag of ['HttpOnly', 'Secure', 'SameSite=Strict', 'Path=/hub']) assert.ok(c.includes(flag));
  const sid = c.split(';')[0];
  assert.deepEqual((({ signedIn, control }) => ({ signedIn, control }))((await w.call('GET', '/hub/api/me', { headers: { ...TAIL, Cookie: sid } })).json), { signedIn: true, control: true });
  // next sign-in: no secret again, and the used code is refused
  r = await w.post('login', { user: 'owner', password: 'right' }, TAIL);
  assert.deepEqual(r.json, { step: 'code' });
  assert.equal((await w.post('code', { code }, TAIL, w.pick(r, '__Secure-hub-step'))).status, 401);
  await new Promise((x) => setTimeout(x, 50));
  assert.ok(w.jelly.seen.logouts >= 2); assert.ok(w.jelly.seen.headers.some((h) => h.includes('Token="jellytoken"')));
  // nothing secret on disk or in the log
  const disk = fs.readFileSync(path.join(w.dir, 'auth.json'), 'utf8') + w.logs.join('');
  assert.ok(!disk.includes(sid.split('=')[1]) && !disk.includes('jellytoken') && !disk.includes('right'));
  // sign out ends it on the server
  assert.equal((await w.post('logout', {}, TAIL, sid)).status, 200);
  assert.equal((await w.call('GET', '/hub/api/state', { headers: { ...TAIL, Cookie: sid } })).status, 401);
});
test('a second set-up page cannot replace the code', async (t) => {
  const w = await web(t);
  const a = await w.post('login', { user: 'owner', password: 'right' }, TAIL), b = await w.post('login', { user: 'owner', password: 'right' }, TAIL);
  assert.equal((await w.post('code', { code: codeAt(a.json.secret, w.clock.t) }, TAIL, w.pick(a, '__Secure-hub-step'))).status, 200);
  assert.equal((await w.post('code', { code: codeAt(b.json.secret, w.clock.t) }, TAIL, w.pick(b, '__Secure-hub-step'))).status, 401);
  assert.equal(w.secret(), a.json.secret);
});
test('wrong password, unknown name and a real but not allowed user look the same', async (t) => {
  const w = await web(t), one = [];
  for (const [user, password] of [['owner', 'no'], ['nobody', 'x'], ['guest', 'right'], ['constructor', 'x']]) { const r = await w.post('login', { user, password }, TAIL); one.push(`${r.status}${r.txt}`); w.clock.t += 16 * MIN; }
  assert.equal(new Set(one).size, 1);
});
test('5 wrong tries lock for 15 minutes; public tries never lock Tailscale; it survives a restart', async (t) => {
  const w = await web(t); await w.signIn();
  // all at once: a burst gets no more than 5 real checks
  const before = w.jelly.seen.logins;
  await Promise.all(Array.from({ length: 20 }, () => w.post('login', { user: 'owner', password: 'no' }, PUBLIC)));
  assert.equal(w.jelly.seen.logins - before, 5);
  assert.equal((await w.post('login', { user: 'owner', password: 'right' }, { ...PUBLIC, 'X-Forwarded-For': '198.51.100.7' })).status, 401, 'the name is locked from any address');
  assert.equal((await w.post('login', { user: 'someone', password: 'x' }, PUBLIC)).status, 401);
  assert.equal(typeof (await w.signIn(TAIL)), 'string', 'Tailscale still works');
  await w.hub.close();
  const again = await web(t, { dir: w.dir, clock: w.clock });
  assert.equal((await again.post('login', { user: 'owner', password: 'right' }, PUBLIC)).status, 401);
  w.clock.t += 15 * MIN + 1;
  assert.equal(typeof (await again.signIn(PUBLIC)), 'string');
});
test('wrong codes lock too, and a right password does not reset the count', async (t) => {
  const w = await web(t); await w.signIn();
  for (let i = 0; i < 5; i++) {
    const r = await w.post('login', { user: 'owner', password: 'right' }, TAIL); assert.equal(r.status, 200, `try ${i}`);
    const right = codeAt(w.secret(), w.clock.t + STEP * 9); // far off, so wrong
    assert.equal((await w.post('code', { code: right }, TAIL, w.pick(r, '__Secure-hub-step'))).status, 401);
  }
  assert.equal((await w.post('login', { user: 'owner', password: 'right' }, TAIL)).status, 401);
});
test('sessions slide for 12 hours, then end; the step 2 ticket lasts 5 minutes', async (t) => {
  const w = await web(t), sid = await w.signIn(), st = () => w.call('GET', '/hub/api/state', { headers: { ...TAIL, Cookie: sid } });
  w.clock.t += 11 * 60 * MIN; assert.equal((await st()).status, 200);
  w.clock.t += 11 * 60 * MIN; assert.equal((await st()).status, 200);
  w.clock.t += 12 * 60 * MIN + 1; assert.equal((await st()).status, 401);
  const r = await w.post('login', { user: 'owner', password: 'right' }, TAIL); w.clock.t += 5 * MIN + 1;
  assert.equal((await w.post('code', { code: codeAt(w.secret(), w.clock.t) }, TAIL, w.pick(r, '__Secure-hub-step'))).status, 401);
});
test('Jellyfin being down is not a wrong try', async (t) => {
  const jelly = await fakeJellyfin(), w = await web(t, { jelly }); await jelly.close();
  for (let i = 0; i < 6; i++) assert.equal((await w.post('login', { user: 'owner', password: 'right' }, TAIL)).status, 401);
  assert.deepEqual(Object.keys(w.hub.auth.d.locks), []); assert.ok(!w.logs.join('').includes('right'));
});
test('a damaged file stops the start instead of forgetting lockouts', async () => {
  const dir = tmp(); fs.writeFileSync(path.join(dir, 'auth.json'), '{');
  const { Auth } = await import('../lib/auth.mjs'); assert.throws(() => new Auth({ dataDir: dir, allowedUsers: ['a'], now: () => T0 }));
});
