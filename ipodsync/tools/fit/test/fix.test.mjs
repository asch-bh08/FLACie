import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { tries, better, moved, unhurt, place, write } from '../fix.mjs';

const fix = { what: 'height', group: 'div.tools', unit: 'button.tool.big', want: 36 };
test('a line of CSS only for parts that have a class', () => {
  assert.deepEqual(tries(fix), ['.tools .tool.big { height: 36px; min-height: 0; }']);
  assert.deepEqual(tries({ ...fix, unit: 'button' }), []); assert.deepEqual(tries(undefined), []);
  assert.equal(tries({ ...fix, what: 'gap', want: 8 }).length, 2);
});
test('it helped only when the fault is gone and no other has come', () => {
  const a = { kind: 'unequal', detail: 'x is 40px high' }, b = { kind: 'cut-off', detail: 'y' };
  assert.equal(better([a, b], [b], a), true); assert.equal(better([a], [], a), true);
  assert.equal(better([a], [{ ...a, detail: 'x is 38px high' }], a), false); assert.equal(better([a], [b], a), false);
});
test('it goes after the last rule of its own class, never into an @media', () => {
  const css = '.tools { gap: 8px; }\n.toolset { color: red; }\n@media (max-width: 600px) {\n  .tools { gap: 4px; }\n}\n';
  assert.deepEqual(place([['a.css', '.other { }'], ['b.css', css]], '.tools .tool { height: 1px; }'), { file: 'b.css', at: 20 });
  assert.equal(place([['b.css', css]], '.none { height: 1px; }'), null);
});
test('written once, line ends kept', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'fitfix-')), f = path.join(d, 'a.css'); fs.writeFileSync(f, '.tools { gap: 8px; }\r\n.x { }\r\n');
  const r = tries(fix)[0]; assert.equal(write(d, [r, r]).length, 1);
  const t = fs.readFileSync(f, 'utf8'); assert.equal(t.split(r).length, 2); assert.match(t, /8px; \}\r\n\.tools \.tool\.big .*\r\n\.x/); fs.rmSync(d, { recursive: true });
});
test('over a whole run: better somewhere, worse nowhere', () => {
  const a = { page: 'home', state: '1-bar', size: '360x740', kind: 'unequal', detail: 'x is 40px high' }, b = { ...a, page: 'np' }, c = { ...a, size: '844x390' };
  assert.equal(!!unhurt([a, b], [b]), false); assert.equal(!!unhurt([a, b], [b, c]), true); assert.equal(!!unhurt([a], [a]), true); assert.equal(!!unhurt([a, b], [{ ...b, detail: 'x is 41px high' }]), false);
});
test('the odd one may change on a screen where its row wraps too, to the size of its neighbours there', () => {
  const wide = '/account|false|1440x900|div.stats|0', small = '/account|false|320x568|div.stats|0', wrong = new Map([['/account|false|1440x900|div.stats', [{ what: 'height', want: 87 }]]]);
  const now = new Map([[wide + '|0', [200, 87]], [wide + '|1', [200, 64]], [wide + '|2', [200, 87]], [small + '|0', [130, 87]], [small + '|1', [130, 64]]]);
  const to = (a, b) => new Map([[wide + '|0', [200, 87]], [wide + '|1', [200, 87]], [wide + '|2', [200, 87]], [small + '|0', [130, a]], [small + '|1', [130, b]]]);
  assert.equal(!!moved(now, to(87, 87), wrong), false); assert.equal(!!moved(now, to(87, 100), wrong), true); assert.equal(!!moved(now, to(100, 100), wrong), true);
});
test('only the odd one may change, never what was right', () => {
  const low = '/car|false|844x390|div.row', row = '/car|false|360x740|div.row', now = new Map([[row + '|0|0', [80, 60]], [row + '|0|1', [80, 110]], [low + '|0|1', [80, 96]]]), wrong = new Map([[row, [{ what: 'height', want: 110 }]]]);
  assert.equal(!!moved(now, new Map([[row + '|0|0', [80, 110]], [row + '|0|1', [80, 110]]]), wrong), false);
  assert.equal(!!moved(now, new Map([[row + '|0|1', [80, 88]]]), wrong), true); assert.equal(!!moved(now, new Map([[low + '|0|1', [80, 110]]]), wrong), true); assert.equal(!!moved(now, new Map([[row + '|0|0', [60, 110]]]), wrong), true);
});
