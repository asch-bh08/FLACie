import { test, expect } from '@playwright/test';
import { signIn } from './sharp-helpers';
import { setupDone } from './setup-done';

// 4m2 (26 Dec): Home's half circle has every playlist the Playlists page has, also those another account on the server made (public, or shared by name).
// It showed only the account's own, so one was left where the rest belong to somebody else.
const MOCK = `http://127.0.0.1:${process.env.MOCK_PORT || 8196}`;

test.describe.serial("Home's half circle has every playlist", () => {
  test.beforeAll(async ({ request }) => {
    await request.post(`${MOCK}/__theirs?off=1`);
    await request.post(`${MOCK}/__theirs`);
    // (one at a time: the mock names a public one after how many there are)
    for (const n of ['Paper Planes', 'Long Drive', 'Kitchen']) await request.post(`${MOCK}/__theirs?public=1&name=${encodeURIComponent(n)}&ids=s1,s5,s9`);
  });
  test.afterAll(async ({ request }) => { await request.post(`${MOCK}/__theirs?off=1`); });

  for (const width of [1280, 360])
    test(`the same as the Playlists page (${width})`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await signIn(page);
      await page.goto('/playlists');
      await expect(page.locator('.pl-grid .card', { hasText: 'Kitchen' })).toBeVisible({ timeout: 20_000 });
      const all = (await page.locator('.pl-grid .card-title').allTextContents()).map((t) => t.trim()).sort();
      expect(all).toEqual(expect.arrayContaining(['Kitchen', 'Long Drive', 'Paper Planes', "Dad's mix"]));
      await page.goto('/'); await setupDone(page);   // (the setup guide stands where the half circle belongs)
      const ring = page.locator('.htri-dial .odial-item.pl');
      await expect.poll(async () => (await ring.evaluateAll((els) => els.map((e) => (e as HTMLElement).title))).sort(), { timeout: 20_000 }).toEqual(all);
      // and one that is not yours can be chosen: its name, its songs, its page
      const stage = page.locator('.htri-dial .odial-stage'), title = page.locator('.htri-title');
      await stage.focus();
      for (let i = 0; i < all.length; i++) {
        const was = (await title.textContent())!.trim(); if (was === 'Paper Planes') break;
        await stage.press('ArrowRight'); await expect(title).not.toHaveText(was);   // (the name follows the turn: on a slow machine a press before that went one too far)
      }
      await expect(title).toHaveText('Paper Planes');
      await page.screenshot({ path: `test-results/4m2-home-${width}.png` });
    });
});
