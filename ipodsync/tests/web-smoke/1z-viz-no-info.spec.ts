import { test, expect, Page } from '@playwright/test';

// A song whose file details never come (10 Dec, owner's screenshot: Jellyfin busy after the library fixer rewrote ~6,000 files): the Visualisers
// tab shows its live graphs at once, they need nothing from the file, and the Info tab stops saying "Reading the file…" after a while.
// The mock is told never to answer song s1's own record (GET /__item-hang?id=s1), which is what the Info read asks for.
const MOCK = 'http://127.0.0.1:8196';

async function signIn(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForLoadState('load');
  await page.waitForTimeout(800);
}

test.afterEach(async ({ request }) => { await request.get(`${MOCK}/__item-hang`); });

test('with no file details the Visualisers draw, and Info stops waiting', async ({ page, request }) => {
  test.setTimeout(90_000);
  await request.get(`${MOCK}/__item-hang?id=s1`);
  await signIn(page);
  // song s1 of the mock library, from search's Top result (as 1-pages.spec.ts plays it)
  await expect(async () => {
    await page.goto('/search?q=Velvet%201');
    await expect(page.locator('section[aria-label="Top result"]', { hasText: 'Velvet 1' })).toBeVisible({ timeout: 8000 });
  }).toPass({ timeout: 40_000 });
  await page.locator('section[aria-label="Top result"]', { hasText: 'Velvet 1' }).getByRole('button', { name: /^Play/ }).first().click();
  // (a play from search opens Now Playing itself; the mock's songs last 3 s, so it is paused on this one)
  await expect(page.getByRole('tab', { name: 'Visualisers' })).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: 'Pause', exact: true }).locator('visible=true').first().click();
  await expect(page.getByText('Velvet 1').first()).toBeVisible();
  await page.getByRole('tab', { name: 'Visualisers' }).click();
  // the graph, well before the read could have ended
  await expect(page.locator('canvas#viz')).toBeVisible({ timeout: 8_000 });
  await expect(page.getByText('Reading the file…')).toHaveCount(0);
  // the Info tab: reading for now, then a true sentence once the read has been given up (20 s)
  await page.getByRole('tab', { name: 'Info' }).click();
  await expect(page.getByText(/No details for this song's file yet|No details available/)).toBeVisible({ timeout: 35_000 });
  await expect(page.getByText('Reading the file…')).toHaveCount(0);
});
