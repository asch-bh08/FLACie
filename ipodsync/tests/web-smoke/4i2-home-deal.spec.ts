import { test, expect } from '@playwright/test';
import { setupDone } from './setup-done';
import { signIn } from './sharp-helpers';

// Home's random picks do not change as the page goes live (4i2, 24 Dec): the page the server draws and the live one deal the same, so no cover is fetched twice
// and no tile changes under the finger. New picks still deals others.
test('the random picks of the page as it is drawn are the ones that stay', async ({ page }) => {
  await page.goto('/login');
  await page.locator('#jf-form summary').click(); await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click(); await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForLoadState('load'); await page.waitForTimeout(1500); await setupDone(page);
  const tiles = page.locator('.htri-tile .htri-tile-title'); await expect.poll(() => tiles.count(), { timeout: 20_000 }).toBeGreaterThan(8);
  await page.waitForTimeout(1500);   // (the library is in and the shelves are made: from here on an opening is the everyday one)
  for (let i = 0; i < 3; i++) {
    const answer = await page.goto('/'), html = await answer!.text();
    const drawn = await page.evaluate((h) => [...new DOMParser().parseFromString(h, 'text/html').querySelectorAll('.htri-tile .htri-tile-title')].map((e) => e.textContent!.trim()), html);
    expect(drawn.length).toBeGreaterThan(8);
    await expect(page.locator('html[data-live]')).toBeAttached({ timeout: 20_000 }); await page.waitForTimeout(600);
    expect((await tiles.allTextContents()).map((t) => t.trim())).toEqual(drawn);
  }
  const before = await tiles.allTextContents();
  await page.getByRole('button', { name: 'New picks' }).click();
  await expect.poll(async () => (await tiles.allTextContents()).join() !== before.join()).toBe(true);
});

// The first opening after you listened to something: the drawn page has the last visit's shelves while newer ones are worked out, and the live one took the newer
// ones, so the tiles changed all the same. The live page keeps what was drawn (the newer ones show the next time Home opens).
test('after a song was played, the picks as drawn are still the ones that stay', async ({ page }) => {
  test.setTimeout(150_000);
  await signIn(page); await setupDone(page);
  const tiles = page.locator('.htri-tile .htri-tile-title'), live = page.locator('html[data-live]');
  await expect.poll(() => tiles.count(), { timeout: 20_000 }).toBeGreaterThan(8);
  await page.goto('/songs'); await expect(live).toBeAttached({ timeout: 20_000 });
  const playing = page.locator('.player button[aria-label^="Pause"]').first();
  // (the live page is held back a second and a half: the newer shelves are sure to be ready by then, as they are on a phone's line)
  let slow = 0;
  await page.routeWebSocket(/_blazor/, (ws) => { const server = ws.connectToServer(); ws.onMessage((m) => { setTimeout(() => server.send(m), slow); }); server.onMessage((m) => ws.send(m)); });
  await page.goto('/songs'); await expect(live).toBeAttached({ timeout: 20_000 });
  for (const song of [0, 1, 2]) {
    await page.locator('.tracks .track .track-main').nth(song).click(); await expect(playing).toBeVisible({ timeout: 20_000 }); await page.waitForTimeout(1500);
    slow = 1500;
    const answer = await page.goto('/'), html = await answer!.text();
    const drawn = await page.evaluate((h) => [...new DOMParser().parseFromString(h, 'text/html').querySelectorAll('.htri-tile .htri-tile-title')].map((e) => e.textContent!.trim()), html);
    expect(drawn.length).toBeGreaterThan(8);
    await expect(live).toBeAttached({ timeout: 30_000 }); await page.waitForTimeout(2500);
    expect((await tiles.allTextContents()).map((t) => t.trim()), `after song ${song + 1}`).toEqual(drawn);
    slow = 0; await page.goto('/songs'); await expect(live).toBeAttached({ timeout: 20_000 });
  }
});
