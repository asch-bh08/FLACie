import { test, expect } from '@playwright/test';
import { signIn } from './sharp-helpers';
import { setupDone } from './setup-done';

// 4i2 (25 Dec): a song pressed on Home opens the player with the song on its way. It waited until the song, its speed, its level and its fade were each set, one
// trip to the browser and back after another, so on a slow line the press seemed to do nothing for a second or more. The live line (a WebSocket) is held here.
test('a song pressed on Home opens the player with the first answer over the line, not the fourth', async ({ page }) => {
  let hold = 0;
  await page.routeWebSocket(/_blazor/, (ws) => {
    const server = ws.connectToServer(); let line = Promise.resolve();   // one after another: a held message never overtakes
    ws.onMessage((m) => server.send(m));
    server.onMessage((m) => { const until = Date.now() + hold; line = line.then(async () => { const wait = until - Date.now(); if (wait > 0) await new Promise((r) => setTimeout(r, wait)); ws.send(m); }); });
  });
  await page.setViewportSize({ width: 390, height: 844 }); await signIn(page); await page.goto('/'); await setupDone(page);
  const card = page.locator('.card.song-card[data-np]').first(); await card.waitFor({ timeout: 30_000 }); await card.scrollIntoViewIfNeeded(); await page.waitForTimeout(800);
  hold = 700;
  const ms = await card.evaluate(async (c: HTMLElement) => {
    const t = performance.now(); c.click();
    while (!document.querySelector('.np') && performance.now() - t < 10_000) await new Promise(requestAnimationFrame);
    return performance.now() - t;
  });
  console.log(`the player was there ${Math.round(ms)} ms after the press, the line held 700`);
  expect(ms).toBeLessThan(1400);   // (two trips; it took four and more: 2800)
  hold = 0; await expect(page.locator('.np')).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window as any).__flaciePlayingAt || 0), { timeout: 15_000 }).toBeGreaterThan(0);
});
