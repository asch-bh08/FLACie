import { test, expect } from '@playwright/test';

// Dust is the owner's pick A "Glowing cloud" (16 Dec, 1r4): gold where the song is loud, teal mist round it, flowing left, and quick to draw full screen
// (the quiet one, owner, 17 Dec, 1x0: "…": turned down it was a thin line across the middle)
for (const [name, w, h, vol] of [['PC', 1920, 1080, 1], ['phone', 390, 844, 1], ['PC, turned down', 1920, 1080, .08]] as const) {
  test(`Dust is a glowing cloud in the cover's colour (${name})`, async ({ page }) => {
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
    // the Visualisers page is a wall of the graphs (17 Dec); a tap on one opens it
    await page.getByRole('region', { name: 'Visualisers' }).getByRole('button', { name: 'Dust', exact: true }).last().click();
    await expect(page.locator('#viz.dust')).toBeVisible();
    await page.waitForTimeout(7000);
    const fps = await page.evaluate(() => new Promise<number>((r) => { let n = 0; const t = performance.now(), f = () => { n++; performance.now() - t < 2000 ? requestAnimationFrame(f) : r(n / 2); }; f(); }));
    // 2e6 (owner, 18 Dec): the specks are the cover's colour (the accent the other graphs use), not the old gold and teal, never the background
    const seen = await page.locator('canvas#viz, #viz canvas').first().evaluate((el) => {
      const c = el as HTMLCanvasElement, d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data; const rows = new Set<number>();
      const acc = getComputedStyle(document.querySelector('.np') as HTMLElement).getPropertyValue('--accent').trim();
      const [R, G, B] = (window as any).flacie.dustPalette(acc)[0].split(',').map(Number);
      const hue = (r: number, g: number, b: number) => { const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; if (!d) return -1;
        const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; return (h * 60 + 360) % 360; };
      // the speck colours must be the accent's own (read back from the page's accent, not a fallback)
      const want = hue(R, G, B); let like = 0, lit = 0, gold = 0;
      for (let i = 0; i < d.length; i += 4) { if (d[i + 3] < 60) continue; lit++; rows.add(Math.floor(i / 4 / c.width));
        const h = hue(d[i], d[i + 1], d[i + 2]); if (d[i] > 150 && d[i + 2] < d[i] * .7) gold++; if (want < 0 || (h >= 0 && Math.min(Math.abs(h - want), 360 - Math.abs(h - want)) < 30)) like++; }
      const ys = [...rows].sort((a, b) => a - b); return { acc, pal: [R, G, B].join(), like, lit, gold, tall: ys.length ? (ys[ys.length - 1] - ys[0]) / c.height : 0, w: c.width, h: c.height };
    });
    // how tall: the tallest over one whole round of the made-up song (6 s). In a single frame it was chance (0.77 to 0.89 for the same code, 23 Dec): only a
    // few specks lie far out, they show when a loud beat happens to carry them, and the faint old ones are under the 60 this counts from
    const tall = await page.locator('canvas#viz, #viz canvas').first().evaluate(async (el) => {
      const c = el as HTMLCanvasElement; let most = 0;
      for (let n = 0; n < 12; n++) {
        const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data; let top = -1, foot = -1;
        for (let i = 3; i < d.length; i += 4) if (d[i] >= 60) { foot = Math.floor(i / 4 / c.width); if (top < 0) top = foot; }
        if (top >= 0) most = Math.max(most, (foot - top) / c.height);
        await new Promise((r) => setTimeout(r, 500));
      }
      return most;
    });
    await page.screenshot({ path: `test-results/dust-${name}.png` });
    console.log(name, Math.round(fps), 'fps', JSON.stringify(seen), 'tallest', tall.toFixed(3));
    expect(seen.pal.replace(/,/g, ' ')).toBe(seen.acc.replace(/[^\d ]/g, '').trim().split(/\s+/).join(' ')); expect(seen.gold).toBeLessThan(seen.lit * .05); expect(seen.like).toBeGreaterThan(300); expect(seen.like / seen.lit).toBeGreaterThan(.5); expect(tall).toBeGreaterThan(.8);
  });
}
