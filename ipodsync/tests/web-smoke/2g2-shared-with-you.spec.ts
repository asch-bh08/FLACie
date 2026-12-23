import { test, expect } from '@playwright/test';
import { signIn } from './sharp-helpers';

// owner, 18 Dec (2g2 on 2d1/1y5): "…": a playlist someone else made and shared with you comes under its own heading on
// Playlists, after yours, opens like any playlist and plays your library's songs. The mock's /__theirs puts one ("Dad's mix", 3 songs) into Jellyfin.
const MOCK = `http://127.0.0.1:${process.env.MOCK_PORT || 8196}`;

test.describe.serial('Shared with you', () => {
  test.beforeAll(async ({ request }) => { await request.post(`${MOCK}/__theirs`); });
  test.afterAll(async ({ request }) => { await request.post(`${MOCK}/__theirs?off=1`); });

  test('Library has a "Shared with you" shelf after Your playlists, as the phone', async ({ page }) => {
    await signIn(page);
    await page.goto('/library');
    const shelf = page.locator('.lib-shared');
    await expect(shelf.getByRole('heading', { name: 'Shared with you' })).toBeVisible({ timeout: 20_000 });
    await expect(shelf.locator('.card', { hasText: "Dad's mix" })).toBeVisible();
    // (measured until both are there: the page's ready-drawn copy makes way for the live one at about 0.3 s, and a heading of the copy has no place any more, 23 Dec)
    await expect(async () => {
      const yours = await page.getByRole('heading', { name: 'Your playlists' }).boundingBox(), sh = await shelf.boundingBox();
      expect(yours && sh).toBeTruthy(); expect(sh!.y).toBeGreaterThan(yours!.y);
    }).toPass({ timeout: 10_000 });
  });

  for (const width of [1280, 360]) {
    test(`a playlist shared with you is its own group on Playlists and opens (${width})`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await signIn(page);
      await page.goto('/playlists');
      const head = page.getByRole('heading', { name: 'Shared with you' });
      await expect(head).toBeVisible({ timeout: 20_000 });
      const card = page.locator('.pl-shared .card', { hasText: "Dad's mix" });
      await expect(card).toBeVisible();
      await expect(card.locator('.card-sub')).toHaveText('3 songs');
      // after the person's own playlists, never mixed in with them
      expect(await page.locator('.pl-grid:not(.pl-shared) .card', { hasText: "Dad's mix" }).count()).toBe(0);
      await page.waitForTimeout(800); await card.scrollIntoViewIfNeeded();
      const hb = (await head.boundingBox())!, cb = (await card.boundingBox())!;
      expect(hb).not.toBeNull(); expect(cb).not.toBeNull();
      expect(cb.y).toBeGreaterThan(hb.y);
      expect(cb.x + cb.width).toBeLessThanOrEqual(width + 1);
      await card.click();
      await expect(page.locator('.pl-hero')).toContainText("Dad's mix", { timeout: 15_000 });
      await expect(page.locator('.pl-main .tracks').first().locator('.track')).toHaveCount(3);
      // theirs: nothing here changes it (no Edit, Rename or Delete; no songs suggested to add)
      await expect(page.getByText('Recommended songs')).toHaveCount(0);
      await page.getByRole('button', { name: 'More', exact: true }).first().click();
      for (const w of ['Edit', 'Rename', 'Delete playlist']) await expect(page.getByRole('menuitem', { name: w })).toHaveCount(0);
    });
  }
});
