import { createServer } from 'node:http';
import { test, expect, type Page } from '@playwright/test';
import { signIn } from './sharp-helpers';
import { songOptions } from './player-options';

// The remix studio (docs/PLAN-2026-12-10-remix-studio.md): "Make a version" in a song's menu opens a sheet where the song playing turns into each style at a
// tap (3r1), Keep makes it, and the API behind it, which only takes songs of the caller's own library. The mock has no remix helper, so this checks the menu, the sheet and the
// refusals; the helper itself is tested in tools/remix (pytest) and end to end on frank.
// The helper's settings are in playwright.config.ts (nothing listens at FLACIE_REMIX_URL):
//   FLACIE_REMIX_URL=http://127.0.0.1:8499 FLACIE_REMIX_KEY=test-remix-key FLACIE_CLEANUP_ROOT=/ (the mock's songs are under /music)

test.describe('remix studio', () => {
  test('the API refuses anyone not signed in', async ({ request }) => {
    expect((await request.post('/api/remix', { data: { path: 'music/a/b.flac', style: 'bass' } })).status()).toBe(401);
    expect((await request.get('/api/remix/0123456789abcdef')).status()).toBe(401);
    expect((await request.get('/api/remix/0123456789abcdef/preview')).status()).toBe(401);
    expect((await request.get('/api/remix/styles')).status()).toBe(401);
  });

  test('signed in: paths out of the library, unknown styles and songs that are not theirs are refused', async ({ page }) => {
    await signIn(page);
    const post = (path: unknown, style: unknown) => page.request.post('/api/remix', { data: { path, style } });
    for (const bad of ['../../etc/passwd.flac', '/etc/passwd.flac', 'music/x/../../../etc/shadow.flac', 'music\\..\\..\\x.flac', 'C:/Windows/win.ini.flac', 'music/notes.txt', '', 42]) {
      const r = await post(bad, 'bass');
      expect(r.status(), String(bad)).toBe(400);
    }
    expect((await post('music/Nobody/Nothing.flac', 'nightcore')).status()).toBe(400);
    const none = await post('music/Nobody/Album/01 Nothing.flac', 'bass');
    expect(none.status()).toBe(404);
    expect((await none.json()).error).toMatch(/isn't in your library/);
    expect((await page.request.get('/api/remix/0123456789abcdef')).status()).toBe(404);
    expect((await page.request.get('/api/remix/0123456789abcdef/preview')).status()).toBe(404);
    const styles = await (await page.request.get('/api/remix/styles')).json();
    expect(styles.styles.map((s: { id: string }) => s.id)).toEqual(['bass', 'slowed', 'deeper', 'sped']);
  });

  const openSong = async (page: Page, n: number) => {
    await page.goto('/songs');
    const more = page.getByRole('button', { name: /^More for / }).nth(n);
    await expect(more).toBeVisible({ timeout: 20_000 });
    await more.click();
    await page.getByRole('menuitem', { name: 'More for this song' }).click();
    await page.getByRole('menuitem', { name: 'Make a version' }).click();
    await expect(sheet(page)).toBeVisible();
  };
  const sheet = (page: Page) => page.getByRole('dialog', { name: /./ }).and(page.locator('.mv'));
  const heard = (page: Page) => page.evaluate(() => { const w = window as any; return { rate: w.__audio.playbackRate, pitch: w.__audio.preservesPitch, base: w.flacie.rate() }; });
  // the player's own <audio> is not in the page: kept as it is made
  const catchAudio = (page: Page) => page.addInitScript(() => { const A = window.Audio; (window as any).Audio = function (...a: []) { const el = new A(...a); (window as any).__audio ??= el; return el; }; (window as any).Audio.prototype = A.prototype; });

  // 3r1 (22 Dec), mockup A: the song playing turns into the version at the tap, and back at a second tap or when the sheet closes
  for (const [name, width, height] of [['phone', 390, 844], ['small phone', 320, 568], ['desktop', 1280, 900]] as const)
    test(`the song playing turns into a version at a tap and back again (${name})`, async ({ page }) => {
      await catchAudio(page);
      await signIn(page);
      await page.setViewportSize({ width, height });
      await openSong(page, 1);
      const mv = sheet(page), pick = (n: string) => mv.getByRole('button', { name: n, exact: true });
      await expect(mv.locator('.mv-four button')).toHaveText(['Slowed + reverb', 'Slowed (deeper)', 'Sped up', 'Bass boosted']);
      await expect(mv.getByRole('button', { name: 'Pick a version' })).toBeDisabled();
      // nothing is wider than the sheet, and every button is on the screen
      expect(await mv.evaluate(e => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
      await expect(mv.locator('.mv-keep')).toBeInViewport({ ratio: 1 });
      await pick('Slowed + reverb').click();
      await expect(mv.getByRole('button', { name: 'Pause' })).toBeVisible({ timeout: 20_000 });   // it plays by itself
      await expect.poll(() => heard(page)).toEqual({ rate: 0.85, pitch: true, base: 1 });
      await pick('Slowed (deeper)').click();
      await expect.poll(() => heard(page)).toEqual({ rate: 0.85, pitch: false, base: 1 });
      await pick('Sped up').click();
      await expect.poll(() => heard(page)).toEqual({ rate: 1.25, pitch: true, base: 1 });
      await pick('Sped up').click();
      await expect.poll(() => heard(page)).toEqual({ rate: 1, pitch: true, base: 1 });
      await pick('Bass boosted').click();
      await expect(mv.getByRole('button', { name: 'Keep bass boosted' })).toBeEnabled();
      await pick('Slowed (deeper)').click();
      await page.keyboard.press('Escape');
      await expect(mv).toHaveCount(0);
      await expect.poll(() => heard(page)).toEqual({ rate: 1, pitch: true, base: 1 });
    });

  test('the next song is not heard as a version, and the sheet goes with the song', async ({ page }) => {
    await catchAudio(page);
    await signIn(page);
    await openSong(page, 1);
    await sheet(page).getByRole('button', { name: 'Sped up' }).click();
    await expect.poll(async () => (await heard(page)).rate).toBe(1.25);
    await expect(sheet(page).getByRole('button', { name: 'Pause' })).toBeVisible({ timeout: 20_000 });
    // to its last moment once the length is known (a busy computer is slower to read it); a 3 s song may be over by then
    await page.waitForFunction(() => { const a = (window as any).__audio; if (!Number.isFinite(a.duration)) return false; a.currentTime = Math.max(a.currentTime, a.duration - 0.3); return true; });
    await expect(sheet(page)).toHaveCount(0, { timeout: 20_000 });
    await expect.poll(async () => (await heard(page)).rate).toBe(1);
  });

  // owner, 13 Dec (1b0): the playing song's menu has it too
  test('the Now Playing menu has "Make a version" too', async ({ page }) => {
    await signIn(page);
    await page.setViewportSize({ width: 1280, height: 1000 });
    await page.goto('/artist/Hires%20Lab');
    await page.getByRole('link', { name: /Lab Album/ }).first().click();
    await page.locator('.tracks .track-main').first().click();
    await expect(page.locator('.player')).toBeVisible({ timeout: 20_000 });
    await page.getByRole('button', { name: 'Open Now Playing' }).click();
    await page.getByRole('button', { name: 'More options' }).first().click();
    await songOptions(page);
    await page.locator('.np-more .song-sheet:not(.m-ghost)').getByRole('menuitem', { name: 'Make a version' }).click();
    await expect(sheet(page).locator('.mv-four button')).toHaveCount(4);
    await sheet(page).getByRole('button', { name: 'Close' }).click();
    await expect(sheet(page)).toHaveCount(0);
  });

  test('Keep says when the studio is not running, and follows the version to the library when it is', async ({ page }) => {
    await signIn(page);
    await openSong(page, 2);
    const mv = sheet(page), keep = mv.locator('.mv-keep');
    await mv.getByRole('button', { name: 'Bass boosted' }).click();
    await mv.getByRole('button', { name: 'Pause' }).click();   // (the mock's songs last 3 s, and the sheet goes with its song)
    await keep.click();
    await expect(mv.locator('.mv-note')).toHaveText("The remix studio isn't running on this server.");
    await expect(keep).toHaveText('Keep bass boosted');
    // a stand-in for the studio: one job, done at the third question
    let asked = 0; const style: string[] = [];
    const studio = createServer((q, r) => {
      let body = ''; q.on('data', d => body += d); q.on('end', () => {
        r.setHeader('content-type', 'application/json');
        if (q.method === 'POST') { style.push(JSON.parse(body).style); r.end(JSON.stringify({ id: 'abcdef0123456789' })); return; }
        const done = ++asked > 4;
        r.end(JSON.stringify({ state: done ? 'done' : 'running', stage: done ? 'done' : 'styling', percent: done ? 100 : 40, path: done ? 'music/x/y (FLACie Bass Boosted).flac' : null, title: 'y (FLACie Bass Boosted)' }));
      });
    });
    await new Promise<void>((ok, no) => { studio.once('error', no); studio.listen(8499, '127.0.0.1', ok); });
    try {
      await keep.click();
      await expect(keep).toHaveText('Making it 40%');
      await expect(keep).toHaveText('In your library', { timeout: 20_000 });
      // Keep says it itself: no pop-up over the buttons (22 Dec, 3r1)
      await page.waitForTimeout(600); await expect(page.locator('.toast', { hasText: 'is in your library' })).toHaveCount(0);
      await expect(keep).toBeDisabled();
      expect(style).toEqual(['bass']);
      // another one can still be kept
      await mv.getByRole('button', { name: 'Sped up' }).click();
      await expect(mv.getByRole('button', { name: 'Keep sped up' })).toBeEnabled();
    } finally { studio.closeAllConnections(); await new Promise(ok => studio.close(ok)); }
  });
});
