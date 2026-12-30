import { test, expect, Page } from '@playwright/test';

// 4x1 (28 Dec): a song's file swapped for a better one has a new id on Jellyfin before FLACie has heard, and a press on it was dead. Jellyfin saying the song is
// gone now has its new entry looked up and played, by the same press, within a moment.

const MOCK = `http://127.0.0.1:${process.env.MOCK_PORT || 8196}`;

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

test.afterEach(async ({ request }) => { await request.get(`${MOCK}/__swapped?ids=`); });

test('a pressed song Jellyfin has moved plays from its new entry', async ({ page, request }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  // a song nobody played just before: the server keeps the start of the last few in memory for ten minutes and starts them from there without asking Jellyfin
  // (the outage test, right before this one, plays the third song of the album this test used to press)
  const heard = new Set((await (await request.get(`${MOCK}/__streamlog`)).json()).slice(-60).map((x: any) => x.id.replace('new-', '')));
  const all = (await (await request.get(`${MOCK}/Users/u1/Items?Recursive=true&IncludeItemTypes=Audio`, { headers: { authorization: 'MediaBrowser Token="mock-token"' } })).json()).Items;
  const song = all.find((x: any) => /^s([5-9]|[1-9]\d)$/.test(x.Id) && x.AlbumId && !heard.has(x.Id)); expect(song, 'a song not heard yet').toBeTruthy();
  await page.goto(`/artist/${encodeURIComponent(song.AlbumArtist)}`);
  await page.locator('main a[href^="/album/"]', { hasText: song.Album }).first().click();
  const pressed1 = page.locator('.tracks .track', { has: page.locator('.track-title', { hasText: song.Name }) }).locator('.track-main').first();
  await pressed1.waitFor();
  const moved = await (await request.get(`${MOCK}/__swapped?ids=all`)).json();
  const statuses: number[] = [];
  page.on('response', (r) => { const u = new URL(r.url()); if (u.pathname === '/stream' && !u.searchParams.has('pre') && !u.searchParams.has('wave')) statuses.push(r.status()); });
  // (a real press: one that comes before the page is live is kept and done, which a script's click() is not)
  const before = await page.evaluate(() => (window as any).__flaciePlayingAt || 0);
  await pressed1.click();
  const pressed = await page.evaluate(() => performance.now());
  await expect.poll(() => page.evaluate(() => (window as any).__flaciePlayingAt || 0), { timeout: 15_000, intervals: [50] }).toBeGreaterThan(before);
  const ms = await page.evaluate((t) => (window as any).__flaciePlayingAt - t, pressed);
  expect(moved.length).toBeGreaterThan(5);
  expect(statuses[0], 'the very first answer is the song').toBeLessThan(300);
  expect(ms).toBeLessThan(5000);
  const log = await (await request.get(`${MOCK}/__streamlog`)).json();
  expect(log.some((x: any) => x.id.startsWith('new-'))).toBe(true);
});
