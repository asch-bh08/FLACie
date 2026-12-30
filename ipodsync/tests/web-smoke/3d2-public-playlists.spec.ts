import { test, expect } from '@playwright/test';
import { signIn } from './sharp-helpers';

// 3c9 and 3d2 (19-20 Dec): a playlist someone made public for everyone sits with your own and counts in "All N"; one shared
// with you by name stays apart, under a heading that says what it is and with a "Shared" tag on its cover.
// 3c8: a playlist
// opens with its cover flying in as an album's does, and a shared or public playlist's page takes its cover's colours as an album's page does.
// The mock's /__theirs puts "Dad's mix" (shared with the tester by name) and, with ?public=1, "Paper Planes" (public) into Jellyfin.
const MOCK = `http://127.0.0.1:${process.env.MOCK_PORT || 8196}`;

test.describe.serial('Public playlists with yours, shared ones marked', () => {
  test.beforeAll(async ({ request }) => {
    await request.post(`${MOCK}/__theirs?off=1`);
    await request.post(`${MOCK}/__theirs`);
    await request.post(`${MOCK}/__theirs?public=1&name=${encodeURIComponent('Paper Planes')}&ids=s1,s5,s9,s13`);
  });
  test.afterAll(async ({ request }) => { await request.post(`${MOCK}/__theirs?off=1`); });

  for (const width of [1280, 360]) {
    test(`3d2: Library puts the public one under Your playlists and tags the shared one (${width})`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await signIn(page);
      await page.goto('/library');
      await page.waitForSelector('html[data-live]', { timeout: 30_000 });   // (the first page is replaced by the live one: a cover measured in between was gone, 30 Dec)
      const yours = page.locator('.lib-section', { has: page.getByRole('heading', { name: 'Your playlists' }) });
      // (the first one is the large card at the front of the shelf since 4n5, the others are cards: whichever it is)
      await expect(yours.locator('.lib-shelf').getByText('Paper Planes', { exact: true }).first()).toBeVisible({ timeout: 20_000 });
      // "All N" counts it (the tester has none of their own in the mock)
      const all = await yours.locator('.lib-section-head .k-btn-sm').textContent();
      expect(Number((all ?? '').replace(/\D/g, ''))).toBeGreaterThanOrEqual(1);
      await expect(yours.locator('.pl-shared-tag')).toHaveCount(0);
      const shelf = page.locator('.lib-shared');
      await expect(shelf.getByRole('heading', { name: 'Shared with you' })).toBeVisible();
      await expect(shelf).toContainText('Other people made these and shared them with you');
      const dad = shelf.locator('.card', { hasText: "Dad's mix" });
      await expect(dad.locator('.pl-shared-tag')).toHaveText('Shared');
      await expect(shelf.locator('.card', { hasText: 'Paper Planes' })).toHaveCount(0);
      // the tag sits on the cover, inside it
      const tb = (await dad.locator('.pl-shared-tag').boundingBox())!, cb = (await dad.locator('.cover').first().boundingBox())!;
      expect(tb.x).toBeGreaterThanOrEqual(cb.x); expect(tb.y).toBeGreaterThanOrEqual(cb.y);
      expect(tb.x + tb.width).toBeLessThanOrEqual(cb.x + cb.width + 1); expect(tb.y + tb.height).toBeLessThanOrEqual(cb.y + cb.height + 1);
      await page.screenshot({ path: `test-results/3d2-library-${width}.png`, fullPage: true });
    });

    test(`3d2: the Playlists page follows the same rule (${width})`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await signIn(page);
      await page.goto('/playlists');
      await expect(page.locator('.pl-grid:not(.pl-shared) .card', { hasText: 'Paper Planes' })).toBeVisible({ timeout: 20_000 });
      await expect(page.locator('.page-lede .sub')).toContainText(/\d+ playlists?/);
      const card = page.locator('.pl-shared .card', { hasText: "Dad's mix" });
      await expect(card).toBeVisible();
      await expect(card.locator('.pl-shared-tag')).toHaveText('Shared');
      expect(await page.locator('.pl-shared .card', { hasText: 'Paper Planes' }).count()).toBe(0);
      await page.screenshot({ path: `test-results/3d2-playlists-${width}.png`, fullPage: true });
    });
  }

  test('3c8: a playlist opens with its cover flying in, as an album does', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await signIn(page);
    await page.goto('/playlists');
    const card = page.locator('.pl-grid:not(.pl-shared) .card', { hasText: 'Paper Planes' });
    await expect(card).toBeVisible({ timeout: 20_000 });
    // (a press before the page is live is a plain link: a whole new page, on which nothing flies and nothing is noted)
    await expect(page.locator('html[data-live]')).toBeAttached({ timeout: 20_000 }); await page.waitForTimeout(600);
    // which element on the new page is given the flight's name (motion.js names it for the length of the move only)
    await page.evaluate(() => {
      (window as any).__heroes = [];
      new MutationObserver((list) => { for (const m of list) { const el = m.target as HTMLElement; if (el.style?.viewTransitionName === 'm-hero') (window as any).__heroes.push(el.className); } })
        .observe(document.body, { subtree: true, attributes: true, attributeFilter: ['style'] });
    });
    await card.click();
    await expect(page.locator('.pl-hero')).toContainText('Paper Planes', { timeout: 15_000 });
    await page.waitForTimeout(1200);
    const heroes: string[] = await page.evaluate(() => (window as any).__heroes);
    expect(heroes.some((c) => /pl-mosaic|pl-cover|pg-band/.test(c)), heroes.join(' | ')).toBe(true);
  });

  for (const name of ["Dad's mix", 'Paper Planes']) {
    test(`3c8: a playlist that is not yours takes its cover's colours, as an album page does (${name})`, async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 900 });
      await signIn(page);
      await page.goto('/playlists');
      await page.locator('.card', { hasText: name }).first().click();
      await expect(page.locator('.pl-hero')).toContainText(name, { timeout: 15_000 });
      await expect(page.locator('.pl-page')).toHaveAttribute('data-accent', /.+/, { timeout: 15_000 });
      await page.screenshot({ path: `test-results/3c8-${name.replace(/\W/g, '')}.png` });
    });
  }
});
