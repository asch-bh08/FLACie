import { test, expect } from '@playwright/test';
import { signIn } from './sharp-helpers';
import { setupDone } from './setup-done';

// 4n4 (26 Dec): what held the page's own thread while something moved on a PC. The numbers are measured with tools/perf/smooth.mjs on a graphics card
// (docs/BENCHMARKS.md); here only the causes, which no test machine is too slow or too busy to see:
// - the player's two blending colours, and what the fitting of Home's columns writes, stay on their own element: handed down, every change styled all below it again
// - the player grows out of the bar and folds back into it with moves the graphics card can do by itself

test('4n4: Home\'s fitting and the player\'s colours are not handed down, and still arrive where they are used', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  if (new URL(page.url()).pathname === '/') await setupDone(page);
  await page.goto('/');
  await page.locator('.htri-tile:visible').first().waitFor({ timeout: 30_000 });
  const got = await page.locator('.home-tri').evaluate((t: HTMLElement) => {
    const v = (e: Element | null, n: string) => e ? getComputedStyle(e).getPropertyValue(n).trim() : 'no element', mid = t.querySelector('.htri-mid')!, was = t.getAttribute('style') ?? '';
    for (const n of ['--grow', '--sink', '--past', '--acts', '--trim', '--tri-top']) t.style.setProperty(n, '7px');
    const r = { row: ['--grow', '--sink', '--past', '--acts', '--trim', '--tri-top'].map((n) => v(mid.firstElementChild, n)).join(''), mid: v(mid, '--sink') + v(mid, '--past') + v(mid, '--trim'), acts: v(t.querySelector('.htri-dial > .htri-acts'), '--acts'), room: getComputedStyle(t.querySelector('.htri-dial > .htri-acts')!).marginBottom };
    t.setAttribute('style', was); return r;
  });
  expect(got).toEqual({ row: '', mid: '7px7px7px', acts: '7px', room: '7px' });
});

test('4n4: the player opens and closes with moves the graphics card does alone', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  // every animation started from a script, with what it moves
  await page.addInitScript(() => {
    const w = window as any, was = Element.prototype.animate; w.__moves = [];
    Element.prototype.animate = function (k: any, o: any) { w.__moves.push({ el: this.className + '', props: [...new Set((Array.isArray(k) ? k : [k]).flatMap((f) => Object.keys(f)))].filter((p) => p !== 'offset').sort().join(' ') }); return was.call(this, k, o); };
  });
  await signIn(page);
  await page.goto('/artist/Hires%20Lab');
  await page.getByRole('link', { name: /Lab Album/ }).first().click();
  await page.locator('.tracks .track-main').first().click();
  await page.waitForTimeout(1200);
  await page.evaluate(() => { (window as any).__moves = []; });
  await page.getByRole('button', { name: 'Open Now Playing' }).click();
  await expect(page.locator('.np.ls')).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window as any).__moves.filter((m: any) => /ls-cover/.test(m.el)).map((m: any) => m.props))).toEqual(['transform']);
  // the ground's colours: on the player, not on what is in it
  expect(await page.locator('.np.ls').evaluate((e) => [e, e.querySelector('.ls-title, .ls-names')!].map((x) => getComputedStyle(x).getPropertyValue('--ls-top').trim() === 'rgba(0, 0, 0, 0)'))).toEqual([false, true]);
  await page.waitForTimeout(900);
  await page.evaluate(() => { (window as any).__moves = []; });
  await page.keyboard.press('Escape');
  await expect.poll(() => page.evaluate(() => (window as any).__moves.filter((m: any) => /\bnp\b/.test(m.el)).map((m: any) => m.props))).toEqual(['opacity transform', 'borderRadius']);
  await expect(page.locator('.np')).toHaveCount(0);
});
