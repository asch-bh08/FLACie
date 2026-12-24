import { test, expect, Page } from '@playwright/test';
import { coverPng } from '../../tools/loadtest/covers.mjs';

// 23 Dec, 4e0 and 4e1: behind the top of Liked songs stands the first song's cover, going out into the page, and its colour runs on under the songs;
// the square beside the name is the liked songs' own covers with the heart as a round mark on the corner across from Play (24 Dec, 4i3), and the small buttons carry the cover's colour.

async function signIn(page: Page, art: (path: string) => Buffer) {
  await page.route('**/art/**', (r) => r.fulfill({ contentType: 'image/png', body: art(new URL(r.request().url()).pathname) }));
  await page.goto('/login'); await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login')); await page.waitForLoadState('load');
}
async function like(page: Page, n: number) {
  await page.goto('/songs'); const hearts = page.locator('.track button[aria-label="Add to liked songs"]'); await hearts.first().waitFor({ timeout: 20_000 }); await page.waitForTimeout(800);
  for (let i = 0; i < n; i++) { await hearts.nth(i).click(); await page.waitForTimeout(250); }
}

// the likes belong to the account every spec signs in with: each test starts and ends without any
async function none(page: Page) {
  await page.goto('/favorites'); const empty = page.getByText('No liked songs yet.'), more = page.getByRole('group', { name: 'Page buttons' }).getByRole('button', { name: 'More' });
  await expect(empty.or(more).first()).toBeVisible({ timeout: 20_000 }); await page.waitForTimeout(800); if (await empty.isVisible()) return;
  await more.click(); const clear = page.getByRole('menu', { name: 'More' }).getByRole('menuitem', { name: 'Clear all liked songs' });
  await clear.click(); await expect(page.getByRole('menu', { name: 'More' }).getByRole('alert')).toBeVisible(); await clear.click(); await expect(empty).toBeVisible();
}
test.afterEach(async ({ page }) => none(page));

test('the first song\'s cover fades out behind the top, at every size', async ({ page }) => {
  test.setTimeout(150_000);
  await signIn(page, coverPng); await none(page); await like(page, 5); await page.goto('/favorites');
  for (const [width, height] of [[390, 844], [320, 568], [820, 1180], [1440, 900], [2560, 1200]]) {
    await page.setViewportSize({ width, height });
    const cover = page.locator('.page-favourites .page-cover'); await expect(cover.locator('img').last()).toBeVisible({ timeout: 20_000 });
    await expect.poll(() => cover.evaluate((e) => e.getBoundingClientRect().top + scrollY), { timeout: 5000 }).toBeLessThanOrEqual(0);
    const m = await cover.evaluate((e) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e), b = document.querySelector('.page-favourites .pb-sq:last-of-type, .page-favourites .pb-more .pb-sq')!;
      const own = document.querySelector('.liked-hero > :is(.pl-mosaic, .pl-cover)')!, sq = own.getBoundingClientRect(), mk = document.querySelector('.liked-mark')!.getBoundingClientRect(), play = document.querySelector('.liked-hero .pb-play')!.getBoundingClientRect();
      return { left: r.left, right: r.right, h: r.height, mask: s.maskImage || s.webkitMaskImage, clicks: s.pointerEvents, over: document.documentElement.scrollWidth - innerWidth, box: getComputedStyle(b).backgroundColor, square: sq.width - sq.height, pics: own.querySelectorAll('img').length, bigHeart: !!document.querySelector('.liked-cover'),
        mark: { w: mk.width, round: mk.width - mk.height, atCorner: Math.abs(mk.left - sq.left) + Math.abs(mk.top - sq.top), left: mk.left, smaller: mk.width < play.width, clear: mk.right <= play.left || mk.bottom <= play.top }, tap: document.elementFromPoint(mk.left + mk.width / 2, mk.top + mk.height / 2)?.closest('button')?.className ?? '' }; });
    expect(m.left, `${width}`).toBeLessThanOrEqual(0); expect(m.right, `${width}`).toBeGreaterThanOrEqual(width - 20);
    expect(m.h, `${width}`).toBeGreaterThan(370); expect(m.h, `${width}`).toBeLessThan(Math.max(400, height * .85));
    expect(m.mask).toMatch(/rgba\(0, 0, 0, 0\)\)$/); expect(m.clicks).toBe('none'); expect(m.over, `${width}`).toBeLessThanOrEqual(0);
    expect(Math.abs(m.square)).toBeLessThan(1); expect(m.bigHeart).toBe(false); expect(m.pics, 'real covers').toBeGreaterThan(0);
    expect(m.mark.w, `${width}`).toBeGreaterThan(30); expect(Math.abs(m.mark.round)).toBeLessThan(1); expect(m.mark.atCorner, `${width}`).toBeLessThan(16); expect(m.mark.left).toBeGreaterThanOrEqual(0); expect([m.mark.smaller, m.mark.clear]).toEqual([true, true]);
    expect(m.tap, 'a tap on the heart is a tap on the cover: Play').toContain('pb-play');
    await page.screenshot({ path: `test-results/shots/4e0-${width}.png` });
  }
  await page.evaluate(() => scrollTo({ top: 300, behavior: 'instant' }));
});

