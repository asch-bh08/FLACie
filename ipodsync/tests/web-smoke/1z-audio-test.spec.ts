import { test, expect } from '@playwright/test';

// Item 5 (owner, 30 Nov): the audio test, headphones AND speakers, with test tunes; the music keeps playing until a test starts.
test('the music keeps playing on the audio test page until a test starts, and the new tests make sound', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  const ws = page.waitForEvent('websocket', { predicate: (w) => w.url().includes('_blazor'), timeout: 20_000 });
  await page.goto('/artist/Hires%20Lab'); await ws; await page.waitForTimeout(800);
  await page.getByRole('link', { name: /Lab Album/ }).first().click();
  await page.locator('.tracks .track-main').first().click();
  await expect.poll(() => page.evaluate(() => (window as any).flacie.playing()), { timeout: 15_000 }).toBe(true);
  // open the page from the menu: the song carries on
  await page.locator('.rail').getByRole('link', { name: 'Audio test' }).click();
  await expect(page.getByRole('heading', { name: 'Audio test' })).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(1500);
  expect(await page.evaluate(() => (window as any).flacie.playing())).toBe(true);
  // a test tune starts: the song pauses and the tune makes sound
  await page.getByRole('tab', { name: /Test tunes/ }).click();
  await page.getByRole('button', { name: 'Play the bass groove' }).click();
  await expect.poll(() => page.evaluate(() => (window as any).flacie.playing()), { timeout: 5000 }).toBe(false);
  await expect.poll(() => page.evaluate(() => (window as any).hp.peak()), { timeout: 5000 }).toBeGreaterThan(0);
  // the speaker tests are there and make sound too
  await page.getByRole('tab', { name: /Speakers/ }).click();
  await page.getByRole('button', { name: 'Play the wiring check' }).click();
  await expect.poll(() => page.evaluate(() => (window as any).hp.peak()), { timeout: 5000 }).toBeGreaterThan(0);
  await page.getByRole('button', { name: /Stop/ }).first().click();
});
