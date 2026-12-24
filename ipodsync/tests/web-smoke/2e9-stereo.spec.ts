import { test, expect } from '@playwright/test';

// 2e9 (owner, 18 Dec, Now Playing's Stereo graph: "…"): the dot cloud was one small blob in the middle under a big solid disc.
// The cloud is scaled to the song's own level, so it fills the disc at any volume, and the disc behind it is faint. The canvas says how far the
// cloud reaches (data-stereo-spread, a share of the disc's radius).
test('the Stereo graph fills its disc, even with the volume low', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  // the mock's songs are silent: every song plays 20 s of a real stereo sound instead (left and right different, so the cloud is wide)
  const rate = 44100, secs = 20, n = rate * secs, wav = Buffer.alloc(44 + n * 4);
  wav.write('RIFF', 0); wav.writeUInt32LE(36 + n * 4, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(2, 22);
  wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(rate * 4, 28); wav.writeUInt16LE(4, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) { const t = i / rate; wav.writeInt16LE(Math.round(9000 * Math.sin(2 * Math.PI * 220 * t) + 3000 * (Math.random() - 0.5)), 44 + i * 4); wav.writeInt16LE(Math.round(9000 * Math.sin(2 * Math.PI * 331 * t) + 3000 * (Math.random() - 0.5)), 46 + i * 4); }
  await page.route('**/*', (r) => r.request().resourceType() === 'media' ? r.fulfill({ status: 200, contentType: 'audio/wav', body: wav }) : r.fallback());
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
  await page.getByRole('region', { name: 'Visualisers' }).getByRole('button', { name: 'Stereo', exact: true }).last().click();
  // turn the music right down: the picture must not shrink with it
  await page.evaluate(() => { for (const a of document.querySelectorAll('audio')) (a as HTMLAudioElement).volume = 0.1; });
  await page.waitForTimeout(3000);
  const spread = await page.waitForFunction(() => { const c = [...document.querySelectorAll('canvas')].find((x) => x.dataset.stereoSpread); return c ? parseFloat(c.dataset.stereoSpread!) : 0; }, null, { timeout: 15_000 });
  const v = await spread.jsonValue();
  expect(v).toBeGreaterThan(0.45);
  expect(v).toBeLessThanOrEqual(1.01);
  await page.screenshot({ path: 'test-results/2e9-stereo.png' });
  // 4i8 (24 Dec): it fills its room at every size, in the panel and on the whole screen, and the arrows stay where they are whatever the name is
  const bad: string[] = [];
  for (const [w, h] of [[1440, 900], [1920, 1080], [820, 1180], [390, 844], [320, 568]]) {
    await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(900);
    const r = await page.evaluate(() => { const c = document.querySelector('#viz') as HTMLCanvasElement, d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data; let x0 = c.width, x1 = 0, y0 = c.height, y1 = 0;
      for (let y = 0; y < c.height; y += 2) for (let x = 0; x < c.width; x += 2) if (d[(y * c.width + x) * 4 + 3] > 12) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
      return { across: +((x1 - x0) / c.width).toFixed(2), down: +((y1 - y0) / c.height).toFixed(2), middle: +(((x0 + x1) / 2) / c.width).toFixed(2), size: [c.clientWidth, c.clientHeight] }; });
    if (r.across < .7 || r.down < .8 || Math.abs(r.middle - .5) > .06) bad.push(`${w}x${h}: ${JSON.stringify(r)}`);
    await page.screenshot({ path: `test-results/4i8-${w}.png` });
    const spots = new Set<string>(); for (let i = 0; i < 6; i++) { const [p, n] = await page.evaluate(() => ['prev', 'next'].map((q) => { const e = document.querySelector('.gs-step.' + q) as HTMLElement; return { x: e.offsetLeft, y: e.offsetTop, width: e.offsetWidth }; })); spots.add([n.x, n.y, p.x, p.y].map(Math.round).join(',')); if (n.width < 44 || Math.abs(n.y - p.y) > 1 || n.x + n.width > w) bad.push(`${w}: arrow ${JSON.stringify([p, n])}`); await page.locator('.gs-step.next').click(); await page.waitForTimeout(120); }
    if (spots.size > 1) bad.push(`${w}: the arrows moved: ${[...spots].join(' | ')}`);
    for (let i = 0; i < 6; i++) { await page.locator('.gs-step.prev').click(); await page.waitForTimeout(80); } await expect(page.locator('.gs-name h4')).toHaveText('Stereo'); await expect(page.locator('#viz.stereo')).toBeVisible();
  }
  expect(bad.join('\n')).toBe('');
});
