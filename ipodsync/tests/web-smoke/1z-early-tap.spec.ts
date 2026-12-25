import { test, expect, Page } from '@playwright/test';

// 3t8: the profile button "sometimes doesn't work": the server draws the page first, and a button pressed before the page's live connection was up did
// nothing. The connection is held back here, the button is pressed on the page as first drawn, and what it opens has to come by itself.
async function signIn(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForTimeout(1500);
}
/** The page as the server drew it: its live connection waits until [go] is called. */
async function heldBack(page: Page, url: string) {
  let go = () => { }; const held = new Promise<void>((ok) => { go = ok; });
  await page.addInitScript(() => localStorage.removeItem('flacie.ws'));   // (a browser that has been live before no longer asks how to connect, 4i2: here it does, so the answer can be held)
  await page.route('**/_blazor/negotiate**', async (r) => { await held; await r.continue(); });
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  return () => go();
}
const account = (page: Page) => page.getByRole('button', { name: /^Account: / });

for (const [name, width, height] of [['phone', 390, 844], ['PC', 1440, 900]] as const) {
  test(`the profile button pressed before the page is live opens its menu (${name})`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await signIn(page);
    const go = await heldBack(page, '/albums');
    await account(page).click(); await account(page).click();   // (twice, as one does when nothing happens: still one press)
    await page.waitForTimeout(700);
    await expect(page.locator('.account-menu:not(.m-ghost)')).toHaveCount(0);
    go();
    await expect(page.locator('.account-menu:not(.m-ghost)')).toBeVisible({ timeout: 15_000 });
    await page.waitForTimeout(800);
    await expect(page.locator('.account-menu:not(.m-ghost)')).toBeVisible();   // once: it is not pressed shut again
  });
}

test('nothing is pressed when nothing was, and a press once live works as always', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  const go = await heldBack(page, '/albums'); go();
  await page.waitForTimeout(3000);
  await expect(page.locator('.account-menu')).toHaveCount(0);
  await account(page).click();
  await expect(page.locator('.account-menu:not(.m-ghost)')).toBeVisible();
});
