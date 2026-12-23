import test from 'node:test';
import assert from 'node:assert/strict';
import { framesOf, uiMs, openOf, quantile, median, threadMs } from './frame-stats.mjs';

const H = 'Flags,FrameTimelineVsyncId,IntendedVsync,HandleInputStart,SyncQueued,FrameCompleted,';
const list = (...rows) => ['---PROFILEDATA---', H, ...rows, '---PROFILEDATA---'].join('\r\n');
const row = (at, ms, flags = 0) => `${flags},1,${at},${at + 1e6},${at + 1e6 + ms * 1e6},${at + 9e7},`;

test('frames read twice count once, flagged ones not at all', () => {
  const f = framesOf('x\n' + list(row(1e9, 5), row(2e9, 20)) + '\n' + list(row(2e9, 20), row(3e9, 7), row(4e9, 90, 1)));
  assert.deepEqual(f.map((x) => Math.round(uiMs(x))), [5, 20, 7]);
});
test('opening: the longest hold and when the last long frame was done', () => {
  const o = openOf(framesOf(list(row(1e9, 40), row(1.1e9, 5), row(1.2e9, 30), row(1.3e9, 6))));
  assert.equal(Math.round(o.hold), 40); assert.equal(Math.round(o.done), 231);
});
test('quantile and median', () => { assert.equal(quantile([3, 1, 2, 4], .5), 3); assert.equal(median([1, NaN, 3]), 2); assert.ok(Number.isNaN(median([]))); });
test('thread times: the main thread by its id, wherever it stands; exact ones first, ticks without them', () => {
  const st = (id, u, s) => `${id} (a b) S ${Array(10).fill(0).join(' ')} ${u} ${s} 0`;
  assert.deepEqual(threadMs(`other|9000000 1 1|${st(10001, 1, 1)}\nRenderThread|7000000 1 1|${st(10002, 1, 1)}\napp.flacie|5000000 1 1|${st(9999, 1, 1)}`, 9999), { main: 5, render: 7 });
  assert.equal(threadMs(`app.flacie||${st(9, 12, 3)}`, '9').main, 150);
});
