import { test, expect, Page } from '@playwright/test';

// F26.3 (owner, 5 Nov: "make the playlist filter only show playlists and albums only show albums; the separate filter is where you customise more
// with genre"): the kind chips are one choice; Playlists shows only playlists; genre and decade come from the Filters panel.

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

const sections = (page: Page) => page.locator('main section.sr-section').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')));
const lit = (page: Page) => page.getByTestId('kinds').locator('.k-btn-sm.on').allInnerTexts();

test('the kind chips are one choice: Albums only albums, Playlists only playlists', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await page.goto('/search?q=prodigy');
  const kinds = page.getByTestId('kinds');
  await expect(kinds).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(1000);
  await kinds.getByRole('radio', { name: 'Albums' }).click();
  await expect.poll(() => lit(page)).toEqual(['Albums']);
  await expect.poll(() => sections(page)).toEqual(['Albums']);
  await kinds.getByRole('radio', { name: 'Playlists' }).click();
  await expect.poll(() => lit(page)).toEqual(['Playlists']);           // Albums is off now: one choice
  await expect.poll(() => sections(page)).toEqual(['All playlists']);
  const all = page.getByTestId('all-playlists');
  await expect(all.locator('.card').first()).toBeVisible();
  await expect(all.locator('.card', { hasText: 'Best of The Prodigy' })).toBeVisible();
  await expect(page.getByRole('heading', { name: /More music/ })).toHaveCount(0);
  await kinds.getByRole('radio', { name: 'All' }).click();
  await expect.poll(() => lit(page)).toEqual(['All']);
  await expect(page.getByRole('region', { name: 'Top result' })).toBeVisible();
});

test('genre from the Filters panel narrows the playlists; no genre chips under Playlists and no "Genre" or "Other" genre', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await page.goto('/search?q=electronic');
  const kinds = page.getByTestId('kinds');
  await expect(kinds).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(1000);
  await kinds.getByRole('radio', { name: 'Playlists' }).click();
  const all = page.getByTestId('all-playlists');
  await expect(all.locator('.card').first()).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('.lists-filter')).toHaveCount(0);           // the genres are not chips under Playlists any more
  await page.getByRole('button', { name: /^Filters/ }).click();
  // the genres are one-tap chips (item 20), the library's most-used first; the rest are under More genres
  const genres = page.getByRole('group', { name: 'Genre' });
  const chips = (await genres.locator('.x-qchip').allInnerTexts()).map((o) => o.trim().toLowerCase());
  expect(chips).not.toContain('genre'); expect(chips).not.toContain('other');
  const chip = genres.getByRole('button', { name: 'Electronic', exact: true });
  if (await chip.count()) await chip.click();
  else { const more = genres.locator('.dd'); await more.locator('.dd-btn').click(); await more.getByRole('option', { name: 'Electronic' }).click(); }
  await expect(all.getByRole('heading')).toContainText('Electronic');
  await expect.poll(async () => (await all.locator('.card-title').allInnerTexts()).every((t) => /electronic/i.test(t))).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
});

// item 20 (owner, 30 Nov): the common audio choices are one tap, and tap again takes it off; what is on shows as a removable chip
test('quality is a one-tap chip that shows as a removable filter', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await page.goto('/search?q=song');
  await page.waitForTimeout(2500);
  await page.getByRole('button', { name: /^Filters/ }).click();
  const quality = page.getByRole('group', { name: 'Quality' });
  const lossless = quality.getByRole('button', { name: 'Lossless', exact: true });
  await lossless.click();
  await expect(lossless).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('group', { name: 'Active filters' })).toContainText('Lossless');
  await lossless.click();
  await expect(lossless).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByRole('group', { name: 'Active filters' })).toHaveCount(0);
});
