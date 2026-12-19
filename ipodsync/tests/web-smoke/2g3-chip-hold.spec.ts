import { test, expect, Page } from '@playwright/test';
import { setupDone } from './setup-done';

// Holding the song's chip at the top (owner, 18 Dec, 2g3: "do the same mock-up for the now playing chip hold"; 2g7: "not that uneven or round";
// 2g9: "Make the chip gold smaller"; 2g6: "Make the stop button better and flacie style"): one even rounded square grows out of the chip, the song at
// its top, then Pause, Shuffle, Repeat and Stop two by two; Stop ends the music and the chip goes. The phone's chip does the same (HoldBar.kt ChipHoldPanel).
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

for (const [name, w, h] of [['phone 320', 320, 700], ['PC', 1440, 900]] as const) {
  test(`holding the chip grows its menu: Pause, Shuffle, Repeat, Stop (${name})`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: w, height: h });
    await signIn(page);
    await page.evaluate(() => { localStorage.setItem('flacie.barSwipeHint', '1'); });
    await page.goto('/artist/Hires%20Lab');
    await page.getByRole('link', { name: /Lab Album/ }).first().click();
    await page.locator('.tracks .track-main').first().click();
    await expect(page.locator('.player')).toHaveCount(1, { timeout: 20_000 });
    await page.locator('.player .bar-tuck-key').focus(); await page.keyboard.press('Enter');
    const chip = page.locator('.top-chip');
    await expect(chip).toBeVisible();
    await page.waitForTimeout(800);
    const c = (await chip.boundingBox())!;
    await page.mouse.move(c.x + c.width / 2, c.y + c.height / 2); await page.mouse.down(); await page.waitForTimeout(650); await page.mouse.up();
    const menu = page.getByRole('menu', { name: 'Song menu' });
    await expect(menu).toBeVisible();
    await expect(page.locator('.np')).toHaveCount(0);
    for (const n of ['Pause', 'Shuffle', 'Repeat', 'Stop']) await expect(menu.getByRole('menuitem', { name: new RegExp('^' + n) })).toBeVisible();
    await page.waitForTimeout(600);
    const b = (await menu.boundingBox())!;
    expect(Math.abs(b.width - b.height)).toBeLessThan(b.width * 0.12);   // an even square
    expect(b.x).toBeGreaterThanOrEqual(15); expect(b.x + b.width).toBeLessThanOrEqual(w - 15);   // 16 from the edges, also at 320
    await page.screenshot({ path: `test-results/2g3-chip-menu-${w}.png` });
    // Pause pauses (the menu stays to tap more)
    await menu.getByRole('menuitem', { name: /^Pause/ }).click();
    await expect(menu.getByRole('menuitem', { name: /^Play/ })).toBeVisible();
    // Repeat says its state
    const rep = menu.getByRole('menuitem', { name: /^Repeat/ });
    const was = await rep.getAttribute('aria-label');
    await rep.click();
    await expect.poll(() => rep.getAttribute('aria-label')).not.toBe(was);
    // the page behind is dimmed, all of it
    const dim = (await page.locator('.chm-scrim').boundingBox())!;
    expect(dim.width).toBeGreaterThanOrEqual(w - 1); expect(dim.height).toBeGreaterThanOrEqual(h - 1);
    // a tap outside closes it
    await page.mouse.click(w / 2, h - 60);
    await expect(menu).toHaveCount(0);
    // Stop: the music ends, the chip goes
    await page.mouse.move(c.x + c.width / 2, c.y + c.height / 2); await page.mouse.down(); await page.waitForTimeout(650); await page.mouse.up();
    await menu.getByRole('menuitem', { name: /^Stop/ }).click();
    await expect(page.locator('.top-chip')).toHaveCount(0);
    await expect(page.locator('.player')).toHaveCount(0);
  });
}
