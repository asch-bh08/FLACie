import { test, expect, type Page } from '@playwright/test';
import { menuUp } from './menu-up';

// The header of a playlist, an album and an artist (4e9, mockup A, 23 Dec): the cover, which is Play, beside it the name, facts and three icons, then
// straight into the songs. A playlist's cover is four of its albums', an artist's a circle.
test.use({ locale: 'en-GB' });

async function signIn(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForLoadState('load');
  await page.waitForTimeout(1500);
}
async function live(page: Page, url: string) {
  await page.waitForTimeout(300);
  const ws = page.waitForEvent('websocket', { predicate: (w) => w.url().includes('_blazor'), timeout: 20_000 }).catch(() => null);
  try { await page.goto(url); } catch { await page.waitForTimeout(800); await page.goto(url); }   // (an in-app move can cut the first load short)
  await ws; await page.waitForTimeout(800);
}

for (const [name, w, h] of [['phone 390', 390, 844], ['phone 320', 320, 700], ['PC', 1440, 900]] as const) {
  test(`the header: the cover beside the name, three icons under it, then the songs (${name})`, async ({ page }) => {
    test.setTimeout(180_000);
    await page.setViewportSize({ width: w, height: h });
    await signIn(page);
    const plName = 'Rally ' + w;
    await live(page, '/playlists');
    await page.getByLabel('New playlist name').fill(plName);
    await page.getByRole('button', { name: 'Create' }).click();
    await page.waitForURL(/\/playlist\//);
    const url = page.url();
    // a song from each of four albums, so the header is the four covers
    await live(page, '/albums');
    const albums = await page.locator('main a[href^="/album/"]').evaluateAll((as) => [...new Set(as.map((a) => a.getAttribute('href')!))].slice(0, 4));
    for (const a of albums) {
      await live(page, a);
      await page.getByRole('button', { name: /^More for / }).first().click();
      await menuUp(page);
      await page.getByRole('menuitem', { name: 'Add to playlist' }).first().click();
      await page.getByRole('menuitem', { name: 'Add to ' + plName }).click();
      await page.waitForTimeout(400);
    }
    await live(page, url);
    const hero = page.locator('.pl-hero');
    // on a wide window the four covers lie across the whole top instead of in the square beside the name (4a5, its own spec measures them)
    const across = w >= 1100;
    await expect(across ? page.locator('.pg-band') : hero.locator('.pl-mosaic')).toBeVisible({ timeout: 20_000 });
    await page.waitForTimeout(1200);
    await page.mouse.move(2, 2);
    const box = async (sel: string) => (await page.locator(sel).first().boundingBox())!;
    const check = async (head: string, art: string, firstRow: string) => {
      const a = await box(`${head} ${art}`), t = await box(`${head} h1`), play = await box(`${head} .pb-play`), more = await box(`${head} .pb-more > button`), list = await box(firstRow);
      const side = w >= 1100 ? 192 : w > 760 ? 176 : w > 340 ? 150 : 120;
      expect(Math.abs(a.width - side)).toBeLessThanOrEqual(1); expect(Math.abs(a.height - side)).toBeLessThanOrEqual(1);
      expect(t.x).toBeGreaterThanOrEqual(a.x + a.width + 8);
      // a wide window's big name, its lines and the big Play are a little taller than the cover and stand on its middle (4a4)
      // (on the narrowest phone a two-line name, its lines and the icons are taller than the cover, and stand on its middle too)
      const over = across ? 9 : w <= 340 ? 28 : 1;
      expect(t.y).toBeGreaterThanOrEqual(a.y - over); expect(t.y + t.height).toBeLessThanOrEqual(more.y + 1);
      // Play is round and sticks 8 px out of the cover's corner; the icons are beside the cover, under the name
      expect(Math.abs(play.width - play.height)).toBeLessThanOrEqual(1); expect(play.width).toBeGreaterThanOrEqual(w <= 340 ? 52 : 60);
      expect(Math.abs(play.x + play.width - a.x - a.width - 8)).toBeLessThanOrEqual(1); expect(Math.abs(play.y + play.height - a.y - a.height - 8)).toBeLessThanOrEqual(1);
      expect(more.x).toBeGreaterThan(t.x); expect(more.y).toBeGreaterThanOrEqual(t.y + t.height); expect(more.y + more.height).toBeLessThanOrEqual(a.y + a.height + over);
      expect(list.y).toBeLessThan(w < 760 ? 300 : w >= 1100 ? 326 : 310);   // the first song on the top third of a phone; a wide PC window's cover is 16 px bigger (4d3)
      await expect(page.locator('.topbar .frame-title')).toHaveCSS('opacity', '0');   // the name stands once
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    };
    await check('.pl-hero', '.pl-mosaic', '.pl-main .tracks > li');
    await expect(page.locator(across ? '.pg-band .cover' : '.pl-hero .pl-mosaic .cover')).toHaveCount(4);
    // More opens inside the window
    await hero.locator('.pb-more > button').click();
    const m = await box('.pb-menu'); expect(m.x).toBeGreaterThanOrEqual(0); expect(m.x + m.width).toBeLessThanOrEqual(w);
    await page.keyboard.press('Escape');
    await live(page, albums[0]);
    await check('.detail-head', '.detail-cover', 'main .tracks > li');
    await live(page, '/artist/Hires%20Lab');
    await check('.detail-head', '.detail-cover', 'main h2.section');
    expect(await page.locator('.detail-cover').evaluate((e) => getComputedStyle(e).borderTopLeftRadius)).toBe('50%');
    // scrolled away, the name and a Play are in the top bar
    await live(page, url);
    await page.evaluate(() => { const s = document.createElement('style'); s.textContent = 'main { padding-bottom: 1500px !important; }'; document.head.append(s); });
    await page.mouse.move(w / 2, h / 2); await page.mouse.wheel(0, 700);
    await expect(page.locator('.topbar .frame-title')).toHaveCSS('opacity', '1', { timeout: 4000 });
    await expect(page.locator('.topbar .pc-bar-play')).toBeVisible();
  });
}
