import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import { signIn } from './sharp-helpers';

// A station's page (24 Dec): its songs open further by a press, a press on a song still plays the whole station (1f5), and its files are saved as one zip (2e5).
test.use({ actionTimeout: 10_000, acceptDownloads: true });

for (const [w, h] of [[320, 640], [1280, 800]]) test(`a station shows more by a press and saves its files (${w}x${h})`, async ({ page }) => {
  await page.setViewportSize({ width: w, height: h });
  await signIn(page);
  await page.goto('/radio/station/rock');
  await expect(page.locator('.radio-station-head h1')).toBeVisible({ timeout: 30_000 });
  const total = +/([\d]+) songs\./.exec((await page.locator('.radio-about').textContent())!)![1], rows = page.locator('.radio-one .tracks .track');
  expect(total, 'a station long enough to have more').toBeGreaterThan(43);
  await expect(rows).toHaveCount(40);
  const more = page.locator('.radio-one .radio-more');
  await expect(more).toHaveText(/^Show (even more|all \d+)$/); await more.scrollIntoViewIfNeeded();
  const box = (await more.boundingBox())!; expect(box.x >= 0 && box.x + box.width <= w).toBe(true);
  await more.click(); await expect.poll(() => rows.count()).toBeGreaterThan(40);
  for (let i = 0; i < 6 && await more.count(); i++) await more.click();
  await expect(more).toHaveCount(0);
  // a song pressed in the first rows has the whole station behind it, not only the rows shown
  await page.reload(); await expect(rows).toHaveCount(40, { timeout: 30_000 });
  await rows.first().locator('.track-main').click();
  await expect(page.locator('.radio-play')).toContainText('Playing', { timeout: 15_000 });
  // its files
  const save = page.getByRole('button', { name: "Save these songs' files to this computer" }).first();
  await save.scrollIntoViewIfNeeded(); expect(await save.evaluate((b) => b.scrollWidth <= b.clientWidth + 1)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60_000 }), save.click()]);
  expect(dl.suggestedFilename()).toMatch(/ Radio\.zip$/);
  const buf = fs.readFileSync((await dl.path())!); expect(buf.readUInt32LE(0)).toBe(0x04034b50);
});
