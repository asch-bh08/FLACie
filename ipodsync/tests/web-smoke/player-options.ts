import { Page } from '@playwright/test';
import { menuUp } from './menu-up';

/** Now Playing's ⋯ is the song's own menu (4m9); speed, sleep timer, sound, settings and the other rows of the player are one step further, under Player options.
 *  Goes there from an open menu; there already, it does nothing. [timeout]: for one that tries again by itself, when the menu was just closing. */
export async function playerOptions(page: Page, timeout = 15_000) {
  await menuUp(page, timeout);
  const row = page.locator('.np-more .song-sheet:not(.m-ghost) .sm-place');
  if (await page.locator('.np-more .song-sheet:not(.m-ghost) .np-rows').count() === 0) await row.click({ timeout });
  await page.locator('.np-more .song-sheet:not(.m-ghost) .np-rows').waitFor({ timeout }); await menuUp(page, timeout);
}
/** The song's rarer rows (Save the file, Make a version, Rate...) under More for this song. */
export async function songOptions(page: Page) {
  await menuUp(page);
  if (await page.locator('.song-sheet:not(.m-ghost) .sm-more').count() === 0) await page.locator('.song-sheet:not(.m-ghost) .sm-last').click();
  await page.locator('.song-sheet:not(.m-ghost) .sm-more').waitFor(); await menuUp(page);
}
