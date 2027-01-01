import { test, expect, type Page } from '@playwright/test';
import { freshSongs } from './fresh-songs';

// Two quick skips and then Pause (or the space bar): the second song waits a moment before it loads, so a song passed over opens no stream, and a
// Pause pressed in that moment was taken for Play: the music went on. Now the song comes up paused, and Play starts it.
test.use({ locale: 'en-GB' });
const T = (page: Page) => page.locator('.ls-transport');

for (const how of ['button', 'space'])
  test(`two quick skips, then pause by ${how}: it stays paused`, async ({ page }) => {
    await page.goto('/login');
    await page.locator('#jf-form summary').click();
    await page.locator('#user').fill('tester');
    await page.locator('#password').fill('pw');
    await page.locator('#jf-form button[type="submit"]').click();
    await page.waitForURL((u) => !u.pathname.startsWith('/login'));
    await freshSongs(page, false);   // songs of 3 s, whatever length a test before this one had read ahead (1 Jan: 45 s long, the song never ended)
    await page.goto('/artist/Hires%20Lab');
    await page.getByRole('link', { name: /Lab Album/ }).first().click();
    await page.locator('.tracks .track-main').first().click();
    await page.getByRole('button', { name: 'Open Now Playing' }).click();
    await expect(T(page).getByRole('button', { name: 'Pause' })).toBeVisible();
    await page.waitForTimeout(900);
    // pressed inside the page, so the spacing does not depend on the test runner
    await page.evaluate(async (by) => {
      const press = (n: string) => (document.querySelector(`.ls-transport button[aria-label="${n}"]`) as HTMLElement).click(), wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
      press('Next'); await wait(250); press('Next'); await wait(200);
      if (by === 'button') press('Pause'); else { (document.activeElement as HTMLElement | null)?.blur(); document.body.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true })); }
    }, how);
    await expect(T(page).getByRole('button', { name: 'Play' })).toBeVisible({ timeout: 5_000 });
    const song = await page.locator('.ls-names h2').textContent();
    await page.waitForTimeout(4000);   // longer than a test song: had it played, the next one would be on
    await expect(T(page).getByRole('button', { name: 'Play' })).toBeVisible();
    expect(await page.locator('.ls-names h2').textContent()).toBe(song);
    await T(page).getByRole('button', { name: 'Play' }).click();
    await expect(T(page).getByRole('button', { name: 'Pause' })).toBeVisible();
    await expect.poll(async () => page.locator('.ls-names h2').textContent(), { timeout: 12_000 }).not.toBe(song);   // it plays through, on to the next
  });

// The space bar in the same moment as Next, so the skip is always still on its way to the server: it paused the song being left and the next one played on
// (26 Dec: the test above went red for it whenever the server was slow). Pressed twice, it plays after all.
for (const times of [1, 2])
  test(`Next and the space bar ${times === 1 ? 'at once: the next song waits, paused' : 'twice: the next song plays'}`, async ({ page }) => {
    await page.goto('/login');
    await page.locator('#jf-form summary').click();
    await page.locator('#user').fill('tester');
    await page.locator('#password').fill('pw');
    await page.locator('#jf-form button[type="submit"]').click();
    await page.waitForURL((u) => !u.pathname.startsWith('/login'));
    await freshSongs(page, false);
    await page.goto('/artist/Hires%20Lab');
    await page.getByRole('link', { name: /Lab Album/ }).first().click();
    await page.locator('.tracks .track-main').first().click();
    await page.getByRole('button', { name: 'Open Now Playing' }).click();
    await expect(T(page).getByRole('button', { name: 'Pause' })).toBeVisible();
    await page.waitForTimeout(900);
    const song = await page.locator('.ls-names h2').textContent();
    await page.evaluate((n) => {
      (document.querySelector('.ls-transport button[aria-label="Next"]') as HTMLElement).click(); (document.activeElement as HTMLElement | null)?.blur();
      for (let i = 0; i < n; i++) document.body.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true }));
    }, times);
    await expect(page.locator('.ls-names h2')).not.toHaveText(song!, { timeout: 10_000 });
    await page.waitForTimeout(1500);
    await expect(T(page).getByRole('button', { name: times === 1 ? 'Play' : 'Pause' })).toBeVisible();
    expect(await page.evaluate(() => (window as any).flacie.playing())).toBe(times === 2);
    if (times === 1) { await T(page).getByRole('button', { name: 'Play' }).click(); await expect(T(page).getByRole('button', { name: 'Pause' })).toBeVisible(); }
  });

// Pause pressed in the very moment a song ends (23 Dec, behind a red 1z-viz-no-info): the player stands still until the server sends the next song, so
// Pause was taken for Play and the next song played on. Pressed from the song's own end, so it falls in that gap every time.
async function songEnds(page: Page, song: number, by: string) {
  await page.addInitScript(() => {
    const w = window as any, play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
      if (!w.heard && /\/stream\?p=/.test(this.src) && !this.muted) { w.heard = this; this.addEventListener('ended', () => w.atEnd?.(), { once: true }); }
      return play.call(this);
    };
  });
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await freshSongs(page, false);   // songs of 3 s, whatever length a test before this one had read ahead
  await page.goto('/artist/Hires%20Lab');
  await page.getByRole('link', { name: /Lab Album/ }).first().click();
  await page.evaluate((how) => {
    const w = window as any; w.atEnd = () => { w.ended = true;
      if (how === 'space') { (document.activeElement as HTMLElement | null)?.blur(); document.body.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true })); }
      if (how === 'button') (document.querySelector('.ls-transport button[aria-label="Pause"]') as HTMLElement).click(); };
  }, by);
  await page.locator('.tracks .track-main').nth(song).click();
  await page.getByRole('button', { name: 'Open Now Playing' }).click();
  await page.waitForFunction(() => (window as any).ended, null, { timeout: 20_000 });
}
for (const how of ['button', 'space'])
  test(`pause by ${how} just as a song ends: the next one waits, paused`, async ({ page }) => {
    await songEnds(page, 1, how);
    // (Lab 2 was pressed: the song before it comes first now, then the rest of the album, 4z9)
    await expect(page.locator('.ls-names h2')).toHaveText('Lab 1', { timeout: 10_000 });
    await expect(T(page).getByRole('button', { name: 'Play' })).toBeVisible({ timeout: 5_000 });
    await page.waitForTimeout(4000);   // longer than a test song: had it played, the next one would be on
    await expect(page.locator('.ls-names h2')).toHaveText('Lab 1');
    await T(page).getByRole('button', { name: 'Play' }).click();
    await expect(T(page).getByRole('button', { name: 'Pause' })).toBeVisible();
  });
test('nothing pressed: the next song plays as always', async ({ page }) => {
  await songEnds(page, 1, 'nothing');
  await expect(page.locator('.ls-names h2')).toHaveText('Lab 3', { timeout: 15_000 });   // on through Lab 1 by itself
});
