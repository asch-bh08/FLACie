import { test, expect, Page } from '@playwright/test';

// 4l1 (26 Dec): an album or artist not opened before stood still until the page had come over the line. Its frame is there first: the cover and the name of
// the card pressed, in the head such a page has. The live line (a WebSocket) is held here by a relay in the test, as on a phone away from home.
let hold = 0;
async function signIn(page: Page, width = 390) {
  hold = 0;
  await page.routeWebSocket(/_blazor/, (ws) => {
    const server = ws.connectToServer(); let line = Promise.resolve();
    ws.onMessage((m) => server.send(m));
    server.onMessage((m) => { const wait = hold; line = line.then(async () => { if (wait) await new Promise((r) => setTimeout(r, wait)); ws.send(m); }); });
  });
  // (the page itself, asked for at the press, would be there before its frame: 4l1-page-ahead. Here that answer is slow too)
  await page.route((u) => /^\/(album|artist)\//.test(u.pathname), (r) => r.request().headers()['x-ahead'] ? r.abort() : r.continue());
  await page.setViewportSize({ width, height: 844 });
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
}
const open = async (page: Page, url: string, card: string) => { await page.goto(url); await page.locator('html[data-live]').waitFor({ state: 'attached' }); await page.locator(card).first().waitFor(); await page.waitForTimeout(800); };
const gone = (page: Page) => expect.poll(() => page.evaluate(() => document.querySelectorAll('main.kept-page').length + (document.documentElement.classList.contains('kept-on') ? 1 : 0)), { timeout: 8000 }).toBe(0);
const box = (page: Page, frame: boolean) => page.evaluate((f) => {
  const m = document.querySelector(f ? 'main.page-frame' : 'main.content:not(.kept-page)')!;
  return ['.detail-cover', 'h1', '.detail-artist', '.detail-facts', '.pb-play', '.page-buttons'].map((q) => { const e = m.querySelector(q) as HTMLElement; if (!e) return q + ' none'; let x = 0, y = 0; for (let p: HTMLElement | null = e; p; p = p.offsetParent as HTMLElement) { x += p.offsetLeft; y += p.offsetTop; } return `${q} ${x},${y} h${e.offsetHeight}`; });
}, frame);

for (const width of [320, 390, 1440]) for (const [kind, from] of [['album', '/albums'], ['artist', '/artists']]) test(`${kind}, ${width} wide: the frame of a page not seen before comes ahead of the page, and nothing moves as the page takes over`, async ({ page }) => {
  await signIn(page, width);
  const card = `main a.card[href^="/${kind}/"]`;
  await open(page, from, card);
  // the first one ever shows how such a page looks here
  await page.locator(card).nth(0).click(); await expect(page.locator('main .detail-head h1')).toBeVisible(); await gone(page); await page.waitForTimeout(300);
  await page.locator('.rail-main a[href="/"]').first().evaluate((a: HTMLElement) => a.click()); await expect(page).toHaveURL(/\/$/);
  await open(page, from, card);
  const next = page.locator(card).nth(1), name = (await next.locator('.card-title').textContent())!.trim();
  hold = 900; const t0 = Date.now(); await next.click();
  const frame = page.locator('main.page-frame');
  await expect(frame.locator('h1')).toHaveText(name, { timeout: 700 }); console.log(`${kind} ${width}: the frame after ${Date.now() - t0} ms, the line held 900`);
  await expect(frame.locator('.pb-play')).toHaveAttribute('aria-label', `Play ${name}`);
  const was = await box(page, true);
  hold = 0; await gone(page);
  await expect(page.locator('main.content .detail-head h1')).toHaveText(name);
  expect(await box(page, false)).toEqual(was);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('Play pressed in the frame plays once the page is there; going back meanwhile leaves nothing behind', async ({ page }) => {
  await signIn(page); const card = 'main a.card[href^="/album/"]';
  await open(page, '/albums', card); await page.locator(card).nth(0).click(); await expect(page.locator('main .track-main').first()).toBeVisible(); await gone(page);
  await page.evaluate(() => history.back()); await expect(page).toHaveURL(/\/albums$/); await page.waitForTimeout(100); await gone(page); await page.waitForTimeout(600);
  hold = 900; await page.locator(card).nth(2).click(); await page.locator('main.page-frame h1').waitFor({ timeout: 700 });
  await page.evaluate(() => history.back()); await expect(page).toHaveURL(/\/albums$/); hold = 0; await page.waitForTimeout(300); await gone(page);
  await expect(page.locator(card).first()).toBeVisible(); await page.waitForTimeout(600);
  hold = 900; await page.locator(card).nth(3).click(); await page.locator('main.page-frame .pb-play').evaluate((b: HTMLElement) => b.click(), null, { timeout: 700 });
  hold = 0; await gone(page);
  await expect.poll(() => page.evaluate(() => (window as any).__flaciePlayingAt || 0), { timeout: 15_000 }).toBeGreaterThan(0);
});
