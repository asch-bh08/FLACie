// 4h3: the measured numbers come out of the benchmark file as they stand there, and what got worse is said. 24 Dec.
import test from 'node:test';
import assert from 'node:assert/strict';
import { benchFrom, kindOf, readProgress, toolsFrom, verdict } from '../bench-read.mjs';

test('better, worse or no clear difference: lower is better, more tests passed is better, overlap says nothing', () => {
  for (const [b, a, k, want] of [['900 ms', '400 ms', 'start', 'better'], ['400 ms', '900 ms', 'start', 'worse'], ['1.2 s', '900 ms', 'open', 'better'], ['364 to 378 MB', '370 to 390 MB', 'memory', 'worse'], ['300 to 400 ms', '350 ms', 'start', 'same'],
    ['822 KB, 208 requests', '500 KB, 100 requests', 'open', 'better'], ['822 KB, 100 requests', '500 KB, 208 requests', 'open', 'same'], ['100 tests', '120 tests', 'tests', 'better'], ['120 tests', '100 tests', 'tests', 'worse'],
    ['1 GB', '900 MB', 'memory', 'better'], ['300 ms', '200 ms, within the spread', 'start', 'same'], [null, '200 ms', 'start', null], ['200 ms', null, 'start', null], ['5 MB', '200 ms', 'other', null], ['yes', 'no', 'other', null]]) assert.equal(verdict(b, a, k), want, `${b} -> ${a}`);
});

test('what was measured is sorted by kind', () => {
  assert.deepEqual(['Cold start', 'Memory after 10 pages', 'Album drawn', 'Tests that passed', 'Size problems left', 'Frames late while scrolling', 'Anything else'].map((x) => kindOf(x)), ['start', 'memory', 'open', 'tests', 'size', 'scroll', 'other']);
});

const MD = `# Benchmarks

## Website, 22 Dec

Measured on a GitHub machine, before = the version of 20 Dec, after = the newest.

| What | Before | After |
|---|---|---|
| Cold start | 900 ms | **400 ms** |
| Memory | 100 MB | 140 MB |

## Phone app, 23 Dec

On the emulator, before = b100.1, just built, after = b101.2.

| What | Before | After |
|---|---|---|
| Cold start | | 2 s |

## A list without numbers

| Name | Why |
|---|---|
| x | y |
`;
test('a table in the file shows by itself with its version, date and device; a missing number stays missing', () => {
  const v = benchFrom(MD); assert.equal(v.length, 2);
  const web = v.find((x) => x.app === 'web'), phone = v.find((x) => x.app === 'phone'); assert.equal(web.name, '22 Dec');
  assert.deepEqual(web.rows.map((r) => [r.kind, r.before, r.after, r.says]), [['start', '900 ms', '400 ms', 'better'], ['memory', '100 MB', '140 MB', 'worse']]); assert.match(web.rows[0].on, /22 Dec, GitHub machine/);
  assert.equal(phone.name, 'b101.2'); assert.equal(phone.rows[0].was, 'b100.1'); assert.equal(phone.rows[0].before, null); assert.equal(phone.rows[0].says, null); assert.match(phone.rows[0].on, /23 Dec, emulator/);
  const more = benchFrom(`${MD}\n## Website, 24 Dec\n\nOn the NUC.\n\n| What | Before | After |\n|---|---|---|\n| Home drawn | 500 ms | 450 ms |\n`); assert.equal(more.length, 3); assert.equal(more.at(-1).name, '24 Dec');
});

test('the size check\'s list is counted, not quoted', () => {
  const [v] = benchFrom('', '# known on 2026-12-22\nhome 390 cut\n\nalbum 320 small\n'); assert.equal(v.rows[0].after, '2'); assert.equal(v.rows[0].kind, 'size'); assert.equal(v.name, '22 Dec');
});

test('the real files give numbers, and missing files give nothing', () => {
  const r = readProgress(); assert.ok(r.versions.some((v) => v.app === 'web' && v.rows.length)); assert.ok(r.versions.some((v) => v.app === 'phone' && v.rows.length));
  assert.ok(r.versions.flatMap((v) => v.rows).every((x) => x.on && x.what && (x.before || x.after))); assert.deepEqual(readProgress('C:/not/there'), { versions: [], tools: [] }); assert.deepEqual(toolsFrom(''), []);
});

test('how big a jump is, in words; nothing is claimed where there is no clear difference (4i2)', async () => {
  const { jump } = await import('../bench-read.mjs'); const of = (b, a, k = 'open') => jump(b, a, verdict(b, a, k), k);
  for (const [b, a, want] of [['1.50 s (1.47 to 1.67)', '1.41 s (1.37 to 1.45)', '6% quicker'], ['107 ms', '5 ms (it was 296 on 22 Dec)', '21x faster'], ['4.8 MB', '0.2 MB', '24x less'], ['about 380', 'about 90', '4.2x less'], ['200, all the time', "0 (200 only in a song's first 10 seconds)", 'Gone'], ['143 ms', '193 ms: slower', '35% slower'], ['300 to 400 ms', '350 ms', null], [null, '5 ms', null]]) assert.equal(of(b, a), want, `${b} => ${a}`);
});

test('a table without a Before column whose row says slower is read, and the real benchmarks file too', () => {
  const [v] = benchFrom('# B\n\n## Phone, 28 Dec\n\n| What | Now |\n|---|---|\n| Scrolling Home | 500 ms: **slower** |\n'); assert.equal(v.rows[0].says, 'worse'); assert.equal(v.rows[0].by, null);
  assert.ok(readProgress().versions.length > 0);
});
