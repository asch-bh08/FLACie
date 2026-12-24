import { test, expect, Page } from '@playwright/test';
import { signIn } from './sharp-helpers';

// 3u8 (24 Dec): the menus wear the page's colour, and the hard cases: a cover that cannot be read, no connection, small and wide windows.
const art = (h: number, s = 65) => `<svg xmlns="http://www.w3.org/2000/svg" width="60" height="60"><rect width="60" height="60" fill="hsl(${h},${s}%,42%)"/></svg>`;
const root = (page: Page, v = '--accent') => page.evaluate((v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim(), v);
const head = (page: Page, u: string) => page.evaluate((u) => (window as any).flacie.npAccent(document.querySelector('main.content .detail-head'), u), u);
const still = (page: Page, sel: string) => page.locator(sel).evaluate((e) => Promise.all(e.getAnimations().map((a) => a.finished.catch(() => { }))));
const rgb = (c: string) => c.match(/[\d.]+/g)!.map(Number);
const blue = (c: string) => rgb(c)[2] > rgb(c)[0] + 40;

/** An album page in blue (hue 210), the song's colour gold (45): set as the app does it, from covers of a known hue. */
async function blueAlbum(page: Page) {
  await page.route('**/__hue/**', (r) => { const [h, s] = new URL(r.request().url()).pathname.split('/').pop()!.split('-').map(Number); return r.fulfill({ contentType: 'image/svg+xml', body: art(h, s) }); });
  await signIn(page); await page.goto('/artist/Hires%20Lab'); await page.getByRole('link', { name: /Lab Album/ }).first().click();
  await page.locator('.tracks .track-title').first().waitFor(); await page.locator('html[data-live]').waitFor({ state: 'attached' }); await page.waitForTimeout(800);   // (its own cover has been asked for)
  await page.evaluate(() => (window as any).flacie.appAccent('/__hue/45'));
  await head(page, '/__hue/210'); await expect.poll(async () => blue(await root(page))).toBe(true);
}

for (const [name, w, h] of [['small phone', 320, 568], ['tablet', 820, 1180], ['wide window', 1920, 1080]] as const)
  test(`every menu wears the page's colour (${name})`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h }); await blueAlbum(page); const own = await root(page);
    for (const [button, menu] of [['.pb-more > button', '.pb-menu'], ['.avatar-btn', '.account-menu']] as const) {
      await page.locator(button).first().click(); const m = `${menu}:not(.m-ghost)`; await expect(page.locator(m)).toBeVisible(); await still(page, m);
      expect(await page.locator(m).evaluate((e) => getComputedStyle(e).getPropertyValue('--accent').trim()), menu).toBe(own);
      await page.keyboard.press('Escape'); await expect(page.locator(menu)).toHaveCount(0);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'the glow makes no page wider').toBe(true);
  });

test('an album whose cover cannot be read does not keep the colour of the one before', async ({ page }) => {
  await blueAlbum(page); await page.route('**/__gone/**', (r) => r.fulfill({ status: 404 }));
  await head(page, '/__gone/1');
  // the song's colour, as on any page without one, and soon: not after all six tries
  await expect.poll(async () => await root(page) === await root(page, '--song-accent') && !blue(await root(page)), { timeout: 4000 }).toBe(true);
  // it comes after all: then it is worn
  await head(page, '/__hue/210'); await expect.poll(async () => blue(await root(page))).toBe(true);
});

test('without a connection the colour stays, and a page change takes at most one frame of work', async ({ page, context }) => {
  await blueAlbum(page); const own = await root(page);
  await context.setOffline(true); await page.waitForTimeout(1500); expect(await root(page)).toBe(own); await context.setOffline(false);
  // the painting itself: a page's colour is written once, not on every frame
  const ms = await page.evaluate(() => { const f = (window as any).flacie, e = document.querySelector('main.content .detail-head'), t = performance.now(); for (let i = 0; i < 50; i++) { f.npAccent(e, '/__hue/210'); document.body.offsetWidth; } return (performance.now() - t) / 50; });
  expect(ms, `${ms.toFixed(1)} ms a change`).toBeLessThan(16);
});
