import { test, expect } from '@playwright/test';

// Dust is the owner's pick A "Glowing cloud" (16 Dec, 1r4): gold where the song is loud, teal mist round it, flowing left, and quick to draw full screen
// (the quiet one, owner, 17 Dec, 1x0: "the dust should be wider filling the space": turned down it was a thin line across the middle)
for (const [name, w, h, vol] of [['PC', 1920, 1080, 1], ['phone', 390, 844, 1], ['PC, turned down', 1920, 1080, .08]] as const) {
  test(`Dust is a glowing gold and teal cloud (${name})`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: w, height: h });
    // the test songs are silent: the graph hears a made-up one, loud on the beat and quiet between
    await page.addInitScript((vol) => { AnalyserNode.prototype.getByteTimeDomainData = function (d: Uint8Array) {
      const t = performance.now() / 1000, a = vol * (.12 + .75 * Math.exp(-(t % .5) * 7)) * (t % 6 < 1.5 ? .25 : 1); for (let i = 0; i < d.length; i++) d[i] = 128 + Math.round(120 * a * Math.sin(i * .2)); }; }, vol);
    await page.goto('/login');
    await page.locator('#jf-form summary').click();
    await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw');
    await page.locator('#jf-form button[type="submit"]').click();
    await page.waitForURL((u) => !u.pathname.startsWith('/login'));
    await page.goto('/songs'); await page.waitForTimeout(1500);
    await page.locator('.track-main').first().click();
    await page.locator('.player [aria-label="Open Now Playing"]').first().click();
    await expect(page.locator('.np.ls')).toBeVisible(); await page.waitForTimeout(800);
    await page.locator('.np [aria-label^="Visualiser"]:visible').first().click();
    await page.locator('.graph-tabs [role=tab]', { hasText: 'Dust' }).click();
    await expect(page.locator('#viz.dust')).toBeVisible();
    await page.waitForTimeout(7000);
    const fps = await page.evaluate(() => new Promise<number>((r) => { let n = 0; const t = performance.now(), f = () => { n++; performance.now() - t < 2000 ? requestAnimationFrame(f) : r(n / 2); }; f(); }));
    const seen = await page.locator('canvas#viz, #viz canvas').first().evaluate((el) => {
      const c = el as HTMLCanvasElement, d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data; let gold = 0, teal = 0; const rows = new Set<number>();
      for (let i = 0; i < d.length; i += 4) { if (d[i + 3] < 60) continue; rows.add(Math.floor(i / 4 / c.width)); if (d[i] > 150 && d[i + 2] < d[i] * .7) gold++; if (d[i + 1] > 90 && d[i] < d[i + 1] * .75) teal++; }
      const ys = [...rows].sort((a, b) => a - b); return { gold, teal, tall: ys.length ? (ys[ys.length - 1] - ys[0]) / c.height : 0, w: c.width, h: c.height };
    });
    await page.screenshot({ path: `test-results/dust-${name}.png` });
    console.log(name, Math.round(fps), 'fps', JSON.stringify(seen));
    expect(seen.gold).toBeGreaterThan(300); expect(seen.teal).toBeGreaterThan(60); expect(seen.tall).toBeGreaterThan(.8);
  });
}
