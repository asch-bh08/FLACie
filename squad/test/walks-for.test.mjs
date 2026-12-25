// The rules of the phone walks that run by themselves (4k4). Run by web-smoke.yml at every push, so a walk that is renamed or a screen that moves is seen.
import test from 'node:test'; import assert from 'node:assert'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { MOST, NOT_ALONE, PARTS, SCREENS, WALK, every, lastWalked, walksFor, walksOf, walksOnDisk } from './walks-for.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..'), app = 'android/app/src/main/java/com/ipodemu/', disk = walksOnDisk();
const files = fs.readdirSync(path.join(root, 'android/app/src'), { recursive: true }).map((f) => '/android/app/src/' + String(f).replaceAll('\\', '/'));

test('every walk the table names is there and can run alone, and every row still knows a file', () => {
  for (const [r] of SCREENS) assert.ok(files.some((f) => r.test(f)), `no file for ${r}`);
  for (const f of files.filter((x) => x.endsWith('.kt'))) for (const w of walksOf(f.slice(1)) ?? []) { assert.ok(disk.includes(w.split(' ')[0]), `${w} (${f})`); assert.ok(!NOT_ALONE[w.split(' ')[0]], w); }
  for (const w of [...Object.keys(NOT_ALONE), ...Object.keys(PARTS)]) assert.ok(disk.includes(w), w);
});
test('the night: every walk that can judge by itself, each part once', () => {
  const all = every(); assert.equal(new Set(all).size, all.length); assert.ok(all.every((w) => WALK.test(w))); assert.ok(all.length <= 256, 'GitHub starts no more than 256');
  for (const w of disk) assert.equal(all.some((x) => x.split(' ')[0] === w), !NOT_ALONE[w], w);
});
test('a change: the closest walks first, a changed walk itself, at most six, the rest named for the night', () => {
  assert.deepEqual(walksFor([app + 'player/DevicesUi.kt']).run, ['devices-android.mjs', 'phone-bits-android.mjs --parts profile,search,device,cover']);
  assert.equal(walksFor(['ipodsync/tools/loadtest/car-android.mjs', app + 'player/DevicesUi.kt']).run[0], 'car-android.mjs');
  const many = walksFor(files.filter((f) => /\/player\/\w+\.kt$/.test(f)).map((f) => f.slice(1))); assert.equal(many.run.length, MOST); assert.ok(many.later.length > 0);
  assert.deepEqual(walksFor([app + 'player/NobodyKnowsUi.kt']), { run: ['smoke-android.mjs'], later: [], unknown: [app + 'player/NobodyKnowsUi.kt'] });
  assert.deepEqual(walksFor(['ipodsync/tools/loadtest/mock.mjs']).run, ['smoke-android.mjs']);
  for (const f of ['android/app/src/test/java/com/ipodemu/XTest.kt', 'android/README.md', 'ipodsync/src/x.cs', 'ipodsync/tools/loadtest/radio-lab.mjs']) assert.deepEqual(walksFor([f]).run, [], f);
});
test('a red walk goes again at the next change, all of them, and none that is gone', () => {
  const red = ['gone-android.mjs', 'car-android.mjs', 'pl-android.mjs', 'dj-android.mjs', 'fit-android.mjs'], r = walksFor([app + 'player/DevicesUi.kt'], { red }).run;
  assert.deepEqual(r, ['car-android.mjs', 'pl-android.mjs', 'dj-android.mjs', 'fit-android.mjs', 'devices-android.mjs', 'phone-bits-android.mjs --parts profile,search,device,cover']);
  const seven = disk.filter((w) => !NOT_ALONE[w] && !/^(devices|phone-bits)/.test(w)).slice(0, 7), s = walksFor([app + 'player/DevicesUi.kt'], { red: seven }).run;
  assert.ok(seven.every((w) => s.includes(w)), 'none forgotten'); assert.ok(s.includes('devices-android.mjs'), 'and the change is still looked at');
});
test('it looks at everything since the last run that walked, not only the last push', async () => {
  const runs = [['cancelled', 'e'], ['failure', 'd'], ['failure', 'c'], ['success', 'b']].map(([conclusion, head_sha], id) => ({ id, conclusion, head_sha }));
  const jobs = async (id) => id === 1 ? [{ name: 'walks / build', conclusion: 'failure' }] : [{ name: 'walks / build', conclusion: 'success' }, { name: 'walks / page-android.mjs --page song-menu', conclusion: 'failure' }, { name: 'walks / car-android.mjs', conclusion: 'success' }];
  assert.deepEqual(await lastWalked(runs, jobs, () => true), { since: 'c', red: ['page-android.mjs --page song-menu'] });
  assert.deepEqual(await lastWalked(runs, jobs, (s) => s === 'b'), { since: 'b', red: [] }); assert.equal(await lastWalked([], jobs, () => true), null);
});
