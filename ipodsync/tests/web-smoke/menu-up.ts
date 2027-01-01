import { Page } from '@playwright/test';

/** Waits until the menu that was just opened stands. It grows out of its button in a quarter of a second, and Playwright takes it for still before the first frame of
 *  that: pressed then, at a tenth of its size, the press goes down on one row and up on another, and nothing happens (24 Dec, 1z-playlist-recs on a busy machine).
 *  Its rows come in one after another behind it: measured before the last one stood, its words were still half see-through (1 Jan, 4n7-one-menu). */
export async function menuUp(page: Page, timeout?: number) {
  const menus = page.locator('[role=menu]:not(.m-ghost)'); await menus.first().waitFor({ timeout });
  await menus.evaluateAll((all) => Promise.all(all.flatMap((m) => m.getAnimations({ subtree: true })).filter((a) => a.effect?.getComputedTiming().endTime !== Infinity).map((a) => a.finished.catch(() => { }))));
}
