import { test, expect, Page } from '@playwright/test';
import { coverPng } from '../../tools/loadtest/covers.mjs';

// Liked songs is a playlist's page (30 Dec, 4y7; the folding top itself: 4x6-list-page.spec.ts): its words read on any cover, and with nothing liked it is the heart alone.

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

test('its words and small buttons read on a white cover too', async ({ page }) => {
  test.setTimeout(90_000);
  // the whitest cover there is, drawn by the browser itself, so the picture under the words is as bright as it gets
  await page.goto('/login'); const white = Buffer.from(await page.evaluate(() => { const c = document.createElement('canvas'); c.width = c.height = 400; const x = c.getContext('2d')!; x.fillStyle = '#fff'; x.fillRect(0, 0, 400, 400); return c.toDataURL('image/png').split(',')[1]; }), 'base64');
  await signIn(page, () => white); await none(page); await like(page, 3);
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 844 }); await page.goto('/favorites'); await expect(page.locator('header.fold-head > :is(.pl-mosaic, .pl-cover) img').first()).toBeVisible({ timeout: 20_000 }); await page.waitForTimeout(1500);
    for (const sel of ['.fold-head h1', '.fold-head .pl-facts', '.fold-head .pb-sq svg']) {
      const el = page.locator(sel).first(), ink = await el.evaluate((e) => { const c = document.createElement('canvas'); c.width = c.height = 1; const x = c.getContext('2d')!; x.fillStyle = getComputedStyle(e).color; x.fillRect(0, 0, 1, 1); return [...x.getImageData(0, 0, 1, 1).data].slice(0, 3); });
      const b = (await el.boundingBox())!; await el.evaluate((e) => { (e as HTMLElement).style.visibility = 'hidden'; });
      const png = await page.screenshot({ clip: { x: b.x, y: b.y, width: Math.min(b.width, 120), height: b.height } }); await el.evaluate((e) => { (e as HTMLElement).style.visibility = ''; });
      const ground = await page.evaluate(async (d) => { const i = new Image(); i.src = 'data:image/png;base64,' + d; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const x = c.getContext('2d')!; x.drawImage(i, 0, 0); const p = x.getImageData(0, 0, c.width, c.height).data; let top = [0, 0, 0]; for (let k = 0; k < p.length; k += 4) if (p[k] + p[k + 1] + p[k + 2] > top[0] + top[1] + top[2]) top = [p[k], p[k + 1], p[k + 2]]; return top; }, png.toString('base64'));
      const lum = (c: number[]) => { const [r, g, l] = c.map((v) => { const s = v / 255; return s <= .03928 ? s / 12.92 : ((s + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * l; };
      const [hi, lo] = [lum(ink), lum(ground)].sort((a, z) => z - a); expect((hi + .05) / (lo + .05), `${sel} at ${width}: ${ink} on ${ground}`).toBeGreaterThan(/h1|svg/.test(sel) ? 3 : 4.5);
    }
  }
});

test('nothing liked yet: the heart alone, no cover', async ({ page }) => {
  await signIn(page, coverPng); await none(page);
  await expect(page.getByText('No liked songs yet.')).toBeVisible(); await expect(page.locator('header.fold-head')).toHaveCount(0); await expect(page.locator('.liked-cover')).toBeVisible();
});
