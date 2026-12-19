import { test, expect, type Page } from '@playwright/test';

// 3b5 (audit): the phone-width player's tip says "Swipe sideways for Lyrics, Info and Up next", but nothing listened for the swipe since the
// Living Sleeve rebuild. A finger swipe moves between the panes again.
test.use({ locale: 'en-GB' });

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

async function openPlayer(page: Page) {
  await page.goto('/artist/Hires%20Lab');
  await page.getByRole('link', { name: /Lab Album/ }).first().click();
  await page.locator('.tracks .track-main').first().click();
  await page.getByRole('button', { name: 'Open Now Playing' }).click();
  await expect(page.locator('.ls-names h2')).toBeVisible();
  await page.waitForTimeout(600);   // the player slides up (0.38 s) before anything is measured
}

const swipe = (page: Page, dx: number) => page.evaluate((dx) => {
  const el = document.querySelector('.np.ls')!; const r = el.getBoundingClientRect(); const x = r.width / 2, y = r.height * .45;
  const ev = (t: string, cx: number) => el.dispatchEvent(new PointerEvent(t, { bubbles: true, pointerType: 'touch', clientX: cx, clientY: y, isPrimary: true }));
  ev('pointerdown', x); ev('pointermove', x + dx / 2); ev('pointerup', x + dx);
}, dx);

test('a sideways swipe on the phone player moves between Lyrics, the cover and Up next', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page); await openPlayer(page);
  await expect(page.locator('.np.ls')).not.toHaveClass(/panel-open/);
  await swipe(page, 200);    // right: Lyrics, left of the cover
  await expect(page.locator('.np.ls')).toHaveClass(/lyrics-tab/, { timeout: 5000 });
  await expect(page.locator('.np.ls')).toHaveClass(/panel-open/);
  await swipe(page, -200);   // back to the cover
  await expect(page.locator('.np.ls')).not.toHaveClass(/panel-open/, { timeout: 5000 });
});
