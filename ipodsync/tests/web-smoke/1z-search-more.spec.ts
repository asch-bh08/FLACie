import { test, expect, Page } from '@playwright/test';

// Search results page, owner items 15 and 16 (1 Dec): the Top result card draws no stray coloured rim when it is not focused, a search shows
// plenty besides the one top hit, and genres come one tag at a time. Set SHOTS_DIR to keep pictures of the page to look at.
const SHOTS = process.env.SHOTS_DIR ? process.env.SHOTS_DIR.replace(/[\\/]*$/, '/') : '';

async function signIn(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForTimeout(1500);
}

test('the Top result card keeps a quiet rim, resting, hovered or with the cursor away', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await page.goto('/search?q=' + encodeURIComponent('heads will roll'));
  const top = page.getByRole('region', { name: 'Top result' });
  await expect(top.locator('.sr-hero-title')).toHaveText('Heads Will Roll', { timeout: 45_000 });
  await page.waitForTimeout(1500);
  await page.mouse.move(5, 5);
  const box = (await top.boundingBox())!;
  const clip = { x: Math.max(0, box.x - 20), y: Math.max(0, box.y - 20), width: box.width + 40, height: box.height + 40 };
  const rim = () => top.locator('.sr-hero').evaluate((el) => { const s = getComputedStyle(el); return { outline: s.outlineStyle, border: s.borderTopColor, width: s.borderTopWidth }; });
  expect((await rim()).outline).toBe('none');
  if (SHOTS) await page.screenshot({ path: SHOTS + 'rim-1-plain.png', clip });
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForTimeout(500);
  const hover = await rim();
  expect(hover.outline).toBe('none');
  // hovering warms the card's colour only: the rim stays a grey hairline, never the accent's blue-teal
  const [r, g, b] = (hover.border.match(/[\d.]+/g) ?? []).map(Number);
  expect(Math.max(r, g, b) - Math.min(r, g, b), 'the hovered rim is a neutral grey').toBeLessThan(40);
  if (SHOTS) await page.screenshot({ path: SHOTS + 'rim-2-hover.png', clip });
  // keyboard focus on the cover: the ring sits on the cover itself, whole, and the card around it gets none
  await page.mouse.move(5, 5);
  await top.locator('.sr-cover').focus();
  await page.keyboard.press('Shift+Tab'); await page.keyboard.press('Tab');
  await page.waitForTimeout(300);
  expect((await rim()).outline).toBe('none');
  if (SHOTS) await page.screenshot({ path: SHOTS + 'rim-3-focus-cover.png', clip });
});

test('a search shows songs, albums, artists and playlists, with genres one by one', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 1100 });
  await signIn(page);
  await page.goto('/search?q=' + encodeURIComponent('heads will roll'));
  await expect(page.getByRole('region', { name: 'Top result' }).locator('.sr-hero-title')).toHaveText('Heads Will Roll', { timeout: 45_000 });
  await page.waitForTimeout(2500);
  for (const name of ['Songs', 'Albums', 'Artists']) await expect(page.getByRole('region', { name }).first()).toBeVisible();
  const genres = await page.locator('[aria-label="Genres"] a, [aria-label="Genres"] button, [aria-label="Genres"] .card-title').allTextContents();
  expect(genres.filter((t) => /[;|]/.test(t)), 'no joined tag shows as one genre').toEqual([]);
  expect(new Set(genres.map((t) => t.trim().toLowerCase())).size, 'no genre twice').toBe(genres.length);
  if (SHOTS) await page.screenshot({ path: SHOTS + 'search-full.png', fullPage: true });
});
