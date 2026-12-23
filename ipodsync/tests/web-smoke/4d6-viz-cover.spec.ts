import { test, expect, Page } from '@playwright/test';
// @ts-ignore: a plain script, shared with the picture tool
import { beatSound } from './beat-sound.mjs';

// The breathing cover (4d6, 23 Dec): a small switch over the visualisers, on by default, with whichever one is open but never under its graph; remembered on this device.
async function open(page: Page) {
  await page.goto('/songs');
  await page.locator('.track').first().locator('button.track-main').click();
  await page.getByRole('button', { name: 'Open Now Playing' }).click();
  for (let i = 0; i < 3; i++) { const rep = page.locator('.ls-transport button[aria-label^="Repeat"]'); if ((await rep.getAttribute('aria-label')) === 'Repeat one') break; await rep.click(); await page.waitForTimeout(300); }
  const own = page.locator('.ls-actions').getByRole('button', { name: 'Visualisers', exact: true });
  if (await own.isVisible()) await own.click(); else await page.getByRole('tab', { name: 'Visualisers' }).click();
  await expect(page.locator('.viz-tile').first()).toBeVisible({ timeout: 20_000 });
}
/** The most and the least light on the cover behind the graph over [ms]. */
const light = (page: Page, ms: number) => page.locator('#viz-behind').evaluate((c, ms) => new Promise<{ least: number; most: number }>((ok) => {
  const s = document.createElement('canvas'); s.width = s.height = 48; const x = s.getContext('2d', { willReadFrequently: true })!, all: number[] = [], end = performance.now() + ms;
  const look = () => { x.clearRect(0, 0, 48, 48); x.drawImage(c as HTMLCanvasElement, 0, 0, 48, 48); const d = x.getImageData(0, 0, 48, 48).data; let n = 0; for (let i = 3; i < d.length; i += 4) n += d[i]; all.push(n); if (performance.now() < end) setTimeout(look, 40); else ok({ least: Math.min(...all), most: Math.max(...all) }); }; look();
}), ms);

for (const [w, h] of [[320, 568], [390, 844], [1440, 900]] as const)
  test(`the breathing cover is a small switch, on, with the open one but never under it, and remembered (${w}x${h})`, async ({ page }) => {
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
    await open(page);
    const sw = page.getByRole('switch', { name: 'Breathing cover' }), row = page.locator('.viz-cover');
    await expect(sw).toBeChecked();
    await expect(page.locator('.viz-tile[data-viz="breathe"]')).toHaveCount(0);
    const r = (await row.boundingBox())!; expect(r.height).toBeGreaterThanOrEqual(48); expect(r.height).toBeLessThanOrEqual(70); expect(r.x).toBeGreaterThanOrEqual(0); expect(r.x + r.width).toBeLessThanOrEqual(w);
    expect(await row.locator('b, small').evaluateAll((es) => es.every((e) => e.scrollWidth <= e.clientWidth + 1 && e.getBoundingClientRect().height < 24))).toBe(true);
    // on: it swells with the beat over the graph, and never takes its clicks
    await page.locator('.viz-tile[data-viz="ribbons"]').click();
    await expect(page.locator('#viz.ribbons')).toBeVisible(); await expect(page.locator('#viz-behind')).toBeVisible();
    await page.waitForTimeout(1500);
    const l = await light(page, 1500); expect(l.most).toBeGreaterThan(1000); expect(l.most / l.least).toBeGreaterThan(1.03);
    const [a, b] = await Promise.all(['#viz', '#viz-behind'].map(async (s) => (await page.locator(s).boundingBox())!));
    // each has its own place: over one another, or side by side where the room is wide; both inside the window and big enough to see
    expect(b.y + b.height <= a.y + 1 || b.x + b.width <= a.x + 1, JSON.stringify({ graph: a, cover: b })).toBe(true);
    for (const z of [a, b]) { expect(Math.min(z.width, z.height)).toBeGreaterThan(50); expect(z.x).toBeGreaterThanOrEqual(-1); expect(z.x + z.width).toBeLessThanOrEqual(w + 1); expect(z.y + z.height).toBeLessThanOrEqual(h + 1); }
    // Round bars has the cover in its middle: no second one behind it. The one after it has it again
    await page.locator('.gs-step.next').click(); await expect(page.locator('#viz.halo')).toBeVisible(); await expect(page.locator('#viz-behind')).toHaveCount(0);
    await page.locator('.gs-step.next').click(); await expect(page.locator('#viz.hills')).toBeVisible(); await expect(page.locator('#viz-behind')).toBeVisible();
    // off: gone, the others open as before, and still off after the page is loaded again
    await page.getByRole('button', { name: 'All the visualisers' }).click();
    await row.click(); await expect(sw).not.toBeChecked();
    await page.locator('.viz-tile[data-viz="ribbons"]').click(); await expect(page.locator('#viz.ribbons')).toBeVisible(); await expect(page.locator('#viz-behind')).toHaveCount(0);
    await open(page); await expect(sw).not.toBeChecked();
    await row.click(); await expect(sw).toBeChecked();
    expect(errors).toEqual([]);
  });
