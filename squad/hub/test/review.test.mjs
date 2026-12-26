import test from 'node:test';
import assert from 'node:assert/strict';
import { squad, tmp, T0 } from './helpers.mjs';
import { Report } from '../lib/report.mjs';
import { Review, QUIET, samePage } from '../lib/review.mjs';
import { place } from '../public/review.js';

function make() {
  const dir = tmp(), w = squad({ dir }); w.add('a1', 'working', '3a1').add('a2', 'idle'); w.sync();
  const report = new Report({ squad: w.s, dataDir: dir, now: () => w.clock.t }), r = new Review({ squad: w.s, report, dataDir: dir, now: () => w.clock.t });
  const pic = (item, side = 'after', account = 'a1', name = item === '3a1' ? 'home-1440' : `page${item}-1440`, kind = 'web') => { w.clock.t += 1000; report.put({ account, item, kind, name, side, type: 'image/jpeg', img: Buffer.alloc(10) }); };
  return { w, r, report, pic, dir, told: () => w.s.d.queue.map((q) => [q.account, q.text]) };
}
const one = (r, id) => r.view().find((x) => x.id === id);

test('a change shows once it has a picture of how it is now', () => { const { r, pic } = make(); pic('3a1', 'before'); assert.equal(r.view().length, 0); pic('3a1'); assert.equal(r.view().length, 1); assert.ok(one(r, '3a1').waiting); });
test('a page drawn again by a later change shows only its newest picture, and it can still be answered', () => {
  const { r, pic } = make(); pic('3a1', 'after', 'a1', 'home-top-pc'); pic('3a1', 'after', 'a1', 'home-phone'); pic('3a1', 'after', 'a1', 'home', 'phone'); pic('3a2', 'after', 'a2', 'home-1366'); pic('3a2', 'after', 'a2', 'home-1920'); pic('3a3', 'after', 'a2', 'pc');
  assert.deepEqual(one(r, '3a1').pics.map((p) => `${p.kind} ${p.name}`).sort(), ['phone home', 'web home-phone']); assert.deepEqual(one(r, '3a2').pics.map((p) => p.name), ['home-1920']); assert.ok(one(r, '3a3'), 'no page in its name: left alone');
  pic('3a4', 'before', 'a2', 'home-phone'); assert.equal(one(r, '3a1').pics.length, 2, 'only a before: nothing newer to show'); pic('3a4', 'after', 'a2', 'home-phone'); pic('3a4', 'after', 'a2', 'home', 'phone'); assert.equal(one(r, '3a1'), undefined);
  r.answer({ id: '3a1', what: 'good' }); assert.notEqual(samePage({ kind: 'web', name: 'home-slow-jellyfin' }), samePage({ kind: 'web', name: 'home' }));
});
test('a page the owner asked to change waits, and comes back with a newer picture', () => {
  const { r, pic, w } = make(); pic('3a1', 'after', 'a1', 'album', 'phone'); pic('3a2', 'after', 'a1', 'home-phone'); pic('3a3', 'after', 'a1', 'home', 'phone'); w.clock.t += 1000; r.hold(['album', 'phone:home', 'NOT A PAGE']);
  assert.deepEqual(r.view().map((x) => x.id), ['3a2']); pic('3a1', 'before', 'a1', 'album', 'phone'); pic('3a4', 'after', 'a1', 'album', 'phone'); assert.deepEqual(r.view().map((x) => x.id).sort(), ['3a2', '3a4']);
  pic('3a5', 'after', 'a1', 'devices'); pic('3a6', 'after', 'a1', 'devices-slow'); r.answer({ id: '3a6', what: 'change', note: 'x', pic: { kind: 'web', name: 'devices-slow' } }); assert.equal(one(r, '3a6').answer.what, 'change'); assert.ok(one(r, '3a5'), 'another page stays');
});
test('an answer never waits for a chat that does not work: the same account on another PC gets it', () => {
  const { r, pic, w, told } = make(); const d = w.s.d.accounts; d.a1.label = 'Account 3 (x)'; d.a2.label = 'Account 3 on the other PC'; pic('3a7'); d.a1.benched = true;
  r.answer({ id: '3a7', what: 'change', note: 'calmer' }); w.clock.t += QUIET; r.tick(); assert.deepEqual(told().map((x) => x[0]), ['a2']);
});
test('good without words is only marked, nobody is disturbed', () => {
  const { r, pic, w, told } = make(); pic('3a1'); r.answer({ id: '3a1', what: 'good', note: '' }); w.clock.t += QUIET * 2; r.tick();
  assert.equal(one(r, '3a1').waiting, false); assert.equal(told().length, 0);
});
test('answers given one after another reach the chat that made them as one message', () => {
  const { r, pic, w, told } = make(); pic('3a1'); pic('3a2'); pic('3a3', 'after', 'a2');
  r.answer({ id: '3a1', what: 'change', note: 'bigger title', pic: { kind: 'web', name: 'home-1440' } }); r.tick(); assert.equal(told().length, 0, 'still going through them');
  w.clock.t += 20_000; r.answer({ id: '3a2', what: 'old', note: '' }); r.answer({ id: '3a3', what: 'good', note: 'love it' }); w.clock.t += QUIET; r.tick();
  const t = told(); assert.deepEqual(t.map((x) => x[0]).sort(), ['a1', 'a2']); const a1 = t.find((x) => x[0] === 'a1')[1];
  assert.match(a1, /3a1.*home-1440.*CHANGE IT\. bigger title/); assert.match(a1, /3a2.*PUT THE OLD ONE BACK/); assert.ok(one(r, '3a1').answer.sent); r.tick(); assert.equal(told().length, 2, 'said once');
});
test('a changed mind replaces the answer that has not gone out', () => {
  const { r, pic, w, told } = make(); pic('3a1'); r.answer({ id: '3a1', what: 'old' }); r.answer({ id: '3a1', what: 'good' }); w.clock.t += QUIET * 2; r.tick(); assert.equal(told().length, 0);
});
test('good stays good: new pictures alone never bring it back', () => {
  const { r, pic, w, told } = make(); pic('3a1'); r.answer({ id: '3a1', what: 'good', seen: one(r, '3a1').at }); pic('3a1'); assert.equal(one(r, '3a1').waiting, false); w.clock.t += QUIET * 2; r.tick(); assert.equal(told().length, 0);
});
test('taken out: nobody is told, new pictures leave it out, it comes back once when its ask is built, and it can be put back', () => {
  const { r, pic, w, told, report } = make(); pic('3a1'); r.answer({ id: '3a1', what: 'gone' }); pic('3a1'); assert.equal(one(r, '3a1').waiting, false); w.clock.t += QUIET * 2; r.tick(); assert.equal(told().length, 0);
  report.finished = () => [{ item: '3a1', where: 'beta' }]; assert.ok(one(r, '3a1').waiting); r.answer({ id: '3a1', what: 'gone' }); pic('3a1'); assert.equal(one(r, '3a1').waiting, false);
  r.answer({ id: '3a1', what: 'back' }); assert.ok(one(r, '3a1').waiting); assert.equal(one(r, '3a1').answer, null);
});
test('a newer picture brings a change back, also one that came while the owner was looking', () => {
  const { r, pic } = make(); pic('3a1'); const seen = one(r, '3a1').at; pic('3a1'); r.answer({ id: '3a1', what: 'good', seen }); assert.ok(one(r, '3a1').waiting);
  r.answer({ id: '3a1', what: 'old', seen: one(r, '3a1').at }); assert.equal(one(r, '3a1').waiting, false); pic('3a1'); assert.ok(one(r, '3a1').waiting);
});
test('a long run of answers is split, none is lost, and a restart keeps them', () => {
  const { r, pic, w, told, report, dir } = make(); for (let i = 1; i <= 9; i++) { pic(`3b${i}`); r.answer({ id: `3b${i}`, what: 'change', note: 'x'.repeat(1900) }); }
  r.file.flush(); const again = new Review({ squad: w.s, report, dataDir: dir, now: () => w.clock.t }); w.clock.t += QUIET * 9; for (let i = 0; i < 6; i++) again.tick();
  const all = told().map((x) => x[1]); assert.ok(all.every((t) => t.length <= 16000)); for (let i = 1; i <= 9; i++) assert.equal(all.filter((t) => t.includes(`- 3b${i}`)).length, 1);
  assert.ok(all.every((t) => t.endsWith('agree in the room who does it.')), 'the end is never cut off');
});
test('nonsense is refused', () => {
  const { r, pic } = make(); pic('3a1');
  for (const b of [{ id: '3z9', what: 'good' }, { id: '__proto__', what: 'good' }, { id: '3a1', what: 'constructor' }, { id: '3a1', what: 'change', note: ' ' }, { id: '3a1', what: 'good', note: 'x'.repeat(4001) }, { id: '3a1', what: 'good', note: 5 }, {}]) assert.throws(() => r.answer(b), { name: /./ });
  assert.equal(one(r, '3a1').answer, null);
});
test('a picture name says which screen it is and where', () => {
  assert.deepEqual(place({ kind: 'web', name: 'playlist-1440' }), { screen: 'Playlist', on: 'Website, PC size' }); assert.deepEqual(place({ kind: 'web', name: 'devices-phone' }), { screen: 'Devices', on: 'Website, phone size' });
  assert.deepEqual(place({ kind: 'phone', name: 'now-playing' }), { screen: 'Now playing', on: 'Phone app' });
});

