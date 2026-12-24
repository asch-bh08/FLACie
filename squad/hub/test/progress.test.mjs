// 4h3: the Progress room shows what was measured, also what got worse, and says where nothing was measured. 24 Dec.
import test from 'node:test';
import assert from 'node:assert/strict';
import { squad, tmp } from './helpers.mjs';
import { Progress } from '../lib/progress.mjs';

globalThis.document ??= { querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, createElement: () => ({}) }; globalThis.addEventListener ??= () => {};
const { byKind, tally, versionName } = await import('../public/progress.js');

test('a kind nobody measured is named, not left out', () => {
  const l = byKind([{ kind: 'start', what: 'Cold start' }]); assert.deepEqual(l.map(([n, r]) => [n, r.length]), [['Start', 1], ['Opening a page', 0], ['Scrolling', 0], ['Memory', 0], ['Tests passed', 0], ['Size problems', 0]]);
  assert.deepEqual(tally([{ says: 'worse' }, { says: 'better' }, { says: 'better' }, { says: null }]), [['better', 2], ['worse', 1]]); assert.equal(versionName({ app: 'phone', name: 'b101.2' }), 'Beta, b101.2');
});

test('what the PC sends is cleaned, kept over a restart, and left alone when nothing comes', () => {
  const dir = tmp(), w = squad({ dir }), p = new Progress({ squad: w.s, dataDir: dir }); let told = 0; w.s.onChange = () => { told++; };
  const row = { kind: 'start', what: 'Cold\nstart', before: '900 ms', after: null, on: '22 Dec, NUC', says: 'great', extra: 'x' };
  p.set({ versions: [{ app: 'web', name: '22 Dec', rows: [row, { kind: 'rm', what: 'x' }, null, { kind: 'start' }] }, { app: 'else', name: 'x', rows: [] }, 'no'], tools: [{ day: '22 Dec', built: 'A tool' }, 7] });
  const v = p.view(); assert.equal(v.versions.length, 1); assert.equal(v.versions[0].rows.length, 1); const r = v.versions[0].rows[0]; assert.equal(r.what, 'Cold start'); assert.equal(r.after, null); assert.equal(r.says, null); assert.ok(!('extra' in r)); assert.equal(v.tools.length, 1);
  p.set(undefined); p.set('x'); p.set({ versions: 'x' }); assert.equal(p.view().versions.length, 1); const n = told; p.set({ versions: v.versions, tools: v.tools }); assert.equal(told, n); // the same again tells nobody
  p.file.flush(); assert.equal(new Progress({ squad: w.s, dataDir: dir }).view().versions[0].name, '22 Dec');
});

test('what got worse stands on top with its version, and website and beta come in turns, newest first', async () => {
  const { gotWorse, inTurns } = await import('../public/progress.js');
  const v = (app, name, ...says) => ({ app, name, rows: says.map((s) => ({ what: `${name} ${s}`, says: s })) }), all = [v('web', '1', 'worse'), v('web', '2', 'better'), v('phone', 'b1', 'better', 'worse')];
  assert.deepEqual(gotWorse(all).map((r) => r.from), ['Beta, b1', 'Website, 1']); assert.deepEqual(inTurns(all).map((x) => x.name), ['2', 'b1', '1']);
});
