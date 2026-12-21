import { test, expect, Page } from '@playwright/test';

// Item 29 (owner, 30 Nov): one close button everywhere: the same X, the same size, in the pop-up's top-right corner.
async function signIn(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForLoadState('load'); await page.waitForTimeout(1500);
}

async function checkClose(page: Page, box: string) {
  const x = page.locator(`${box} .k-close`).first();
  await expect(x).toBeVisible();
  await page.waitForTimeout(600);   // after the pop-up's opening animation (it scales in)
  // ...and until it has really finished (it grows out of the tapped button since 3m1, which can run past the wait on a busy PC)
  await page.locator(box).first().evaluate(el => Promise.all(el.getAnimations({ subtree: true }).map(a => a.finished.catch(() => {}))));
  await page.mouse.move(5, 450);   // the X opens under the pointer (the avatar is where it lands): its hover grow is not its size
  await page.waitForTimeout(300);
  const b = (await x.boundingBox())!, p = (await page.locator(box).first().boundingBox())!;
  expect(Math.round(b.width)).toBe(44); expect(Math.round(b.height)).toBe(44);
  // in the top-right corner of its pop-up
  expect(p.x + p.width - (b.x + b.width)).toBeLessThan(24);
  expect(b.y - p.y).toBeLessThan(24);
  await x.click();
  await expect(page.locator(box)).toHaveCount(0);
}

test('the account panel and the Sound pop-up close with the same X in their corner', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await page.locator('.avatar-btn').click();
  await checkClose(page, '.account-menu.am-more');
  await page.goto('/artist/Hires%20Lab'); await page.waitForTimeout(800);
  await page.getByRole('link', { name: /Lab Album/ }).first().click();
  await page.locator('.tracks .track-main').first().click(); await page.waitForTimeout(1200);
  await page.getByRole('button', { name: 'Open Now Playing' }).click();
  await expect(page.locator('.ls-names h2')).toBeVisible(); await page.waitForTimeout(1000);
  await page.getByRole('button', { name: 'Sound options' }).click();
  await checkClose(page, '.ls-volpill-pop');
});
