import { test, expect, Page, APIRequestContext } from '@playwright/test';
import * as path from 'node:path';

// Owner, 21 Dec (3m5, "and wtf"): a film playing in Jellyfin's own player showed as "…" as playing.
// Only music counts as playing on another device.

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
  await expect(page.locator('.dv-dev[data-device="Pixel 8"]')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('.dv-dev[data-device="Pixel 8"] small')).toHaveText(/^Idle/);
  await expect(page.getByText('Test Film')).toHaveCount(0);
  await expect(page.locator('.remote-now')).toHaveCount(0);
});
