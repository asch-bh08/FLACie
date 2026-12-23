import { test, expect } from '@playwright/test';

// The menu along the bottom of a phone (and of a tablet held upright) lies over the songs, so it has a ground of its own: nothing shows through it (23 Dec).
test('the bottom menu is not see-through; the side menu of a wide window stands on the page', async ({ page }) => {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  const alpha = () => page.locator('.app > .rail').evaluate((e) => { const c = document.createElement('canvas').getContext('2d')!; c.fillStyle = getComputedStyle(e).backgroundColor; c.fillRect(0, 0, 1, 1); return c.getImageData(0, 0, 1, 1).data[3]; });
  // Home's side menu is a tint over its picture on a wide window; along the bottom it is as solid as everywhere
  for (const [w, h] of [[390, 844], [320, 700], [820, 1180]] as const) {
    await page.setViewportSize({ width: w, height: h }); if (w === 390) await page.goto('/');
    await expect.poll(alpha, { message: `Home at ${w}x${h}` }).toBe(255);
    await page.mouse.wheel(0, 400); await expect.poll(alpha, { message: `Home at ${w}x${h}, scrolled` }).toBe(255);
  }
  for (const url of ['/albums', '/songs', '/settings'])
    for (const [w, h, solid] of [[390, 844, true], [320, 700, true], [820, 1180, true], [1440, 900, false]] as const) {
      await page.setViewportSize({ width: w, height: h }); if (w === 390) await page.goto(url);
      await expect.poll(alpha, { message: `${url} at ${w}x${h}` }).toBe(solid ? 255 : 0);
    }
});
