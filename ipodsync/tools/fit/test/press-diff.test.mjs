import test from 'node:test';
import assert from 'node:assert/strict';
import { slower } from '../press-diff.mjs';
const b = (name, ms) => ({ route: '/songs', name, at: 'button.x', ms });

test('a button that answered by itself and now waits is slower; a little noise is not', () => {
  const r = slower([b('Play', 12), b('Like', 12), b('Sort', 520), b('Gone', 9)], [b('Play', 510), b('Like', 40), b('Sort', 600), b('New', 900)]);
  assert.equal(r.both, 3); assert.deepEqual(r.out.map((x) => x.name), ['Play']);
});
test('a button that shows nothing any more is slower', () => {
  assert.deepEqual(slower([b('Menu', 510)], [b('Menu', null)]).out.map((x) => [x.was, x.now]), [[510, 1600]]);
});
test('on a slow and busy PC only a clearly later answer counts', () => {
  const b = (ms) => [{ route: '/songs', name: 'Play', at: 'button.play', ms }];
  assert.equal(slower(b(40), b(300), true).out.length, 0); assert.equal(slower(b(40), b(700), true).out.length, 1);
});
