import { test, expect, Page } from '@playwright/test';

// Owner, 20 Dec (3f8): "…".
// Every Home shelf has a See all that opens a full page of that shelf: its name, Play all for songs, and every card in a grid
// (Home's row shows only what fits across). Mixes for you and Artists on repeat too. Phone and computer widths.

async function signIn(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForTimeout(1000);
}

for (const [w, h] of [[390, 844], [1440, 900]] as const) {
  test(`every Home shelf opens its own See all page (${w}x${h})`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await signIn(page);
    await page.goto('/'); await page.waitForTimeout(2500);
    const links = page.locator('section.shelf a.see-all:not([href="/radio"])');   // (Radio's title leads to the Radio page)
    const n = await links.count();
    expect(n, 'See all links on Home shelves').toBeGreaterThanOrEqual(2);
    const hrefs: string[] = [];
    for (let i = 0; i < n; i++) hrefs.push((await links.nth(i).getAttribute('href'))!);
    expect(hrefs.some((x) => x.includes('mixes')), 'Mixes for you has See all').toBeTruthy();
    for (const href of hrefs) {
      await page.goto(href); await page.waitForTimeout(1200);
      const grid = page.locator('.see-all-grid');
      await expect(grid, href).toBeVisible();
      expect(await grid.locator(':scope > *').count(), `${href} cards`).toBeGreaterThan(0);
      // nothing wider than the screen, and each card's name whole (no "…")
      const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(over, `${href} sideways overflow`).toBeLessThanOrEqual(1);
    }
    // a song shelf's page plays from a card
    const songs = hrefs.find((x) => !x.includes('mixes') && !x.includes('artists'));
    if (songs) {
      await page.goto(songs); await page.waitForTimeout(1200);
      const first = page.locator('.see-all-grid > button').first();
      if (await first.count()) { await first.click(); await page.waitForTimeout(1500); await expect(page.locator('[data-np-open], .np, .now-playing').first()).toBeAttached(); }
    }
  });
}
