import { test, expect } from '@playwright/test';
import { signIn } from './sharp-helpers';

// The remix studio (docs/PLAN-2026-12-10-remix-studio.md): "Make a version…" in a song's menu, a sheet of styles each with Preview and Make, and the
// API behind it, which only takes songs of the caller's own library. The mock has no remix helper, so this checks the menu, the sheet and the
// refusals; the helper itself is tested in tools/remix (pytest) and end to end on frank.
// Run on its own server with the helper's settings (nothing listens at FLACIE_REMIX_URL):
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

  // owner, 13 Dec (1b0, a shot of the Now Playing menu): "where is the remix?": the playing song's menu has it too
  test('the Now Playing menu has "Make a version…" too', async ({ page }) => {
    await signIn(page);
    await page.setViewportSize({ width: 1280, height: 1000 });
    await page.goto('/artist/Hires%20Lab');
    await page.getByRole('link', { name: /Lab Album/ }).first().click();
    await page.locator('.tracks .track-main').first().click();
    await expect(page.locator('.player')).toBeVisible({ timeout: 20_000 });
    await page.getByRole('button', { name: 'Open Now Playing' }).click();
    await page.getByRole('button', { name: 'More options' }).first().click();
    const menu = page.getByRole('menu', { name: 'More for this song' });
    const item = menu.getByRole('menuitem', { name: /Make a version/ });
    await expect(item).toBeVisible();
    await item.click();
    await expect(menu.locator('.remix-style')).toHaveCount(4);
  });

  test('a song menu has "Make a version…": the styles, each with Preview and Make', async ({ page }) => {
    await signIn(page);
    await page.setViewportSize({ width: 1280, height: 1000 });
    await page.goto('/songs');
    const more = page.getByRole('button', { name: /^More for / }).first();
    await expect(more).toBeVisible({ timeout: 20_000 });
    await more.click();
    const item = page.getByRole('menuitem', { name: /Make a version/ });
    await expect(item).toBeVisible();
    await item.click();
    const styles = page.locator('.song-sheet .remix-style');
    await expect(styles).toHaveCount(4);
    await expect(styles.locator('b')).toHaveText(['Bass boosted', 'Slowed + reverb', 'Slowed (deeper)', 'Sped up']);
    for (const name of ['Bass boosted', 'Slowed + reverb', 'Slowed (deeper)', 'Sped up']) {
      await expect(page.getByRole('button', { name: `Preview ${name}` })).toBeVisible();
      await expect(page.getByRole('button', { name: `Make ${name}` })).toBeVisible();
    }
    // the sheet is the menu's own ask, as "Get a Hi-Res copy?": the same box, not a new look
    const ask = await styles.first().evaluate((e) => { const s = getComputedStyle(e); return [s.display, s.flexDirection]; });
    expect(ask).toEqual(['flex', 'column']);
    // no helper here: Preview says so in the sheet instead of hanging
    await page.getByRole('button', { name: 'Preview Bass boosted' }).click();
    await expect(styles.first().locator('.remix-note.bad')).toHaveText("The remix studio isn't running on this server.");
    // the menu item toggles the sheet shut again
    await item.click();
    await expect(styles).toHaveCount(0);
  });
});
