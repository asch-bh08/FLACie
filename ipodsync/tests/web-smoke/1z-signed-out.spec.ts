import { test, expect } from '@playwright/test';

// Owner, 30 Nov: Jellyfin dropped the web's sign-in (a token removed on its side) and every song said "wouldn't play, so it was skipped", one after
// another. Now the player stops and goes to the sign-in page, saying why, and comes back to where it was afterwards.
const MOCK = Number(process.env.MOCK_PORT || 8196);

test.afterEach(async ({ request }) => { await request.get(`http://127.0.0.1:${MOCK}/__revoke?on=0`); });

test('a sign-in Jellyfin drops while listening goes to the sign-in page, not song after song skipped', async ({ page, request }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('dropped');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  // (the account's library is still loading just after sign-in: opened again until the album is there)
  await expect(async () => {
    await page.goto('/artist/Hires%20Lab');
    await expect(page.getByRole('link', { name: /Lab Album/ }).first()).toBeVisible({ timeout: 4000 });
  }).toPass({ timeout: 40_000 });
  await page.waitForTimeout(800);   // (the page live, so a click is not lost on the copy the server drew first)
  await page.getByRole('link', { name: /Lab Album/ }).first().click();
  await page.locator('.tracks .track-main').first().click();
  await expect.poll(() => page.evaluate(() => (window as any).flacie.playing()), { timeout: 15_000 }).toBe(true);
  // Jellyfin drops the token; the next song asked for gets "Invalid token"
  await request.get(`http://127.0.0.1:${MOCK}/__revoke?on=1`);
  // (a song the server has not read yet: it keeps whole files it has read for the seek bar's shape, and those would still play)
  await page.evaluate(() => (window as any).Blazor.navigateTo('/artist/Aurora%20Vale'));
  await page.getByRole('button', { name: /^Play/ }).first().click();
  await page.waitForURL((u) => u.pathname.startsWith('/login'), { timeout: 30_000 });
  await expect(page.getByRole('alert')).toContainText('Jellyfin signed you out');
  expect(new URL(page.url()).searchParams.get('returnUrl')).toContain('/artist');
});
