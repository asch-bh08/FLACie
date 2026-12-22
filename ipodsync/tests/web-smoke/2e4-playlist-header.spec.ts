import { test, expect, type Page } from '@playwright/test';

// 2e4 (a) (owner, 18 Dec: "…"): the web playlist page's header is the phone's: four of its albums'
// covers (or the one cover) run edge to edge across the top and fade into the page, the name over the faded foot. On a PC the same inside the card.
// Since 3k4 a phone has them in a square beside the name instead, so more songs fit on the first screen.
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
  test(`the playlist header is its covers: beside the name on a phone, fading into the page on a PC (${name})`, async ({ page }) => {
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
      await page.getByRole('menuitem', { name: 'Add to playlist' }).first().click();
      await page.getByRole('menuitem', { name: 'Add to ' + plName }).click();
      await page.waitForTimeout(400);
    }
    await live(page, url);
    const hero = page.locator('.pl-hero');
    const art = hero.locator('.pl-mosaic');
    await expect(art).toBeVisible({ timeout: 20_000 });
    await page.waitForTimeout(1200);
    const hb = (await hero.boundingBox())!, ab = (await art.boundingBox())!, tb = (await hero.locator('h1').boundingBox())!;
    if (w < 600) {
      // a phone (3k4): the four covers in a square of up to 150 px beside the name, the buttons in one row under both
      expect(ab.width).toBeGreaterThanOrEqual(96); expect(ab.width).toBeLessThanOrEqual(151); expect(Math.abs(ab.width - ab.height)).toBeLessThanOrEqual(1);
      expect(tb.x).toBeGreaterThanOrEqual(ab.x + ab.width); expect(tb.y).toBeLessThan(ab.y + ab.height);
      const row = (await hero.locator('.page-buttons').boundingBox())!;
      expect(row.y).toBeGreaterThanOrEqual(ab.y + ab.height);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
      await page.screenshot({ path: `test-results/2e4-header-${w}.png` });
      return;
    }
    // a PC: edge to edge across the whole card, from its top
    { expect(Math.abs(ab.x - hb.x)).toBeLessThanOrEqual(2); expect(Math.abs(ab.x + ab.width - (hb.x + hb.width))).toBeLessThanOrEqual(2); expect(Math.abs(ab.y - hb.y)).toBeLessThanOrEqual(2); }
    // the covers fade into the page: a fade over their foot, and the name sits on it
    const fade = await art.evaluate((e) => { const c = getComputedStyle(e); return c.maskImage || (c as any).webkitMaskImage || ''; });
    if (w < 600) {
      // a square inside the page's edge, as wide as the window allows up to 150 px
      expect(Math.abs(ab.width - ab.height)).toBeLessThanOrEqual(1);
      expect(Math.abs(ab.width - Math.min(150, w - 184))).toBeLessThanOrEqual(1);
      expect(ab.x).toBeGreaterThanOrEqual(8);
      expect(fade).not.toContain('gradient');
      // the name to its right, level with it, and the buttons under it
      expect(tb.x).toBeGreaterThanOrEqual(ab.x + ab.width + 8);
      expect(tb.x + tb.width).toBeLessThanOrEqual(w);
      expect(tb.y).toBeGreaterThanOrEqual(ab.y - 1); expect(tb.y + tb.height).toBeLessThanOrEqual(ab.y + ab.height + 1);
      const pb = (await hero.locator('.page-buttons .pb-play').first().boundingBox())!;
      expect(pb.y).toBeGreaterThanOrEqual(ab.y + ab.height);
    } else {
      // across the whole card, from its top
      expect(Math.abs(ab.x - hb.x)).toBeLessThanOrEqual(2); expect(Math.abs(ab.x + ab.width - (hb.x + hb.width))).toBeLessThanOrEqual(2); expect(Math.abs(ab.y - hb.y)).toBeLessThanOrEqual(2);
      // the covers fade into the page: a fade over their foot, and the name sits on it
      expect(fade).toContain('linear-gradient');
      expect(tb.y).toBeLessThan(ab.y + ab.height);
      expect(tb.y + tb.height).toBeGreaterThan(ab.y + ab.height * 0.5);
    }
    // nothing runs off the side
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    await page.screenshot({ path: `test-results/2e4-header-${w}.png` });
  });
}
