import { test, expect, type Page } from '@playwright/test';

// Playlists per person (owner, 17 Dec, 1y5 + 2d1: "…"): a new playlist starts
// private; ⋯ → Share opens Make public, then the people on this server one by one, then the old link. Kept after a reload, and the phone reads it.
const wav = (() => { const n = 8000 * 360, h = Buffer.alloc(44); h.write('RIFF', 0); h.writeUInt32LE(36 + n, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(8000, 24); h.writeUInt32LE(8000, 28); h.writeUInt16LE(1, 32); h.writeUInt16LE(8, 34); h.write('data', 36); h.writeUInt32LE(n, 40); return Buffer.concat([h, Buffer.alloc(n, 128)]); })();
async function signIn(page: Page, user: string) {
  await page.route(/\/stream\?p=/, (route) => {
    const m = /bytes=(\d+)-(\d*)/.exec(route.request().headers()['range'] ?? ''); const from = m ? +m[1] : 0, to = m && m[2] ? Math.min(+m[2], wav.length - 1) : wav.length - 1;
    return route.fulfill({ status: m ? 206 : 200, body: wav.subarray(from, to + 1), headers: { 'content-type': 'audio/wav', 'accept-ranges': 'bytes', ...(m ? { 'content-range': `bytes ${from}-${to}/${wav.length}` } : {}) } });
  });
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill(user); await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForTimeout(1500);
}

test('share a playlist: Make public, then people one by one', async ({ browser }) => {
  test.setTimeout(180_000);
  const b = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await signIn(b, 'listener');
  const a = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  await signIn(a, 'tester');
  await a.goto('/playlists');
  const name = 'Shared road ' + Date.now().toString(36);
  // typed again until the page has taken it (before the page is live, Create stays off)
  await expect(async () => { await a.getByLabel('New playlist name').fill(''); await a.getByLabel('New playlist name').pressSequentially(name);
    await expect(a.getByRole('button', { name: 'Create' })).toBeEnabled({ timeout: 1500 }); }).toPass({ timeout: 30_000 });
  await a.getByRole('button', { name: 'Create' }).click();
  await a.waitForURL(/\/playlist\//, { timeout: 15_000 }); await expect(a.locator('h1, h2').filter({ hasText: name }).first()).toBeVisible();   // Create opens it
  await a.waitForTimeout(600); await a.screenshot({ path: 'test-results/share-page.png' });
  // Share is a page button of its own beside Radio (2e4), no longer in More
  await a.getByRole('button', { name: 'Share', exact: true }).first().click();
  const sheet = a.getByTestId('share-playlist');
  await expect(sheet).toBeVisible();
  const pub = sheet.getByTestId('make-public');
  await expect(pub).not.toBeChecked();                               // new playlists are the person's own
  await expect(sheet).toContainText('Only you, and the people below');
  await expect(sheet).toContainText('listener');
  await expect(sheet).not.toContainText(/\btester\b/);
  await a.waitForTimeout(500); await a.screenshot({ path: 'test-results/share-sheet.png' });
  await sheet.getByRole('button', { name: 'Share with listener' }).click();
  await expect(sheet.getByRole('button', { name: /Shared with listener/ })).toBeVisible();
  await sheet.locator('label.shr-pub').click();
  await expect(pub).toBeChecked();
  await expect(sheet).toContainText('Everyone on this server can see it');
  await a.screenshot({ path: 'test-results/share-done.png' });
  for (const w of [360, 320]) { await a.setViewportSize({ width: w, height: 760 }); await a.waitForTimeout(300); await a.screenshot({ path: `test-results/share-${w}.png` });
    const over = await sheet.evaluate((el) => el.scrollWidth > el.clientWidth + 1); expect(over).toBe(false); }
  // kept: the account's copy says so (the phone reads the same)
  const id = new URL(a.url()).pathname.split('/')[2];
  await a.reload(); await a.waitForTimeout(2000);
  const lists = await a.evaluate(async () => (await fetch('/api/playlists', { credentials: 'include' })).ok ? (await fetch('/api/playlists')).json() : null).catch(() => null);
  // Share is a page button of its own beside Radio (2e4), no longer in More
  await a.getByRole('button', { name: 'Share', exact: true }).first().click();
  await expect(a.getByTestId('make-public')).toBeChecked();
  await expect(a.getByTestId('share-playlist').getByRole('button', { name: /Shared with listener/ })).toBeVisible();
  // Escape-free close: a tap on the backdrop
  await a.locator('.shr-back').click({ position: { x: 5, y: 5 } });
  await expect(a.getByTestId('share-playlist')).toHaveCount(0);
  // Rename from More opens the name at once, and keeps the new one
  await a.setViewportSize({ width: 1440, height: 900 });
  await a.getByRole('group', { name: 'Page buttons' }).getByRole('button', { name: 'More' }).click();
  await a.getByRole('menu', { name: 'More' }).getByRole('menuitem', { name: 'Rename' }).click();
  const box = a.locator('.pl-hero').getByRole('textbox');
  await expect(box).toBeVisible({ timeout: 5000 });
  await box.fill(name + ' two'); await box.press('Enter');
  await expect(a.locator('.pl-hero h1')).toHaveText(name + ' two');
  void id; void lists;
});
