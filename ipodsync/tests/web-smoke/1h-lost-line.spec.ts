import { test, expect, Page } from '@playwright/test';

// The connection drops for a few seconds while a song plays (a lift, a tunnel, Wi-Fi to mobile data): the music goes on, the page says nothing loud and does
// not reload, and once the line is back its buttons work again, on the same song (3v2).

async function signIn(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForLoadState('load');
}

for (const [size, w, h] of [['phone', 390, 844], ['PC', 1440, 900]] as const) {
  test(`${size}: a line lost for five seconds costs nothing: the song plays on and the buttons work again`, async ({ page }) => {
    test.setTimeout(100_000);
    await page.setViewportSize({ width: w, height: h });
    await page.addInitScript(() => { const op = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { this.loop = true; return op.call(this); }; });
    // the page's own line to the server goes through here, so it can be cut like a lost signal does; `down` refuses new ones too
    let down = false; const lines: { close: () => void }[] = [];
    await page.routeWebSocket(/_blazor/, (ws) => {
      if (down) { void ws.close({ code: 1011 }); return; }
      const server = ws.connectToServer();
      lines.push({ close: () => { void server.close(); void ws.close({ code: 1011 }); } });
    });
    await signIn(page);
    await page.goto('/artist/Hires%20Lab');
    await page.getByRole('link', { name: /Lab Album/ }).first().click();
    await page.locator('.tracks .track-main').first().click();
    const clock = () => page.evaluate(() => (window as any).flacie.clock() as [number, number, boolean]);
    await expect.poll(async () => { const [, len, paused] = await clock(); return len > 0 && !paused; }, { timeout: 20_000 }).toBe(true);
    await page.evaluate(() => { (window as any).__samePage = true; });
    const song = await page.locator('.player .bar-text b').innerText();

    down = true; for (const l of lines.splice(0)) l.close();
    for (let i = 0; i < 10; i++) { await page.waitForTimeout(500); expect((await clock())[2], 'paused while the line was down').toBe(false); }
    down = false;

    // back by itself: the pause button is the server's to answer, so it working means the page is alive again
    const from = Date.now();
    await expect(async () => {
      if (!(await clock())[2]) await page.locator('.player').getByRole('button', { name: 'Pause' }).first().click({ timeout: 1000 });
      expect((await clock())[2]).toBe(true);
    }).toPass({ timeout: 20_000, intervals: [500] });
    console.log(`${size}: buttons back ${Date.now() - from} ms after the line`);
    await expect(page.locator('.player .bar-text b')).toHaveText(song);
    expect(await page.evaluate(() => (window as any).__samePage), 'the page was not loaded again').toBe(true);
    await expect(page.locator('#components-reconnect-modal')).toBeHidden();
  });
}
