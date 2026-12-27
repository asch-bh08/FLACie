import { test, expect, Page } from '@playwright/test';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { playerOptions } from './player-options';

// 3z5, hard cases of the lyrics timing: the listener down or answering nonsense, words without times, no words, the line cut, and every window size.
async function signIn(page: Page) {
  await page.addInitScript(() => { const op = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { this.loop = true; return op.call(this); }; });   // (the mock's songs last 3 s)
  await page.goto('/login'); await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw'); await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login')); await page.waitForLoadState('load'); await page.waitForTimeout(1500);
}
async function lyricsOf(page: Page, artist: string, album: string, song: string) {
  await page.goto('/artist/' + encodeURIComponent(artist)); await page.locator('main a[href*="/album/"]', { hasText: album }).first().click();
  await page.locator('.tracks .track-main', { hasText: song }).first().click();
  await page.locator('.player [aria-label="Full screen player"], .player [aria-label="Open Now Playing"]').first().click();
  await page.locator('[role=tab]:has-text("Lyrics"):visible, button[aria-label="Lyrics"]:visible').first().click();
}
const more = (page: Page) => page.locator('.ls [aria-label="More options"]:visible').last();
const row = (page: Page) => page.locator('[role=menuitem]:visible', { hasText: 'Lyrics timing' });

test('3z5: the listener down or talking nonsense leaves the words as they came', async ({ page }) => {
  test.setTimeout(180_000); page.setDefaultTimeout(15_000);
  let asked = 0, nonsense = false; const errors: string[] = []; page.on('pageerror', (e) => errors.push(e.message));
  const whisper = http.createServer((req, res) => { req.resume(); req.on('end', () => { asked++; if (nonsense) { res.writeHead(200, { 'content-type': 'application/json' }); res.end('<html>not json'); } else { res.writeHead(500); res.end('down'); } }); });
  await new Promise<void>((ok) => whisper.listen(Number(process.env.WHISPER_PORT || 8201), '127.0.0.1', ok));
  const dir = path.join('.pub-smoke', process.env.SMOKE_DATA || '.data-smoke', 'lyrics');
  const forget = (id: string) => { for (const f of fs.existsSync(dir) ? fs.readdirSync(dir) : []) if (f.endsWith('.lrc') && fs.readFileSync(path.join(dir, f), 'utf8').includes(`mock lyric 1 for ${id}\n`)) for (const e of ['.sync', '.fit', '.nudge', '.words']) fs.rmSync(path.join(dir, f.replace('.lrc', e)), { force: true }); };
  forget('s38'); forget('s6');
  try {
    await page.setViewportSize({ width: 1440, height: 900 }); await signIn(page);
    for (const [artist, album, song, id] of [['Echo Harbour', 'Echo Album 2', 'Static 38', 's38'], ['Aurora Vale', 'Aurora Album 2', 'Static 6', 's6']]) {
      const before = asked; await lyricsOf(page, artist, album, song);
      await expect(page.locator('.ls-lyrics.synced li').first()).toContainText(`for ${id}`);
      // (reading the song is the server's lowest work: while the PC is busy and Jellyfin slow it waits, so it gets the time; not asked at all says why)
      const tried = () => fs.readdirSync(dir).filter((f) => f.endsWith('.sync') && fs.existsSync(path.join(dir, f.replace('.sync', '.lrc'))) && fs.readFileSync(path.join(dir, f.replace('.sync', '.lrc')), 'utf8').includes(`mock lyric 1 for ${id}\n`));
      await expect.poll(() => asked > before ? 'asked' : tried().length ? 'never asked: the song could not be read' : 'waiting for its turn', { timeout: 60_000 }).toBe('asked'); await page.waitForTimeout(1500);
      await expect(page.locator('.ls-lyrics.synced li')).toHaveCount(12); await expect(page.getByTestId('lyrics-lined-up')).toHaveCount(0);
      nonsense = true;
    }
    // it can still be put right by hand
    await more(page).click(); await playerOptions(page); await row(page).first().click(); await page.getByTestId('lyrics-late').click(); await expect(page.locator('.ls-sync-now')).toHaveText('Shown 0.1 s earlier');
    await page.locator('.ls-sync').getByRole('button', { name: 'Reset' }).click(); await expect(page.locator('.ls-sync-now')).toHaveCount(0);
    expect(errors).toEqual([]);
  } finally { forget('s38'); forget('s6'); await new Promise<void>((ok) => { whisper.close(() => ok()); whisper.closeAllConnections(); }); }
});

