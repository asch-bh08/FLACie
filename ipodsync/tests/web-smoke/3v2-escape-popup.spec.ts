import { test, expect } from '@playwright/test';
import { signIn } from './sharp-helpers';

// 3v2 (22 Dec): Escape with a pop-up open over Now Playing closed the pop-up and the whole player. Now the pop-up first, as Back does; the next Escape closes the player.
test.use({ actionTimeout: 8000 });
test('Escape closes the pop-up over Now Playing first, then the player', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await signIn(page);
  await page.goto('/songs');
  await page.locator('.track button.track-main').first().click();
  await page.locator('.player .bar-song').click();
  await expect(page.locator('.ls')).toBeVisible();
  await page.waitForTimeout(900);
  for (const [name, opener] of [['Sound', '.ls-dock .snd-speaker'], ['Equaliser', '.ls-dock .ls-tile-eq .chipbtn'], ['More', '.ls-dock-l button[aria-label="More options"]']]) {
    const b = page.locator(opener).first();
    await b.click();
    await expect(b, name).toHaveAttribute('aria-expanded', 'true');
    await page.waitForTimeout(300);
    await page.keyboard.press('Escape');
    await expect(b, `${name} closed`).toHaveAttribute('aria-expanded', 'false');
    await page.waitForTimeout(500);
    await expect(page.locator('.ls'), `the player stays after ${name}`).toBeVisible();
  }
  await page.keyboard.press('Escape');
  await expect(page.locator('.ls')).toBeHidden();
});
