import { test, expect, Page } from '@playwright/test';
import fs, { mkdirSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { freshSongs } from './fresh-songs';
import { playerOptions } from './player-options';

// 3z5: "Lyrics early" and "Lyrics late" stay in reach while the words scroll by, move them a tenth of a second at a time, and keep going while held.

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

/** Out of the way until asked for (23 Dec): More, Player options, Lyrics timing. */
async function openTiming(page: Page) {
  await expect(page.getByTestId('lyrics-sync')).toHaveCount(0);
  await page.locator('.ls [aria-label="More options"]:visible').last().click(); await playerOptions(page); await page.locator('[role=menuitem]:visible', { hasText: 'Lyrics timing' }).first().click();
  await expect(page.getByTestId('lyrics-sync')).toBeVisible();
  await page.mouse.move(5, 5);   // (the menu row was over a button, which lifts a little under the mouse)
}

for (const [name, w, h] of [['pc', 1440, 900], ['phone', 390, 844], ['small-phone', 320, 568]] as const) {
  test(`the lyric timing buttons stay in reach (${name})`, async ({ page, request }) => {
    const mock = `http://127.0.0.1:${process.env.MOCK_PORT || 8196}`;
    await request.get(`${mock}/__tunes?on=1`);
    try {
      page.setDefaultTimeout(10_000);
      await page.setViewportSize({ width: w, height: h });
      await signIn(page); await freshSongs(page);
      await page.goto('/artist/Aurora%20Vale');
      await page.getByRole('link', { name: /Aurora Album 2/ }).first().click();
      await page.locator('.track-main', { hasText: 'Static 6' }).first().click();
      await page.locator('.player [aria-label="Full screen player"], .player [aria-label="Open Now Playing"]').first().click();
      await page.locator('[role=tab]:has-text("Lyrics"):visible, button[aria-label="Lyrics"]:visible').first().click();
      await expect(page.locator('.ls-lyrics.synced li').nth(3)).toBeVisible();
      await openTiming(page);
      const early = page.getByTestId('lyrics-early'), late = page.getByTestId('lyrics-late'), now = page.locator('.ls-sync-now');
      const reset = page.locator('.ls-sync').getByRole('button', { name: 'Reset' });
      if (await reset.isVisible()) await reset.click();
      await page.waitForTimeout(700);

      // on the top of everything where it is drawn, before and after the words are scrolled either way
      const reach = async () => {
        for (const b of [early, late]) {
          await expect(b).toBeInViewport({ ratio: .99 });
          expect(await b.evaluate((e) => { const r = e.getBoundingClientRect(); const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return e.contains(top) ? 'free' : `under ${top?.tagName}.${top?.className}`; })).toBe('free');
        }
        return (await early.boundingBox())!.y;
      };
      const y = await reach();
      for (const top of [100_000, 0, 300]) { await page.locator('.ls-panel').evaluate((e, t) => { e.scrollTop = t; }, top); expect(Math.abs(await reach() - y)).toBeLessThan(1); }

      const row = (await late.boundingBox())!.y;   // (the one without the mouse on it: that one lifts a little)
      await early.click(); await expect(now).toHaveText('Shown 0.1 s later');
      await reach(); expect(Math.abs((await late.boundingBox())!.y - row)).toBeLessThan(1);   // still under the finger once the shift is shown
      await early.click(); await expect(now).toHaveText('Shown 0.2 s later');
      await late.focus(); await page.keyboard.press('Enter'); await expect(now).toHaveText('Shown 0.1 s later');
      const b = (await late.boundingBox())!; await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down();
      await expect(now).toHaveText(/Shown (0\.[5-9]|1\.\d) s earlier/); await page.mouse.up();
      await page.waitForTimeout(400); const held = await now.textContent(); await page.waitForTimeout(500); expect(await now.textContent()).toBe(held);
      // the right mouse button does nothing, and a hold ends with the song: the next one keeps its own times
      await late.click({ button: 'right' }); await page.waitForTimeout(700); expect(await now.textContent()).toBe(held);
      mkdirSync('test-results/shots', { recursive: true });
      await page.screenshot({ path: `test-results/shots/3z5-timing-${name}.jpg`, type: 'jpeg', quality: 75 });
      await reset.click(); await expect(now).toHaveCount(0);
      const title = page.locator('.ls-lyrics.synced li').first(), first = await title.textContent();
      const c = (await early.boundingBox())!; await page.mouse.move(c.x + c.width / 2, c.y + c.height / 2); await page.mouse.down(); await expect(now).toHaveText(/later/);
      const press = (n: string) => page.evaluate((w) => { ([...document.querySelectorAll(`.ls [aria-label="${w}"]`)] as HTMLElement[]).find((e) => e.offsetParent)!.click(); }, n);
      await press('Next'); await expect(title.filter({ hasText: first! })).toHaveCount(0); await page.waitForTimeout(500);
      await press('Previous'); await expect(title).toHaveText(first!); const kept = await now.textContent(); await page.waitForTimeout(600); expect(await now.textContent()).toBe(kept);
      await page.mouse.up(); await reset.click(); await expect(now).toHaveCount(0);
      await page.getByRole('button', { name: 'Close lyrics timing' }).click(); await expect(page.getByTestId('lyrics-sync')).toHaveCount(0); await expect(title).toBeVisible();
    } finally { await request.get(`${mock}/__tunes?on=0`); }
  });
}

// The whole song is heard and its lines put where they are sung; a nudge set by hand before that goes, on the open page and (moved) on the phone. An answer
// from an older rule is worked out again. Whisper is a stand-in here: it hears every line of the mock's song 0.4 s after the lyrics say it.
test('lyrics put right by ear take the old nudge back, and an old answer is heard again', async ({ page }) => {
  test.setTimeout(90_000);
  let asked = 0, answer = () => { }; const wait = new Promise<void>((ok) => { answer = ok; });
  const words = Array.from({ length: 12 }, (_, i) => ['mock', 'lyric', String(i + 1), 'for', 's38'].map((word, j) => ({ word, start: i * 0.6 + 0.4 + j * 0.05, end: i * 0.6 + 0.44 + j * 0.05 }))).flat();
  const whisper = http.createServer((req, res) => { req.resume(); req.on('end', async () => { asked++; await wait; res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ text: '', words, segments: [] })); }); });
  await new Promise<void>((ok) => whisper.listen(Number(process.env.WHISPER_PORT || 8201), '127.0.0.1', ok));
  const dir = path.join('.pub-smoke', process.env.SMOKE_DATA || '.data-smoke', 'lyrics');
  const kept = () => fs.existsSync(dir) ? fs.readdirSync(dir).find((f) => f.endsWith('.lrc') && fs.readFileSync(path.join(dir, f), 'utf8').includes('mock lyric 1 for s38\n'))?.replace('.lrc', '') : undefined;
  const forget = () => { const k = kept(); if (k) for (const e of ['.sync', '.fit', '.nudge', '.words']) fs.rmSync(path.join(dir, k + e), { force: true }); };
  forget();
  try {
    page.setDefaultTimeout(15_000);
    await page.addInitScript(() => { const op = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { this.loop = true; (window as any).heard ??= this; return op.call(this); }; });
    await page.setViewportSize({ width: 1440, height: 900 }); await signIn(page);
    const open = async () => {
      await page.goto('/artist/Echo%20Harbour');
      await page.locator('main a[href*="/album/"]', { hasText: 'Echo Album 2' }).first().click();
      await page.locator('.tracks .track-main', { hasText: 'Static 38' }).first().click();
      await page.locator('.player [aria-label="Full screen player"], .player [aria-label="Open Now Playing"]').first().click();
      await page.locator('[role=tab]:has-text("Lyrics"):visible, button[aria-label="Lyrics"]:visible').first().click();
      await expect(page.locator('#lyrics li').first()).toContainText('for s38');
    };
    await open(); await openTiming(page);
    const now = page.locator('.ls-sync-now');
    await page.getByTestId('lyrics-early').click(); await page.getByTestId('lyrics-early').click(); await expect(now).toHaveText('Shown 0.2 s later');
    await expect.poll(() => asked, { timeout: 30_000 }).toBeGreaterThan(0);
    answer();
    await expect(page.getByTestId('lyrics-lined-up')).toBeVisible({ timeout: 20_000 }); await expect(page.locator('.ls-sync').getByRole('button', { name: 'Reset' })).toHaveCount(0);
    const p = await page.evaluate(() => new URL((window as any).heard.currentSrc).searchParams.get('p'));
    const told = async () => (await page.request.get('/api/lyrics-sync?p=' + encodeURIComponent(p!))).json();
    const first = await told();
    expect(first).toMatchObject({ checked: true, offset: 400, wrong: false, again: false }); expect(first.moved).toBeGreaterThan(1.7e12);
    // a nudge made after it is the person's own, and stays
    await page.getByTestId('lyrics-late').click(); await expect(now).toHaveText('Shown 0.1 s earlier');
    // an answer from an older rule: said to be worth asking again, and heard once more
    const file = path.join(dir, kept() + '.sync'), old = JSON.parse(fs.readFileSync(file, 'utf8')), before = asked;
    fs.writeFileSync(file, JSON.stringify({ ...old, Rule: 4, Moved: false, OffsetMs: 0 }));
    expect((await told()).again).toBe(true);
    await expect.poll(async () => { const a = await told(); return [a.again, a.offset]; }, { timeout: 30_000 }).toEqual([false, 400]);
    expect(asked).toBeGreaterThan(before);
  } finally { answer(); forget(); await new Promise<void>((ok) => { whisper.close(() => ok()); whisper.closeAllConnections(); }); }
});
