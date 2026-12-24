// 4h2: the Tasks room. Every open ask with its percent, counted from its checklist on the PC and shown as it came. 24 Dec.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { squad } from './helpers.mjs';
import { howFar } from '../public/links.js';

globalThis.document ??= { querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, createElement: () => ({}) }; globalThis.addEventListener ??= () => {};
const { holder, missing } = await import('../public/tasks.js');

test('what is missing names the side that is not proven', () => {
  assert.deepEqual(missing([['Look', true, true], ['Offline', true, false], ['Big text', false, true], ['Speed', false, false]]), [['Offline', 'phone'], ['Big text', 'web'], ['Speed', 'web and phone']]);
  assert.deepEqual(missing(undefined), []);
});

test('who has it: the account at work, one that stopped, one that left it, nobody', () => {
  const called = (a) => a.label, acc = (more) => ({ accounts: [{ id: 'a1', label: 'One', item: '4h2', state: 'working', ...more }] });
  assert.equal(holder({ id: '4h2' }, acc(), called), 'One is on it');
  assert.equal(holder({ id: '4h2' }, acc({ offline: true }), called), 'One has it, not working now');
  assert.equal(holder({ id: '4h2' }, acc({ state: 'limit' }), called), 'One has it, not working now');
  assert.match(holder({ id: '4h2' }, { accounts: [], grabs: [{ item: '4h2' }] }, called), /Left by its account/);
  assert.match(holder({ id: '4h2', started: true }, { accounts: [] }, called), /nobody is on it now/);
  assert.equal(holder({ id: '4h2' }, null, called), 'Nobody has it yet');
});

test('the checklist and the percent reach the page as counted, and only clean', () => {
  const w = squad().add('a1', 'idle'); w.sync();
  w.s.setBoard('pc1', { groups: [{ name: 'Look', done: 1, far: 50, items: [
    { id: '4h2', name: 'Tasks', state: 'todo', far: 50, parts: { of: 2, web: 1, phone: 1 }, list: [['A\nB', 1, 1], ['C', 0, 0], 'no', [''], ['D', 'yes', true]] },
    { id: '3s3', name: 'A guide', state: 'todo' }, { id: '4h3', name: 'More than all', state: 'todo', far: 900 }] }] });
  const [a, guide, c] = w.s.d.board.groups[0].items;
  assert.equal(a.far, 50); assert.deepEqual(a.list, [['A B', true, true], ['C', false, false], ['D', false, false]]);
  assert.equal(guide.far, undefined); assert.equal(guide.list, undefined); assert.equal(c.far, 100);
});

test('one sum for Home and Tasks', () => {
  assert.equal(howFar({ done: 1, open: 3, far: 100 }), 50); assert.equal(howFar({ done: 0, open: 0 }), 0); assert.equal(howFar({ done: 2, open: 0 }), 100);
  const app = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8'); assert.ok(!/const howFar/.test(app)); assert.match(app, /import \{ howFar/);
});

test('a part says how many of its asks are done, so its bar can be checked', async () => {
  const { partWords } = await import('../public/tasks.js');
  assert.equal(partWords({ done: 3, items: [1, 2] }, 70), '70% \u00b7 3 of 5 done, 2 open'); assert.equal(partWords({ items: [1] }, null), '1 open');
});
