import { test, expect } from '@playwright/test';
import { signIn } from './sharp-helpers';

// 3v2 (22 Dec): the Invite list closed by its own button only, and Share by a tap outside only. Both close as every other pop-up: Escape, Back, a tap outside.
test.use({ actionTimeout: 10_000, viewport: { width: 1440, height: 900 } });

test('Invite on a live station: Escape, Back and a tap outside close the list, and only the list', async ({ page }) => {
  test.setTimeout(120_000);
  await signIn(page);
  await page.goto('/stations');
  await page.locator('.st-tile').first().click({ timeout: 30_000 });
  const strip = page.getByTestId('station-strip'), button = page.getByTestId('invite'), pop = page.getByRole('dialog', { name: /Invite to / });
  await expect(strip).toBeVisible({ timeout: 15_000 });
  const closed = async (how: string) => { await expect(pop, how).toHaveCount(0); await page.waitForTimeout(400); await expect(strip, `${how}: the page under it stays`).toBeVisible(); await page.waitForTimeout(1600); };
  await button.click(); await expect(pop).toBeVisible();
  await page.keyboard.press('Escape'); await closed('Escape');
  await button.click(); await expect(pop).toBeVisible();
  await page.waitForTimeout(500);
  await page.goBack(); await closed('Back');
  await button.click(); await expect(pop).toBeVisible();
  await pop.locator('.inv-h').click(); await expect(pop).toBeVisible();   // a tap in it does not
  await strip.locator('b, span, p').first().click({ position: { x: 2, y: 2 }, force: true }); await closed('a tap outside');
  await button.click(); await expect(pop).toBeVisible();
  await button.click(); await closed('its own button');
});

test('Share a playlist: Escape and Back close it, and the playlist stays', async ({ page }) => {
  await signIn(page);
  await page.goto('/playlists');
  await expect(async () => { await page.getByLabel('New playlist name').fill(''); await page.getByLabel('New playlist name').pressSequentially('Closes ' + Date.now().toString(36));
    await expect(page.getByRole('button', { name: 'Create' })).toBeEnabled({ timeout: 1500 }); }).toPass({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Create' }).click();
  await page.waitForURL(/\/playlist\//, { timeout: 15_000 });
  const url = page.url(), sheet = page.getByTestId('share-playlist'), share = page.getByRole('button', { name: 'Share', exact: true }).first();
  await share.click(); await expect(sheet).toBeVisible();
  await page.keyboard.press('Escape'); await expect(sheet).toHaveCount(0);
  await page.waitForTimeout(1600);
  await share.click(); await expect(sheet).toBeVisible();
  await page.waitForTimeout(500);
  await page.goBack(); await expect(sheet).toHaveCount(0);
  expect(page.url()).toBe(url);
});
