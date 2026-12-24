import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { ALWAYS, waiting } from '../task.mjs';

const tools = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const world = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'squad-task-')); const go = (f, ...a) => spawnSync(process.execPath, [path.join(tools, f), ...a], { encoding: 'utf8', env: { ...process.env, SQUAD_WORKTREE: d, SQUAD_MAIN: '', SQUAD_SHOT_DIR: '' } }); return { d, go }; };

test('an item is not done without its checklist, nor with the phone half open', () => {
  const { d, go } = world();
  assert.match(go('done.mjs', '3x1', 'live').stderr, /no checklist/);
  assert.equal(go('task.mjs', 'start', '3x1', 'The button', 'The list').status, 0);
  const n = 2 + ALWAYS.length;
  for (let i = 1; i <= n; i++) assert.equal(go('task.mjs', 'tick', '3x1', String(i), 'web', 'spec 3x1-button').status, 0);
  assert.deepEqual(waiting(d), [{ id: '3x1', of: n, web: n, phone: 0 }]);
  const r = go('done.mjs', '3x1', 'live'); assert.equal(r.status, 1); assert.match(r.stderr, new RegExp(`NOT DONE, ${n} open`)); assert.match(r.stderr, /1\. The button: phone/);
  for (let i = 1; i <= n; i++) go('task.mjs', 'tick', '3x1', String(i), 'phone', 'emulator walk list-android');
  assert.deepEqual(waiting(d), []);
  assert.match(go('done.mjs', '3x1', 'live').stderr, /no main checkout here/); // past the gate
  fs.rmSync(d, { recursive: true, force: true });
});
test('empty words are no proof', () => {
  const { d, go } = world(); go('task.mjs', 'start', '3x1', 'The button');
  for (const w of ['done', 'works fine', 'none: later', 'none: not yet done', 'none:']) assert.equal(go('task.mjs', 'tick', '3x1', '1', 'phone', w).status, 1, w);
  assert.equal(go('task.mjs', 'tick', '3x1', '1', 'phone', 'none: hovering needs a mouse').status, 0);
  fs.rmSync(d, { recursive: true, force: true });
});
test('the fast lane: two checks at the end, at most five parts, and still nothing done while a side is open', () => {
  const { d, go } = world(); assert.match(go('task.mjs', 'start', '3x1', '--small', 'The row').stdout, /3x1: web 0 of 3/); assert.match(go('done.mjs', '3x1', 'live').stderr, /NOT DONE, 6 open/);
  assert.equal(go('task.mjs', 'start', '3x2', '--small', 'a', 'b', 'c', 'd', 'e', 'f').status, 1); assert.equal(go('task.mjs', 'start', '3x3', '--small').status, 1); fs.rmSync(d, { recursive: true, force: true });
});
test('which pages changed: from the table of the size check, per ask, never from a file every page shares (4h0)', async () => {
  const { pagesFrom } = await import('../pages-read.mjs'); const log = '@200 Album: calmer top (4e9)\n\nipodsync/src/FLACie.Server/Components/Pages/Album.razor\nipodsync/src/FLACie.Server/wwwroot/app.css\n@100 Search on the phone\n\nandroid/app/src/main/java/app/SearchUi.kt\n';
  assert.deepEqual(pagesFrom(log), [{ kind: 'web', page: 'albums', at: 200000, ids: ['4e9'] }, { kind: 'web', page: 'album', at: 200000, ids: ['4e9'] }, { kind: 'phone', page: 'search', at: 100000, ids: [] }]);
  assert.equal(pagesFrom(Array.from({ length: 9 }, (_, i) => `@${i} x\n\nandroid/SearchUi.kt`).join('\n')).length, 5); assert.deepEqual(pagesFrom(''), []);
});
