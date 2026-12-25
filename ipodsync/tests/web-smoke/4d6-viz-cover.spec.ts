import { test, expect, Page } from '@playwright/test';
// @ts-ignore: a plain script, shared with the picture tool
import { beatSound } from './beat-sound.mjs';

// The breathing cover (4d6; 4j4 and 4j0, 24 Dec): the real big cover moves softly with the music, on unless switched off by the last row under the visualisers, remembered on this
// device; no cover in, behind or above a graph.
async function open(page: Page) {
  await page.goto('/songs');
  await page.locator('.track').first().locator('button.track-main').click();
  await page.getByRole('button', { name: 'Open Now Playing' }).click();
  for (let i = 0; i < 3; i++) { const rep = page.locator('.ls-transport button[aria-label^="Repeat"]'); if ((await rep.getAttribute('aria-label')) === 'Repeat one') break; await rep.click(); await page.waitForTimeout(300); }
  const own = page.locator('.ls-actions').getByRole('button', { name: 'Visualisers', exact: true });
  if (await own.isVisible()) await own.click(); else await page.getByRole('tab', { name: 'Visualisers' }).click();
  await expect(page.locator('.viz-tile').first()).toBeVisible({ timeout: 20_000 });
}
/** The big cover's size over [ms]: least, most, and the biggest step between two looks. */
const swell = (page: Page, ms: number) => page.locator('.ls-cover').evaluate((c, ms) => new Promise<{ least: number; most: number }>((ok) => {
  const all: number[] = [], end = performance.now() + ms;
  const look = () => { all.push(parseFloat(getComputedStyle(c).scale) || 1); if (performance.now() < end) requestAnimationFrame(look); else ok({ least: Math.min(...all), most: Math.max(...all) }); }; look();
}), ms);

for (const [w, h] of [[320, 568], [390, 844], [1440, 900]] as const)
  test(`the big cover breathes, its switch is the last row, and no cover is near a graph (${w}x${h})`, async ({ page }) => {
    test.setTimeout(120_000);
    const errors: string[] = []; page.on('pageerror', (e) => errors.push(e.message));
    await page.setViewportSize({ width: w, height: h });
    await page.addInitScript(beatSound);
    await page.goto('/login');
    await page.locator('#jf-form summary').click();
    await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw');
    await page.locator('#jf-form button[type="submit"]').click();
    await page.waitForURL((u) => !u.pathname.startsWith('/login'));
    // an older choice (car mode's) is left alone and does not switch it off
    await page.evaluate(() => localStorage.setItem('flacie.carVisual', 'breathe'));
    await page.goto('/songs'); await page.locator('.track').first().locator('button.track-main').click(); await page.getByRole('button', { name: 'Open Now Playing' }).click();
    await expect(page.locator('.ls-cover')).toBeVisible(); await page.waitForTimeout(1500);
    const b0 = (await page.locator('.ls-cover').boundingBox())!, on = await swell(page, 4500);
    expect(on.most, 'it swells').toBeGreaterThan(1.006); expect(on.most, 'softly').toBeLessThan(1.026); expect(on.least).toBeLessThan(1.003);
    // even at its biggest it stays clear of the bars round it (they begin 9 px off)
    expect(b0.width * (on.most - 1) / 2).toBeLessThan(8.5);
    await open(page);
    const sw = page.getByRole('switch', { name: 'Breathing cover' }), row = page.locator('.viz-cover');
    await expect(sw).toBeChecked();
    await expect(page.locator('.viz-tile[data-viz="breathe"]')).toHaveCount(0);
    await page.waitForTimeout(1500);   // (they rise onto the wall one after another)
    const r = (await row.boundingBox())!; expect(r.height).toBeGreaterThanOrEqual(48); expect(r.height).toBeLessThanOrEqual(70); expect(r.x).toBeGreaterThanOrEqual(0); expect(r.x + r.width).toBeLessThanOrEqual(w);
    expect(await row.locator('b, small').evaluateAll((es) => es.every((e) => e.scrollWidth <= e.clientWidth + 1 && e.getBoundingClientRect().height < 24))).toBe(true);
    // the last row, under the bit rate
    const rate = (await page.locator('.viz-tile.rate').boundingBox())!; expect(r.y).toBeGreaterThanOrEqual(rate.y + rate.height - 1);
    // a graph has the whole room to itself, Round bars too, small and on the full screen
    for (const id of ['ribbons', 'halo', 'hills']) {
      await page.locator(`.viz-tile[data-viz="${id}"]`).click(); await expect(page.locator(`#viz.${id}`)).toBeVisible(); await page.waitForTimeout(700);
      const [g, room] = await Promise.all(['#viz', '.gs-graph'].map(async (q) => (await page.locator(q).boundingBox())!));
      expect(Math.abs(g.height - room.height), id).toBeLessThan(2); expect(Math.abs(g.width - room.width), id).toBeLessThan(2);
      await expect(page.locator('.gs-graph canvas')).toHaveCount(1); await expect(page.locator('.gs-graph img')).toHaveCount(0);
      await page.screenshot({ path: `test-results/shots/4j4-${id}-${w}.png` });
      await page.getByRole('button', { name: 'All the visualisers' }).click();
    }
    // off: the big cover rests, and still after the page is loaded again
    await row.scrollIntoViewIfNeeded(); await page.screenshot({ path: `test-results/shots/4j0-${w}.png` });
    await row.click(); await expect(sw).not.toBeChecked();
    if (w > 1000) { await page.waitForTimeout(400); expect((await swell(page, 2500)).most).toBeLessThan(1.001); }
    await open(page); await expect(sw).not.toBeChecked();
    await row.click(); await expect(sw).toBeChecked();
    expect(errors).toEqual([]);
  });
