import { test, expect } from '@playwright/test';
import { signIn } from './sharp-helpers';

// 5d2 (1 Jan): a song's menu opened in the page's colours and turned to its own cover's a moment later, and the shape that stands there until it comes was see-through.
// Every frame of the second opening, on a slow line: one colour from the first to the last, the stand-in's too, and that stand-in is solid.
test('A song menu and its stand-in have one colour from the press on', async ({ page }) => {
  test.setTimeout(60_000); await page.setViewportSize({ width: 1900, height: 950 }); let lag = 0;
  await page.routeWebSocket(/_blazor/, (ws) => {
    const server = ws.connectToServer();
    ws.onMessage((m) => { if (lag) setTimeout(() => server.send(m), lag); else server.send(m); });
    server.onMessage((m) => { if (lag) setTimeout(() => ws.send(m), lag); else ws.send(m); });
  });
  await signIn(page); await page.goto('/songs'); await page.locator('html[data-live]').waitFor({ state: 'attached' });
  const row = page.locator('.track:has(img[src*="/art/"])').filter({ has: page.locator('button[aria-haspopup=menu]') }).first(), more = row.locator('button[aria-haspopup=menu]');
  await more.click(); await expect(page.locator('.song-sheet .sm-root')).toBeVisible(); await page.waitForTimeout(1000);
  await page.keyboard.press('Escape'); await expect(page.locator('.song-sheet:not(.m-ghost)')).toHaveCount(0); await page.waitForTimeout(500); lag = 150;
  await page.evaluate(() => { const w = window as any; w.__c = []; const look = () => {
    const s = document.querySelector('.menu-soon'), m = document.querySelector('.song-sheet:not(.m-ghost) .sm-root');
    if (s) w.__c.push(['soon', getComputedStyle(s).backgroundColor]); if (m) w.__c.push(['menu', getComputedStyle(m).backgroundColor]); w.__r = requestAnimationFrame(look); }; look(); });
  await more.click(); await expect(page.locator('.song-sheet:not(.m-ghost) .sm-root')).toBeVisible(); await page.waitForTimeout(900);
  const c: [string, string][] = await page.evaluate(() => (window as any).__c), of = (k: string) => [...new Set(c.filter((x) => x[0] === k).map((x) => x[1]))];
  console.log(JSON.stringify({ soon: of('soon'), menu: of('menu') }));
  expect(of('menu'), 'the menu keeps the colour it came in').toHaveLength(1); expect(of('soon'), 'its stand-in has that colour from the press on').toEqual(of('menu'));
});
