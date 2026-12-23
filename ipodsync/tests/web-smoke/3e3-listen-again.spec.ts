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
  // (songs nobody has played yet on this account, which the other tests share: one of three fixed ones had been, and led the row, 23 Dec)
  const MOCK = `http://127.0.0.1:${process.env.MOCK_PORT || 8196}`, all = (await (await fetch(`${MOCK}/Users/u1/Items?IncludeItemTypes=Audio&Recursive=true&Limit=200`, { headers: { authorization: 'MediaBrowser Token="mock-token"' } })).json()).Items as any[];
  await page.goto('/'); await page.waitForTimeout(2500); const heard = new Set((await page.locator('section.shelf[aria-label="Listen again"] .song-card .card-title').allInnerTexts()).map((t) => t.trim()));
  const fresh = all.filter((x) => /^s\d+$/.test(x.Id) && !heard.has(x.Name)).reverse().slice(0, 3); expect(fresh).toHaveLength(3);
  const old = fresh.map((x, i) => [x.Name as string, 32 - i, x.Artists[0] as string] as const);
  const events = old.map(([title, ago, artist], i) => ({ id: `3e3-old-${now}-${i}`, kind: 0, at: now - ago * day, path: `/old/${i}`, title, artist, heard: 200, length: 200 }));
  const sent = await page.request.post('/api/listen', { data: { events }, headers: { 'X-Emby-Token': 'mock-token' } });   // the mock's token, as the phone sends
  expect(sent.ok()).toBe(true);
  // then four songs played now, one after another
  await page.goto('/artist/Hires%20Lab');
  await page.getByRole('link', { name: /Lab Album/ }).first().click();
  const played = ['Lab 1', 'Lab 2', 'Lab 3', 'Lab 4'];
  for (const n of [0, 1, 2, 3]) {
    await expect(page.locator('.tracks .track').nth(n)).toContainText(played[n]);
    await page.locator('.tracks .track-main').nth(n).click();
    await page.waitForTimeout(2500);   // each a different song, started for real
  }
  await page.goto('/');
  const row = page.locator('section.shelf[aria-label="Listen again"]');
  await expect(row).toHaveCount(1, { timeout: 40_000 });
  const titles = async () => (await row.locator('.song-card .card-title').allInnerTexts()).map((s) => s.replace(/\s*\[Hi-Res\]/, '').trim());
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
