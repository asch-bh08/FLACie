import { test, expect, type Page } from '@playwright/test';

// 3f7 (22 Dec): the pop-ups 3f7-motion-check does not reach open with the shared motion, and they close with it too, instead of being gone at once.
async function signIn(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForTimeout(1500);
}
/** Notes every copy a closing pop-up leaves behind to fade (motion.js), by its class. */
const watch = (page: Page) => page.evaluate(() => { const w = window as any; w.__ghosts = []; new MutationObserver((l) => { for (const m of l) for (const n of m.addedNodes) if (n instanceof HTMLElement && n.classList.contains('m-ghost')) w.__ghosts.push(n.className + '|' + getComputedStyle(n).animationName); }).observe(document.body, { childList: true, subtree: true }); });
const ghosts = (page: Page) => page.evaluate(() => ((window as any).__ghosts as string[]).join(' ; '));

for (const [name, w, h] of [['PC', 1440, 900], ['phone', 390, 844]] as const) {
  test(`a page's More and the search suggestions open and close with the shared motion (${name})`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await signIn(page);
    await page.goto('/artist/Delta%20Hum'); await page.getByRole('link', { name: /Delta Album/ }).first().click(); await page.waitForURL(/\/album\//); await page.waitForTimeout(1200);
    await watch(page);
    await page.locator('.pb-more > button').first().click();
    const menu = page.locator('.pb-menu'); await expect(menu).toBeVisible();
    expect(await menu.evaluate((e) => getComputedStyle(e).animationName)).not.toBe('none');
    await menu.evaluate((e) => Promise.all(e.getAnimations().map((x) => x.finished)));   // open: closed sooner it turns back the way it came (3f7-popups-fit, 23 Dec)
    await page.keyboard.press('Escape'); await expect(page.locator('.pb-menu:not(.m-ghost)')).toHaveCount(0);
    expect(await ghosts(page)).toMatch(/pb-menu.*k-from-tap/);
    await expect(page.locator('.m-ghost')).toHaveCount(0);   // nothing is left behind
    await page.goto('/'); await page.waitForTimeout(1500);
    const box = page.locator('input[type="search"]:visible, .sbox input:visible').first(); await box.click(); await page.keyboard.type('harb', { delay: 60 });
    const drop = page.locator('.sbox-drop'); await expect(drop).toBeVisible({ timeout: 10_000 });
    expect(await drop.evaluate((e) => getComputedStyle(e).animationName)).toBe('m-pop');
  });
}
