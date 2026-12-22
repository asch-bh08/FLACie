import { test, expect, Page } from '@playwright/test';

// One error in a page's live connection (Blazor's circuit) stops the whole page: search does nothing, links change the address but nothing loads
// (owner, 2 Dec: a search listing "…" twice gave Blazor two equal keys; 30 Nov: Settings stalled 15 s). This walks every main page and
// types many searches, and fails if the browser reports the circuit broke, or if a page stops answering a click.
test.setTimeout(600_000);

async function signIn(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForTimeout(1500);
}

const pages = ['/', '/search', '/library', '/library/playlists', '/songs', '/favourites', '/devices', '/settings', '/jam', '/import', '/headphones',
  '/car', '/artist/Hires%20Lab', '/dashboard'];
const queries = ['a', 'm', 'la', 'lab', 'the', 'velvet', 'harbour', 'e', 'o', 'ace', 'brass monkeys', 'x'];

for (const [name, w, h] of [['PC', 1440, 900], ['phone', 390, 844]] as const) {
  test(`the page's live connection never breaks (${name}): every main page, many searches`, async ({ page }) => {
    const broken: string[] = [];
    page.on('console', (m) => { if (m.type() === 'error' && /circuit|unhandled exception|same key/i.test(m.text())) broken.push(`${page.url()}: ${m.text().slice(0, 160)}`); });
    await page.setViewportSize({ width: w, height: h });
    await signIn(page);
    for (const url of pages) {
      await page.goto(url); await page.waitForTimeout(1200);
      // still live: the page answers a navigation inside it (Blazor's own router), not just a full reload
      await page.evaluate(() => (window as any).Blazor?.navigateTo('/library'));
      await expect(page.locator('main.content')).toContainText(/\S/, { timeout: 10_000 });
      if (await page.evaluate(() => (window as any).__pageBroke)) broken.push(`${url}: the page broke and was put back`);
    }
    // the search box, typed into the way a person does, query after query (the results change under it each time)
    await page.goto('/search'); await page.waitForTimeout(1200);
    const box = page.getByRole('searchbox').first();
    for (const q of queries) {
      await box.fill('');
      await box.pressSequentially(q, { delay: 40 });
      await page.waitForTimeout(700);
    }
    await box.press('Enter'); await page.waitForTimeout(800);
    // after all of that the page still moves: Library opens from the side menu or the tab bar
    await page.locator('#main-rail').getByRole('link', { name: 'Library', exact: true }).click();
    await expect(page).toHaveURL(/\/library/);
    await expect(page.locator('main.content h1, main.content .page-title, main.content section').first()).toBeVisible({ timeout: 10_000 });
    expect(broken).toEqual([]);
  });
}
