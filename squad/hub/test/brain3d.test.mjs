// The 3D Brain in a real browser, under the Hub's own Content-Security-Policy. Skipped where Playwright is not installed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { serve } from './demo/serve.mjs';

let chromium = null;
try { ({ chromium } = createRequire(new URL('../../../ipodsync/tests/web-smoke/x.js', import.meta.url))('playwright')); } catch { /* not on this machine */ }
const PC = { viewport: { width: 1440, height: 900 } }, PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
const overlaps = () => { // names that show, two on top of each other
  const t = [...document.querySelectorAll('.b3-tag')].filter((e) => e.style.visibility !== 'hidden' && e.style.opacity !== '0').map((e) => [e.textContent, e.getBoundingClientRect()]), bad = [];
  for (let i = 0; i < t.length; i++) for (let j = i + 1; j < t.length; j++) { const [a, b] = [t[i][1], t[j][1]]; if (a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1) bad.push(`${t[i][0]} / ${t[j][0]}`); }
  const box = document.querySelector('.b3-stage').getBoundingClientRect(); for (const [n, r] of t) if (r.left < box.left || r.right > box.right + 1 || r.top < box.top || r.bottom > box.bottom + 1) bad.push(`${n} leaves the page`);
  return { n: t.length, bad };
};

test('3D brain', { skip: !chromium && 'no Playwright here', timeout: 180000 }, async (t) => {
  const s = await serve(), b = await chromium.launch({ args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] }); t.after(async () => { await b.close(); await s.close(); });
  const open = async (ctx, q = '') => {
    const p = await (await b.newContext(ctx)).newPage(), errors = []; p.on('console', (m) => m.type() === 'error' && errors.push(m.text())); p.on('pageerror', (e) => errors.push(String(e)));
    await p.goto(`${s.url}/demo/brain3d.html?q=1${q}`); await p.waitForSelector('.b3[data-shape=real]'); await p.waitForTimeout(3000); return { p, errors };
  };
  const ready = (p) => p.waitForSelector('.b3[data-ready="1"]', { timeout: 15000 });

  for (const [name, ctx] of [['PC', PC], ['phone', PHONE]]) await t.test(`${name}: names never sit on each other or leave the page`, async () => {
    const { p, errors } = await open(ctx);
    for (const mode of ['agents', 'notes']) {
      await p.evaluate((m) => window.brain.setMode(m), mode); await p.waitForTimeout(1800); let most = 0;
      for (let i = 0; i < 6; i++) { const o = await p.evaluate(overlaps); assert.deepEqual(o.bad, [], `${mode}, look ${i}`); most = Math.max(most, o.n); await p.locator('.b3-stage').focus(); await p.keyboard.press('ArrowLeft'); await p.waitForTimeout(500); }
      assert.ok(most >= 3, `${mode}: ${most} names`); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no sideways scroll');
    }
    assert.deepEqual(errors, []);
  });

  await t.test('dots keep apart in both shapes, also with many notes', async () => {
    for (const more of ['', '&many=300']) {
      const { p } = await open(PC, `&mode=notes${more}`);
      for (const shape of ['Links', 'Tree']) {
        await p.click(`.b3-top >> text=${shape}`); await p.waitForTimeout(300); await p.locator('.b3-stage').focus(); await p.evaluate(() => window.brain.select(window.notes[0].path)); await ready(p);
        const bad = await p.evaluate(() => { const n = window.brain.look().nodes; let k = 0; for (let i = 0; i < n.length; i++) for (let j = i + 1; j < n.length; j++) if (Math.hypot(...n[i].p.map((v, m) => v - n[j].p[m])) < n[i].r + n[j].r) k++; return k; }); assert.equal(bad, 0, `${shape}${more}`);
        await p.keyboard.press('Escape');
      }
    }
  });

  await t.test('a click shows what it is, and its buttons call the Hub', async () => {
    const { p, errors } = await open(PC), calls = () => p.evaluate(() => window.calls), tap = async (id) => { const n = await p.evaluate((i) => window.brain.look().nodes.find((x) => x.id === i), id), r = await p.locator('.b3-canvas').boundingBox(); await p.mouse.click(r.x + n.x, r.y + n.y); await ready(p); };
    await tap('a2'); assert.equal(await p.textContent('.b3-card h3'), 'Account 2'); await p.click('.b3-card >> text=Open chat'); await p.fill('.b3-say input', 'hello'); await p.click('.b3-say button');
    await p.evaluate(() => window.brain.select('a1/h1')); await ready(p); await p.click('.b3-card >> text=Open its chat');
    assert.deepEqual(await calls(), [['openAccount', 'a2'], ['send', 'a2', 'hello'], ['openHelper', 'a1', 'h1']]);
    await p.click('.b3-top >> text=Notes'); await p.waitForTimeout(1500); await p.keyboard.press('Escape'); await ready(p).catch(() => {}); await tap('CLAUDE.md'); assert.equal(await p.textContent('.b3-card h3'), 'How we work');
    await p.click('.b3-card .main'); assert.deepEqual((await calls()).at(-1), ['openNote', 'CLAUDE.md']);
    await p.click('text=Show only this and its links'); assert.ok(await p.isVisible('text=Show all notes'));
    await p.click('.b3-whole'); await p.fill('input[type=search]', 'radio'); await p.waitForTimeout(400); const found = await p.locator('.b3-list [data-id]').allTextContents(); assert.ok(found.length > 2 && found.every((x) => /radio/i.test(x)));
    await p.locator('.b3-list [data-id]').first().focus(); await p.keyboard.press('Enter'); assert.ok(await p.isVisible('.b3-card')); assert.deepEqual(errors, []);
  });

  await t.test('new steps arrive, nothing breaks when everyone leaves, and it frees the canvas', async () => {
    const { p, errors } = await open(PC); const n = () => p.evaluate(() => window.brain.look().nodes.length), was = await n();
    await p.evaluate(() => { window.state.accounts[1].feed.push({ at: new Date().toISOString(), kind: 'run', text: 'One more' }); window.brain.update(); }); assert.equal(await n(), was + 1);
    await p.evaluate(() => { window.state.accounts = []; window.state.lead = null; window.brain.update(); }); await p.waitForTimeout(500); assert.equal(await n(), 0);
    const lost = await p.evaluate(async () => { const c = document.querySelector('.b3-canvas'), g = c.getContext('webgl2'); window.brain.unmount(); window.brain.unmount(); await new Promise((r) => setTimeout(r, 300)); return [g.isContextLost(), document.querySelectorAll('canvas,.b3').length]; }); assert.deepEqual(lost, [true, 0]); assert.deepEqual(errors, []);
  });

  await t.test('no movement when asked for less, and it says so when there is no WebGL', async () => {
    const { p } = await open({ ...PC, reducedMotion: 'reduce' }), look = () => p.evaluate(() => window.brain.look().nodes[0].x), a = await look(); await p.waitForTimeout(700); assert.equal(await look(), a);
    assert.equal(await p.evaluate(async () => { const { mountBrain } = await import('/brain3d.js'); HTMLCanvasElement.prototype.getContext = () => null; const d = document.createElement('div'); try { mountBrain(d, {}); return 'mounted'; } catch { return d.childElementCount; } }), 0);
  });
});
