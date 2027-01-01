import { test, expect, Page } from '@playwright/test';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

// 4x2: a song whose singing Whisper can hardly make out, or not at all, keeps its own timed lyrics: they follow the song and light up a line.
// The stand-in Whisper answers the timing check with plenty of words that are none of the song's (so its lines are judged "not these times" and
// cannot be lined up), and the whole-song listening with next to nothing (or nothing).
let heard: string[] = [];
const whisper = http.createServer((req, res) => {
  req.resume();
  req.on('end', () => {
    res.writeHead(200, { 'content-type': 'application/json' });
    if (req.url!.includes('word_timestamps=true'))
      return res.end(JSON.stringify({ words: Array.from({ length: 80 }, (_, i) => ({ word: 'zebra' + i, start: i * 0.03 })) }));
    res.end(JSON.stringify({ segments: heard.map((t, i) => ({ start: 0.5 + i, end: 1 + i, text: ' ' + t, no_speech_prob: 0.1 })) }));
  });
});

const dir = () => path.join('.pub-smoke', process.env.SMOKE_DATA || '.data-smoke', 'lyrics');
const kept = () => fs.existsSync(dir()) ? fs.readdirSync(dir()).filter((f) => /\.(sync|fit|made)$/.test(f)) : [];
// songs of 45 s (/__tunes), not the usual 3 s: the steps below took longer than a song, and it moved on under them
const tunes = (on: number) => fetch(`http://127.0.0.1:${process.env.MOCK_PORT || 8196}/__tunes?on=${on}`);
test.beforeAll(async () => {
  await tunes(1);
  // what an earlier run that was cut off left behind would answer for the server: it goes first
  for (const f of kept()) fs.rmSync(path.join(dir(), f), { force: true });
  await new Promise<void>((ok) => whisper.listen(Number(process.env.WHISPER_PORT || 8201), '127.0.0.1', ok));
});
test.afterAll(async () => {
  await tunes(0);
  // what the server kept about these songs goes again: other specs show their lyrics as they come
  for (const f of kept()) fs.rmSync(path.join(dir(), f), { force: true });
  await new Promise<void>((ok) => whisper.close(() => ok()));
});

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

// by the label, not by role: with Now Playing over it on a phone the bar is hidden, and a hidden button has no role to be found by. Both press only when there is
// something to press, and pause() presses again until it has taken: after one press the song was sometimes still playing
const press = (page: Page, label: 'Play' | 'Pause') => page.evaluate((label) => (document.querySelector(`.player [aria-label="${label}"]`) as HTMLElement | null)?.click(), label);
const pause = (page: Page) => expect(async () => {
  await press(page, 'Pause');
  await page.waitForTimeout(700);
  await expect(page.locator('.player [aria-label="Play"]').first()).toBeAttached({ timeout: 100 });
}).toPass({ timeout: 20_000 });
async function openLyrics(page: Page, nth: number) {
  // an album by its name, and only the library's own songs: another spec gives Brass Album 1 songs on their way, which have no words
  await page.goto('/albums');
  await page.locator('main a[href^="/album/"]', { hasText: 'Brass Album 2' }).first().click();
  await page.locator('.tracks > .track:not(.coming) .track-main').nth(nth).click();
  // the song pressed here last time comes back paused after the page is loaded anew, and the press can come before it is ready: then Play is pressed
  await expect(async () => {
    await play(page);
    await expect(page.locator('.player [aria-label="Pause"]').first()).toBeAttached({ timeout: 4000 });
  }).toPass({ timeout: 30_000, intervals: [1000] });
  await pause(page);
  await page.locator('.player .bar-song:visible, .player [aria-label="Open Now Playing"]:visible').first().click();
  await page.locator('[role=tab]:has-text("Lyrics"):visible, button[aria-label="Lyrics"]:visible').first().click();
}
const play = (page: Page) => press(page, 'Play');

for (const [name, words, nth] of [['a few made-up words', ['keep it out', 'keep it out'], 1], ['not one word', [] as string[], 2]] as const) {
  test(`lyrics still follow a song in which Whisper heard ${name}`, async ({ page }) => {
    test.setTimeout(240_000);
    heard = [...words];
    await page.setViewportSize({ width: 1440, height: 900 });
    await signIn(page);
    const had = kept();
    await openLyrics(page, nth);
    const first = page.locator('.ls-lyrics li').first();
    await expect(first).toContainText('mock lyric 1 for ', { timeout: 15_000 });
    const id = (await first.innerText()).trim().split(' ').pop()!;
    // the server has judged the timing and listened to the whole song
    // (each kind, not how many: a song another spec played is timed in the background meanwhile)
    await expect.poll(() => [...new Set(kept().filter((f) => !had.includes(f)).map((f) => path.extname(f)))].sort().join(), { timeout: 60_000 }).toBe('.fit,.made,.sync');

    // (with not one word heard the player that is open gets them by itself; with a few, they are opened again)
    if (words.length) await openLyrics(page, nth);
    const cur = page.locator('.ls-lyrics li.cur', { hasText: new RegExp(`for ${id}$`) });
    await play(page);
    const lit = new Set<string>();
    await expect.poll(async () => { for (const t of await cur.allInnerTexts()) lit.add(t.trim()); return lit.size; }, { timeout: 12_000, intervals: [100] }).toBeGreaterThan(1);

    // the line that is lit is on the screen, whole, with nothing over it: smallest phone, phone, wide window, also with big text
    for (const [w, h] of [[320, 640], [390, 844], [1440, 900]]) for (const text of [100, 150]) {
      await page.setViewportSize({ width: w, height: h });
      await openLyrics(page, nth);
      await page.evaluate((text) => { document.documentElement.style.fontSize = text === 100 ? '' : text + '%'; }, text);
      await play(page);
      await expect(cur.first()).toBeVisible({ timeout: 10_000 });
      await page.waitForTimeout(300);
      await pause(page);
      await page.waitForTimeout(900);
      const m = await cur.first().evaluate((li: HTMLElement) => {
        const r = li.getBoundingClientRect(), range = document.createRange(); range.selectNodeContents(li);
        const rows = [...range.getClientRects()], at = rows[0], hit = document.elementFromPoint(at.left + at.width / 2, at.top + at.height / 2);
        return { left: Math.round(Math.min(...rows.map((x) => x.left))), right: Math.round(Math.max(...rows.map((x) => x.right))), top: Math.round(r.top), bottom: Math.round(r.bottom), uncovered: !!hit && li.contains(hit), over: hit ? hit.tagName + '.' + hit.className : '' };
      });
      const at = `${w}x${h} text ${text}%`;
      console.log(`4x2 ${at}: ${JSON.stringify(m)}`);
      await page.screenshot({ path: test.info().outputPath(`4x2-${words.length}-${w}-${text}.png`) });
      expect(m.left, at).toBeGreaterThanOrEqual(0); expect(m.right, at).toBeLessThanOrEqual(w);
      expect(m.top, at).toBeGreaterThanOrEqual(0); expect(m.bottom, at).toBeLessThanOrEqual(h);
      expect(m.uncovered, `${at}: ${m.over} lies over the lit line`).toBe(true);
    }
  });
}
