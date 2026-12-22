import test from 'node:test';
import assert from 'node:assert/strict';
import { coded, tale, who } from '../public/people.js';

test('everybody has a short code, the PC stands apart, helpers are numbered and keep their number', () => {
  const list = (hs) => [{ id: 'a2', label: 'Account 2 (me@example.com)', pc: 'hs-1', helpers: hs }, { id: 'a4', label: 'Account 2 on the gaming PC', pc: 'gaming-pc' }, { id: 'a3', label: 'Account 3 NUC (x@example.com)', pc: 'nuc' }, { id: 'zz', label: 'Someone' }];
  const l = coded(list([{ id: 'x', name: 'Tests' }, { id: 'y', name: 'Docs' }]));
  assert.deepEqual(l.map((a) => [a.short, a.place]), [['Account 2 (a2)', 'HS-1'], ['Account 2 (a2)', 'Gaming PC'], ['Account 3 (a3)', 'NUC'], ['Someone', '']]);
  assert.equal(l[1].label, 'Account 2 (a2) Gaming PC (me@example.com)'); assert.deepEqual(who(l[1].label), ['Account 2 (a2) Gaming PC', 'me@example.com']); assert.deepEqual(who(l[2].label), ['Account 3 (a3) NUC', 'x@example.com']);
  assert.deepEqual(l[0].helpers.map((h) => h.code), ['Agent 1 (ag1)', 'Agent 2 (ag2)']); assert.equal(l[1].helpers, undefined);
  assert.deepEqual(coded(list([{ id: 'y', name: 'Docs' }, { id: 'z', name: 'New' }]))[0].helpers.map((h) => h.code), ['Agent 2 (ag2)', 'Agent 1 (ag1)']);
});
test('steps between two sayings become one plain line', () => {
  const f = [['run', 'Bash'], ['run', 'Bash'], ['read', 'a.jpg'], ['say', 'Done with that.'], ['edit', 'x.css'], ['done', 'Finished a turn'], ['done', 'Finished a turn']].map(([kind, text], i) => ({ kind, text, at: i }));
  assert.deepEqual(tale(f).map((r) => r.text), ['Ran 2 commands, checked a picture', 'Done with that.', 'Changed a file', 'Finished this step']); assert.deepEqual(tale([]), []);
});
