import { test, expect, Page } from '@playwright/test';

// owner, 15 Dec (queue 1p8): "make the selectrion you was on in palying save expect for on mlbile (not unfoled or tabvlet) liek lyircs uop next
// iunof graoh": Now Playing opens again on the tab you left it on (Lyrics, Up next, Info, Visualisers) on a PC, a tablet or an unfolded
// phone; a phone-size screen keeps opening on the cover as before
// (named 1w- so it runs before 2-login, which locks this address out of signing in)

async function signIn(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForLoadState('load');
  await page.waitForTimeout(1500);
}

async function openPlayer(page: Page) {
  await page.goto('/artist/Hires%20Lab');
  await page.getByRole('link', { name: /Lab Album/ }).first().click();
  await page.locator('.tracks .track-main').first().click();
  await page.getByRole('button', { name: 'Open Now Playing' }).click();
  await expect(page.locator('.ls-names h2')).toBeVisible();
  await page.waitForTimeout(600);   // the player slides up (0.38 s) before anything is measured
}


test('a PC: Now Playing opens again on the tab you left it on', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1600, height: 1000 });
  await signIn(page); await openPlayer(page);
  const lyricsTab = page.getByRole('tab', { name: 'Lyrics', exact: true });
  await lyricsTab.click();
  await expect(lyricsTab).toHaveAttribute('aria-selected', 'true');
  await page.waitForTimeout(500);
  await page.reload(); await page.waitForTimeout(2500);
  await page.getByRole('button', { name: 'Open Now Playing' }).click();
  await expect(page.getByRole('tab', { name: 'Lyrics', exact: true })).toHaveAttribute('aria-selected', 'true', { timeout: 5_000 });
});

test('a phone-size screen: Now Playing opens on the cover, as before', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page); await openPlayer(page);
  await page.locator('.ls-actions').getByRole('button', { name: 'Lyrics', exact: true }).click();
  await expect(page.locator('.np.panel-open.lyrics-tab')).toBeVisible();
  await page.waitForTimeout(500);
  await page.reload(); await page.waitForTimeout(2500);
  await page.getByRole('button', { name: 'Open Now Playing' }).click();
  await expect(page.locator('.ls-names h2')).toBeVisible();
  await page.waitForTimeout(1200);
  await expect(page.locator('.np.panel-open')).toHaveCount(0);
});
