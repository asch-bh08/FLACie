import test from 'node:test';
import assert from 'node:assert/strict';
import { changedTiles, named, summary } from '../look-diff.mjs';

test('a square that moves by itself, and the ones around it, do not count', () => {
  assert.deepEqual(changedTiles([0, 11, 12, 25, 39], [12], 10), [0, 25, 39].filter((t) => ![1, 2, 3, 11, 12, 13, 21, 22, 23].includes(t)));
  assert.deepEqual(changedTiles([19, 20], [10], 10), [19]);   // the row's end is not a neighbour of the next row's start
});
test('a picture says its page, state and size', () => {
  assert.deepEqual(named('np-lyrics-4-np-390x844.png'), { page: 'np-lyrics', state: '4-np', size: '390x844' });
  assert.deepEqual(named('playlist-edit-3-bar-again-S22-360x780.png'), { page: 'playlist-edit', state: '3-bar-again', size: 'S22-360x780' });
  assert.equal(named('broke-x.png'), null);
});
test('what nobody asked for comes first', () => {
  const s = summary([{ page: 'home', state: '1-bar', size: '390x844', tiles: 90 }, { page: 'library', state: '1-bar', size: '390x844', tiles: 2 }], { home: '4m1' });
  assert.deepEqual(s.map((p) => [p.page, p.asked]), [['library', ''], ['home', '4m1']]);
});
