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

// The DJ panel hangs outside Now Playing and is given the cover's colours when it is added; its stand-in was measured before that and came in the page's teal.
test('The DJ panel in Now Playing and its stand-in have one colour from the press on', async ({ page }) => {
  test.setTimeout(60_000); await page.setViewportSize({ width: 1900, height: 950 }); let lag = 0;
  await page.routeWebSocket(/_blazor/, (ws) => {
    const server = ws.connectToServer();
    ws.onMessage((m) => { if (lag) setTimeout(() => server.send(m), lag); else server.send(m); });
    server.onMessage((m) => { if (lag) setTimeout(() => ws.send(m), lag); else ws.send(m); });
  });
  await signIn(page); await page.goto('/songs'); await page.locator('html[data-live]').waitFor({ state: 'attached' });
  await page.locator('.track:has(img[src*="/art/"]) button.track-main').first().click(); await page.getByRole('button', { name: 'Open Now Playing' }).first().click();
  const dj = page.locator('.np button[aria-haspopup=dialog].ls-dj').filter({ visible: true }).first(), pop = page.locator('.dj-pop:not(.m-ghost)'); await expect(dj).toBeVisible(); await page.waitForTimeout(1500);
  await dj.click(); await expect(pop).toBeVisible(); await page.waitForTimeout(800); await page.keyboard.press('Escape'); await expect(pop).toHaveCount(0); await page.waitForTimeout(500); lag = 150;
  await page.evaluate(() => { const w = window as any; w.__c = []; const look = () => {
    for (const [k, s] of [['soon', '.menu-soon'], ['menu', '.dj-pop:not(.m-ghost)']]) { const e = document.querySelector(s); if (e) w.__c.push([k, getComputedStyle(e).backgroundColor]); } requestAnimationFrame(look); }; look(); });
  await dj.click(); await expect(pop).toBeVisible(); await page.waitForTimeout(900);
  const c: [string, string][] = await page.evaluate(() => (window as any).__c), of = (k: string) => [...new Set(c.filter((x) => x[0] === k).map((x) => x[1]))];
  expect(of('menu'), 'the panel keeps the colour it came in').toHaveLength(1); expect(of('soon'), 'its stand-in has that colour from the press on').toEqual(of('menu'));
});
