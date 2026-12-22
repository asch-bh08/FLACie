import test from 'node:test';
import assert from 'node:assert/strict';
import { squad, tmp, T0 } from './helpers.mjs';
import { Report } from '../lib/report.mjs';
import { Review, QUIET } from '../lib/review.mjs';
import { place } from '../public/review.js';

function make() {
  const dir = tmp(), w = squad({ dir }); w.add('a1', 'working', '3a1').add('a2', 'idle'); w.sync();
  const report = new Report({ squad: w.s, dataDir: dir, now: () => w.clock.t }), r = new Review({ squad: w.s, report, dataDir: dir, now: () => w.clock.t });
  const pic = (item, side = 'after', account = 'a1', name = 'home-1440', kind = 'web') => { w.clock.t += 1000; report.put({ account, item, kind, name, side, type: 'image/jpeg', img: Buffer.alloc(10) }); };
  return { w, r, report, pic, dir, told: () => w.s.d.queue.map((q) => [q.account, q.text]) };
}
const one = (r, id) => r.view().find((x) => x.id === id);

test('a change shows once it has a picture of how it is now', () => { const { r, pic } = make(); pic('3a1', 'before'); assert.equal(r.view().length, 0); pic('3a1'); assert.equal(r.view().length, 1); assert.ok(one(r, '3a1').waiting); });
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
test('a newer picture brings it back, also one that came while the owner was looking', () => {
  const { r, pic } = make(); pic('3a1'); const seen = one(r, '3a1').at; pic('3a1'); r.answer({ id: '3a1', what: 'good', seen }); assert.ok(one(r, '3a1').waiting);
  r.answer({ id: '3a1', what: 'good', seen: one(r, '3a1').at }); assert.equal(one(r, '3a1').waiting, false); pic('3a1'); assert.ok(one(r, '3a1').waiting);
});
test('a long run of answers is split, none is lost, and a restart keeps them', () => {
  const { r, pic, w, told, report, dir } = make(); for (let i = 1; i <= 9; i++) { pic(`3b${i}`); r.answer({ id: `3b${i}`, what: 'change', note: 'x'.repeat(900) }); }
  r.file.flush(); const again = new Review({ squad: w.s, report, dataDir: dir, now: () => w.clock.t }); w.clock.t += QUIET * 9; for (let i = 0; i < 6; i++) again.tick();
  const all = told().map((x) => x[1]); assert.ok(all.every((t) => t.length <= 4000)); for (let i = 1; i <= 9; i++) assert.equal(all.filter((t) => t.includes(`- 3b${i}`)).length, 1);
  assert.ok(all.every((t) => t.endsWith('agree in the room who does it.')), 'the end is never cut off');
});
test('nonsense is refused', () => {
  const { r, pic } = make(); pic('3a1');
  for (const b of [{ id: '3z9', what: 'good' }, { id: '__proto__', what: 'good' }, { id: '3a1', what: 'constructor' }, { id: '3a1', what: 'change', note: ' ' }, { id: '3a1', what: 'good', note: 'x'.repeat(1001) }, { id: '3a1', what: 'good', note: 5 }, {}]) assert.throws(() => r.answer(b), { name: /./ });
  assert.equal(one(r, '3a1').answer, null);
});
test('a picture name says which screen it is and where', () => {
  assert.deepEqual(place({ kind: 'web', name: 'playlist-1440' }), { screen: 'Playlist', on: 'Website, PC size' }); assert.deepEqual(place({ kind: 'web', name: 'devices-phone' }), { screen: 'Devices', on: 'Website, phone size' });
  assert.deepEqual(place({ kind: 'phone', name: 'now-playing' }), { screen: 'Now playing', on: 'Phone app' });
});
