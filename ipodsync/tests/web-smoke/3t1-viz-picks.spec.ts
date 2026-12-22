import { test, expect, Page } from '@playwright/test';

// 3t1 (22 Dec): the five picked visualisers. The analyser is given a beat twice a second (the test songs are silent), so what they do with it can be measured.
test.use({ reducedMotion: 'no-preference' } as any);
async function open(page: Page, w: number, h: number) {
  await page.setViewportSize({ width: w, height: h });
  await page.addInitScript(() => {
    AnalyserNode.prototype.getByteFrequencyData = function (a: Uint8Array) {
      const t = performance.now() / 1000, k = Math.exp(-(t % .5) * 7), n = a.length;
      for (let i = 0; i < n; i++) a[i] = Math.min(255, i < 8 ? 70 + 175 * k : (175 - 60 * Math.log10(i) + 45 * Math.sin(t * 2 + i * .09)) * (.65 + .35 * k));
    };
  });
  await page.goto('/login');
  await page.locator('#jf-form summary').click(); await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login')); await page.waitForLoadState('load'); await page.waitForTimeout(800);
  await page.goto('/songs');
  await page.locator('.track').first().locator('button.track-main').click();
  await page.getByRole('button', { name: 'Open Now Playing' }).click();
  for (let i = 0; i < 3; i++) { const rep = page.locator('.ls-transport button[aria-label^="Repeat"]'); if ((await rep.getAttribute('aria-label')) === 'Repeat one') break; await rep.click(); await page.waitForTimeout(300); }
  const own = page.locator('.ls-actions').getByRole('button', { name: 'Visualisers', exact: true });
  if (await own.isVisible()) await own.click(); else await page.getByRole('tab', { name: 'Visualisers' }).click();
  await expect(page.locator('.viz-tile')).toHaveCount(18, { timeout: 20_000 });
}
/** How much of the graph is drawn, and a sum that changes when the picture does. */
const seen = (page: Page) => page.locator('#viz').evaluate((c) => {
  const cv = c as HTMLCanvasElement, d = cv.getContext('2d')!.getImageData(0, 0, cv.width, cv.height).data; let n = 0, sum = 0;
  for (let i = 0; i < d.length; i += 28) { if (d[i + 3]) n++; sum = (sum * 31 + d[i] + d[i + 3] * 7) % 1e9; } return { part: n / (d.length / 28), sum }; });

for (const [w, h] of [[390, 844], [1440, 900]] as const) test(`the five picked visualisers draw and move with the beat (${w} wide)`, async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = []; page.on('pageerror', (e) => errors.push(e.message));
  await open(page, w, h);
  // the main one is the first tile and the biggest
  const box = await page.locator('.viz-tile:not(.rate)').evaluateAll((ts) => ts.map((t) => { const r = t.getBoundingClientRect(); return { id: (t as HTMLElement).dataset.viz, a: r.width * r.height }; }));
  expect(box[0].id).toBe('breath'); expect(box[0].a).toBeGreaterThan(1.8 * Math.max(...box.slice(1).map((b) => b.a)));
  await page.waitForTimeout(1200); await page.screenshot({ path: `test-results/shots/3t1-wall-${w}.png` });
  for (const id of ['breath', 'ribbons', 'round', 'hills', 'drops']) {
    await page.locator(`.viz-tile[data-viz="${id}"]`).click(); await expect(page.locator(`#viz.${id}`)).toBeVisible();
    await page.waitForTimeout(1600);
    const a = await seen(page); await page.waitForTimeout(170); const b = await seen(page);
    await page.screenshot({ path: `test-results/shots/3t1-${id}-${w}.png` });
    expect(a.part, `${id} draws`).toBeGreaterThan(id === 'drops' ? .004 : .03); expect(b.sum, `${id} moves`).not.toBe(a.sum);
    await page.getByRole('button', { name: 'All the visualisers' }).click(); await expect(page.locator('.viz-tile')).toHaveCount(18);
  }
  expect(errors).toEqual([]);
});
