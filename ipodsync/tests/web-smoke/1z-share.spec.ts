import { test, expect, Page } from '@playwright/test';
import { menuUp } from './menu-up';

// Sharing: Share makes a link (/s/...) to the songs. Whoever opens it signs in to FLACie as themselves (and comes back to the link after signing in),
// sees who shared it, plays the songs from their own library and can save them as one of their playlists.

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

test('share an album: the link opens it, signing in comes back to it, and it plays and saves', async ({ page, context, browser }) => {
  test.setTimeout(120_000);
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await signIn(page);
  await page.goto('/artist/Hires%20Lab');
  await page.getByRole('link', { name: /Lab Album/ }).first().click();
  await expect(page.locator('.tracks .track')).toHaveCount(8, { timeout: 20_000 });
  // one cover, one colour on every page (1o6): the page behind the link wears what the album does
  const teal = '<svg xmlns="http://www.w3.org/2000/svg" width="60" height="60"><rect width="60" height="60" fill="hsl(180,65%,38%)"/></svg>';
  const hue = (p: Page, css: string) => p.locator(css).first().evaluate((e) => getComputedStyle(e).backgroundColor);
  await context.route('**/art/**', (r) => r.fulfill({ contentType: 'image/svg+xml', body: teal })); await page.reload();
  const green = async (p: Page, css: string) => { const [r, g, b] = ((await hue(p, css)).match(/[\d.]+/g) ?? [0, 0, 0]).map(Number); return g > r + 40 && b > r + 40; };
  await expect.poll(() => green(page, '.pb-play')).toBe(true); const worn = await hue(page, '.pb-play');
  // no share sheet here (a PC browser): the link is copied
  await page.evaluate(() => { (navigator as any).share = undefined; });
  // Share is in the page's More card since 14 Dec (queue 1j7)
  // Share is a page button of its own since 18 Dec (2e4), no longer in More
  await page.getByRole('group', { name: 'Page buttons' }).getByRole('button', { name: 'Share', exact: true }).click();
  await expect(page.locator('.toast')).toContainText('Link copied');
  const link = await page.evaluate(() => navigator.clipboard.readText());
  expect(link).toMatch(/\/s\/[A-Za-z0-9]{10}$/);

  // someone signed out opens it: the sign-in page, then straight back to the link
  const other = await browser.newContext();
  await other.route('**/art/**', (r) => r.fulfill({ contentType: 'image/svg+xml', body: teal }));
  const p2 = await other.newPage();
  await p2.goto(link);
  await expect(p2).toHaveURL(/\/login/);
  await p2.locator('#jf-form summary').click();
  await p2.locator('#user').fill('tester');
  await p2.locator('#password').fill('pw');
  await p2.locator('#jf-form button[type="submit"]').click();
  await expect(p2).toHaveURL(link, { timeout: 20_000 });
  await expect(p2.getByText('Shared by')).toBeVisible({ timeout: 20_000 });
  await expect(p2.locator('.tracks .track')).toHaveCount(8, { timeout: 20_000 });
  await expect.poll(() => hue(p2, '.pb-play')).toBe(worn);
  await p2.screenshot({ path: 'test-results/shots/1o6-shared.png' });
  await p2.getByRole('button', { name: 'Play', exact: true }).first().click();
  await expect(p2.getByRole('button', { name: 'Open Now Playing' })).toBeVisible({ timeout: 20_000 });
  await p2.getByRole('button', { name: 'Save to my playlists' }).click();
  await expect(p2.getByText('Saved as')).toBeVisible();
  await other.close();
});

test('a song shared from its menu opens on its own', async ({ page, context }) => {
  test.setTimeout(90_000);
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await signIn(page);
  await page.goto('/artist/Hires%20Lab');
  await page.getByRole('link', { name: /Lab Album/ }).first().click();
  await expect(page.locator('.tracks .track')).toHaveCount(8, { timeout: 20_000 });
  await page.evaluate(() => { (navigator as any).share = undefined; });
  await page.getByRole('button', { name: 'More for Lab 4' }).click();
  await menuUp(page);
  await page.getByRole('menuitem', { name: 'Share' }).click();
  await expect(page.locator('.toast')).toContainText('Link copied');
  const link = await page.evaluate(() => navigator.clipboard.readText());
  await page.goto(link);
  await expect(page.getByText('Shared by')).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('.tracks .track')).toHaveCount(1, { timeout: 20_000 });
  await expect(page.locator('.tracks .track-title')).toHaveText('Lab 4');
});

test('a link that leads nowhere says so', async ({ page }) => {
  await signIn(page);
  await page.goto('/s/abcdefghjk');
  await expect(page.getByText("This link doesn't lead to anything")).toBeVisible({ timeout: 20_000 });
});

test('the phone app makes a share through /api/share and gets the link back', async ({ page }) => {
  await signIn(page);
  const r = await page.request.post('/api/share', { data: { kind: 'playlist', name: 'From the phone', entries: [{ p: 'x', t: 'Lab 2', a: 'Hires Lab' }, { p: 'y', t: 'Lab 3', a: 'Hires Lab' }] } });
  expect(r.ok()).toBe(true);
  const { url } = await r.json();
  expect(url).toMatch(/\/s\/[A-Za-z0-9]{10}$/);
  await page.goto(url);
  await expect(page.locator('.tracks .track')).toHaveCount(2, { timeout: 20_000 });
  const empty = await page.request.post('/api/share', { data: { kind: 'song', entries: [] } });
  expect(empty.status()).toBe(400);
});

test('a shared song that is no file here is a song like any other: it plays at a tap, and nothing says it is not here', async ({ page }) => {   // 4l0
  await signIn(page);
  const r = await page.request.post('/api/share', { data: { kind: 'playlist', name: 'Half and half', entries: [{ p: 'x', t: 'Lab 2', a: 'Hires Lab' }, { p: 'y', t: 'Lantern Nowhere', a: 'Nobody Here' }] } });
  await page.goto((await r.json()).url);
  const far = page.locator('.track', { has: page.locator('.track-title', { hasText: /^Lantern Nowhere$/ }) }); await expect(far).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('main')).not.toContainText(/in your library|you don't have/i);
  await far.locator('.track-main').click(); await expect(page.locator('.player .bar-text b')).toHaveText('Lantern Nowhere', { timeout: 20_000 });
});

test('the phone opens a share link through /api/share/{id}: the shared songs as a list; a made-up id is 404', async ({ page }) => {
  await signIn(page);
  const r = await page.request.post('/api/share', { data: { kind: 'playlist', name: 'Read back', entries: [{ p: 'x', t: 'Lab 2', a: 'Hires Lab' }] } });
  const { id } = await r.json();
  const got = await page.request.get(`/api/share/${id}`);
  expect(got.status()).toBe(200);
  const j = await got.json();
  expect(j.kind).toBe('list');
  expect(j.name).toBe('Read back');
  expect(j.count).toBe(1);
  expect(j.tracks[0]).toEqual({ artist: 'Hires Lab', title: 'Lab 2', album: '' });
  expect((await page.request.get('/api/share/Zz9Zz9Zz9Z')).status()).toBe(404);
});