test('screenshots go only to the PC of the chat they were sent to, and wait for a runner that can fetch them', () => {
  const { r, pic, w, told } = make(); pic('3a1'); const img = Buffer.from([255, 216, 255, 1]), a = r.add(img, 'image/jpeg').id, b = r.add(img, 'image/jpeg').id;
  r.answer({ id: '3a1', what: 'change', note: '', shots: [a] }); assert.equal(r.picFor('pc1', a), null, 'not sent yet'); w.clock.t += QUIET; w.s.d.hosts.pc1.pics = false; r.tick(); assert.equal(told().length, 0, 'the old runner cannot fetch it'); assert.equal(one(r, '3a1').answer.sent, false);
  w.s.d.hosts.pc1.pics = true; r.tick(); assert.match(told()[0][1], new RegExp(`for 3a1: \\{owner-pic:${a}\\}`)); assert.deepEqual(r.picFor('pc1', a).img, img); assert.equal(r.picFor('pc2', a), null); assert.equal(r.picFor('pc1', b), null, 'never sent'); assert.equal(r.picFor('pc1', '../review.json'), null);
});
test('anything can be said to a chat or its helper, with nothing about a change', () => {
  const { r, w, told } = make(); w.s.d.accounts.a2.helpers = [{ id: 'h1', name: 'Tests' }]; const go = (b) => r.answer({ id: null, what: 'say', ...b });
  assert.throws(() => go({ to: 'a2', note: '' })); assert.throws(() => go({ note: 'hi' })); assert.throws(() => go({ to: 'nobody', note: 'hi' })); assert.throws(() => go({ to: 'a2', note: 'hi', shots: ['x'] })); assert.throws(() => r.answer({ id: null, what: 'good' }));
  go({ to: 'a2', helper: 'h1', note: 'this is slow' }); go({ to: 'a2', note: 'and ugly' }); w.clock.t += QUIET; r.tick(); const t = told(); assert.equal(t.length, 1); assert.equal(t[0][0], 'a2'); assert.match(t[0][1], /- this is slow \(meant for your helper "Tests"/); assert.match(t[0][1], /- and ugly/);
});
test('it goes to who you choose instead of who made it', () => { const { r, pic, w, told } = make(); pic('3a1'); r.answer({ id: '3a1', what: 'old', to: 'a2' }); w.clock.t += QUIET; r.tick(); assert.equal(told()[0][0], 'a2'); });
