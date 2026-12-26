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
  await page.locator('.player [aria-label="Open Now Playing"]').first().click();
  await page.locator('[role=tab]:has-text("Lyrics"):visible, button[aria-label="Lyrics"]:visible').first().click();
  await expect(page.locator('#lyrics li').first()).toBeVisible();
  await page.evaluate(() => (window as any).heard.pause());
}

for (const size of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) test(`words fill as they are sung (${size.width} wide)`, async ({ page }) => {
  test.setTimeout(90_000);
  // a test song lasts 3 s: it goes round, so the lyrics stay this song's
  await page.addInitScript(() => { const op = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { this.loop = true; (window as any).heard ??= this; return op.call(this); }; });
  page.setDefaultTimeout(15_000);
  await page.setViewportSize(size); await signIn(page);
  await open(page, 'Static 38');
  await expect(page.locator('#lyrics')).not.toHaveClass(/worded/);   // nothing known about its words: whole lines
  await page.evaluate(() => { (window as any).heard.currentTime = 1.4; }); await page.waitForTimeout(1200);
  await page.screenshot({ path: `test-results/shots/lyrics-lines-${size.width}.png` });
  const lines = await page.locator('#lyrics li').allInnerTexts();
  // the server's own name for the song is the one it kept its lyrics under
  const kept = fs.readdirSync(lyricsDir).find((f) => f.endsWith('.lrc') && fs.readFileSync(path.join(lyricsDir, f), 'utf8').includes(lines[0].trim() + '\n'))!;
  const file = path.join(lyricsDir, kept.replace('.lrc', '.words'));
  expect(kept).toBeTruthy();
  // a line every 0.6 s, its words one after another in the first 0.4 s
  const Lines = lines.map((t, i) => { const w = t.trim().split(/\s+/); return { Pieces: w.map((x, j) => ({ At: i * 600 + Math.round(j * 400 / w.length), End: i * 600 + Math.round((j + 1) * 400 / w.length), Text: x + ' ' })) }; });
  fs.writeFileSync(file, JSON.stringify({ Lines, At: new Date().toISOString() }));
  try {
    await page.reload(); await page.waitForTimeout(1000); await open(page, 'Static 38');
    await expect(page.locator('#lyrics')).toHaveClass(/worded/);
    // the phone gets the same times
    const p = await page.evaluate(() => new URL((window as any).heard.currentSrc).searchParams.get('p'));
    if (p) {
      const told = await (await page.request.get('/api/lyrics-sync?p=' + encodeURIComponent(p))).json();
      expect(told.words).toHaveLength(lines.length); expect(told.words[2].t).toBe(1200); expect(told.words[2].w.slice(0, 3)).toEqual([1200, 1280, 1280]);
    }
    const words = lines[2].trim().split(/\s+/).length;
    const at = async (s: number, stands = /cur/) => {
      await page.evaluate((s) => { (window as any).heard.currentTime = s; }, s);
      await expect(page.locator('#lyrics li').nth(2)).toHaveClass(stands);
      await page.waitForTimeout(400);   // (four looks a second while paused)
      // read when the words stand still: on a busy machine one was still on its way (31.6 instead of 0, 26 Dec)
      const read = () => page.locator('#lyrics li').nth(2).locator('.lw').evaluateAll((l) => l.map((w) => parseFloat(getComputedStyle(w).backgroundPositionX)));
      let now = await read(), still = false; for (let i = 0; i < 12 && !still; i++) { await page.waitForTimeout(300); const next = await read(); still = String(next) === String(now); now = next; }
      expect(still, 'the words of a paused song stand still').toBe(true);
      return now;
    };
    // half of the third line's words, then all of it (0 is full, 100 empty)
    const half = await at(1.2 + 0.2);
    expect(half).toHaveLength(words);
    expect(half[0]).toBe(0); expect(half.at(-1)).toBe(100); expect([...half].sort((a, b) => a - b)).toEqual(half);
    await page.screenshot({ path: `test-results/shots/lyrics-words-${size.width}.png` });
    // (its last word ends at 1.6 s and the next line is lit from then on: this waited for the line to be the lit one, true only until the page's next look, 24 Dec)
    expect((await at(1.2 + 0.41, /past/)).every((x) => x === 0)).toBe(true);
    // the line above is full, the one to come empty, neither blurred
    const pos = (n: number) => page.locator('#lyrics li').nth(n).locator('.lw').first().evaluate((w) => parseFloat(getComputedStyle(w).backgroundPositionX));
    await expect.poll(() => pos(1)).toBe(0); await expect.poll(() => pos(3)).toBe(100);   // (painted four times a second while paused: read once, the line above was still unpainted, 26 Dec)
    await expect(page.locator('#lyrics li').nth(4)).toHaveCSS('filter', 'none');
    // back in the song: the words after it are empty again
    expect((await at(1.2 + 0.05)).at(-1)).toBe(100);
    // the lyrics sent again in the middle of a line (its timing moved): once sung, that line is full all the same
    await at(1.2 + 0.05);
    await page.evaluate((l) => (window as any).flacie.setLyrics(l.map((_, i) => i * 600), l.map((x) => x.Pieces.flatMap((p) => [p.At, p.End]))), Lines);
    expect((await at(1.2 + 0.61, /past/)).every((x) => x === 0)).toBe(true);
    // a line pressed plays from it, as ever
    await page.locator('#lyrics li button').nth(4).click();
    await expect.poll(() => page.evaluate(() => (window as any).heard.currentTime)).toBeGreaterThan(2.3);
  } finally { fs.rmSync(file, { force: true }); }
});
