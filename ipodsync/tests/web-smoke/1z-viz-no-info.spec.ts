import { test, expect, Page } from '@playwright/test';

// A song whose file details never come (10 Dec, owner's screenshot: Jellyfin busy after the library fixer rewrote ~6,000 files): the Visualisers
// tab shows its live graphs at once, they need nothing from the file, and the Info tab stops saying "…" after a while.
// The mock is told never to answer song s1's own record (GET /__item-hang?id=s1), which is what the Info read asks for.
const MOCK = `http://127.0.0.1:${process.env.MOCK_PORT || 8196}`;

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

test.afterEach(async ({ request }) => { await request.get(`${MOCK}/__item-hang`); await request.get(`${MOCK}/__tunes`); });

test('with no file details the Visualisers draw, and Info shows the song and fills in by itself', async ({ page, request }) => {
  test.setTimeout(150_000);
  await request.get(`${MOCK}/__item-hang?id=s1`);
  await signIn(page);
  // songs of 45 s: the usual one was over before a slow PC could pause it, and the next song's Info was read (22 Dec). For s1 that is a file replaced under the
  // same name: whatever test had played it before left the server with the old file's layout, and the new one was skipped (23 Dec). So it is always replaced here
  const bytes = async () => (await (await page.request.get(`/stream?p=${encodeURIComponent(`${MOCK}/Audio/s1/stream?static=true`)}`)).body()).length;
  const before = await bytes();
  await request.get(`${MOCK}/__tunes?on=1`);
  expect(await bytes(), 'the new file is what is sent').toBeGreaterThan(before);
  // song s1 of the mock library, from search's Top result (as 1-pages.spec.ts plays it)
  await expect(async () => {
    await page.goto('/search?q=Velvet%201');
    await expect(page.locator('section[aria-label="Top result"]', { hasText: 'Velvet 1' })).toBeVisible({ timeout: 8000 });
  }).toPass({ timeout: 40_000 });
  await page.locator('section[aria-label="Top result"]', { hasText: 'Velvet 1' }).getByRole('button', { name: /^Play/ }).first().click();
  // (a play from search opens Now Playing itself; paused, so it stays this one)
  await expect(page.getByRole('tab', { name: 'Visualisers' })).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: 'Pause', exact: true }).locator('visible=true').first().click();
  await expect(page.getByText('Velvet 1').first()).toBeVisible();
  await page.getByRole('tab', { name: 'Visualisers' }).click();
  // the wall of them all, then one, well before the read could have ended
  await expect(page.locator('.viz-tile')).toHaveCount(17, { timeout: 8_000 });
  await page.locator('.viz-tile[data-viz="curve"]').click();
  await expect(page.locator('canvas#viz')).toBeVisible({ timeout: 8_000 });
  await expect(page.getByText('Reading the file…')).toHaveCount(0);
  // the bit rate is one of them, read or not (owner, 17 Dec, 1z3: "…")
  await expect(page.locator('.gs-count')).toHaveText('5 of 17');
  // the Info tab: what the library knows of the song is there from the start (owner, 17 Dec, 1z2: "…"), only the file's part waits
  await page.getByRole('tab', { name: 'Info' }).click();
  const info = page.locator('.np .info');
  await expect(info).toContainText('Velvet 1'); await expect(info).toContainText('Artist');
  await expect(page.getByText(/No details/)).toHaveCount(0);
  // past the first read's 20 seconds the song is still there, and the file's details come by themselves once the server answers
  await page.waitForTimeout(23_000);
  await expect(info).toContainText('Velvet 1');
  await page.screenshot({ path: 'test-results/info-waiting.png' });
  await request.get(`${MOCK}/__item-hang`);
  await expect(page.locator('.np .info .fmt-big')).toBeVisible({ timeout: 40_000 });
});
