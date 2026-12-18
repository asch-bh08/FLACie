import { test, expect } from '@playwright/test';

// The phone's browser showed "HTTP ERROR 405" (owner, 18 Dec, 2h4): a sign-in or sign-out address opened as a page (a reload after
// signing in, a restored tab) only took a form post. Opened as a page it must land on the sign-in page instead.
for (const path of ['/auth/jellyfin', '/auth/nas', '/auth/logout']) {
  test(`${path} opened as a page goes to sign-in, never a 405`, async ({ page }) => {
    const r = await page.goto(path);
    expect(r?.status()).toBe(200);
    await expect(page).toHaveURL(/\/login/);
  });
}
