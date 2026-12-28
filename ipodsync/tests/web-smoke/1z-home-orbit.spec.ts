import { test, expect, Page } from '@playwright/test';
import { setupDone } from './setup-done';

// Home's circle selector, mockup 11 (owner, 6 Dec): one ring round the big cover with every Quick pick and then every playlist, seven out at a
// time (since 7 Dec: a full ring, no cap). Pointing at a cover leaves the middle alone; a click picks it (never plays); the middle plays; a drag round the ring turns it and picks
// where it stops; the switch jumps to the playlists. Nothing that shows is cut at the window's edge or hidden behind the middle.
const MOCK = `http://127.0.0.1:${process.env.MOCK_PORT || 8196}`, AUTH = { authorization: 'MediaBrowser Token="mock-token"', 'content-type': 'application/json' };
// Playlists come first on the dial, so the account gets six of its own: with the one that an earlier spec had left, the dial held one cover and there was no next one to press (23 Dec)
test.beforeEach(async () => {
  const songs = (await (await fetch(`${MOCK}/Users/u1/Items?IncludeItemTypes=Audio&Recursive=true&Limit=200`, { headers: AUTH })).json()).Items as any[];
  const playlists = Array.from({ length: 6 }, (_, i) => ({ id: `ob${i}`, n: `Dial List ${i + 1}`, m: Date.now() - i * 1000, jf: null, tracks: songs.slice(i * 6, i * 6 + 6).map((x) => ({ p: `${MOCK}/Audio/${x.Id}/stream?static=true`, t: x.Name, a: x.Artists[0] })) }));
  const profile = { v: 2, updated: Date.now(), services: {}, favorites: [], adminGuided: true, welcomed: true, playlists };
  expect((await fetch(`${MOCK}/DisplayPreferences/ipodplayer?userId=u1&client=ipodplayer`, { method: 'POST', headers: AUTH, body: JSON.stringify({ CustomPrefs: { 'ipodplayer.profile': JSON.stringify(profile) }, Client: 'ipodplayer' }) })).ok).toBeTruthy();
});
async function signIn(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForLoadState('load');
  await page.waitForTimeout(1500);
  if (new URL(page.url()).pathname === '/') await setupDone(page);   // the circle selector waits for the setup guide's Done
}

const shown = (page: Page) => page.locator('.odial:visible').first().locator('.odial-item').evaluateAll((els) => els.filter((e) => getComputedStyle(e).visibility !== 'hidden' && +getComputedStyle(e).opacity > .05).length);

