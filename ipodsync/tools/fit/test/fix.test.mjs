import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { tries, better, place, write } from '../fix.mjs';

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
