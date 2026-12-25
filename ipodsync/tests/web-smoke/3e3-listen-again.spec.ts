import { test, expect } from '@playwright/test';
import { signIn } from './sharp-helpers';
import { setupDone } from './setup-done';

// owner, 20 Dec (3e3): "…". Listen again on Home holds every song played: the songs just played first, newest first, and the songs played
// long ago that only the listening log still has (the history keeps the last 200 starts). The history list itself stays where it was: Library ->
// Recently played (/recent).
test('3e3: Listen again lists every played song, newest first, and the history list is in the Library', async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page);
  if (new URL(page.url()).pathname === '/') await setupDone(page).catch(() => {});   // the guide only hides the dial, not the rows checked here
  // three songs played a month ago, in the listening log only (as on the phone, through /api/listen), never in the history
  const day = 86_400_000, now = Date.now();
  // (songs an earlier spec on the same server hasn't just played: such a one rightly stands further to the front; red on GitHub, 23 Dec)
  const row = page.locator('section.shelf[aria-label="Listen again"]');
  const titles = async () => (await row.locator('.song-card .card-title').allInnerTexts()).map((s) => s.replace(/\s*\[Hi-Res\]/, '').trim());
  await page.goto('/'); await page.locator('section.shelf').first().waitFor({ timeout: 40_000 }); await page.waitForTimeout(1500);
  const there = await titles(), free = ['Velvet 25', 'Orbit 26', 'Harbour 27', 'Lantern 28', 'Paper 29', 'Static 30', 'Meridian 31', 'Sunrise 32'].filter((t) => !there.includes(t));
  expect(free.length, 'songs not played yet').toBeGreaterThanOrEqual(3);
  const old = free.slice(0, 3).map((t, i) => [t, 32 - i] as const);
  const events = old.map(([title, ago], i) => ({ id: `3e3-old-${now}-${i}`, kind: 0, at: now - ago * day, path: `/old/${i}`, title, artist: 'Delta Hum', heard: 200, length: 200 }));
  const sent = await page.request.post('/api/listen', { data: { events }, headers: { 'X-Emby-Token': 'mock-token' } });   // the mock's token, as the phone sends
  expect(sent.ok()).toBe(true);
  // then four songs played now, one after another
  await page.goto('/artist/Hires%20Lab');
  await page.getByRole('link', { name: /Lab Album/ }).first().click();
  const played = ['Lab 1', 'Lab 2', 'Lab 3', 'Lab 4'];
  for (const n of [0, 1, 2, 3]) {
    await expect(page.locator('.tracks .track').nth(n)).toContainText(played[n]);
    const before = await page.evaluate(() => (window as any).__flaciePlayingAt || 0);
    await page.locator('.tracks .track-main').nth(n).click();
    // each a different song, started for real: its sound is waited for (a fixed 2.5 s was too short on a busy PC, and the last song was left before it had begun: 25 Dec)
    await expect.poll(() => page.evaluate(() => (window as any).__flaciePlayingAt || 0), { timeout: 20_000 }).toBeGreaterThan(before); await page.waitForTimeout(2000);
  }
  await page.goto('/');
  await expect(row).toHaveCount(1, { timeout: 40_000 });
  await expect.poll(titles, { timeout: 30_000 }).toEqual(expect.arrayContaining([...played, ...old.map(([t]) => t)]));
  const got = await titles();
  // newest first: the four just played lead, the last played first, then the month-old ones, newest of those first
  expect(got.slice(0, 4)).toEqual([...played].reverse());
  const at = old.map(([t]) => got.indexOf(t));
  expect(at[2]).toBeLessThan(at[1]); expect(at[1]).toBeLessThan(at[0]);
  expect(new Set(got).size).toBe(got.length);   // each song once
  await row.scrollIntoViewIfNeeded();
  await page.screenshot({ path: 'test-results/3e3-listen-again-1280.png' });
  // the history list: Library -> Recently played, the songs just played at the top
  await page.goto('/library');
  const tile = page.locator('a.lib-tile[href="/recent"]');
  await expect(tile).toContainText('Recently played');
  await tile.click();
  await page.waitForURL(/\/recent$/);
  await expect(page.locator('.tracks .track').first()).toContainText('Lab 4', { timeout: 15_000 });
  await page.waitForTimeout(1500);   // the page's slide in has finished
  await page.screenshot({ path: 'test-results/3e3-recent-1280.png' });
});
