import { test, expect, Page } from '@playwright/test';
import { setupDone } from './setup-done';

// 22 Dec, 3z7: the cover itself is behind the top of Home and fades out into the page's own colour; it follows the song and scrolls away with the page.

const pic = (hue: number) => `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600"><rect width="600" height="600" fill="hsl(${hue},70%,45%)"/><circle cx="380" cy="230" r="150" fill="hsl(${(hue + 150) % 360},80%,65%)"/></svg>`;

async function signIn(page: Page) {
  // every cover a picture of its own: the mock's are one see-through dot
  await page.route('**/art/**', (r) => { let h = 7; for (const c of new URL(r.request().url()).pathname) h = (h * 31 + c.charCodeAt(0)) >>> 0; return r.fulfill({ contentType: 'image/svg+xml', body: pic(h % 360) }); });
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForLoadState('load');
}
const now = (page: Page) => page.locator('.home-cover .cover.in img').last().getAttribute('src').then((s) => new URL(s!, 'http://x').pathname);
async function play(page: Page, n: number) {
  await page.goto('/songs');
  await page.locator('.tracks .track-main').nth(n).click();
  await expect(page.getByRole('button', { name: 'Open Now Playing' })).toBeVisible({ timeout: 20_000 });
}

for (const [name, width, height] of [['phone', 390, 844], ['tablet', 820, 1180], ['small', 320, 568], ['desktop', 1440, 900], ['wide', 2560, 1200]] as const) {
  test(`the cover fades into the page behind Home, ${name}`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width, height });
    await signIn(page); await page.goto('/'); await setupDone(page);
    const cover = page.locator('.home-cover');
    await expect(cover.locator('.cover.in img').last()).toBeVisible({ timeout: 20_000 });
    // (the page's own opening rise is over first)
    await expect.poll(() => cover.evaluate((e) => e.getBoundingClientRect().top + scrollY), { timeout: 5000 }).toBeLessThanOrEqual(0);
    const m = await cover.evaluate((e) => {
      const r = e.getBoundingClientRect(), s = getComputedStyle(e);
      return { left: r.left, right: r.right, top: r.top + scrollY, h: r.height, mask: s.maskImage || s.webkitMaskImage, clicks: s.pointerEvents, over: document.documentElement.scrollWidth - innerWidth };
    });
    // edge to edge, up under the top bar, and its mask ends at nothing
    expect(m.left).toBeLessThanOrEqual(0); expect(m.right).toBeGreaterThanOrEqual(width - 20); expect(m.top).toBeLessThanOrEqual(0);
    expect(m.h).toBeGreaterThan(380); expect(m.mask).toMatch(/rgba\(0, 0, 0, 0\)\)$/); expect(m.clicks).toBe('none'); expect(m.over).toBeLessThanOrEqual(0);
    await page.waitForTimeout(1500); await page.screenshot({ path: `test-results/shots/3z7-${name}.png` });
    // it goes away with the page
    await page.evaluate(() => scrollTo({ top: 300, behavior: 'instant' }));
    expect(await cover.evaluate((e) => e.getBoundingClientRect().top)).toBeLessThanOrEqual(-290);
    await page.screenshot({ path: `test-results/shots/3z7-${name}-scrolled.png` });
    await page.evaluate(() => { scrollTo({ top: 0, behavior: 'instant' }); document.documentElement.dataset.theme = 'light'; });
    await page.waitForTimeout(600); await page.screenshot({ path: `test-results/shots/3z7-${name}-light.png` });
  });
}

test('it is the song playing, and the next song takes over', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 800 });
  await signIn(page); await page.goto('/'); await setupDone(page);
  const shown = async () => { await expect(page.locator('.home-cover .cover.in img').last()).toBeVisible({ timeout: 20_000 }); return now(page); };
  const bar = () => page.locator('.player .cover img').first().getAttribute('src').then((s) => new URL(s!, 'http://x').pathname);
  await play(page, 0); await page.locator('a[href="/"]').first().click();
  const first = await shown(); expect(first).toBe(await bar());
  // another song, one that is shown (Home deals more picks than fit and hides the rest; a click on a hidden one waits for ever) and has another cover
  // (the picks are random: four were dealt without a single song among them, 23 Dec; New picks deals again)
  await expect(page.locator('.htri-tile:visible').first()).toBeVisible({ timeout: 20_000 });
  const tiles = page.locator('.htri-tile[data-warm]:visible'), another = () => tiles.evaluateAll((l, f) => l.findIndex((e) => { const s = e.querySelector('img')?.getAttribute('src'); return !!s && new URL(s, 'http://x').pathname !== f; }), first);
  let other = await another(); for (let i = 0; i < 12 && other < 0; i++) { await page.getByRole('button', { name: 'New picks' }).click(); await page.waitForTimeout(400); other = await another(); }
  expect(other).toBeGreaterThanOrEqual(0);
  await tiles.nth(other).click();
  await page.locator('.htri-acts > .primary:visible').click();
  await expect.poll(async () => (await now(page)) === (await bar()), { timeout: 15_000 }).toBe(true);
  // never more than the new one and the one it takes over from
  expect(await page.locator('.home-cover .cover').count()).toBeLessThanOrEqual(2);
});
