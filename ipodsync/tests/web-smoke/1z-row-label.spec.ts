import { test, expect } from '@playwright/test';
import { signIn } from './sharp-helpers';

// Owner, 13 Dec (1b6/1b9): "the label jst becomes the codec if in libary same on web drop the tick for songs jsut in libary only have it for offline".
// The web keeps nothing offline, so a library song's label is the codec alone, never a tick.
test('a library song row says its codec, with no tick', async ({ page }) => {
  await signIn(page);
  await page.setViewportSize({ width: 1280, height: 1000 });
  await page.goto('/artist/Hires%20Lab');
  await page.getByRole('link', { name: /Lab Album/ }).first().click();
  const pills = page.locator('.tracks .track .badge.fmt');
  await expect(pills.first()).toBeVisible({ timeout: 20_000 });
  expect(await pills.locator('svg').count()).toBe(0);
  for (const t of await pills.allTextContents()) expect(t.trim()).toMatch(/^(FLAC|MP3|M4A|OPUS|OGG|WAV|ALAC|AAC|✦ Hi-Res|[A-Z0-9]{2,5})$/);
});
