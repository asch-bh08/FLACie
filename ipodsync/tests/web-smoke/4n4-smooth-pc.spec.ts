import { test, expect } from '@playwright/test';
import { signIn } from './sharp-helpers';

// 4n4 (26 Dec): what held the page's own thread while something moved on a PC. The numbers are measured with tools/perf/smooth.mjs on a graphics card
// (docs/BENCHMARKS.md); here only the causes, which no test machine is too slow or too busy to see:
// - the player's two blending colours stay on their own element: handed down, every frame of the blend styled all of the player again
// - the player grows out of the bar and folds back into it with moves the graphics card can do by itself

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
