import test from 'node:test';
import assert from 'node:assert/strict';
import { squad } from './helpers.mjs';

// Two accounts: the first lives on pc1 and can also run on pc2, the second has a chat on each.
function make() {
  const w = squad(); w.add('a1', 'working', '1a').add('a2', 'working', '1b').add('a4', 'working', '1c', 'pc2'); w.sync(); const d = w.s.d.accounts;
  Object.assign(d.a1, { label: 'Account 1 (x)', homes: { pc2: { state: 'stopped', at: 0 } } }); d.a2.label = 'Account 2 (y)'; d.a4.label = 'Account 2 (y)'; return { w, s: w.s, d };
}
test('one PC: its own chat stays, an account that can move comes, the double one stops', () => {
  const { s, d } = make(); s.workOn({ pcs: ['pc2'], count: 2 });
  assert.equal(d.a1.moving?.to, 'pc2'); assert.ok(d.a1.moving.go); assert.equal(d.a2.stopWanted, true); assert.equal(d.a4.stopWanted, false); assert.equal(s.d.hosts.pc1.rest, true); assert.equal(s.d.hosts.pc2.rest, false);
});
test('fewer accounts: the one with most of its week left works', () => {
  const { s, d } = make(); d.a1.usage = { weekly: 90 }; d.a2.usage = { weekly: 10 }; d.a4.usage = { weekly: 10 }; s.workOn({ pcs: ['pc1', 'pc2'], count: 1 });
  assert.equal(d.a1.stopWanted, true); assert.equal(d.a2.stopWanted, false); assert.equal(d.a4.stopWanted, false);
});
test('nothing chosen, an unknown PC or too many accounts is refused and changes nothing', () => {
  const { s, d } = make(); for (const x of [{ pcs: [], count: 1 }, { pcs: ['nope'], count: 1 }, { pcs: ['pc1'], count: 3 }, { pcs: ['pc1'], count: 0 }]) assert.throws(() => s.workOn(x)); assert.ok(!d.a1.stopWanted && !s.d.hosts.pc1.rest);
});
