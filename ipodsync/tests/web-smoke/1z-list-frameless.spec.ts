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

test('Favourites at phone width: no frames, stats two by two', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  await page.goto('/songs'); await page.waitForTimeout(2500);
  await page.locator('.track .icon-btn[aria-label="Add to liked songs"]').first().click(); await page.waitForTimeout(500);
  await page.goto('/favorites'); await page.waitForTimeout(3000);
  const r = await page.evaluate(() => {
    const h = getComputedStyle(document.querySelector('.pl-page > .pl-hero')!); const t = getComputedStyle(document.querySelector('.pl-page .tracks')!);
    const xs = [...document.querySelectorAll('.pl-page .pl-stats > div')].map((d) => Math.round(d.getBoundingClientRect().x));
    const wash = document.querySelector('.pl-page > .pl-hero > .pl-wash');
    return { hero: h.backgroundColor, list: t.backgroundColor, cols: new Set(xs).size, wash: wash ? getComputedStyle(wash).display : 'none' };
  });
  expect(r).toEqual({ hero: 'rgba(0, 0, 0, 0)', list: 'rgba(0, 0, 0, 0)', cols: 2, wash: 'none' });
});
