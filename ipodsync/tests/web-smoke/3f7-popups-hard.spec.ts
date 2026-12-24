import { test, expect, Page } from '@playwright/test';
import { signIn } from './sharp-helpers';

// 3f3, 3f7, 3e8 (23 Dec): what a button opens when things go wrong. Pressed again and again nothing is left behind; one menu makes way for the next; with
// the connection gone the press is answered in words, not with nothing, and the menus work again once it is back.
const SONG = '.tracks button[aria-label^="More for"]', SHEET = '.song-sheet', ACC = '.avatar-btn', ACCOUNT = '.account-menu';

async function album(page: Page) {
  await signIn(page);
  await page.goto('/artist/Hires%20Lab');
  await page.getByRole('link', { name: /Lab Album/ }).first().click();
  await page.locator('.tracks .track-title').first().waitFor();
  await page.locator('html[data-live]').waitFor({ state: 'attached' });
  // the rows slide in from the right: a forced press goes at once, and found its button still outside the window (23 Dec)
  await page.locator(SONG).first().hover();
}

for (const [name, w, h] of [['phone', 390, 844], ['PC', 1440, 900]] as const) {
  test(`pressed again and again, a menu leaves nothing behind (${name})`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: w, height: h });
    await album(page);
    for (let i = 0; i < 6; i++) { await page.locator(ACC).first().click({ force: true }); await page.keyboard.press('Escape'); }
    await page.waitForTimeout(1500);   // (one that comes late would stand open by itself)
    await expect(page.locator(ACCOUNT)).toHaveCount(0);
    await page.locator(SONG).first().click(); await expect(page.locator(`${SHEET}:not(.m-ghost)`)).toHaveCount(1);
    await page.keyboard.press('Escape'); await expect(page.locator(SHEET)).toHaveCount(0);
    await page.locator(ACC).first().click(); await expect(page.locator(`${ACCOUNT}:not(.m-ghost)`)).toBeVisible();
    await page.keyboard.press('Escape'); await expect(page.locator(ACCOUNT)).toHaveCount(0);
  });

  test(`without a connection a press is answered, and the menus come back with it (${name})`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: w, height: h });
    // the page's own line to the server is cut as a lost Wi-Fi cuts it: setOffline alone leaves an open socket alone
    let cut = false; const lines: { close: () => Promise<void> }[] = [];
    await page.routeWebSocket(/_blazor/, (ws) => { if (cut) { void ws.close(); return; } ws.connectToServer(); lines.push(ws); });
    await album(page);
    cut = true; await page.context().setOffline(true); for (const l of lines) await l.close().catch(() => { });
    const t = Date.now(); await page.locator(SONG).first().click({ force: true });
    const said = page.locator('#components-reconnect-modal, .reconnect, [role=status], [role=alert], .toast').filter({ hasText: /connect|offline|back/i }).filter({ visible: true }).first();
    await expect(said, 'it says the connection is gone').toBeVisible({ timeout: 8000 });
    console.log(`[3f7] ${name}: said after ${Date.now() - t} ms: ${(await said.innerText()).replace(/\s+/g, ' ').slice(0, 140)}`);
    cut = false; await page.context().setOffline(false);
    await expect(said).toBeHidden({ timeout: 40_000 });
    await page.locator('html[data-live]').waitFor({ state: 'attached' });
    if (await page.locator(SHEET).count()) await page.keyboard.press('Escape');
    await page.locator(ACC).first().click(); await expect(page.locator(`${ACCOUNT}:not(.m-ghost)`)).toBeVisible({ timeout: 10_000 });
  });
}

// 24 Dec: only how far the finger went counted, so a quick short flick down did nothing (the phone app's sheets have the same rule: SheetPull.kt)
test.describe('a finger on an open menu', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });
  test('a quick short flick down closes it, a short slow pull does not', async ({ page }) => {
    await album(page);
    const c = await page.context().newCDPSession(page);
    const pull = async (px: number, ms: number) => {
      const b = (await page.locator(`${SHEET}:not(.m-ghost)`).first().boundingBox())!, x = b.x + b.width / 2, y = b.y + 24, t0 = Date.now() / 1000;
      // the times are given with the touches: a slow machine would make a flick slow
      await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }], timestamp: t0 });
      for (let i = 1; i <= 4; i++) await c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y + (px * i) / 4 }], timestamp: t0 + (ms * i) / 4000 });
      await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [], timestamp: t0 + ms / 1000 });
    };
    await page.locator(SONG).first().click(); await expect(page.locator(`${SHEET}:not(.m-ghost)`)).toBeVisible();
    await page.waitForTimeout(600);   // (it has come in: its place is read next)
    await pull(50, 400); await page.waitForTimeout(500);
    await expect(page.locator(`${SHEET}:not(.m-ghost)`), 'a short slow pull leaves it open').toBeVisible();
    await pull(50, 40);
    await expect(page.locator(SHEET), 'a flick closes it').toHaveCount(0);
  });
});
