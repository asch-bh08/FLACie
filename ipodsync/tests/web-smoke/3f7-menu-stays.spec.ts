import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { signIn } from './sharp-helpers';

// 3f7 (24 Dec): Now Playing's More stays as it opened. "Lyrics timing" is there until the words are known to have no times; the words arriving took it out of the
// open menu, and every row under it moved up under the finger.
const mock = (q = '') => fetch(`http://127.0.0.1:${process.env.MOCK_PORT || 8196}/__holdlyrics${q}`);
test.afterEach(async () => { await mock(); });

test("the words arriving move nothing in Now Playing's open menu", async ({ page }) => {
  test.setTimeout(90_000);
  await page.addInitScript(() => { const op = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { this.loop = true; return op.call(this); }; });   // (the mock's songs last 3 s)
  // words the server has kept from a test before this one would be there at once
  const dir = path.join('.pub-smoke', process.env.SMOKE_DATA || '.data-smoke', 'lyrics');
  for (const f of fs.existsSync(dir) ? fs.readdirSync(dir) : []) if (f.endsWith('.lrc') && fs.readFileSync(path.join(dir, f), 'utf8').includes('without a time')) fs.rmSync(path.join(dir, f), { force: true });
  await mock('?id=s7');
  await page.setViewportSize({ width: 1440, height: 900 }); await signIn(page);
  await page.goto('/artist/Aurora%20Vale'); await page.locator('main a[href*="/album/"]', { hasText: 'Aurora Album 2' }).first().click();
  await page.locator('.tracks .track-main', { hasText: 'Meridian 7' }).first().click();
  await page.locator('.player [aria-label="Full screen player"], .player [aria-label="Open Now Playing"]').first().click();
  await page.locator('[role=tab]:has-text("Lyrics"):visible, button[aria-label="Lyrics"]:visible').first().click();
  await expect(page.getByText('Looking for lyrics…')).toBeVisible();
  const more = page.locator('.ls [aria-label="More options"]:visible').last(), menu = page.locator('.np-menu:not(.m-ghost)'), timing = menu.getByRole('menuitem', { name: 'Lyrics timing' }), artist = menu.getByRole('menuitem', { name: /^Go to artist/ });
  await more.click(); await expect(timing).toBeVisible(); await menu.evaluate((e) => Promise.all(e.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => { }))));
  const was = (await artist.boundingBox())!;
  await mock(); await expect(page.locator('#lyrics li').first()).toContainText('without a time');
  await expect(timing).toBeVisible(); expect((await artist.boundingBox())!.y).toBeCloseTo(was.y, 0);
  // opened again it says what is known now
  await page.keyboard.press('Escape'); await expect(menu).toHaveCount(0); await more.click(); await expect(artist).toBeVisible(); await expect(timing).toHaveCount(0);
});
