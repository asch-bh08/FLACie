import { test, expect } from '@playwright/test';

// 2f2 (owner, 18 Dec, Spectrum on a 24-bit / 192 kHz song: "the file is 192hkz but grpah only shows 22 ?"): with the EQ (or Mega Bass) on, the
// music goes through a Web Audio graph opened at the first song's rate (44.1 kHz), and the graphs read that graph, so they stopped at 22 kHz. A file
// above that rate is now read from its silent full-rate copy, so the spectrum reaches its real top (96 kHz for 192 kHz). The canvas says its top.
test('a 192 kHz song shows up to 96 kHz in the Spectrum, with the EQ on', async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForTimeout(1500);
  await page.goto('/artist/Hires%20Lab');
  await page.getByRole('link', { name: /Lab Album/ }).first().click();
  const row = (t: string) => page.locator('.tracks .track', { hasText: t }).locator('.track-main');
  // a CD-rate song first, and the EQ on: the music's own graph opens at 44.1 kHz
  await row('Lab 2').click();
  await expect(page.locator('.player')).toHaveCount(1, { timeout: 20_000 });
  await page.waitForTimeout(2500);
  await page.evaluate(() => (window as any).flacie.eq([4, 0, 0, 0, 2]));
  await page.waitForTimeout(1000);
  // then the 192 kHz song, served as a real 192 kHz sound (the mock's files are tiny)
  const rate = 192000, secs = 12, n = rate * secs, wav = Buffer.alloc(44 + n * 4);
  wav.write('RIFF', 0); wav.writeUInt32LE(36 + n * 4, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(2, 22);
  wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(rate * 4, 28); wav.writeUInt16LE(4, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) { const v = Math.round(8000 * (Math.random() - 0.5)); wav.writeInt16LE(v, 44 + i * 4); wav.writeInt16LE(v, 46 + i * 4); }
  await page.route('**/*', (r) => r.request().resourceType() === 'media' ? r.fulfill({ status: 200, contentType: 'audio/wav', body: wav }) : r.fallback());
  await row('Lab 8').click();
  await page.waitForTimeout(1500);
  await page.locator('.player [aria-label="Open Now Playing"]').first().click();
  await expect(page.locator('.np.ls')).toBeVisible(); await page.waitForTimeout(800);
  await page.locator('.np [aria-label^="Visualiser"]:visible').first().click();
  await page.getByRole('region', { name: 'Visualisers' }).getByRole('button', { name: 'Spectrum', exact: true }).last().click();
  const top = await page.waitForFunction(() => { const c = [...document.querySelectorAll('canvas')].find((x) => x.dataset.nyquist); return c ? Number(c.dataset.nyquist) : 0; }, null, { timeout: 20_000 });
  expect(await top.jsonValue()).toBeGreaterThanOrEqual(90000);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: 'test-results/2f2-spectrum.png' });
});