test('its words and small buttons read on a white cover too', async ({ page }) => {
  test.setTimeout(90_000);
  // the whitest cover there is, drawn by the browser itself, so the picture under the words is as bright as it gets
  await page.goto('/login'); const white = Buffer.from(await page.evaluate(() => { const c = document.createElement('canvas'); c.width = c.height = 400; const x = c.getContext('2d')!; x.fillStyle = '#fff'; x.fillRect(0, 0, 400, 400); return c.toDataURL('image/png').split(',')[1]; }), 'base64');
  await signIn(page, () => white); await none(page); await like(page, 3);
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 844 }); await page.goto('/favorites'); await expect(page.locator('.page-cover img').last()).toBeVisible({ timeout: 20_000 }); await page.waitForTimeout(1500);
    for (const sel of ['.liked-hero h1', '.liked-hero .pl-facts', '.liked-hero .pb-sq svg']) {
      const el = page.locator(sel).first(), ink = await el.evaluate((e) => { const c = document.createElement('canvas'); c.width = c.height = 1; const x = c.getContext('2d')!; x.fillStyle = getComputedStyle(e).color; x.fillRect(0, 0, 1, 1); return [...x.getImageData(0, 0, 1, 1).data].slice(0, 3); });
      const b = (await el.boundingBox())!; await el.evaluate((e) => { (e as HTMLElement).style.visibility = 'hidden'; });
      const png = await page.screenshot({ clip: { x: b.x, y: b.y, width: Math.min(b.width, 120), height: b.height } }); await el.evaluate((e) => { (e as HTMLElement).style.visibility = ''; });
      const ground = await page.evaluate(async (d) => { const i = new Image(); i.src = 'data:image/png;base64,' + d; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const x = c.getContext('2d')!; x.drawImage(i, 0, 0); const p = x.getImageData(0, 0, c.width, c.height).data; let top = [0, 0, 0]; for (let k = 0; k < p.length; k += 4) if (p[k] + p[k + 1] + p[k + 2] > top[0] + top[1] + top[2]) top = [p[k], p[k + 1], p[k + 2]]; return top; }, png.toString('base64'));
      const lum = (c: number[]) => { const [r, g, l] = c.map((v) => { const s = v / 255; return s <= .03928 ? s / 12.92 : ((s + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * l; };
      const [hi, lo] = [lum(ink), lum(ground)].sort((a, z) => z - a); expect((hi + .05) / (lo + .05), `${sel} at ${width}: ${ink} on ${ground}`).toBeGreaterThan(/h1|svg/.test(sel) ? 3 : 4.5);
    }
  }
});

test('nothing liked yet: no cover, no colour, the page as it was', async ({ page }) => {
  await signIn(page, coverPng); await none(page);
  await expect(page.getByText('No liked songs yet.')).toBeVisible(); await expect(page.locator('.page-cover, .liked-mark')).toHaveCount(0); await expect(page.locator('.liked-cover')).toBeVisible();
});
