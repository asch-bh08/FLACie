import { test, expect, type Page } from '@playwright/test';

// 4n1: faults seen while listening on a PC
const MOCK = `http://127.0.0.1:${process.env.MOCK_PORT || 8196}`;
test.beforeEach(async ({ request }) => { await request.get(`${MOCK}/__tunes?on=1`); });   // songs of 45 s
test.afterEach(async ({ request }) => { await request.get(`${MOCK}/__tunes?on=0`); });

async function songs(page: Page, w = 1440, h = 900) {
  await page.addInitScript(() => localStorage.setItem('flacie.playerTips', '3'));
  await page.setViewportSize({ width: w, height: h });
  await page.goto('/login'); await page.locator('#jf-form summary').click(); await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw'); await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login')); await page.goto('/songs');
  await page.locator('.track').first().locator('button.track-main').click(); await expect(page.locator('.player .bar-text')).toBeVisible();
}

const openPlayer = (page: Page) => page.getByRole('button', { name: 'Open Now Playing' }).click();

// A press opens the DJ's panel over the player; a right click (a held finger on a phone) goes to Settings → DJ. With the panel open already it stayed on top of
// that page, so the DJ button seemed to open Settings behind it.
for (const [w, h] of [[1440, 900], [390, 844]] as const)
  test(`the DJ button opens its panel or Settings, never one behind the other, at ${w}`, async ({ page }) => {
    await songs(page, w, h); await openPlayer(page);
    const dj = page.locator('.np .ls-dj:visible').first(), panel = page.locator('.dj-pop');
    await dj.click(); await expect(panel).toBeVisible();
    await page.waitForTimeout(1_000);   // (time for a page to change, if one would)
    expect(new URL(page.url()).pathname).toBe('/songs'); await expect(page.locator('.np')).toBeVisible();
    await dj.click({ button: 'right' });
    await page.waitForURL(/\/settings#dj$/); await expect(page.locator('.np')).toHaveCount(0);
    await expect(panel).toHaveCount(0);
  });
