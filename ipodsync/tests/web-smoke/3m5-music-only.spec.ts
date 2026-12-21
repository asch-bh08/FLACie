import { test, expect, Page, APIRequestContext } from '@playwright/test';
import * as path from 'node:path';

// Owner, 21 Dec (3m5, "and wtf"): a film playing in Jellyfin's own player showed as "…" with its Play here under the DJ button.
// Only music counts as playing on another device, and the DJ button lifts above the strip.

const MOCK = `http://127.0.0.1:${process.env.MOCK_PORT || 8196}`;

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

test.afterAll(async ({ request }) => { await request.get(`${MOCK}/__sessions?on=0`); });

test('a film on another device is not "Listening on"', async ({ page, request }) => {
  await request.get(`${MOCK}/__sessions?on=film`);
  await page.setViewportSize({ width: 1280, height: 800 });
  await signIn(page);
  await page.goto('/devices');
  await expect(page.locator('.dv-card[data-device="Pixel 8"]')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('.dv-card[data-device="Pixel 8"] .dv-note')).toHaveText('Nothing playing.');
  await expect(page.getByText('Test Film')).toHaveCount(0);
  await expect(page.locator('.remote-now')).toHaveCount(0);
});

test('the DJ button is above the strip, not on its Play here', async ({ page, request }) => {
  await request.get(`${MOCK}/__sessions?on=1`);
  await page.setViewportSize({ width: 1280, height: 800 });
  await signIn(page);
  const strip = page.locator('.remote-now');
  await expect(strip).toBeVisible({ timeout: 20_000 });
  const s = (await strip.boundingBox())!, dj = (await page.locator('.djh-btn').boundingBox())!;
  expect(dj.y + dj.height).toBeLessThanOrEqual(s.y + 1);
});
