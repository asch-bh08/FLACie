import { test, expect, Page } from '@playwright/test';

// 4l1 (25 Dec): a page you come back to is there in the next frame, as you left it, while the live one is still on its way over the line. The live line
// (a WebSocket) is held here by a relay in the test, as on a phone away from home.
let hold = 0;
async function signIn(page: Page) {
  hold = 0;
  await page.routeWebSocket(/_blazor/, (ws) => {
    const server = ws.connectToServer(); let line = Promise.resolve();   // one after another: a held message never overtakes
    ws.onMessage((m) => server.send(m));
    server.onMessage((m) => { const wait = hold; line = line.then(async () => { if (wait) await new Promise((r) => setTimeout(r, wait)); ws.send(m); }); });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.goto('/albums'); await page.locator('html[data-live]').waitFor({ state: 'attached' });
  await page.locator('main a[href^="/album/"]').first().waitFor(); await page.waitForTimeout(800);
}
const kept = (page: Page) => page.locator('main.kept-page');
// (all three read in one go, again until they hold: read one after the other, a copy that came in between was counted as gone and then found its class on; red once, 25 Dec)
const gone = (page: Page) => expect.poll(() => page.evaluate(() => [document.querySelectorAll('main.kept-page').length, document.documentElement.classList.contains('kept-on'), document.querySelector('main.content:not(.kept-page)')?.getAttribute('style') || '']), { timeout: 15_000 }).toEqual([0, false, '']);
const openAlbum = async (page: Page) => { await page.locator('main a[href^="/album/"]').nth(1).click(); await expect(page).toHaveURL(/\/album\//); await expect(page.locator('main .track-main').first()).toBeVisible(); await gone(page); await page.waitForTimeout(500); };

test('Back shows the page as it was left, at its place, before the line has answered', async ({ page }) => {
  await signIn(page);
  await page.evaluate(() => scrollTo(0, 260)); await page.waitForTimeout(200);
  const y = await page.evaluate(() => scrollY), first = await page.locator('main a[href^="/album/"]').first().getAttribute('href');
  await openAlbum(page);
  hold = 700; const t0 = Date.now();
  await page.evaluate(() => history.back());
  await expect(kept(page).locator(`a[href="${first}"]`).first()).toBeVisible({ timeout: 600 });
  console.log(`there after ${Date.now() - t0} ms, the line held 700`);
  expect(Math.abs(await page.evaluate(() => scrollY) - y)).toBeLessThan(4);
  hold = 0; await gone(page);   // and the live one takes its place without a jump
  await expect(page.locator(`main a[href="${first}"]`).first()).toBeVisible();
  expect(Math.abs(await page.evaluate(() => scrollY) - y)).toBeLessThan(4);
});

// 4i2 (25 Dec): Songs told the browser its rows are 60 high and they are 62, so a list left at its end came back two pixels short for every row not drawn yet
test('Songs left at its very end comes back at its very end', async ({ page }) => {
  await signIn(page); await page.goto('/songs'); await expect(page.locator('main .track-main').first()).toBeVisible(); await page.waitForTimeout(800);
  const end = () => page.evaluate(() => { scrollTo(0, 1e6); return scrollY; }); let y = 0; await expect.poll(async () => { const was = y; await page.waitForTimeout(250); y = await end(); return y > 1000 && y === was; }).toBe(true);
  const last = () => page.evaluate(() => { const r = [...document.querySelectorAll('main .tracks.virtual > .track')].at(-1) as HTMLElement; return { song: r.dataset.song, at: Math.round(r.getBoundingClientRect().top), left: document.documentElement.scrollHeight - innerHeight - scrollY }; }); const was = await last();
  await page.evaluate(() => (document.querySelector('.rail-main a[href="/"]') as HTMLElement).click()); await expect(page).toHaveURL(/\/$/); await page.waitForTimeout(100); await gone(page); await page.waitForTimeout(900);
  await page.evaluate(() => history.back()); await expect(page).toHaveURL(/\/songs$/); await page.waitForTimeout(100); await gone(page); await page.waitForTimeout(500);
  // what is seen, not the number of pixels above it: the rows not drawn count at the average height of the drawn ones, and that average differs from visit to visit (3y8, 26 Dec)
  const now = await last(); expect(now.song).toBe(was.song); expect(Math.abs(now.at - was.at)).toBeLessThan(4); expect(now.left).toBeLessThan(4);
});

test('a link in the kept page works, and going on while it still shows leaves nothing behind', async ({ page }) => {
  await signIn(page); await openAlbum(page);
  hold = 700; await page.evaluate(() => history.back()); await kept(page).waitFor({ timeout: 600 });
  const to = await kept(page).locator('a[href^="/album/"]').nth(2).getAttribute('href');
  await kept(page).locator('a[href^="/album/"]').nth(2).evaluate((a: HTMLElement) => a.click());
  await expect(page).toHaveURL(new RegExp(to!.replace(/[^\w/]/g, '.')));
  hold = 0; await gone(page); await expect(page.locator('main .track-main').first()).toBeVisible();
  await page.evaluate(() => history.back()); await expect(page).toHaveURL(/\/albums$/); await page.waitForTimeout(100); await gone(page); await expect(page.locator('main a[href^="/album/"]').first()).toBeVisible();
});

test('a song pressed in the kept page plays once the live page is there', async ({ page }) => {
  await signIn(page); await openAlbum(page);
  await page.evaluate(() => history.back()); await gone(page); await page.waitForTimeout(500);
  hold = 700; await page.evaluate(() => history.forward()); await kept(page).locator('.track-main').first().evaluate((b: HTMLElement) => b.click(), null, { timeout: 650 });
  hold = 0; await gone(page);
  await expect.poll(() => page.evaluate(() => (window as any).__flaciePlayingAt || 0), { timeout: 15_000 }).toBeGreaterThan(0);
});

test('with animations off the page left is there as soon, and quick steps back and forth end on the right page', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await signIn(page); await openAlbum(page);
  hold = 500; await page.evaluate(() => history.back()); await kept(page).waitFor({ timeout: 450 }); hold = 0; await gone(page);
  for (let i = 0; i < 3; i++) { await page.evaluate(() => history.forward()); await page.waitForTimeout(90); await page.evaluate(() => history.back()); await page.waitForTimeout(90); }
  await gone(page); await expect(page).toHaveURL(/\/albums$/); await expect(page.locator('main a[href^="/album/"]').first()).toBeVisible(); await expect(page.locator('main .track-main')).toHaveCount(0);
});

test('a press while a page still moves in is not lost, with a mouse and with a finger', async ({ page, browser }) => {
  for (const touch of [false, true]) {
    const p = touch ? await (await browser.newContext({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } })).newPage() : page;
    await signIn(p); const tab = await p.locator('.rail-main a[href="/library"]').boundingBox(); const card = p.locator('main a[href^="/album/"]').nth(1); const at = (await card.boundingBox())!;
    const press = (x: number, y: number) => touch ? p.touchscreen.tap(x, y) : p.mouse.click(x, y);
    await press(tab!.x + tab!.width / 2, tab!.y + tab!.height / 2); await expect(p).toHaveURL(/\/library/); await gone(p); await p.waitForTimeout(700);
    hold = 900; await p.evaluate(() => history.back()); await p.waitForFunction(() => (window as any).flacieMotion?.vt && document.querySelector('main.kept-page'), null, { timeout: 600, polling: 'raf' });
    await p.waitForTimeout(60); await press(at.x + at.width / 2, at.y + at.height / 3);
    await expect(p, touch ? 'a finger' : 'a mouse').toHaveURL(/\/album\//, { timeout: 5000 });
    hold = 0; await gone(p); await expect(p.locator('main .track-main').first()).toBeVisible();
  }
});
