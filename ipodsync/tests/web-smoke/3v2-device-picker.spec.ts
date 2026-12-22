import { test, expect } from '@playwright/test';
import { signIn } from './sharp-helpers';

// 3v2 (22 Dec): the list of devices on the player's bar asks for the other devices every 3 s while it is open. Send here, Play here and the link below it closed
// the list without stopping that, so it went on for as long as the page was open.
const MOCK = `http://127.0.0.1:${process.env.MOCK_PORT || 8196}`;
test.use({ actionTimeout: 10_000, viewport: { width: 1280, height: 800 } });
test.afterAll(async ({ request }) => { await request.get(`${MOCK}/__sessions?on=0`); });

test('the device list: Send here and All devices close it, and it stops asking', async ({ page, request }) => {
  await request.get(`${MOCK}/__sessions?on=1`);
  await signIn(page);
  await page.goto('/songs');
  await page.locator('.track button.track-main').first().click();
  const asked = async (ms: number) => { const n = async () => (await (await request.get(`${MOCK}/__counts`)).json()).sessions as number; const from = await n(); await page.waitForTimeout(ms); return (await n()) - from; };
  const pop = page.locator('.player .devpop'), button = page.locator('.player .devpick > button');
  await expect(button).toBeVisible();
  await page.waitForTimeout(1_500);
  const before = await asked(10_000);   // the strip of another device's music looks every 4 s by itself
  await button.click();
  await expect(pop.locator('.dev:not(.here)').first()).toBeVisible();
  await page.waitForTimeout(3_200);
  await pop.getByRole('button', { name: 'Send here' }).first().click();
  await expect(pop).toHaveCount(0);
  await page.waitForTimeout(3_000);   // (sending looks once itself)
  expect(await asked(10_000)).toBeLessThanOrEqual(before + 1);   // (left on, it is 3 more)
  await button.click();
  await pop.getByRole('link', { name: 'All devices and Jams' }).click();
  await page.waitForURL(/\/devices$/);
  await expect(pop).toHaveCount(0);
  await expect(page.locator('.dv-card').first()).toBeVisible();
  await page.goto('/songs');
});
