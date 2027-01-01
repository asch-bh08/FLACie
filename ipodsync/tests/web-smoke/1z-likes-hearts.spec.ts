import { test, expect, Page, APIRequestContext } from '@playwright/test';

// 4u8: the liked songs and the account's hearts in Jellyfin are one list, both ways, also when one is taken away.
const MOCK = `http://127.0.0.1:${process.env.MOCK_PORT || 8196}`;
const hearts = async (r: APIRequestContext, what = '') => (await (await r.get(`${MOCK}/__hearts${what}`)).json()) as string[];
async function signIn(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForLoadState('load');
}
const liked = (page: Page) => page.locator('.tracks .track-title').allInnerTexts().then((a) => a.map((x) => x.trim()));
async function lab(page: Page) {
  await page.goto('/artist/Hires%20Lab');
  await page.getByRole('link', { name: /Lab Album/ }).first().click();
  await expect(page.locator('.tracks .track')).toHaveCount(8, { timeout: 20_000 });
}

test('a like becomes a heart in Jellyfin and a heart becomes a like, and so does taking one away', async ({ page, request }) => {
  test.setTimeout(240_000);
  await hearts(request, '?on=1');
  try {
    await hearts(request, '?give=Lab 1');
    await signIn(page);
    // a heart that was in Jellyfin already
    await page.goto('/favorites');
    await expect.poll(() => liked(page), { timeout: 60_000 }).toContain('Lab 1');
    // a like here
    await lab(page);
    const heart = (n: number, name: string) => page.locator('.tracks .track').nth(n - 1).getByRole('button', { name });
    if (await heart(2, 'Remove from liked songs').count()) { await heart(2, 'Remove from liked songs').click(); await expect(heart(2, 'Add to liked songs')).toBeVisible(); }
    await heart(2, 'Add to liked songs').click();
    await expect.poll(() => hearts(request), { timeout: 60_000 }).toEqual(expect.arrayContaining(['Lab 1', 'Lab 2']));
    // given and taken away in another Jellyfin app, while the page is open
    await page.goto('/favorites');
    await expect.poll(() => liked(page), { timeout: 20_000 }).toEqual(expect.arrayContaining(['Lab 1', 'Lab 2']));
    await hearts(request, '?give=Lab 3');
    await expect.poll(() => liked(page), { timeout: 60_000 }).toContain('Lab 3');
    await hearts(request, '?take=Lab 2');
    await expect.poll(() => liked(page), { timeout: 60_000 }).not.toContain('Lab 2');
    expect(await liked(page)).toEqual(expect.arrayContaining(['Lab 1', 'Lab 3']));
    // un-liked here
    await lab(page);
    await heart(1, 'Remove from liked songs').click();
    await expect.poll(() => hearts(request), { timeout: 60_000 }).not.toContain('Lab 1');
    expect(await hearts(request)).toContain('Lab 3');
    await heart(3, 'Remove from liked songs').click();
    await expect.poll(() => hearts(request), { timeout: 60_000 }).not.toContain('Lab 3');
  } finally { await hearts(request, '?on=0'); }
});
