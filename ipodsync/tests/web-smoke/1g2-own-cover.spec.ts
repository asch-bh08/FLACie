import { test, expect } from '@playwright/test';
import { signIn } from './sharp-helpers';

// Live radio (1g2, 24 Dec): a song on air that is in the library shows the library's own cover, in the bar and in Now Playing.
test('a library song on air shows its own cover', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await page.goto('/artist/Aurora%20Vale');
  const row = page.locator('.track', { hasText: 'Velvet 1' }).first(); await expect(row).toBeVisible({ timeout: 20_000 });
  const key = (src: string) => decodeURIComponent(new URL(src, 'http://x').pathname);
  const own = key((await row.locator('img').first().getAttribute('src'))!);
  await page.goto('/radio');
  const live = page.getByRole('list', { name: 'DAB stations' }); await expect(live).toBeVisible({ timeout: 20_000 });
  await live.getByRole('button', { name: 'Play Lab Ads UK' }).click();
  await expect(page.locator('.player .bar-text')).toContainText('Velvet 1', { timeout: 30_000 });
  await expect.poll(async () => key((await page.locator('.player .bar-song img').first().getAttribute('src')) ?? '/')).toBe(own);
  await page.locator('.player .bar-song').click();
  await expect.poll(async () => key((await page.locator('.np .np-onair img, .np img.np-onair').first().getAttribute('src')) ?? '/')).toBe(own);
});
