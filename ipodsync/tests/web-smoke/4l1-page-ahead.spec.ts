import { test, expect, Page } from '@playwright/test';

// 4l1 (27 Dec): a page not opened before is asked for while the mouse rests on its link, over an ordinary address, so it stands
// there whole in the next frame after the click, before the live line has answered. The live line (a WebSocket) is held here by a relay in the test.
let hold = 0;
async function signIn(page: Page, width = 390) {
  hold = 0;
  await page.routeWebSocket(/_blazor/, (ws) => {
    const server = ws.connectToServer(); let line = Promise.resolve();
    ws.onMessage((m) => server.send(m));
    server.onMessage((m) => { const wait = hold; const t0 = Date.now(); line = line.then(async () => { while (hold && Date.now() - t0 < wait) await new Promise((r) => setTimeout(r, 20)); ws.send(m); }); });
  });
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
const ahead = (page: Page) => page.locator('main.kept-page:not(.page-frame)');

for (const [kind, from, part] of [['album', '/albums', '.track-main'], ['artist', '/artists', '.detail-head h1']] as const) test(`${kind}: whole before the live line has answered, and the live page takes over without a jump`, async ({ page }) => {
  await signIn(page); const card = `main a.card[href^="/${kind}/"]`;
  await open(page, from, card);
  const next = page.locator(card).nth(1), name = (await next.locator('.card-title').textContent())!.trim();
  const errors: string[] = []; page.on('pageerror', (e) => errors.push(e.message));
  hold = 5000; await next.hover(); await page.waitForTimeout(500); const t0 = Date.now(); await next.click({ delay: 90 });
  await expect(ahead(page).locator('h1').first()).toHaveText(name, { timeout: 900 });
  await expect(ahead(page).locator(part).first()).toBeVisible({ timeout: 300 }); console.log(`${kind}: whole after ${Date.now() - t0} ms, the line held 5000`);
  const at = (sel: string) => page.evaluate((q) => { const r = document.querySelector(q)?.getBoundingClientRect(); return r && [r.x, r.y, r.width].map(Math.round); }, sel);
  // (its parts move in first, and the mouse lifts what it rests on)
  await page.mouse.move(2, 600); let was = await at(`main.kept-page ${part}`); for (let i = 0; i < 12; i++) { await page.waitForTimeout(250); const now = await at(`main.kept-page ${part}`); if (i > 2 && String(now) === String(was)) break; was = now; }
  hold = 0; await gone(page);
  await expect(page.locator('main.content h1').first()).toHaveText(name); await page.waitForTimeout(300);
  expect(await at(`main.content ${part}`)).toEqual(was); expect(errors).toEqual([]);
});

test('a song pressed in the page that came ahead plays; a finger asks for nothing (it only took the line from the live answer)', async ({ page }) => {
  await signIn(page); const card = 'main a.card[href^="/album/"]'; await open(page, '/albums', card);
  const asked: string[] = []; page.on('request', (r) => { if (r.headers()['x-ahead']) asked.push(new URL(r.url()).pathname); });
  await page.locator(card).nth(3).evaluate((a) => { const o = { bubbles: true, isPrimary: true, pointerType: 'touch', clientX: 90, clientY: 400 }; for (const k of ['pointerover', 'pointerdown', 'pointerup']) a.dispatchEvent(new PointerEvent(k, o)); });
  await page.waitForTimeout(250); expect(asked).toEqual([]);
  hold = 1500; await page.locator(card).nth(2).hover(); await page.waitForTimeout(500); await page.locator(card).nth(2).click({ delay: 90 });
  await ahead(page).locator('.track-main').first().evaluate((b: HTMLElement) => b.click(), null, { timeout: 900 });
  hold = 0; await gone(page); expect(asked.length).toBe(1);
  await expect.poll(() => page.evaluate(() => (window as any).__flaciePlayingAt || 0), { timeout: 15_000 }).toBeGreaterThan(0);
});
