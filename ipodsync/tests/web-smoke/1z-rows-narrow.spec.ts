import { test, expect, type Page } from '@playwright/test';

// plan C3 (13 Dec, picker): song rows at phone width are the title and the artist, not 4-5 wrapped lines (album, year and the source word drop out
// whole there, never cut with "…")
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

test('song rows are two short lines at phone width, with the album back on a wide screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  await page.goto('/songs'); await page.waitForTimeout(2500);
  const tall = await page.evaluate(() => [...document.querySelectorAll('.track-main .track-text')].slice(0, 30).filter((e) => !e.querySelector('.dl-tag-text')).map((e) => ({ t: (e.querySelector('.track-title')?.textContent || '').trim(), h: e.getBoundingClientRect().height })).filter((x) => x.t.length < 22 && x.h > 46));
  expect(tall, JSON.stringify(tall)).toEqual([]);
  const cut = await page.evaluate(() => [...document.querySelectorAll('.track-text *')].filter((e) => getComputedStyle(e).textOverflow === 'ellipsis').length);
  expect(cut).toBe(0);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForTimeout(500);
  await expect(page.locator('.track-sub .ts-album').first()).toBeVisible();
});
