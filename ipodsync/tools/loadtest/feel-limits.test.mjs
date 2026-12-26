// node --test: the phone's limits (1q4) fail a build that got slower, and never the machine's own ups and downs
import test from 'node:test';
import assert from 'node:assert/strict';
import { beside } from './feel.mjs';
const m = (o) => new Map(Object.entries(o).map(([k, all]) => [k, { all, unit: 'ms' }]));
const over = (b, a) => beside(m(b), m(a)).filter((r) => r.over).map((r) => r.what);
test('clearly slower fails', () => assert.deepEqual(over({ 'open Songs': [250, 280, 300] }, { 'open Songs': [420, 450, 500] }), ['open Songs']));
test('slower in the middle, but its readings lie among the old ones: not a fault', () => assert.deepEqual(over({ x: [250, 280, 600] }, { x: [420, 450, 500] }), []));
test('a little slower stays under the limit', () => assert.deepEqual(over({ x: [250, 255, 260] }, { x: [300, 310, 320] }), []));
test('a number read once needs half more', () => { assert.deepEqual(over({ mem: [200] }, { mem: [290] }), []); assert.deepEqual(over({ mem: [200] }, { mem: [310] }), ['mem']); });
test('the frames of a scroll have no limit, and what was not measured is left out', () => { const r = beside(m({ 'scroll Home, late frames': [10], y: [null] }), m({ 'scroll Home, late frames': [90], y: [5] })); assert.equal(r.length, 1); assert.equal(r[0].most, null); assert.equal(r[0].over, false); });
