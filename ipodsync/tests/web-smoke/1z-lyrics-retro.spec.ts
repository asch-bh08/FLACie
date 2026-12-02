import { test, expect, Page } from '@playwright/test';

// Item 31 (owner, 30 Nov: lyrics "there but not working" after a trip to Retro): the lit lyric line follows the song before going to Retro, and
// still follows it after coming back. The mock's songs have a timed line every 0.6 s, so a working clock moves the lit line within a second or two.
async function signIn(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForTimeout(1500);
}
const litIndex = (page: Page) => page.evaluate(() => [...document.querySelectorAll('.ls-lyrics li')].findIndex((li) => li.classList.contains('cur')));
async function openLyrics(page: Page) {
  await page.locator('.player [aria-label="Full screen player"], .player [aria-label="Open Now Playing"]').first().click();
  await page.locator('[role=tab]:has-text("Lyrics"):visible, button[aria-label="Lyrics"]:visible').first().click();
  await expect(page.locator('.ls-lyrics li.cur').first()).toBeVisible({ timeout: 10_000 });
}
async function linesMove(page: Page) {
  const seen = new Set<number>();
  for (let i = 0; i < 15; i++) { seen.add(await litIndex(page)); await page.waitForTimeout(200); }
  return seen.size;
}

test('the lit lyric line keeps following the song after a trip to Retro and back', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await page.goto('/songs'); await page.waitForTimeout(1500);
  await page.locator('.tracks .track-main').first().click();
  await openLyrics(page);
  expect(await linesMove(page), 'lit line moves before Retro').toBeGreaterThan(1);
  // to Retro (the cassette button in the full player), let it settle, and back with its X
  await page.getByTestId('np-retro').click();
  await expect(page.getByTestId('ipod-exit')).toBeVisible({ timeout: 60_000 });
  await page.waitForTimeout(2000);
  await page.getByTestId('ipod-exit').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/retro') && !u.pathname.startsWith('/ipod'), { timeout: 20_000 });
  await page.waitForTimeout(1000);
  // a song still playing (start one if Retro's exit left none), then the lyrics again
  if (!(await page.locator('.player').isVisible())) { await page.goto('/songs'); await page.waitForTimeout(1500); await page.locator('.tracks .track-main').first().click(); }
  const np = page.locator('.np.ls');
  if (!(await np.isVisible().catch(() => false))) await openLyrics(page);
  else await page.locator('[role=tab]:has-text("Lyrics"):visible, button[aria-label="Lyrics"]:visible').first().click();
  await expect(page.locator('.ls-lyrics li.cur').first()).toBeVisible({ timeout: 10_000 });
  expect(await linesMove(page), 'lit line moves after Retro').toBeGreaterThan(1);
});
