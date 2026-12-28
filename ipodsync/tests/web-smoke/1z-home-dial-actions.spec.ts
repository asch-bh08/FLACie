import { test, expect, Page } from '@playwright/test';
import { setupDone } from './setup-done';

// Home's dial actions (owner, 8 Dec, of the phone's dial, brought to the web 9 Dec): Play, Shuffle and Spin with the pick, in the middle column
// since 12 Dec, its songs as the usual rows, each with its menu. Uses 1z-home-twin's seeding.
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
    // a pick on the dial (Playlists first) fills the middle
    const dial = page.locator('.htri-dial .odial');
    await expect(dial.locator('.odial-item').first()).toBeAttached({ timeout: 30_000 });
    await dial.locator('.odial-stage').evaluate((e) => e.scrollIntoView({ block: 'center' })); await page.waitForTimeout(800);
    await dial.locator('.odial-item[data-i="1"]').click();
    const mid = page.locator('.htri-mid');
    await expect(page.locator('.htri-kind')).toHaveText(/playlist/i, { timeout: 10_000 });
    await expect(page.locator('.htri-dial .odial-play')).toHaveAttribute('aria-label', /^Play /);   // (Play is on the cover, 4m3)
    for (const word of ['Play next', 'Shuffle', 'Spin']) await expect(page.locator('.htri-acts .ocap-act:visible', { hasText: word })).toBeVisible();
    // Spin lands on another cover (the middle's title changes) and says so while it whirls
    const before = await page.locator('.htri-title').innerText();
    await page.locator('.htri-acts .ocap-act:visible', { hasText: 'Spin' }).click();
    await expect.poll(async () => await page.locator('.htri-title').innerText(), { timeout: 8_000 }).not.toBe(before);
    await expect(page.locator('.htri-acts .ocap-act:visible', { hasText: /^Spin$/ })).toBeVisible({ timeout: 8_000 });
    // its songs: the usual rows, each with its menu, on top of everything (9 Dec: at 800 wide the sections under the hero drew over its sheet)
    const more = mid.locator('ol.tracks li.track button[aria-label^="More for"]').first();
    await expect(more).toBeVisible({ timeout: 10_000 });
    await more.click();
    const menu = page.locator('[role=menu]').first();
    await expect(menu).toBeVisible({ timeout: 5_000 });
    const onTop = () => menu.evaluate((m) => { const r = m.getBoundingClientRect(); const x = r.left + r.width / 2, y = r.top + Math.min(r.height / 2, 120);
      const el = document.elementFromPoint(x, y); return !el ? `nothing at ${Math.round(x)},${Math.round(y)}` : m.contains(el) ? 'the menu' : `${el.tagName}.${el.getAttribute('class')} at ${Math.round(x)},${Math.round(y)}`; });
    await expect.poll(onTop, { timeout: 4_000 }).toBe('the menu');   // (it grows out of its button since 21 Dec: judged where it ends up)
    // all of it is on the screen, to its last row, once it has opened
    await expect.poll(() => menu.evaluate((m) => { const r = m.getBoundingClientRect(); return r.width > 200 && r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight + 1 && r.right <= innerWidth + 1; }), { timeout: 5_000 }).toBe(true);
    // Shuffle plays the pick (the menu's sheet can cover the button at this width, so the click goes to it directly)
    await page.locator('.htri-acts .ocap-act:visible', { hasText: 'Shuffle' }).dispatchEvent('click');
    await expect(page.locator('.np, .player-bar, [data-np-bar]').first()).toBeVisible({ timeout: 15_000 });
  });
}