test('3z5: words without times have no timing to set; the row fits every window, and opens at once', async ({ page }) => {
  test.setTimeout(150_000); page.setDefaultTimeout(15_000); const errors: string[] = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1440, height: 900 }); await signIn(page);
  // asked for before the words were ever read: the row is there, and the page says why there is nothing to move
  await page.goto('/artist/Aurora%20Vale'); await page.locator('main a[href*="/album/"]', { hasText: 'Aurora Album 2' }).first().click(); await page.locator('.tracks .track-main', { hasText: 'Meridian 7' }).first().click();
  await page.locator('.player [aria-label="Full screen player"], .player [aria-label="Open Now Playing"]').first().click(); await more(page).click(); await playerOptions(page); await row(page).first().click();
  await expect(page.getByTestId('lyrics-no-times')).toHaveText('These words have no times to move'); await page.getByTestId('lyrics-no-times').getByRole('button').click(); await expect(page.getByTestId('lyrics-no-times')).toHaveCount(0);
  await lyricsOf(page, 'Aurora Vale', 'Aurora Album 2', 'Meridian 7'); await expect(page.locator('#lyrics li').first()).toContainText('without a time');
  await more(page).click(); await playerOptions(page); await expect(page.locator('[role=menuitem]:visible').first()).toBeVisible(); await expect(row(page)).toHaveCount(0); await page.keyboard.press('Escape');
  await lyricsOf(page, 'Aurora Vale', 'Aurora Album 2', 'Static 6'); await expect(page.locator('.ls-lyrics.synced li').nth(3)).toBeVisible();
  await more(page).click(); await playerOptions(page); await row(page).first().waitFor();
  const ms = await page.evaluate(() => new Promise<number>((ok) => { const b = ([...document.querySelectorAll('[role=menuitem]')] as HTMLElement[]).find((e) => e.offsetParent && e.textContent!.includes('Lyrics timing'))!, t = performance.now(); new MutationObserver((_, o) => { if (document.querySelector('[data-testid=lyrics-sync]')) { o.disconnect(); ok(performance.now() - t); } }).observe(document.body, { childList: true, subtree: true }); b.click(); }));
  console.log(`timing opens in ${Math.round(ms)} ms`); expect(ms).toBeLessThan(400);
  for (let i = 0; i < 2; i++) await page.getByTestId('lyrics-early').click(); await expect(page.locator('.ls-sync-now')).toContainText('later');
  for (const [w, h] of [[320, 568], [390, 844], [673, 841], [820, 1180], [1366, 768], [2560, 1440], [844, 390], [667, 375], [568, 320]]) {
    await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(700);
    const a = await page.evaluate(() => { const s = document.querySelector('[data-testid=lyrics-sync]')!, b = ([...s.querySelectorAll('button')] as HTMLElement[]).map((e) => e.getBoundingClientRect()); return { small: b.filter((r) => r.height < 40 || r.width < 40).length, out: b.filter((r) => r.left < 0 || r.right > innerWidth + .5 || r.top < 0 || r.bottom > innerHeight + .5).length, under: ([...s.querySelectorAll('button')] as HTMLElement[]).filter((e) => { const r = e.getBoundingClientRect(); return [.1, .9].some((k) => !e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height * k))); }).map((e) => e.textContent), words: document.querySelector('.ls-panel')!.getBoundingClientRect().height >= 44, over: b.some((x, i) => b.some((y, j) => j > i && x.left < y.right - 1 && y.left < x.right - 1 && x.top < y.bottom - 1 && y.top < x.bottom - 1)), side: document.documentElement.scrollWidth > innerWidth + 1 }; });
    if (w <= 667) expect(await page.locator('.ls-side-foot .ls-peek > span').evaluateAll((e) => e.filter((x) => (x as HTMLElement).offsetParent).map((x) => getComputedStyle(x).flexDirection)), `${w}x${h}: the Up next row has its look`).not.toContain('row');
    expect(a, `${w}x${h}`).toEqual({ small: 0, out: 0, under: [], words: true, over: false, side: false });
    if (w === 320 || w === 844 || w === 568 || w === 1366) await page.screenshot({ path: `test-results/shots/3z5-hard-${w}.jpg`, type: 'jpeg', quality: 70 });
  }
  // the line cut and back: the page stands, and the buttons work again
  await page.setViewportSize({ width: 390, height: 844 }); await page.context().setOffline(true); await page.getByTestId('lyrics-late').click({ force: true }).catch(() => { }); await page.waitForTimeout(1500);
  await page.context().setOffline(false); await expect(page.locator('.ls-sync')).toBeVisible();
  await page.locator('.ls-sync').getByRole('button', { name: 'Reset' }).click(); await expect(page.locator('.ls-sync-now')).toHaveCount(0, { timeout: 20_000 });
  expect(errors).toEqual([]);
});
