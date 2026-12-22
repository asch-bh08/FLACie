import { test, expect, Page } from '@playwright/test';

// 3t5: on a phone, Search on the keyboard puts the keyboard away so the results have the screen, and the top result is in view even while the keyboard is up
async function signIn(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.goto('/search'); await page.waitForTimeout(1500);
}
const typing = (page: Page) => page.evaluate(() => document.activeElement?.tagName === 'INPUT');

test.describe('a phone', () => {
  // (500 px high: what a 844 px phone has left above its keyboard)
  test.use({ viewport: { width: 390, height: 500 }, hasTouch: true, isMobile: true });
  test('the top result is in view above the keyboard, and Search puts the keyboard away', async ({ page }) => {
    await signIn(page);
    const box = page.locator('.page-search input');
    await box.tap(); await page.keyboard.type('Velvet 1', { delay: 40 });
    const top = page.locator('section[aria-label="Top result"] .sr-hero');
    await expect(top).toBeVisible({ timeout: 20_000 });
    expect(await typing(page)).toBe(true);   // still typing: the results came by themselves
    await page.waitForTimeout(800);
    await page.screenshot({ path: 'test-results/shots/3t5-typing.png' });
    expect((await box.boundingBox())!.y, 'the box is still in view').toBeGreaterThanOrEqual(0);
    const r = (await top.boundingBox())!;
    expect(r.y).toBeGreaterThanOrEqual(0); expect(r.y + r.height, 'the whole card above the keyboard').toBeLessThanOrEqual(500);
    await page.keyboard.press('Enter');
    await expect.poll(() => typing(page)).toBe(false);
    await expect(top).toBeVisible();
    await expect(page).toHaveURL(/q=Velvet/);
  });
});

test('with a mouse and keys the search box keeps the cursor', async ({ page }) => {
  await signIn(page);
  await page.locator('.page-search input').click(); await page.keyboard.type('Velvet 1', { delay: 40 });
  await page.keyboard.press('Enter');
  await page.waitForTimeout(1000);
  expect(await typing(page)).toBe(true);
});
