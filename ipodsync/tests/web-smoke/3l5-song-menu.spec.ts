import { test, expect, Page } from '@playwright/test';
import { setupDone } from './setup-done';

// The song menu as in the 3k5 mockup (owner, 21 Dec, 3l5: "…", 3l6: "…"): which song it is for,
// the tiles, then Start a radio from this and Song info, and each one does its job. The phone's: SongMenuRowsTest.
async function signIn(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForLoadState('load');
  await page.waitForTimeout(1500);
  if (new URL(page.url()).pathname === '/') await setupDone(page);
}

test('the song menu names its song, and Song info and Start a radio work', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  await page.goto('/artist/Hires%20Lab');
  await page.getByRole('link', { name: /Lab Album/ }).first().click();
  const row = page.locator('.tracks li.track').first();
  await expect(row).toBeVisible({ timeout: 20_000 });
  await row.getByRole('button', { name: /^More for/ }).click();
  const menu = page.locator('.song-sheet');
  // which song: its cover with the song icon on the corner, no words above (3n4 / 3n9)
  await expect(menu.locator('.nps-head .nps-art i svg')).toBeVisible();
  await expect(menu.locator('.nps-for')).toHaveCount(0);
  await menu.getByRole('menuitem', { name: 'More for this song' }).click();
  await menu.getByRole('menuitem', { name: /Song info/ }).click();
  await expect(menu.locator('.song-facts dt', { hasText: 'Length' })).toBeVisible();
  await expect(menu.locator('.song-facts dd').nth(1)).toHaveText(/^\d+:\d\d/);
  await menu.getByRole('button', { name: 'Back' }).last().click();   // (a phone's width: each step is a page with a way back)
  await menu.getByRole('menuitem', { name: 'Start a radio from this' }).click();
  await expect(page.locator('.toast, [role="status"]').filter({ hasText: /radio/i }).first()).toBeVisible({ timeout: 15_000 });
  expect(errors).toEqual([]);
});

test('a page\'s ⋯ says it is for the whole album, and Play next works', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  await page.goto('/artist/Hires%20Lab');
  await page.getByRole('link', { name: /Lab Album/ }).first().click();
  await page.locator('.pb-more > button').click();
  const card = page.locator('.pb-menu .pb-for');
  // one small row: cover with the album icon on its corner, the name (3n4 / 3n9)
  await expect(card).toHaveAttribute('aria-label', /This menu is for the whole album/);
  await expect(card.locator('.pb-for-art i svg')).toBeVisible();
  await expect(card.locator('em')).toHaveCount(0);
  expect((await card.boundingBox())!.height).toBeLessThan(64);
  await expect(card.locator('b')).toContainText('Lab Album');
  await page.locator('.pb-menu').getByRole('menuitem', { name: 'Play next' }).click();
  await expect(page.locator('.toast, [role="status"]').first()).toBeVisible({ timeout: 10_000 });
});

test('Liked songs has Play, Shuffle and More, no Radio or Share', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  await page.goto('/favorites');
  const pb = page.locator('.page-buttons');
  await expect(pb.getByRole('button', { name: 'Play', exact: true })).toBeVisible({ timeout: 20_000 });
  await expect(pb.getByRole('button', { name: 'Shuffle' })).toBeVisible();
  await expect(pb.getByRole('button', { name: 'Radio' })).toHaveCount(0);
  await expect(pb.getByRole('button', { name: 'Share' })).toHaveCount(0);
});

test('an album\'s Radio is in More, saying what it does', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  await page.goto('/artist/Hires%20Lab');
  await page.getByRole('link', { name: /Lab Album/ }).first().click();
  const pb = page.locator('.page-buttons');
  await expect(pb.getByRole('button', { name: 'Radio' })).toHaveCount(0);
  await page.locator('.pb-more > button').click();
  const item = page.locator('.pb-menu').getByRole('menuitem', { name: /Start a radio/ });
  await expect(item).toContainText('Plays songs like these from your library');
  await item.click();
  await expect(page.locator('.toast, [role="status"]').filter({ hasText: /radio/i }).first()).toBeVisible({ timeout: 15_000 });
});
