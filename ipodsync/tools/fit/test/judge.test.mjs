// node --test ipodsync/tools/fit/test/judge.test.mjs: each of the newer checks on a made-up wrong page (caught) and on a right one (not caught), in a real browser (4t2)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { collectMore, moreFaults, roleFaults, harden, soften, tokenNames } from '../judge.mjs';
import { isKnown, keyOf, readKnown, writeKnown } from '../known.mjs';
import { swap, roleSizes } from '../tokens.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const from = [path.join(here, '../../../tests/web-smoke/node_modules'), 'C:\\FLACie\\ipodsync\\tests\\web-smoke\\node_modules'].find((p) => fs.existsSync(path.join(p, 'playwright')));
const skip = from ? false : 'no Playwright here';

const pic = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const card = (w, h = w, title = 'Blue Hour') => `<a class="card" href="#"><div class="cover" style="width:${w}px;height:${h}px"><img src="${pic}#/art/x?v=3" style="width:100%;height:100%"></div><span class="card-title">${title}</span></a>`;
const doc = (body, extra = '') => `<!doctype html><style>:root{--k-type-title:34px;--k-type-section:26px}body{margin:0;font:15px/1.4 sans-serif}a,button{display:block;min-height:44px;min-width:44px}.grid{display:flex;flex-wrap:wrap;gap:12px}h1{font-size:34px}h2{font-size:26px}${extra}</style><main class="content">${body}</main>`;

const RIGHT = doc(`<h1>Albums</h1><h2>New</h2><div class="grid">${[1, 2, 3, 4].map(() => card(150)).join('')}</div><button>Play</button><p class="note">Some words.</p>
  <div class="list">${[1, 2, 3, 4].map((i) => `<p class="line" style="margin:0 0 8px">line ${i}</p>`).join('')}</div>`);
const WRONG = doc(`<h1 style="font-size:41px">Albums</h1><div class="grid">${card(150)}${card(150)}${card(150)}${card(120)}${card(150, 120)}</div>
  <div class="one">${card(400)}</div>
  <button style="min-height:0;min-width:0;width:38px;height:38px">x</button><button style="min-height:0;min-width:0;width:38px;height:38px">x</button>
  <div style="width:70px;overflow:hidden;white-space:nowrap"><span class="cutme">words that do not fit in here</span></div>
  <div style="height:20px"><span style="display:block">first line of words</span></div><div style="margin-top:-12px"><span style="display:block">second line of words</span></div>
  <div class="list">${[8, 8, 30, 8, 8].map((m, i) => `<p class="line" style="margin:0 0 ${m}px">line ${i}</p>`).join('')}</div>`);

let browser, page;
const judge = async (html, w = 800, touch = true) => {
  await page.setViewportSize({ width: w, height: 900 }); await page.setContent(html); await page.waitForLoadState('load');
  return moreFaults(await page.evaluate(collectMore, { np: false, touch, tokens: tokenNames }));
};
test.before(async () => { if (skip) return; const { chromium } = createRequire(path.join(from, 'x.js'))('playwright'); browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}); page = await browser.newPage(); });
test.after(() => browser?.close());

test('a right page has none of them', { skip }, async () => assert.deepEqual(await judge(RIGHT), []));
test('a wrong page has each of them', { skip }, async () => {
  const got = await judge(WRONG), kinds = new Set(got.map((f) => f.kind));
  for (const k of ['small-target', 'cover-size', 'cover-shape', 'cover-blurry', 'text-token', 'text-clipped', 'text-overlap', 'uneven-rows']) assert.ok(kinds.has(k), `${k} not caught: ${JSON.stringify(got)}`);
});
test('without a finger a 38 px button is fine', { skip }, async () => assert.ok(!(await judge(WRONG, 800, false)).some((f) => f.kind === 'small-target')));
test('long names are caught where the box cuts them, and the page is put back', { skip }, async () => {
  const html = doc(`<div style="width:300px;height:22px;overflow:hidden"><span class="card-title">Blue Hour</span></div><span class="card-sub">12 songs</span>`);
  assert.deepEqual(await judge(html, 360), []);
  await page.evaluate(harden, { state: 'long', np: false });
  assert.match(await page.locator('.card-sub').textContent(), /^1234567 songs$/);
  assert.ok(moreFaults(await page.evaluate(collectMore, { np: false, touch: true, tokens: tokenNames })).some((f) => f.kind === 'text-clipped'));
  await page.evaluate(soften);
  assert.equal(await page.locator('.card-title').textContent(), 'Blue Hour');
});

test('one role in two sizes on two pages', () => {
  const s = (p, fs) => ({ page: p, size: 'a', role: 'h2', fs });
  assert.deepEqual(roleFaults([s('home', 26), s('albums', 26), s('radio', 26)]), []);
  assert.deepEqual(roleFaults([s('home', 26), s('albums', 26), s('radio', 22)]).map((f) => [f.page, f.kind]), [['radio', 'text-role']]);
});
test('known faults: numbers do not matter, another one is new', () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'fit-')), 'b.txt'), f = { kind: 'cover-size', detail: 'div.cover "A" is 120x120, the others beside it 150x150' };
  assert.equal(writeKnown(file, [f, { kind: 'broke', detail: 'x' }]), 1);
  assert.ok(readKnown(file).has(keyOf({ ...f, detail: 'div.cover "A" is 90x90, the others beside it 100x100' })));
  assert.ok(!readKnown(file).has(keyOf({ ...f, detail: 'div.cover "B" is 120x120, the others beside it 150x150' })));
});
test('a heading that grows with the window is known between its two ends, not outside them', () => {
  const known = new Map([["text-token | h2.x is 24-34px, none of the app's text sizes", 'why']]);
  const f = (sel, px) => ({ kind: 'text-token', detail: `${sel} "A" is ${px}px, none of the app's text sizes` });
  assert.deepEqual([24, 25, 34, 23, 35].map((px) => isKnown(known, f('h2.x', px))), [true, true, true, false, false]);
  assert.ok(!isKnown(known, f('h2.y', 28)));
});
test('a number becomes its role token only where the rule names the role', () => {
  const sizes = roleSizes([':root { --k-type-meta: 13px; --k-type-meta-family: Archivo; --k-type-title: 34px; }']);
  const right = '.a { font-size: 13px; }\n.b { font-family: var(--k-type-meta-family); font-size: 14px; }\n.c { font: 600 13px/1.3 var(--k-type-title-family), serif; }';
  assert.deepEqual(swap(right, sizes).changes, []);
  const wrong = '.a { font-family: var(--k-type-meta-family); font-size: 13px; }\n.b { font: 600 34px/1.05 var(--k-type-title-family), serif; }';
  assert.equal(swap(wrong, sizes).text, '.a { font-family: var(--k-type-meta-family); font-size: var(--k-type-meta); }\n.b { font: 600 var(--k-type-title)/1.05 var(--k-type-title-family), serif; }');
});
