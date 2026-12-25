import test from 'node:test';
import assert from 'node:assert/strict';
import { Flow, IDLE, LONG, QUIET, RED, UNSAVED, ownerOf } from '../lib/flow.mjs';
import { MIN, squad, tmp } from './helpers.mjs';

const make = () => {
  const w = squad().add('a1', 'working', '3a1').add('a2', 'working', '3a2', 'pc2'); w.sync(); const dir = tmp(), f = new Flow({ round: null, squad: w.s, dataDir: dir, now: () => w.clock.t }); f.tick();
  const go = (ms, live = ['a1', 'a2']) => { const end = w.clock.t + ms; while (w.clock.t < end) { w.clock.t += Math.min(MIN / 2, end - w.clock.t); for (const id of live) w.acct(id).lastActivity = new Date(w.clock.t).toISOString(); w.sync(); w.s.tick(); f.tick(); } };
  return { w, f, go, dir, ids: () => f.view().stuck.map((x) => x.id), said: (id, re) => w.sent.filter((c) => c.account === id && ['prompt', 'nudge'].includes(c.type) && re.test(c.text)).length };
};
const run = (id, name, branch, state, at, failed) => ({ id, name, branch, state, at, failed });

test('whose run it is', () => { assert.equal(ownerOf('test/a3/touched'), 'a3'); assert.equal(ownerOf('walk/a1'), 'a1'); assert.equal(ownerOf('setup-slots/a2-tests'), 'a2'); assert.equal(ownerOf('ui/living-sleeve'), null); assert.equal(ownerOf('ui/ab1'), null); });
test('a job that saves nothing is asked about, at most three times, and a commit clears it', () => {
  const { w, f, go, ids, said } = make(); go(UNSAVED - MIN); assert.deepEqual(ids(), []); go(2 * MIN); assert.ok(ids().includes('slow-a1')); assert.equal(said('a1', /Nothing was saved on 3a1/), 1); go(4 * UNSAVED); assert.equal(said('a1', /Still nothing saved/), 2);
  f.work('pc1', [{ id: 'a1', work: { at: w.clock.t, item: '3a1', of: 4, web: 2, phone: 1 } }]); f.tick(); assert.ok(!ids().includes('slow-a1')); assert.deepEqual(f.view().acc.a1.parts, { of: 4, web: 2, phone: 1 });
  f.work('pc1', [{ id: 'a2', work: { at: w.clock.t } }]); assert.equal(f.view().acc.a2.saved, null, 'another PC cannot speak for it');
});
test('an old commit or a restart of the Hub does not look like progress', () => { const { w, f, go, dir, ids } = make(); go(UNSAVED + MIN); f.work('pc1', [{ id: 'a1', work: { at: w.clock.t - 2 * UNSAVED } }]); f.tick(); assert.ok(ids().includes('slow-a1')); f.file.flush(); const g = new Flow({ round: null, squad: w.s, dataDir: dir, now: () => w.clock.t }); g.tick(); assert.ok(g.view().stuck.some((x) => x.id === 'slow-a1')); });
test('a long job that moves is told once to land what is finished', () => { const { w, f, go, said } = make(); for (let i = 0; i < 8; i++) { go(LONG / 6); f.work('pc1', [{ id: 'a1', work: { at: w.clock.t } }]); } assert.equal(said('a1', /has taken/), 1); assert.equal(said('a1', /Nothing was saved/), 0); });
test('a free chat gets the next free task within minutes, never one that is held or waits for the owner', () => {
  const { w, f, go, said } = make(); w.s.d.board = { groups: [{ name: 'Waits for you', items: [{ id: '9w9', name: 'x' }] }, { name: 'Look', items: [{ id: '3a2', name: 'held' }, { id: '3a9', name: 'The next one' }] }] };
  w.set('a1', 'idle', null); w.sync(); f.tick(); go(IDLE - MIN); assert.equal(said('a1', /done nothing/), 0); go(2 * MIN); const t = w.sent.filter((c) => c.account === 'a1' && c.type === 'nudge'); assert.equal(t.length, 1); assert.match(t[0].text, /3a9 \(The next one\)/); assert.doesNotMatch(t[0].text, /9w9|3a2/);
});
test('a chat without a single step, one signed out and a PC that is off all show', () => {
  const { w, f, go, ids } = make(); go(QUIET + 2 * MIN, ['a2']); assert.ok(ids().includes('quiet-a1')); w.set('a1', 'signed-out'); w.sync(); f.tick(); assert.equal(f.view().stuck[0].id, 'out-a1'); assert.ok(f.view().stuck[0].you);
  for (let i = 0; i < 5; i++) { w.clock.t += MIN; w.sync('pc1'); } f.tick(); assert.ok(ids().includes('pc-pc2')); w.s.d.hosts.pc2.rest = true; f.tick(); assert.ok(!ids().includes('pc-pc2'));
});
test('limits and chats you stopped are not problems', () => { const { w, go, ids } = make(); w.set('a1', 'limit'); w.sync(); w.s.stop(['a2']); go(3 * UNSAVED); assert.deepEqual(ids(), []); });
test('a failed run goes to the chat it belongs to, once, then again while it stays red; a pass clears it', () => {
  const { w, f, go, ids, said } = make(), t = w.clock.t; const bad = run(7, 'Account tests', 'test/a1/touched', 'failure', t, ['one.spec.ts › opens']); f.setRuns([bad]); go(MIN); assert.ok(ids().includes('red-7')); assert.equal(said('a1', /one\.spec\.ts › opens/), 1); assert.equal(said('a2', /spec/), 0);
  go(RED + 2 * MIN); assert.equal(said('a1', /not the first time/), 1); go(2 * RED); assert.equal(said('a1', /not the first time/), 1);
  f.setRuns([run(8, 'Account tests', 'test/a1/touched', 'in_progress', t + 5), bad]); f.tick(); assert.match(f.view().stuck.find((x) => x.id === 'red-7').did, /again now/); f.setRuns([run(9, 'Account tests', 'test/a1/touched', 'cancelled', t + 6), bad]); f.tick(); assert.ok(ids().includes('red-7'), 'a cancelled run proves nothing');
  f.setRuns([run(8, 'Account tests', 'test/a1/touched', 'success', t + 5), bad]); f.tick(); assert.ok(!ids().includes('red-7'));
});
test('a red shared branch gets exactly one chat, and an odd report changes nothing', () => {
  const { w, f, go, said } = make(); w.acct('a1').usage.fiveHour = 80; w.sync(); f.setRuns([run(5, 'Web smoke test', 'ui/living-sleeve', 'failure', w.clock.t, [])]); go(MIN); assert.equal(said('a2', /Web smoke test/), 1); assert.equal(said('a1', /Web smoke test/), 0);
  for (const x of [null, 'x', [null, {}, { id: 'a', name: 1 }]]) f.setRuns(x); f.work('pc1', [null, { id: '__proto__', work: {} }, { id: 'a1', work: { at: 'x', item: '3a1', of: -1 } }]); f.tick();
});
test('failed runs wait for the test round of the day; broken sound or sign-in in the shared code does not', () => {
  const { w, f, go, said } = make(); f.round = [15, 21]; const day = 864e5, at = (h) => { w.clock.t = Math.floor(w.clock.t / day + 1) * day + h * 36e5; w.sync(); };
  at(9); f.setRuns([run(7, 'Account tests', 'test/a1/touched', 'failure', w.clock.t, ['one.spec.ts opens'])]); go(MIN); assert.equal(said('a1', /one\.spec/), 0); assert.match(f.view().stuck.find((x) => x.id === 'red-7').did, /test round/);
  go(6 * 60 * MIN + MIN); assert.equal(said('a1', /one\.spec/), 1);
  at(9); f.setRuns([run(8, 'Web smoke test', 'ui/living-sleeve', 'failure', w.clock.t, ['1h-player.spec.ts plays'])]); go(MIN); assert.equal(said('a1', /1h-player/) + said('a2', /1h-player/), 1);
});
