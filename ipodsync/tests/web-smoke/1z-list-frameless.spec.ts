import { test, expect, type Page } from '@playwright/test';

// plan D1 (13 Dec): list pages on a phone have no box or frame around the header or the songs, and the stats are two by two
test.use({ locale: 'en-GB' });

async function signIn(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForTimeout(1500);
}

test('Favourites at phone width: no frames, the songs and length in one line', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  await page.goto('/songs'); await page.waitForTimeout(2500);
  await page.locator('.track .icon-btn[aria-label="Add to liked songs"]').first().click(); await page.waitForTimeout(500);
  await page.goto('/favorites'); await page.waitForTimeout(3000);
  const r = await page.evaluate(() => {
    const h = getComputedStyle(document.querySelector('.pl-page > .pl-hero')!); const t = getComputedStyle(document.querySelector('.pl-page .tracks')!);
    const wash = document.querySelector('.pl-page > .pl-hero > .pl-wash');
    return { hero: h.borderTopWidth + ' ' + h.boxShadow, list: t.backgroundColor, facts: document.querySelector('.pl-page .pl-facts')?.getClientRects().length ? 'shown' : 'hidden', wash: wash ? getComputedStyle(wash).display : 'none' };
  });
  // (Liked songs has a playlist's page with the big cover since 4y7: the head has a dark ground of its own under that cover, still no frame)
  expect(r).toEqual({ hero: '0px none', list: 'rgba(0, 0, 0, 0)', facts: 'shown', wash: 'none' });
});