for (const [name, w, h] of [['PC 1440x900', 1440, 900], ['laptop 1280x720', 1280, 720], ['phone 390x844', 390, 844], ['Fold open 673x841', 673, 841]] as const) {
  test(`the dial on a ${name}: five covers in a half circle, resting the mouse on a cover picks it, a click picks, the middle plays, all on screen`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: w, height: h });
    await signIn(page);
    // (the one on screen: with playlists too, a wide screen's two dials and the one dial are both on the page, the room shows one)
    const dial = page.locator('.odial:visible').first();
    await expect(dial).toBeVisible({ timeout: 30_000 });
    // Quick picks, always with songs: the playlists an earlier test brought in may be empty (1c-api's imports), and an empty one has nothing to play
    const picks = page.getByRole('tab', { name: 'Quick picks' }); await expect(picks).toBeEnabled({ timeout: 20_000 }); await picks.click(); await expect(picks).toHaveAttribute('aria-selected', 'true');
    await dial.locator('.odial-stage').evaluate((e) => e.scrollIntoView({ block: 'center' })); await page.waitForTimeout(800);
    const total = await dial.locator('.odial-item').count();
    // five out at a time, all of them when there are fewer; every one whole and inside the page
    expect(total).toBeGreaterThan(1); expect(await shown(page)).toBe(Math.min(5, total));   // (Quick picks: as many as this library has, five on a fresh one)
    // (the name in the middle column since 12 Dec)
    const title = page.locator('.home-tri .htri-title');
    const first = await title.textContent();
    expect(first).toBeTruthy();
    // the mouse on the ring holds the drift still, as a person's would before a click
    await dial.locator('.odial-mid').hover();
    // the covers round the top: the one right of the pick. Resting the mouse on it makes it the big one (owner, 6 Dec: "…"), and playing nothing
    const next = dial.locator('.odial-item[data-i="1"]');
    const playingBefore = await page.evaluate(() => (window as any).flacie.playing());
    const name1 = (await next.getAttribute('aria-label'))!.replace(/^Playlist /, '').split(',')[0];
    if (test.info().project.use.hasTouch !== true && w > 700) {
      await next.hover();
      await expect(title).toHaveText(name1, { timeout: 5000 });
    }
    await next.click();
    await expect(title).toHaveText(name1, { timeout: 5000 });
    await page.waitForTimeout(1200);
    await expect(title).toHaveText(name1);   // still the one clicked: the ring turned and slid the next cover under the resting mouse, which took its place (23 Dec)
    expect(await page.evaluate(() => (window as any).flacie.playing())).toBe(playingBefore);
    // nothing that shows is cut at the window's sides or hidden behind the big cover
    const bad = await page.evaluate(() => {
      const d = [...document.querySelectorAll('.odial')].find((x) => (x as HTMLElement).offsetParent !== null)!;
      const m = d.querySelector('.odial-mid')!.getBoundingClientRect();
      return [...d.querySelectorAll('.odial-item')].filter((e) => {
        const cs = getComputedStyle(e); if (cs.visibility === 'hidden' || +cs.opacity < .3) return false;
        const r = e.getBoundingClientRect();
        const behind = Math.max(0, Math.min(r.right, m.right) - Math.max(r.left, m.left)) * Math.max(0, Math.min(r.bottom, m.bottom) - Math.max(r.top, m.top)) / (r.width * r.height);
        return r.left < -1 || r.right > innerWidth + 1 || behind > .2;   // (4v0: a corner of the two upper covers lies behind the big one, never more than a fifth)
      }).length;
    });
    expect(bad).toBe(0);
    await dial.locator('.odial-play').click();
    await expect.poll(() => page.evaluate(() => (window as any).flacie.playing()), { timeout: 15_000 }).toBe(true);
  });
}

test('the half circle slides with a sideways drag, and the switch jumps to the playlists', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page);
  const dial = page.locator('.odial:visible').first();
  await expect(dial).toBeVisible({ timeout: 30_000 });
  const stage = dial.locator('.odial-stage');
  await stage.evaluate((e) => e.scrollIntoView({ block: 'center' })); await page.waitForTimeout(800);
  const picked = page.locator('.home-tri .htri-title');
  await dial.locator('.odial-item[data-i="0"]').click();
  // (which cover is chosen, not its name: two songs can share one, and the name is a moment behind the tap)
  const chosen = dial.locator('.odial-item[aria-pressed="true"]');
  await expect(chosen).toHaveAttribute('data-i', '0');
  // a sideways drag over the big cover: two covers on, and it is a slide, not a press on play
  const b = (await stage.boundingBox())!;
  const x = b.x + b.width / 2, y = b.y + b.height * .6;
  await page.mouse.move(x, y); await page.mouse.down();
  for (let i = 1; i <= 10; i++) { await page.mouse.move(x - i * 15, y); await page.waitForTimeout(20); }
  await page.waitForTimeout(150); await page.mouse.up();
  await expect(chosen).not.toHaveAttribute('data-i', '0', { timeout: 5000 });
  await expect(picked).not.toBeEmpty();
  expect(await page.evaluate(() => (window as any).flacie.playing())).toBe(false);
  // the tabs over the dial (since 12 Dec): the other set, and the middle says which it is
  const tabs = page.locator('.htri-tabs [role=tab]:not([disabled])');
  for (const [name, kind] of [['Quick picks', /quick pick|playing now/i], ['Radio', /radio|station|on air|live/i], ['Playlists', /playlist/i]] as const) {   // (Radio since 4m1)
    const other = tabs.filter({ hasText: name }); if (!(await other.count())) continue;
    await other.click();
    await expect(other).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('.home-tri .htri-kind')).toHaveText(kind, { timeout: 5000 });
  }
});
