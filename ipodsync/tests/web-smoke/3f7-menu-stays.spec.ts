import { test, expect } from '@playwright/test';
import { signIn } from './sharp-helpers';
import { playerOptions } from './player-options';

// 3f7 (24 Dec): Now Playing's More stays as it opened. "Lyrics timing" is there until the words are known to have no times; the words arriving took it out of the
// open menu, and every row under it moved up under the finger.
const mock = (q = '') => fetch(`http://127.0.0.1:${process.env.MOCK_PORT || 8196}/__holdlyrics${q}`);
test.afterEach(async () => { await mock(); });

test("the words arriving move nothing in Now Playing's open menu", async ({ page }) => {
  test.setTimeout(90_000);
  await page.addInitScript(() => { const op = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { this.loop = true; return op.call(this); }; });   // (the mock's songs last 3 s)
  await page.setViewportSize({ width: 1440, height: 900 }); await signIn(page);
  // The server keeps a song's words in memory too, so a song some test before this one opened has them at once (25 Dec: red whenever such a test ran first). Songs no other
  // test opens, and the next of them when one is known all the same.
  await page.goto('/artist/Cobalt%20Sky'); await page.locator('main a[href*="/album/"]', { hasText: 'Cobalt Album 2' }).first().click();
  const looking = page.getByText('Looking for lyrics…'); let held = '';
  for (const [id, name] of [['s23', 'Meridian 23'], ['s21', 'Paper 21'], ['s24', 'Sunrise 24'], ['s22', 'Static 22']]) {
    await mock(`?id=${id}`); await page.locator('.tracks .track-main', { hasText: name }).first().click();
    await page.locator('.player [aria-label="Full screen player"], .player [aria-label="Open Now Playing"]').first().click();
    await page.locator('[role=tab]:has-text("Lyrics"):visible, button[aria-label="Lyrics"]:visible').first().click();
    if (await looking.waitFor({ timeout: 5000 }).then(() => true, () => false)) { held = name; break; }
    await page.getByRole('button', { name: 'Close Now Playing' }).first().click(); await expect(page.locator('.tracks .track-main').first()).toBeVisible();
  }
  expect(held, 'a song whose words are still on their way').not.toBe('');
  const more = page.locator('.ls [aria-label="More options"]:visible').last(), menu = page.locator('.np-more .song-sheet:not(.m-ghost)'), timing = menu.getByRole('menuitem', { name: 'Lyrics timing' }), speed = menu.getByRole('menuitem', { name: /^Speed/ });
  await more.click(); await playerOptions(page); await expect(timing).toBeVisible(); await menu.evaluate((e) => Promise.all(e.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => { }))));
  const was = (await speed.boundingBox())!;
  await mock(); await expect(page.locator('#lyrics li').first()).toContainText('without a time');
  await expect(timing).toBeVisible(); expect((await speed.boundingBox())!.y).toBeCloseTo(was.y, 0);
  // opened again it says what is known now
  await page.keyboard.press('Escape'); await expect(menu).toHaveCount(0); await more.click(); await playerOptions(page); await expect(speed).toBeVisible(); await expect(timing).toHaveCount(0);
});
