import { test, expect, Page } from '@playwright/test';
import { setupDone } from './setup-done';

// Every list inside a page opens a bit at a time (owner, 14 Dec: "…"),
// except Home's list, which shows what fits and opens whole (4a1, 22 Dec).
const MOCK = `http://127.0.0.1:${process.env.MOCK_PORT || 8196}`, AUTH = { authorization: 'MediaBrowser Token="mock-token"', 'content-type': 'application/json' };
/** One long playlist: what stands in the half circle, and so in Home's list. */
async function longList() {
  const items = (await (await fetch(`${MOCK}/Users/u1/Items?IncludeItemTypes=Audio&Recursive=true&Limit=40`, { headers: AUTH })).json()).Items as any[];
  const tracks = items.slice(0, 30).map((x) => ({ p: `${MOCK}/Audio/${x.Id}/stream?static=true`, t: x.Name, a: x.Artists?.[0] ?? x.AlbumArtist }));
  const profile = { v: 2, updated: Date.now(), services: {}, favorites: [], playlists: [{ id: 'long1', n: 'Long One', m: Date.now(), jf: null, tracks }], adminGuided: true, welcomed: true };
  expect((await fetch(`${MOCK}/DisplayPreferences/ipodplayer?userId=u1&client=ipodplayer`, { method: 'POST', headers: AUTH, body: JSON.stringify({ CustomPrefs: { 'ipodplayer.profile': JSON.stringify(profile) }, Client: 'ipodplayer' }) })).ok).toBeTruthy();
}

async function signIn(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForLoadState('load');
  await page.waitForTimeout(1500);
  if (new URL(page.url()).pathname === '/') await setupDone(page);
}

// Home's list is the exception (4a1, 22 Dec; it scrolled in a box of its own before): the songs that fit, every one behind Show all, nothing scrolls inside the page
for (const [w, h] of [[1440, 900], [390, 844]] as const) {
  test(`Home's list shows what fits, every song behind one button (${w}x${h})`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: w, height: h });
    await longList(); await signIn(page); await page.goto('/');
    await expect(page.locator('.htri-title')).toHaveText('Long One', { timeout: 20_000 });
    const rows = page.locator('.htri-sel > ol.tracks li.track');
    await expect(rows.first()).toBeVisible({ timeout: 10_000 });
    const total = Number((await page.locator('.htri-list-bar small').innerText()).replace(/\D+/g, ''));
    expect(total).toBe(30);
    await expect(rows).toHaveCount(Math.min(total, 24));   // (the page is sent the first ones only, the rest with Show all: 1q4, 30 Dec)
    const seen = page.locator('.htri-sel > ol.tracks li.track:visible');
    expect(await seen.count()).toBeLessThan(12);
    await expect(page.locator('.home-tri').getByRole('button', { name: /^Show (\d+ )?more/ })).toHaveCount(0);   // no steps here (.htri-more, the old step button, is Open player's class since 4a1)
    // nothing scrolls inside the page
    const scrolls = await page.locator('.htri-sel > ol.tracks').evaluate((ol) => {
      for (let e: HTMLElement | null = ol as HTMLElement; e && e !== document.body; e = e.parentElement) {
        const o = getComputedStyle(e).overflowY; if ((o === 'auto' || o === 'scroll') && e.scrollHeight > e.clientHeight + 20) return true; }
      return false; });
    expect(scrolls).toBe(false);
    await page.locator('.htri-all').click();
    await expect(seen).toHaveCount(total);
  });
}

// 1f5 (reopened, 24 Dec): the rule was tested, not its use. The same check on the phone: show-more-android.mjs
test('Search\'s songs and Radio\'s stations open by a press', async ({ page }) => {
  test.setTimeout(120_000);
  await signIn(page);
  const songs = page.locator('section[aria-label="Songs"]'), rows = songs.locator('.tracks .track');
  await expect(async () => { await page.goto('/search?q=lab%201'); await expect(rows.first()).toBeVisible({ timeout: 8000 }); }).toPass({ timeout: 40_000 });
  const more = songs.locator('.sr-more');
  await expect(more).toHaveText('See all songs');   // (beside a Top result, as on the phone)
  const few = await rows.count(); expect(few).toBeLessThanOrEqual(8);
  await more.click();
  await expect(async () => expect(await page.locator('.tracks .track:visible').count()).toBeGreaterThan(few)).toPass({ timeout: 15_000 });
  // what was searched for is still what is listed
  for (const t of (await page.locator('.tracks .track:visible').allInnerTexts()).slice(0, 12)) expect(t).toMatch(/lab/i);

  await page.goto('/radio');
  const found = page.locator('.radio-found'), step = page.getByTestId('live-radio').locator('.radio-more');
  await expect(async () => { await page.locator('.radio-find').fill(''); await page.locator('.radio-find').pressSequentially('lab wave'); await expect(step).toHaveText('Show all 40', { timeout: 6000 }); }).toPass({ timeout: 40_000 });
  const start = await found.locator('> *').count(); expect(start).toBeLessThan(40);
  await step.click(); await expect(found.locator('> *')).toHaveCount(40); await expect(step).toHaveCount(0);
});
