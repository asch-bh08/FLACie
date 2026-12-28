// node --test ipodsync/tools/fit/test/sizes.test.mjs: the wrong-size checks on boxes made by hand (4t2)
import test from 'node:test';
import assert from 'node:assert/strict';
import { sizeFaults, rowsOf } from '../sizes.mjs';

const btn = (x, y, w = 40, h = 40, more = {}) => ({ n: `button.k "${x},${y}"`, kind: 'button.k.', sel: 'button.k', x, y, w, h, icon: true, pic: false, ...more });
const page = (units, more = {}) => ({ vw: 390, vh: 800, np: false, fits: false, area: { x: 0, y: 0, w: 390, h: 800 }, pics: [], words: [], leaves: [], tokens: {}, groups: [{ n: 'div.row', sel: 'div.row', side: false, x: 0, y: 0, w: 390, h: 40, units }], ...more });
const kinds = (b) => sizeFaults(b).map((f) => f.kind);

test('an even row of equal buttons is fine', () => assert.deepEqual(kinds(page([btn(0, 0), btn(48, 0), btn(96, 0), btn(144, 0)])), []));
test('one gap off the usual one', () => assert.deepEqual(kinds(page([btn(0, 0), btn(48, 0), btn(96, 0), btn(156, 0)])), ['uneven-gap']));
test('one button higher than its row', () => assert.deepEqual(kinds(page([btn(0, 0), btn(48, 0), btn(96, 0, 40, 48)])), ['unequal']));
test('icon buttons thrown over the whole width', () => assert.deepEqual(kinds(page([btn(0, 0), btn(170, 0), btn(340, 0)])), ['spread-row']));
test('a list with one row further down', () => assert.deepEqual(kinds(page([btn(0, 0, 300), btn(0, 48, 300), btn(0, 96, 300), btn(0, 156, 300)])), ['uneven-gap']));
test('things laid over each other on purpose are no list', () => assert.deepEqual(kinds(page([btn(0, 0, 300), btn(0, 30, 300), btn(0, 60, 300), btn(0, 110, 300)])), []));
test('something that is no button ends the run', () => assert.equal(rowsOf([btn(0, 0), { other: true, x: 48, y: 0, w: 10, h: 10 }, btn(96, 0)]).length, 2));
const cover = (w) => ({ pics: [{ n: 'img.cover', x: (390 - w) / 2, y: 100, w, h: w, side: false }], leaves: [{ n: 'img.cover', x: (390 - w) / 2, y: 100, w, h: w }, { n: 'button.play', x: 160, y: 700, w: 70, h: 60, ctrl: true }], fits: true, groups: [] });
test('Now Playing: a small cover beside empty room', () => assert.ok(kinds(page([], { np: true, ...cover(180) })).includes('small-cover')));
test('Now Playing: a cover as wide as the window is fine', () => assert.ok(!kinds(page([], { np: true, ...cover(350) })).includes('small-cover')));
test('on other pages the grid decides a cover\'s size', () => assert.ok(!kinds(page([], cover(180))).includes('small-cover')));
test('the main button of a row may be bigger, with a class of its own', () => {
  const main = (w) => btn(48, 0, w, 40, { sel: 'button.k.play' });
  assert.deepEqual(kinds(page([btn(0, 0), main(60), btn(116, 0)])), []); assert.deepEqual(kinds(page([btn(0, 0), main(30), btn(86, 0)])), ['unequal']);
  assert.equal(sizeFaults(page([btn(0, 0), main(30), btn(86, 0)]))[0].fix.own, true);
});
