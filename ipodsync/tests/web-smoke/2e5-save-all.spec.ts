import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';

// 2e5 (owner, 18 Dec: "push to web a "save this file" for palyists and radiso and alsumbs artist etc with save whole palylsit save alubm"): More on
// an album, playlist, artist or liked songs page saves every song's file to the computer as one zip, in the page's order. One song already has
// "Save the file" in its own menu.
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

test('Save files in the queue saves the song playing and everything up next, at 320 px too', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 320, height: 700 });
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
  // nothing cut off at 320 px: the button's words fit inside it
  expect(await btn.evaluate((b) => b.scrollWidth <= b.clientWidth + 1)).toBe(true);
  await page.screenshot({ path: 'test-results/2e5-queue-320.png' });
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60_000 }), btn.click()]);
  const names = zipNames(fs.readFileSync((await dl.path())!));
  expect(names).toHaveLength(8);
  expect(names[0]).toMatch(/^01 .*Lab 1/);
});
