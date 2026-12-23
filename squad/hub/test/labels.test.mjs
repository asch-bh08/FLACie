// Words on the Hub that must stay true (4c6).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { squad, tmp } from './helpers.mjs';
import { Report } from '../lib/report.mjs';
import { Review } from '../lib/review.mjs';
import { ago, resets } from '../public/ui.js';
import { whereWords } from '../public/review.js';

const at = (min) => new Date(Date.now() + min * 60_000).toISOString();
test('one day is a day', () => { assert.equal(ago(at(-25 * 60)), '1 day ago'); assert.equal(ago(at(-49 * 60)), '2 days ago'); });
test('a reset that has passed is not counted down to, unless the account still waits for it', () => {
  assert.equal(resets('working', at(-1)), ''); assert.equal(resets('idle', null), ''); assert.equal(resets('limit', at(-1)), 'Back in any minute'); assert.match(resets('working', at(30)), /^The 5 hours start again in \d+ min$/);
});
test('a change says it is finished when the list has ticked it, also one the report never saw, and nobody is said to be on an open one', () => {
  const dir = tmp(), w = squad({ dir }); w.add('a1', 'idle'); w.sync();
  const report = new Report({ squad: w.s, dataDir: dir, now: () => w.clock.t }), r = new Review({ squad: w.s, report, dataDir: dir, now: () => w.clock.t });
  for (const item of ['3a1', '3a2', '3a3']) report.put({ account: 'a1', item, kind: 'web', name: `page${item}`, side: 'after', type: 'image/jpeg', img: Buffer.alloc(10) });
  w.s.d.board = { groups: [], recent: [{ id: '3a1', name: 'One', where: 'live', dropped: false }, { id: '3a2', name: 'Two', where: null, dropped: false }] };
  const words = Object.fromEntries(r.view().map((x) => [x.id, whereWords(x)])); assert.deepEqual(words, { '3a1': 'live', '3a2': 'Finished', '3a3': 'Not finished yet' });
});
test('an answered pick is not said to be in the works', () => { const h = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8'); assert.match(h, /data-head="picked"[^>]*>Answered, not <i>built<\/i>/); assert.doesNotMatch(h, /being <i>built/); });
