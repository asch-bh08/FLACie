import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';

// 2e5 (owner, 18 Dec: "…"save this file"…"): More on
// an album, playlist, artist or liked songs page saves every song's file to the computer as one zip, in the page's order. One song already has
// "…" in its own menu.
test.use({ locale: 'en-GB', acceptDownloads: true });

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

/** The names in a zip, from its central directory. */
function zipNames(buf: Buffer): string[] {
  const names: string[] = [];
  for (let i = 0; i + 46 <= buf.length; i++) {
    if (buf.readUInt32LE(i) !== 0x02014b50) continue;
    const n = buf.readUInt16LE(i + 28), x = buf.readUInt16LE(i + 30), c = buf.readUInt16LE(i + 32);
    names.push(buf.subarray(i + 46, i + 46 + n).toString('utf8')); i += 45 + n + x + c;
  }
  return names;
}

test('Save album in More downloads one zip of every song, in order', async ({ page }) => {
  await signIn(page);
  await page.goto('/albums');
  const a = page.locator('main a[href^="/album/"]').first();
  await expect(a).toBeVisible({ timeout: 20_000 });
  await page.goto((await a.getAttribute('href'))!);
  const more = page.locator('.page-buttons').getByRole('button', { name: 'More' });
  await expect(more).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(800);
  await more.click();
  const save = page.getByRole('menuitem', { name: 'Save album' });
  await expect(save).toBeVisible();
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60_000 }), save.click()]);
  expect(dl.suggestedFilename()).toMatch(/\.zip$/);
  const file = await dl.path();
  const names = zipNames(fs.readFileSync(file!));
  expect(names.length).toBeGreaterThan(0);
  expect(names.filter((n) => n !== 'Not saved.txt').every((n, i) => n.startsWith(String(i + 1).padStart(2, '0') + ' '))).toBe(true);
  expect(names).not.toContain('Not saved.txt');
});

test('Save files in the queue saves the song playing and everything up next', async ({ page }) => {
  test.setTimeout(120_000);
  // (the mock's songs last 3 s: on a busy machine the first was over before Pause was pressed, and only seven were left)
  await page.addInitScript(() => { const op = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { this.loop = true; return op.call(this); }; });
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await page.goto('/artist/Hires%20Lab');
  await page.getByRole('link', { name: /Lab Album/ }).first().click();
  await expect(page.locator('.tracks .track')).toHaveCount(8, { timeout: 20_000 });
  await page.locator('.tracks .track-main').first().click();
  await page.getByRole('button', { name: 'Open Now Playing' }).click();
  const tab = page.getByRole('tab', { name: 'Up next' });
  if ((await tab.getAttribute('aria-selected')) !== 'true') await tab.click();
  await page.getByRole('button', { name: 'Pause', exact: true }).first().click();
  const btn = page.getByRole('button', { name: "Save these songs' files to this computer" });
  await expect(btn).toBeVisible({ timeout: 15_000 });
  // nothing cut off: the button's words fit inside it
  expect(await btn.evaluate((b) => b.scrollWidth <= b.clientWidth + 1)).toBe(true);
  await page.screenshot({ path: 'test-results/2e5-queue.png' });
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60_000 }), btn.click()]);
  const names = zipNames(fs.readFileSync((await dl.path())!));
  expect(names).toHaveLength(8);
  expect(names[0]).toMatch(/^01 .*Lab 1/);
});

// 24 Dec: every page of songs has it, a radio station's page too; there the files are those of the songs you have, and the words fit on a small phone
for (const [what, width] of [['station', 1440], ['station', 320], ['artist', 320], ['liked', 320], ['playlist', 1440]] as const) {
  test(`${what}: its songs' files as one zip (${width})`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width, height: 800 });
    await signIn(page);
    let save;
    if (what === 'station') {
      await page.goto('/radio/station/lab');
      save = page.getByTestId('station-save-files');
      await expect(save).toBeVisible({ timeout: 30_000 });
      expect(await save.evaluate((b) => b.scrollWidth <= b.clientWidth + 1)).toBe(true);
    } else {
      if (what === 'playlist') {
        // one of its own, made here: the station's songs saved as a playlist
        await page.goto('/radio/station/lab');
        const made = page.locator('.radio-actions a', { hasText: 'Saved' });
        await expect(page.getByTestId('station-save-files')).toBeVisible({ timeout: 30_000 });
        await expect(async () => { if (!await made.count()) await page.getByRole('button', { name: 'Save as playlist' }).click({ timeout: 2_000 }); await expect(made).toBeVisible({ timeout: 2_000 }); }).toPass({ timeout: 20_000 });
        await made.click(); await expect(page.locator('.tracks .track').first()).toBeVisible({ timeout: 20_000 });
      } else if (what === 'liked') {
        // one song liked first, so there is something to save
        await page.goto('/artist/Hires%20Lab'); await page.getByRole('link', { name: /Lab Album/ }).first().click();
        await expect(page.locator('.tracks .track').first()).toBeVisible({ timeout: 20_000 });
        await page.waitForTimeout(800);
        const heart = page.locator('.tracks .track').first().getByRole('button', { name: 'Add to liked songs' });
        if (await heart.count()) { await heart.click(); await page.waitForTimeout(1500); }
        await page.goto('/favorites');
      } else await page.goto('/artist/Hires%20Lab');
      await page.waitForTimeout(800);
      await page.locator('.page-buttons').getByRole('button', { name: 'More' }).click();
      save = page.getByRole('menuitem', { name: /^Save (whole playlist|all their songs|liked songs)$/ });
      await expect(save).toBeVisible();
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60_000 }), save.click()]);
    expect(zipNames(fs.readFileSync((await dl.path())!)).filter((n) => n !== 'Not saved.txt').length).toBeGreaterThan(0);
  });
}
