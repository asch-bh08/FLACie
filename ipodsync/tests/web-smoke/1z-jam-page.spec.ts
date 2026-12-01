import { test, expect } from '@playwright/test';

// The Jam page (owner, 30 Nov: revamp): what plays big on its cover, Start and Join beside it.
async function signIn(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForLoadState('load');
  await page.waitForTimeout(1500);
}

for (const [w, h] of [[1440, 900], [390, 844]] as const) {
  test(`the Jam page: now playing big, start and join beside it (${w}x${h})`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await signIn(page);
    await page.goto('/jam');
    await expect(page.locator('.jam-now')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole('button', { name: /Start a Jam/ })).toBeVisible();
    await page.waitForTimeout(800);   // (the page's fade-in done)
    const now = (await page.locator('.jam-now').boundingBox())!;
    expect(now.width).toBeGreaterThan(w > 760 ? 400 : 300);
    await page.screenshot({ path: `C:/FLACie/docs/screens-b149/web-jam-${w}.png` });
  });
}
