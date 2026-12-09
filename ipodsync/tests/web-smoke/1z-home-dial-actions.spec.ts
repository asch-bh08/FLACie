import { test, expect, Page } from '@playwright/test';
import { setupDone } from './setup-done';

// Home's dial actions (owner, 8 Dec, of the phone's dial, brought to the web 9 Dec): Play, Shuffle and Spin under the pick; each song row has its
// menu; Show more grows the rows 3/4, then double, then all. Uses 1z-home-twin's seeding.
// (was: Home's adaptive circle selector (owner, 6 Dec): with Quick picks AND playlists, a wide screen has two dials with the picked one's cover, name and
// songs between them; narrower, the name and songs only between; narrower, the two dials with the text below; then the one dial with its name and
// songs at its sides; narrowest, the one dial with the text below. The account gets four playlists through its shared profile first.
const MOCK = `http://127.0.0.1:${process.env.MOCK_PORT || 8196}`;
const AUTH = { authorization: 'MediaBrowser Token="mock-token"', 'content-type': 'application/json' };

async function seed() {
  const items = (await (await fetch(`${MOCK}/Users/u1/Items?IncludeItemTypes=Audio&Recursive=true&Limit=120`, { headers: AUTH })).json()).Items as any[];
  const song = (i: number) => ({ p: `${MOCK}/Audio/${items[i].Id}/stream?static=true`, t: items[i].Name, a: items[i].Artists?.[0] ?? items[i].AlbumArtist });
  const pl = (id: string, n: string, from: number, k: number) => ({ id, n, m: Date.now(), jf: null, tracks: Array.from({ length: k }, (_, i) => song(from + i)) });
  const profile = { v: 2, updated: Date.now(), services: {}, favorites: [], playlists: [pl('tw1', 'Late Night Drive', 2, 8), pl('tw2', 'Gym Mix', 12, 6), pl('tw3', 'Sunday', 20, 5), pl('tw4', 'Throwbacks', 28, 7)], adminGuided: true, welcomed: true };
  const r = await fetch(`${MOCK}/DisplayPreferences/ipodplayer?userId=u1&client=ipodplayer`, { method: 'POST', headers: AUTH, body: JSON.stringify({ CustomPrefs: { 'ipodplayer.profile': JSON.stringify(profile) }, Client: 'ipodplayer' }) });
  expect(r.ok).toBeTruthy();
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


for (const [w, h] of [[1920, 1080], [800, 900]] as const) {
  test(`Play, Shuffle, Spin and the song rows at ${w}x${h}`, async ({ page }) => {
    test.setTimeout(180_000);
    await seed();
    await page.setViewportSize({ width: w, height: h });
    await signIn(page);
    const cap = page.locator('.ocap:visible').filter({ has: page.locator('.ocap-actions') }).first();
    await expect(cap).toBeVisible({ timeout: 30_000 });
    for (const word of ['Play', 'Shuffle', 'Spin']) await expect(cap.locator('.ocap-act', { hasText: word })).toBeVisible();
    // Spin lands on another cover (the caption's title changes) and says so while it whirls
    const before = await cap.locator('.ocap-text b').innerText();
    await cap.locator('.ocap-act', { hasText: 'Spin' }).click();
    await expect.poll(async () => await cap.locator('.ocap-text b').innerText(), { timeout: 8_000 }).not.toBe(before);
    await expect(cap.locator('.ocap-act', { hasText: /^Spin$/ })).toBeVisible({ timeout: 8_000 });
    // a playlist pick (Gym Mix has 6 songs): its rows have a menu each and Show more grows to all
    const lists = page.locator('[role=tab]:visible', { hasText: 'Your playlists' });
    if (await lists.count()) await lists.first().click();
    else await page.locator('.odial.twin-r .odial-item').first().click();
    const c2 = page.locator('.ocap:visible').filter({ has: page.locator('.opair-rows') }).first();
    await expect(c2.locator('.opair-row-more').first()).toBeVisible({ timeout: 10_000 });
    const rows0 = await c2.locator('.opair-row').count();
    const more = c2.locator('.ocap-more');
    if (await more.count()) { await more.click(); await expect.poll(() => c2.locator('.opair-row').count()).toBeGreaterThan(rows0); }
    await c2.locator('.opair-row-more').first().click();
    const menu = page.locator('[role=menu]').first();
    await expect(menu).toBeVisible({ timeout: 5_000 });
    // the menu is on top of everything (9 Dec: at 800 wide the sections under the hero drew over its sheet)
    const onTop = await menu.evaluate((m) => { const r = m.getBoundingClientRect(); const x = r.left + r.width / 2, y = r.top + Math.min(r.height / 2, 120);
      const el = document.elementFromPoint(x, y); return !!el && m.contains(el); });
    expect(onTop).toBeTruthy();
    // Shuffle plays the pick (the menu's own button closes it; at this width its sheet covers the button, so the click goes to it directly)
    await c2.locator('.opair-row-more').first().dispatchEvent('click');
    await expect(page.locator('[role=menu]')).toHaveCount(0, { timeout: 5_000 });
    await c2.locator('.ocap-act', { hasText: 'Shuffle' }).click();
    await expect(page.locator('.np, .player-bar, [data-np-bar]').first()).toBeVisible({ timeout: 15_000 });
  });
}
