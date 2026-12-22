// Lyrics timed by the word (3t1): each word fills with light over exactly the time it is sung, the line stays still while it does, and a song without
// checked word times keeps whole lines. The word times the server keeps per song (data/lyrics/*.words) are put there by hand: they come from the internet
// and are checked by ear (LyricsWordsTests).
import { test, expect, Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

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
const lyricsDir = path.join('.pub-smoke', process.env.SMOKE_DATA || '.data-smoke', 'lyrics');
/** Now Playing on the lyrics of a held song. */
async function open(page: Page, song: string) {
  await page.goto('/artist/Echo%20Harbour');
  await page.locator('main a[href*="/album/"]', { hasText: 'Echo Album 2' }).first().click();
  await page.locator('.tracks .track-main', { hasText: song }).first().click();
  await page.locator('.player').getByRole('button', { name: 'Pause', exact: true }).first().evaluate((b) => (b as HTMLElement).click());
  await page.locator('.player [aria-label="Full screen player"], .player [aria-label="Open Now Playing"]').first().click();
  await page.locator('.ls-seg [role=tab][aria-label="Lyrics"]').first().click();
  await expect(page.locator('#lyrics li').first()).toBeVisible();
}

for (const size of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) test(`words fill as they are sung (${size.width} wide)`, async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize(size); await signIn(page);
  await open(page, 'Static 38');
  await expect(page.locator('#lyrics')).not.toHaveClass(/worded/);   // nothing known about its words: whole lines
  const lines = await page.locator('#lyrics li').allInnerTexts();
  // the server's own name for the song is the one it kept its lyrics under
  const kept = fs.readdirSync(lyricsDir).find((f) => f.endsWith('.lrc') && /mock lyric \d+ for s38\b/.test(fs.readFileSync(path.join(lyricsDir, f), 'utf8')))!;
  const file = path.join(lyricsDir, kept.replace('.lrc', '.words'));
  // a line every 0.6 s, its words one after another in the first 0.4 s
  const Lines = lines.map((t, i) => { const w = t.trim().split(/\s+/); return { Pieces: w.map((x, j) => ({ At: i * 600 + Math.round(j * 400 / w.length), End: i * 600 + Math.round((j + 1) * 400 / w.length), Text: x + ' ' })) }; });
  fs.writeFileSync(file, JSON.stringify({ Lines, At: new Date().toISOString() }));
  try {
    await page.reload(); await page.waitForTimeout(1000); await open(page, 'Static 38');
    await expect(page.locator('#lyrics')).toHaveClass(/worded/);
    const words = lines[2].trim().split(/\s+/).length;
    const at = async (s: number) => {
      await page.evaluate((s) => { (document.querySelector('audio') as HTMLAudioElement).currentTime = s; }, s);
      await expect(page.locator('#lyrics li').nth(2)).toHaveClass(/cur/);
      await page.waitForTimeout(400);   // (four looks a second while paused)
      return page.locator('#lyrics li').nth(2).locator('.lw').evaluateAll((l) => l.map((w) => parseFloat(getComputedStyle(w).backgroundPositionX)));
    };
    // half of the third line's words, then all of it (0 is full, 100 empty)
    const half = await at(1.2 + 0.2);
    expect(half).toHaveLength(words);
    expect(half[0]).toBe(0); expect(half.at(-1)).toBe(100); expect([...half].sort((a, b) => a - b)).toEqual(half);
    await page.screenshot({ path: `test-results/shots/lyrics-words-${size.width}.png` });
    expect((await at(1.2 + 0.41)).every((x) => x === 0)).toBe(true);
    // the line above is full, the one to come empty, neither blurred
    const pos = (n: number) => page.locator('#lyrics li').nth(n).locator('.lw').first().evaluate((w) => parseFloat(getComputedStyle(w).backgroundPositionX));
    expect(await pos(1)).toBe(0); expect(await pos(3)).toBe(100);
    await expect(page.locator('#lyrics li').nth(4)).toHaveCSS('filter', 'none');
    // back in the song: the words after it are empty again
    expect((await at(1.2 + 0.05)).at(-1)).toBe(100);
    // a line pressed plays from it, as ever
    await page.locator('#lyrics li button').nth(4).click();
    await expect.poll(() => page.evaluate(() => (document.querySelector('audio') as HTMLAudioElement).currentTime)).toBeGreaterThan(2.3);
  } finally { fs.rmSync(file, { force: true }); }
});
