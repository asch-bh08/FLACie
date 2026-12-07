import { test } from '@playwright/test';
import { setupDone } from './setup-done';
test('favourites at 2000x1100 (shot)', async ({ page }) => {
  await page.setViewportSize({ width: 2000, height: 1100 });
  await page.goto('/login'); await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click(); await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForTimeout(1500); await setupDone(page);
  for (const p of ['/favorites', '/playlist/tw1']) { await page.goto(p); await page.waitForTimeout(3000); await page.screenshot({ path: `C:/FLACie/docs/screens-b149/web-fav-2000${p.split('/').join('-')}.png` }); }
});
