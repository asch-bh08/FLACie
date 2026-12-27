import { test, expect, type Page } from '@playwright/test';
import { signIn } from './sharp-helpers';

// 3r5, 26 Dec: on a phone on its side Now Playing's menus and the sort lists ran out of the window, their X out of reach; an upright tablet's DJ panel too
const inside = (page: Page, sel: string, what: string) => expect.poll(() => page.locator(sel).last().evaluate((e) => {
  const r = e.getBoundingClientRect(); return r.top >= -1 && r.left >= -1 && r.bottom <= innerHeight + 1 && r.right <= innerWidth + 1 && r.height > 90; }), { message: what }).toBe(true);
for (const [w, h] of [[844, 390], [768, 1024]]) test(`Now Playing's pop-ups are whole inside the window at ${w}x${h}`, async ({ page }) => {
  await page.setViewportSize({ width: w, height: h }); await signIn(page);
  await page.goto('/artist/Hires%20Lab'); await page.getByRole('link', { name: /Lab Album/ }).first().click(); await page.locator('.tracks .track-main').first().click();
  await page.locator('.player .bar-song').first().click(); await expect(page.locator('.ls').first()).toBeVisible();
  for (const [opener, pop] of [['Sound options', '.ls-volpill-pop:not(.m-ghost)'], ['DJ', '.dj-pop:not(.m-ghost)'], ['More options', '.np-more .song-sheet:not(.m-ghost)']]) {
    const b = page.locator(`.ls [aria-haspopup][aria-label^="${opener}"]:visible`).first(); if (!await b.count()) continue;
    await b.click(); await expect(page.locator(pop)).toBeVisible(); await inside(page, pop, opener);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${w}-${opener.split(' ')[0]}.png`, animations: 'disabled' });
    await page.keyboard.press('Escape'); await expect(page.locator(pop)).toHaveCount(0);
  }
});
test('a sort list on a low window is as tall as the room it has, and scrolls', async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 }); await signIn(page); await page.goto('/songs'); await page.locator('html[data-live]').waitFor({ state: 'attached' });
  await page.locator('.dd-btn:visible').first().click(); await inside(page, '.dd-menu:not(.m-ghost)', 'sort list');
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/844-sort.png` });
  const last = page.locator('.dd-menu:not(.m-ghost) .dd-opt').last(); await last.click(); await expect(page.locator('.dd-menu:not(.m-ghost)')).toHaveCount(0);
});
