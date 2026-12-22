import { test, expect, type Page } from '@playwright/test';

// Two quick skips and then Pause (or the space bar): the second song waits a moment before it loads, so a song passed over opens no stream, and a
// Pause pressed in that moment was taken for Play: the music went on. Now the song comes up paused, and Play starts it.
test.use({ locale: 'en-GB' });
const T = (page: Page) => page.locator('.ls-transport');

for (const how of ['button', 'space'])
  test(`two quick skips, then pause by ${how}: it stays paused`, async ({ page }) => {
    await page.goto('/login');
    await page.locator('#jf-form summary').click();
    await page.locator('#user').fill('tester');
    await page.locator('#password').fill('pw');
    await page.locator('#jf-form button[type="submit"]').click();
    await page.waitForURL((u) => !u.pathname.startsWith('/login'));
    await page.goto('/artist/Hires%20Lab');
    await page.getByRole('link', { name: /Lab Album/ }).first().click();
    await page.locator('.tracks .track-main').first().click();
    await page.getByRole('button', { name: 'Open Now Playing' }).click();
    await expect(T(page).getByRole('button', { name: 'Pause' })).toBeVisible();
    await page.waitForTimeout(900);
    // pressed inside the page, so the spacing does not depend on the test runner
    await page.evaluate(async (by) => {
      const press = (n: string) => (document.querySelector(`.ls-transport button[aria-label="${n}"]`) as HTMLElement).click(), wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
      press('Next'); await wait(250); press('Next'); await wait(200);
      if (by === 'button') press('Pause'); else { (document.activeElement as HTMLElement | null)?.blur(); document.body.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true })); }
    }, how);
    await expect(T(page).getByRole('button', { name: 'Play' })).toBeVisible({ timeout: 5_000 });
    const song = await page.locator('.ls-names h2').textContent();
    await page.waitForTimeout(4000);   // longer than a test song: had it played, the next one would be on
    await expect(T(page).getByRole('button', { name: 'Play' })).toBeVisible();
    expect(await page.locator('.ls-names h2').textContent()).toBe(song);
    await T(page).getByRole('button', { name: 'Play' }).click();
    await expect(T(page).getByRole('button', { name: 'Pause' })).toBeVisible();
    await expect.poll(async () => page.locator('.ls-names h2').textContent(), { timeout: 12_000 }).not.toBe(song);   // it plays through, on to the next
  });
