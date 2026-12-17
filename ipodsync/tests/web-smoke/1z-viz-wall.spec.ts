import { test, expect, Page } from '@playwright/test';

// The Visualisers tab as a wall of every graph, all moving, like the phone's (owner, 17 Dec, 2a5: "make the webs info graphs visualisers like the phones
// with a grid and then click into one"): a tile opens its graph, the grid button goes back, and nothing is cut off at any size.
async function signIn(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForLoadState('load'); await page.waitForTimeout(800);
}

for (const [w, h, across] of [[1920, 1080, 4], [1280, 720, 0], [390, 844, 2], [320, 640, 2]] as const)
  test(`the wall of graphs at ${w}x${h}: every one moving, one opens and goes back`, async ({ page }) => {
    test.setTimeout(120_000);
    const errors: string[] = []; page.on('pageerror', (e) => errors.push(e.message));
    await page.setViewportSize({ width: w, height: h });
    await signIn(page);
    await page.goto('/songs');
    await page.locator('.track').first().locator('button.track-main').click();
    await page.getByRole('button', { name: 'Open Now Playing' }).click();
    for (let i = 0; i < 3; i++) { const rep = page.locator('.ls-transport button[aria-label^="Repeat"]'); if ((await rep.getAttribute('aria-label')) === 'Repeat one') break; await rep.click(); await page.waitForTimeout(300); }
    const own = page.locator('.ls-actions').getByRole('button', { name: 'Visualisers', exact: true });
    if (await own.isVisible()) await own.click(); else await page.getByRole('tab', { name: 'Visualisers' }).click();
    const tiles = page.locator('.viz-tile');
    await expect(tiles).toHaveCount(13, { timeout: 20_000 });
    await page.waitForTimeout(1500);
    // they draw something, each in its own canvas (the test songs are silent, and Dust is only what is heard)
    const drawn = () => page.locator('.viz-tile canvas').evaluateAll((cs) => cs.map((c) => {
      const cv = c as HTMLCanvasElement; if (!cv.width) return -1; const d = cv.getContext('2d')!.getImageData(0, 0, cv.width, cv.height).data; let n = 0; for (let i = 3; i < d.length; i += 16) if (d[i]) n++; return n; }));
    await expect.poll(async () => { const d = await drawn(); return d.length === 12 && d.filter((n) => n > 0).length; }, { timeout: 15_000 }).toBeGreaterThanOrEqual(w < 600 ? 4 : 11);
    await page.screenshot({ path: `test-results/shots/viz-wall-${w}.png` });
    // whole rows, no name cut off, nothing past the sides
    const at = await tiles.evaluateAll((ts) => ts.map((t) => { const r = t.getBoundingClientRect(), n = t.querySelector('.viz-name')!; return { x: r.left, r: r.right, y: r.top, h: r.height, cut: n.scrollWidth > n.clientWidth + 1 }; }));
    expect(at.filter((t) => t.cut || t.x < 0 || t.r > w + 0.5 || t.h < 44)).toEqual([]);
    if (across) expect(new Set(at.slice(0, 12).map((t) => Math.round(t.x / 60))).size).toBe(across);
    // into one, and it fills the place the wall had
    await page.locator('.viz-tile[data-viz="dust"]').click();
    await expect(page.locator('#viz.dust')).toBeVisible();
    await expect(page.locator('.gs-name h4')).toHaveText('Dust'); await expect(page.locator('.gs-count')).toHaveText(/ of 13$/);
    await page.waitForTimeout(900);
    await page.screenshot({ path: `test-results/shots/viz-one-${w}.png` });
    await page.getByRole('button', { name: 'All the visualisers' }).click();
    await expect(tiles).toHaveCount(13); await expect(page.locator('#viz')).toHaveCount(0);
    // the bit rate has no moving graph: it opens its bars
    await page.locator('.viz-tile[data-viz="rate"]').click();
    await expect(page.locator('.bars .bar-row')).toHaveCount(4);
    await page.getByRole('button', { name: 'All the visualisers' }).click();
    await expect(tiles).toHaveCount(13);
    await expect.poll(async () => (await drawn()).filter((n) => n > 0).length, { timeout: 15_000 }).toBeGreaterThanOrEqual(w < 600 ? 4 : 11);
    expect(errors).toEqual([]);
  });
