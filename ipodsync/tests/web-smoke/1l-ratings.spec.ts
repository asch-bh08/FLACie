import { test, expect, Page } from '@playwright/test';
import { songOptions } from './player-options';

// Star ratings: the stars button beside the heart, kept in the profile (so it follows the account), written to Jellyfin as a rating of 0-10.
const MOCK = `http://127.0.0.1:${process.env.MOCK_PORT || 8196}`;   // (playwright.config.ts: MOCK_PORT moves the stand-in)
async function signIn(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForLoadState('load');
  await page.waitForTimeout(1000);
}
async function playLab(page: Page) {
  await page.goto('/artist/Hires%20Lab');
  await page.getByRole('link', { name: /Lab Album/ }).first().click();
  await expect(page.locator('.tracks .track')).toHaveCount(8, { timeout: 20_000 });
  await page.locator('.tracks .track-main').first().click();
  await expect(page.getByRole('button', { name: 'Open Now Playing' })).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: 'Open Now Playing' }).click();
  await expect(page.locator('.ls-title')).toBeVisible({ timeout: 20_000 });
}
// on a phone, where the stars are in ⋯ More, as on a PC (owner, 12 Dec: the Options strip is gone, its options are in the one menu)
test.use({ viewport: { width: 390, height: 844 } });
const menu = (page: Page) => page.locator('.np-more .song-sheet:not(.m-ghost)');
const stars = (page: Page) => menu(page).locator('.sm-rate .star');
async function closeMore(page: Page) {
  if (!(await menu(page).isVisible())) return;
  await page.evaluate(() => document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })));
  await expect(menu(page)).toBeHidden();
}
async function openMore(page: Page) {
  if (!(await menu(page).isVisible())) { await page.locator('.ls-more-btn:visible').first().click(); await expect(menu(page)).toBeVisible(); }
  await songOptions(page);   // (4m9: the stars are a row of the song's own menu, as in every list)
}
// paused, or the mock's 3 s songs end while the menu opens and closes, and the next song (unrated) is the one it shows
// (the button says Play for a moment after Next or Previous, before the song starts: the sound itself is what is waited for)
async function hold(page: Page) {
  await page.waitForFunction(() => { const [, length, paused] = (window as any).flacie.clock(); return length > 0 && !paused; }, null, { timeout: 15_000 });
  await page.locator('.ls-transport').getByRole('button', { name: 'Pause' }).click();
  await page.waitForFunction(() => (window as any).flacie.clock()[2] === true);
  await expect(page.locator('.ls-transport').getByRole('button', { name: 'Play' })).toBeVisible();
}
const says = async (page: Page, label: string) => { await openMore(page); await expect(stars(page)).toHaveCount(5); await expect.poll(() => menu(page).locator('.star[aria-pressed=true]').evaluateAll((l) => l.map((e) => e.getAttribute('aria-label')).join() || 'not rated'), { timeout: 15_000 }).toBe(label); await closeMore(page); };

// the mock's songs last 3 s: looped, so the song on is the same one however long the menus take
const loopSong = (page: Page) => page.addInitScript(() => { const op = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { this.loop = true; return op.call(this); }; });

test.describe.serial('ratings', () => {
  test('stars are set, shown, written to Jellyfin and cleared', async ({ page, request }) => {
    test.setTimeout(120_000);
    await loopSong(page);
    await signIn(page);
    await playLab(page);
    await hold(page);
    await says(page, 'not rated');
    await openMore(page);
    await expect(menu(page).locator('.stars .star')).toHaveCount(5);
    await menu(page).getByRole('button', { name: '4 stars', exact: true }).click();
    await says(page, '4 stars');
    await expect.poll(async () => (await (await request.get(`${MOCK}/__userdata`)).json())['h1'], { timeout: 10_000 }).toBe(8);   // 4 stars = rating 8 of 10
    // another song starts unrated; coming back, the rating is still there
    await closeMore(page);
    await page.locator('.ls-transport').getByRole('button', { name: 'Next' }).click();
    await hold(page);
    await says(page, 'not rated');
    await closeMore(page);
    await page.locator('.ls-transport').getByRole('button', { name: 'Previous' }).click();
    await hold(page);
    await says(page, '4 stars');
    // tapping the same star again clears it
    await openMore(page);
    await menu(page).getByRole('button', { name: '4 stars', exact: true }).click();
    await says(page, 'not rated');
    await expect.poll(async () => (await (await request.get(`${MOCK}/__userdata`)).json())['h1'], { timeout: 10_000 }).toBe(0);
    await page.screenshot({ path: 'test-results/ratings.png' });
  });
});
