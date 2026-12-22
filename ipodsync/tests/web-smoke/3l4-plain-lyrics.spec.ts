import { test, expect, Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';

// 3l4: lyrics without times are drawn in the same letters as timed ones: same family, weight and size (they were thinner and a fifth smaller).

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
const letters = (page: Page, list: string) => page.locator(`${list} li`).nth(3).evaluate((e) => { const s = getComputedStyle(e); return { family: s.fontFamily, weight: s.fontWeight, size: s.fontSize }; });

for (const [name, w, h] of [['pc', 1440, 900], ['phone', 390, 844]] as const) {
  test(`lyrics without times wear the same letters as timed ones (${name})`, async ({ page, request }) => {
    const mock = `http://127.0.0.1:${process.env.MOCK_PORT || 8196}`;
    await request.get(`${mock}/__tunes?on=1`);
    try {
      page.setDefaultTimeout(10_000);
      await page.setViewportSize({ width: w, height: h });
      await signIn(page);
      const open = async (song: string) => {
        await page.goto('/artist/Aurora%20Vale');
        await page.getByRole('link', { name: /Aurora Album 2/ }).first().click();
        await page.locator('.track-main', { hasText: song }).first().click();
        await page.locator('.player [aria-label="Full screen player"], .player [aria-label="Open Now Playing"]').first().click();
        await page.locator('[role=tab]:has-text("Lyrics"):visible, button[aria-label="Lyrics"]:visible').first().click();
      };
      await open('Static 6');
      await expect(page.locator('.ls-lyrics.synced li').nth(3)).toBeVisible({ timeout: 15_000 });
      const timed = await letters(page, '.ls-lyrics.synced');
      await open('Meridian 7');
      await expect(page.locator('.ls-lyrics:not(.synced) li').nth(3)).toBeVisible({ timeout: 15_000 });
      mkdirSync('test-results/shots', { recursive: true });
      await page.waitForTimeout(700);
      await page.screenshot({ path: `test-results/shots/3l4-plain-${name}.jpg`, type: 'jpeg', quality: 70 });
      expect(await letters(page, '.ls-lyrics:not(.synced)')).toEqual(timed);
    } finally { await request.get(`${mock}/__tunes?on=0`); }
  });
}
