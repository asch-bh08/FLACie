import { test, expect, Page } from '@playwright/test';
import { signIn } from './sharp-helpers';

// 4l1, 25 Dec: the page kept in the browser (4l1-kept-pages.spec.ts) at every size, and when things go wrong: it stands exactly where the live one will, so
// nothing moves when that takes over; also after the phone was turned, with the line gone, and for a page that had gone wrong.
let hold = 0;
const line = (page: Page) => page.routeWebSocket(/_blazor/, (ws) => {
  const server = ws.connectToServer(); let queue = Promise.resolve();   // one after another: a held message never overtakes
  ws.onMessage((m) => server.send(m));
  server.onMessage((m) => { queue = queue.then(async () => { for (const t0 = Date.now(); hold && Date.now() - t0 < hold; ) await new Promise((r) => setTimeout(r, 20)); ws.send(m); }); });
});
test.beforeEach(() => { hold = 0; });
const gone = (page: Page) => expect.poll(() => page.evaluate(() => [document.querySelectorAll('main.kept-page').length, document.documentElement.classList.contains('kept-on')]), { timeout: 15_000 }).toEqual([0, false]);
const albums = async (page: Page) => { await page.goto('/albums'); await page.locator('html[data-live]').waitFor({ state: 'attached' }); await page.locator('main a[href^="/album/"]').first().waitFor(); await page.waitForTimeout(800); };
const openAlbum = async (page: Page) => { await page.locator('main a[href^="/album/"]').nth(1).click(); await expect(page).toHaveURL(/\/album\//); await expect(page.locator('main .track-main').first()).toBeVisible(); await gone(page); await page.waitForTimeout(500); };
/** Where the page and its first covers stand, in the copy or in the live page, and how far the window can be slid sideways. */
const places = (page: Page, of: string) => page.evaluate((of) => {
  const m = document.querySelector(of)!, at = (e: Element) => { const r = e.getBoundingClientRect(); return [r.left, r.top + scrollY, r.width].map(Math.round); };
  return { page: at(m), cards: [...m.querySelectorAll('a[href^="/album/"]')].slice(0, 8).map(at), slides: document.documentElement.scrollWidth - document.documentElement.clientWidth };
}, of);
const near = (a: number[][], b: number[][]) => a.length === b.length && a.every((r, i) => r.every((v, k) => Math.abs(v - b[i][k]) <= 1));
/** Back over a held line: the copy, then the live page, on the same places. */
const backAndCompare = async (page: Page, what: string) => {
  await page.mouse.move(2, 2);   // (a cover under the mouse is lifted 3 px in the live page: that is the hover, not a jump)
  hold = 1500; await page.evaluate(() => history.back()); await page.locator('main.kept-page').waitFor({ timeout: 900 }); await page.waitForTimeout(700);   // (it moves in for a third of a second)
  const copy = await places(page, 'main.kept-page'); expect.soft(copy.slides, `${what}: the copy slides sideways`).toBeLessThanOrEqual(0); expect(copy.cards.length).toBeGreaterThan(1);
  hold = 0; await gone(page); await page.waitForTimeout(600); const live = await places(page, 'main.content');
  expect.soft(near([copy.page, ...copy.cards], [live.page, ...live.cards]), `${what}: nothing moves when the live page takes over\n${JSON.stringify(copy)}\n${JSON.stringify(live)}`).toBe(true);
};

test('the page left stands where the live one will, at every size', async ({ page }) => {
  test.setTimeout(150_000); await line(page); await page.setViewportSize({ width: 390, height: 844 }); await signIn(page);
  for (const [w, h, big] of [[320, 568, false], [360, 780, true], [844, 390, false], [800, 1280, false], [1920, 1080, false]] as const) await test.step(`${w} x ${h}`, async () => {
    await page.setViewportSize({ width: w, height: h }); await albums(page); if (big) { await page.addStyleTag({ content: 'html { font-size: 200% !important; }' }); await page.waitForTimeout(300); }
    await openAlbum(page); await backAndCompare(page, `${w} x ${h}${big ? ', big text' : ''}`);
  });
});

test('a phone turned on its side in between: the page left is laid out for the new width', async ({ page }) => {
  await line(page); await page.setViewportSize({ width: 390, height: 844 }); await signIn(page); await albums(page); await openAlbum(page);
  await page.setViewportSize({ width: 844, height: 390 }); await page.waitForTimeout(500); await backAndCompare(page, 'turned');
});

test('no line for a while: the page left stays readable, and is live again once the line is back', async ({ page }) => {
  await line(page); await page.setViewportSize({ width: 390, height: 844 }); await signIn(page); await albums(page); await openAlbum(page);
  hold = 60_000; await page.evaluate(() => history.back()); await page.locator('main.kept-page').waitFor({ timeout: 900 });
  await page.waitForTimeout(5000); await expect(page.locator('main.kept-page a[href^="/album/"]').first()).toBeVisible();
  hold = 0; await gone(page); await openAlbum(page);
});

// 26 Dec: the live page waited unseen behind the copy at the width the window had had, and the page could be slid sideways
test('the window made small while the page left is shown: nothing sticks out, and the live page has the new width', async ({ page }) => {
  await line(page); await page.setViewportSize({ width: 1900, height: 900 }); await signIn(page); await page.goto('/'); await page.locator('main .home-aura').waitFor({ state: 'attached' }); await page.waitForTimeout(1500);
  await page.evaluate(() => (window as any).Blazor.navigateTo('/albums')); await page.locator('main:not(.kept-page) a[href^="/album/"]').first().waitFor(); await gone(page); await page.waitForTimeout(500);
  hold = 60_000; await page.evaluate(() => history.back()); await page.locator('main.kept-page').waitFor({ timeout: 900 });
  await page.setViewportSize({ width: 320, height: 844 });
  const wide = () => page.evaluate(() => [document.documentElement.scrollWidth - innerWidth, Math.round(document.querySelector('main.content:not(.kept-page)')!.getBoundingClientRect().right - innerWidth)]);
  await expect.poll(async () => Math.max(...await wide()), { timeout: 5000 }).toBeLessThanOrEqual(0);
  expect(await page.locator('main.kept-page').count()).toBe(1);   // (the line is still held: it was the waiting page that followed)
  hold = 0; await gone(page); for (const over of await wide()) expect(over).toBeLessThanOrEqual(0);
});
