import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { NOT_WALKED, PAGES } from '../pages.mjs';
import { all, learn, split } from '../split-specs.mjs';

const times = JSON.parse(fs.readFileSync(new URL('../spec-times.json', import.meta.url), 'utf8'));
test('every spec runs on exactly one machine, whatever the number of machines', () => {
  for (const n of [1, 3, 10]) assert.deepEqual(split(all(), n, times).flatMap((p) => p.specs).sort(), all());
});
test('the machines have about the same to do, and a new spec is counted', () => {
  const p = split(all(), 10, times).map((x) => x.secs); assert.ok(Math.max(...p) < 1.15 * Math.min(...p), p.map(Math.round).join(' '));
  assert.equal(split(['new.spec.ts'], 1, {})[0].secs, 30);
});
test('times are read from the list, also for tests a helper file writes', () => {
  const log = '2026Z   \u001b[32m✓\u001b[39m   36 3s6-dj-quiet.spec.ts:6:3 › the DJ button (9.4s)\n2026Z   ✓  151 press-everything.ts:117:7 › press everything (PC) 9z-press-more.spec.ts › /car at PC: pressed (1.5m)\n  ✓  4 3s6-dj-quiet.spec.ts:9:3 › b (600ms)';
  assert.deepEqual(learn(log), { '3s6-dj-quiet.spec.ts': 10, '9z-press-more.spec.ts': 90 });
});
test('every page of the website is in the size check, or left out with a reason', () => {
  const src = new URL('../../../src', import.meta.url), lines = execFileSync('git', ['grep', '-hE', '^@page "', '--', 'FLACie.App/Components/Pages', 'FLACie.Server/Components/Pages'], { cwd: src, encoding: 'utf8' });
  const routes = [...lines.matchAll(/@page "([^"]+)"/g)].map((m) => m[1]); assert.ok(routes.length > 30, `${routes.length} routes found`);
  // a route with a {part} is looked for with any value in it, or by the page's own link (':album')
  const named = { ':album': '/album/x', ':playlist': '/playlist/x', ':playlist-edit': '/playlist/x/edit', ':made': '/made/x' }, walked = PAGES.filter((p) => p.route).map((p) => named[p.route] ?? p.route);
  const missing = routes.filter((r) => !NOT_WALKED[r] && !walked.some((w) => new RegExp('^' + r.replace(/\{[^}]+\}/g, '[^/]+') + '$').test(w)));
  assert.deepEqual(missing, []);
});
