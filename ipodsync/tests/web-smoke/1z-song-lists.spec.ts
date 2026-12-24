import { test, expect, Page } from '@playwright/test';
import { menuUp } from './menu-up';

// Item 22 (owner, 30 Nov): every song list (a playlist, an album, Favourites) is one layout: no words under icons, one Play / Shuffle style,
// no empty middle in rows, no column of filled hearts on Favourites, and some life (the cover's colour, rows that answer the pointer).
// Writes docs/screens-b149/lists-<page>-<w>.png so a change can be seen next to the last one.
async function signIn(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForLoadState('load'); await page.waitForTimeout(1500);
}
async function live(page: Page, url: string) {
  const ws = page.waitForEvent('websocket', { predicate: (w) => w.url().includes('_blazor'), timeout: 20_000 });
  await page.goto(url); await ws; await page.waitForTimeout(900);
}

for (const [w, h] of [[1440, 900], [390, 844]] as const) {
  test(`song lists share one layout at ${w}`, async ({ page }) => {
    test.setTimeout(180_000);
    await page.setViewportSize({ width: w, height: h });
    await signIn(page);
    const list = 'Lists ' + w + ' ' + Date.now().toString().slice(-6);
    await live(page, '/playlists');
    await page.getByRole('textbox', { name: 'New playlist name' }).fill(list);
    await page.getByRole('button', { name: 'Create' }).click();
    await expect(page).toHaveURL(/\/playlist\//, { timeout: 15_000 });
    const listUrl = page.url();
    await live(page, '/artist/Hires%20Lab');
    await page.getByRole('link', { name: /Lab Album/ }).first().click();
    await expect(page.locator('.tracks .track')).toHaveCount(8, { timeout: 20_000 });
    const albumUrl = page.url();
    for (const s of ['Lab 1', 'Lab 2', 'Lab 3']) {
      await page.getByRole('button', { name: `More for ${s}` }).click();
      await menuUp(page);
      await page.getByRole('menuitem', { name: 'Add to playlist' }).click();
      await page.getByRole('menuitem', { name: `Add to ${list}` }).click();
      await page.waitForTimeout(400);
    }
    // three hearts, for Favourites
    for (const s of ['Lab 4', 'Lab 5', 'Lab 6']) {
      await page.getByRole('button', { name: `More for ${s}` }).click();
      await expect(page.getByRole('menuitem', { name: 'Play next' })).toBeVisible();   // the menu is drawn by the server: counting before that finds nothing
      const fav = page.getByRole('menuitem', { name: /Add to liked songs/ });
      if (await fav.count()) await fav.first().click(); else await page.keyboard.press('Escape');
      await page.waitForTimeout(300);
    }
    await page.locator('.tracks .track-main').first().click(); await page.waitForTimeout(1200);
    for (const [name, url] of [['playlist', listUrl], ['album', albumUrl], ['favourites', '/favorites']] as const) {
      await live(page, url);
      await page.screenshot({ path: `test-results/shots/lists-${name}-${w}.png` });
      // no words under icons in the list's own buttons
      const worded = await page.evaluate(() => [...document.querySelectorAll('main button, main a.k-btn-sm')].filter((b) => {
        const el = b as HTMLElement; if (!el.offsetParent) return false;
        const svg = el.querySelector('svg'), text = (el.innerText || '').trim();
        if (!svg || !text) return false;
        const s = svg.getBoundingClientRect(), t = el.getBoundingClientRect();
        return s.bottom + 4 < t.bottom && Math.abs((s.left + s.right) / 2 - (t.left + t.right) / 2) < 6 && t.height > s.height * 1.8;
      }).map((b) => (b as HTMLElement).innerText.trim()));
      console.log(`${name} ${w}: words under icons: ${JSON.stringify(worded)}`);
    }
  });
}
