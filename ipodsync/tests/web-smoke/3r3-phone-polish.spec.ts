import { test, expect } from '@playwright/test';
import { signIn } from './sharp-helpers';

// 3r3 (22 Dec): what a fresh pair of eyes found untidy on a phone.
test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

test('the tab bar covers what scrolls under it, on every page', async ({ page }) => {
  await signIn(page);
  for (const path of ['/', '/songs', '/library', '/settings', '/radio']) {
    await page.goto(path);
    const alpha = await page.locator('.rail').first().evaluate((e) => { const c = document.createElement('canvas').getContext('2d')!; c.fillStyle = getComputedStyle(e).backgroundColor; c.fillRect(0, 0, 1, 1); return c.getImageData(0, 0, 1, 1).data[3] / 255; });
    expect(alpha, path).toBeGreaterThan(0.9);
  }
});

test('Now Playing at 320 x 640: the album line is not squeezed, a long name leaves the cover its size', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await signIn(page);
  await page.goto('/songs');
  await page.locator('.track-main').first().click();
  await page.locator('.player [aria-label="Open Now Playing"]').first().click();
  await expect(page.locator('.np .ls-where')).toBeVisible();
  await page.waitForTimeout(900);
  const where = (await page.locator('.np .ls-where').boundingBox())!, close = (await page.getByRole('button', { name: 'Close Now Playing' }).boundingBox())!;
  expect(where.height).toBeLessThanOrEqual(34);
  expect(where.y).toBeGreaterThanOrEqual(close.y + close.height);
  await page.locator('.np .ls-names h2').evaluate((h) => { h.className = 'long longer'; h.textContent = 'The Extraordinarily Long Song Title That Goes On And On (Remastered 2011)'; });
  await page.waitForTimeout(300);
  expect((await page.locator('.np .ls-cover').boundingBox())!.width).toBeGreaterThanOrEqual(96);
});

test('a search nothing answers has no empty Songs heading', async ({ page }) => {
  await signIn(page);
  await page.goto('/search?q=zzqqxx');
  await expect(page.getByText('Nothing in your library matches')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Songs', exact: true })).toBeHidden({ timeout: 15_000 });
});

test('Find a setting leaves the setting itself, and everything comes back', async ({ page }) => {
  await signIn(page);
  await page.goto('/settings');
  const rows = page.locator('section.set .switch-row:visible'), all = await rows.count();
  await page.locator('#set-find').fill('dj button');
  await expect(rows.filter({ hasText: 'DJ button' })).toHaveCount(1);
  expect(await rows.count()).toBeLessThanOrEqual(3);   // (another one may name both words; it was sixteen)
  await page.locator('#set-find').fill('playback');
  await expect(page.locator('#playback .switch-row:visible').first()).toContainText('Autoplay');
  await page.locator('#set-find').fill('zzqq');
  await expect(page.getByText('No setting matches')).toBeVisible();
  await page.locator('#set-find').fill('');
  await expect(rows).toHaveCount(all);
});

test.describe('on a PC', () => {
  test.use({ viewport: { width: 1920, height: 1080 }, isMobile: false, hasTouch: false });
  test('Home fills the first screen with picks, and its rows start under their headings (3s7)', async ({ page }) => {
    await signIn(page);
    await page.goto('/');
    await expect(page.locator('.htri-tile').first()).toBeVisible();
    await page.waitForTimeout(1500);
    const [grid, last] = await page.evaluate(() => { const g = document.querySelector('.htri-grid')!.getBoundingClientRect(), l = [...document.querySelectorAll('.htri-tile')].at(-1)!.getBoundingClientRect(); return [g.bottom, l.bottom]; });
    expect(last).toBeGreaterThan(grid - 160);
    const x = await page.locator('.mix-shelf').evaluate((s) => [s.querySelector('h2')!.getBoundingClientRect().left, s.querySelector('.row-scroll')!.firstElementChild!.getBoundingClientRect().left]);
    expect(Math.abs(x[0] - x[1])).toBeLessThanOrEqual(1);
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.locator('.htri-tile:visible')).toHaveCount(12);
  });
});
