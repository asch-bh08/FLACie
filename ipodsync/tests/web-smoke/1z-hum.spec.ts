import { test, expect, Page } from '@playwright/test';

// Hum to search (queue 1b5): on "What's this song?", "Hum or sing it instead" records a tune and shows the songs whose tune is closest. The
// recording is stood in for (flacie.hum), with a real library path; nothing reaches the helper.
async function signIn(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForLoadState('load');
  await page.waitForTimeout(1000);
}

test('humming shows the closest songs; none is said plainly', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page);
  await page.goto('/artist/Hires%20Lab');
  await page.getByRole('link', { name: /Lab Album/ }).first().click();
  await page.locator('.tracks .track-main').first().click();
  const path = await page.locator('.player').getAttribute('data-pip-path', { timeout: 20_000 });
  await page.evaluate((p) => {
    const w = window as any; w.__hums = 0;
    // listening for music never finishes here: the hum is what's tested
    w.flacie.recogniseLive = async (net: any) => { while (!(await net.invokeMethodAsync('Stopped').catch(() => true))) await new Promise((r) => setTimeout(r, 200)); w.__stopped = true;
      // an answer of the listen before, come in late: it must not take the hum's place
      w.__late = await net.invokeMethodAsync('Heard', JSON.stringify({ found: { path: p, sure: 99, at: 1 } })).catch(() => 'gone'); return JSON.stringify({ ok: true }); };
    w.flacie.hum = async (net: any) => {
      w.__hums++;
      for (let i = 0; i < 5; i++) { await net.invokeMethodAsync('Level', 0.5); await new Promise((r) => setTimeout(r, 100)); }
      return JSON.stringify(w.__hums === 1 ? { songs: [{ path: p, title: 'X', artist: 'Y', artKey: '', sure: 88 }] } : { songs: [] });
    };
  }, path!);
  await page.getByRole('button', { name: "What's this song?" }).first().click();
  await page.getByRole('button', { name: /Hum or sing it instead/ }).click();
  // the recording for the song stops as soon as the hum begins (it went on, with the mic, till its 30 s were over)
  await expect.poll(() => page.evaluate(() => (window as any).__stopped), { timeout: 3_000 }).toBe(true);
  const row = page.locator('.rec-full .rec-guess');
  await expect(row).toHaveCount(1, { timeout: 15_000 });
  await expect(page.locator('.rec-full .rec-title')).toContainText('tune');
  await expect(row.locator('.rec-bar i')).toHaveAttribute('style', /width:88%/);
  // again: nothing matched is said plainly, with Hum again
  await page.getByRole('button', { name: 'Hum again' }).click();
  await expect(page.locator('.rec-full .rec-none')).toContainText('No tune matched', { timeout: 15_000 });
  await page.getByRole('button', { name: 'Hum again' }).click();
  await expect(row).toHaveCount(0);
});
