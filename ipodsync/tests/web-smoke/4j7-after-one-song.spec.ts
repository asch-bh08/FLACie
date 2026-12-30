import { test, expect, type Page } from '@playwright/test';
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { freePort, sl } from '../../tools/loadtest/radio-lab.mjs';

// One song pressed is never followed by its own other versions (4j7, 24 Dec): not by the rest of a single that holds only its remixes, not by Autoplay.
// Play on the page itself still plays the whole single. On a mock library and a FLACie of its own, so no other test's numbers change.
const PUB = path.join(__dirname, '.pub-smoke'); let on: ChildProcess[] = [], base = '', data = '';
async function up(url: string) { for (let i = 0; i < 300; i++) { try { if ((await fetch(url)).ok) return; } catch { } await sl(200); } throw new Error('did not start: ' + url); }
test.beforeAll(async () => {
  test.setTimeout(120_000); data = fs.mkdtempSync(path.join(os.tmpdir(), 'flacie-versions-'));
  const mock = await freePort(), web = await freePort(), JF = `http://127.0.0.1:${mock}`; base = `http://127.0.0.1:${web}`;
  on.push(spawn(process.execPath, ['mock-jellyfin.mjs'], { cwd: __dirname, windowsHide: true, stdio: 'ignore', env: { ...process.env, PORT: String(mock), VERSIONS: '1' } }));
  await up(JF + '/__mock');
  on.push(spawn('dotnet', ['FLACie.Server.dll'], { cwd: PUB, windowsHide: true, stdio: 'ignore', env: { ...process.env, ASPNETCORE_URLS: base, ASPNETCORE_ENVIRONMENT: 'Production', FLACIE_JELLYFIN_URL: JF, FLACIE_JELLYFIN_INTERNAL_URL: JF,
    FLACIE_CATALOG_REDIRECT: JF, FLACIE_DATA: data, FLACIE_WEB_PLAYLISTS: 'off', FLACIE_DOWNLOADS: 'off', FLACIE_HUM_URL: 'off', FLACIE_RATE_SCALE: '50' } }));
  await up(base + '/healthz'); await fetch(JF + '/__tunes?on=1');   // songs of 45 s
});
test.afterAll(async () => { for (const p of on) { const gone = new Promise((r) => p.once('exit', r)); p.kill('SIGKILL'); await gone; } fs.rmSync(data, { recursive: true, force: true }); });

async function album(page: Page, artist: string, name: string) {
  test.setTimeout(120_000);
  // (Now Playing's tip stands where the Up next line does the first three times, and came just as that was pressed, 25 Dec)
  await page.addInitScript(() => localStorage.setItem('flacie.playerTips', '3'));
  await page.goto(base + '/login'); await page.locator('#jf-form summary').click(); await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click(); await page.waitForURL((u) => !u.pathname.startsWith('/login')); await page.waitForLoadState('load'); await sl(1000);
  await page.goto(`${base}/artist/${encodeURIComponent(artist)}`); await page.locator(`main a[href^="/album/"]`, { hasText: name }).first().click(); await page.waitForURL(/\/album\//);
  await expect(page.locator('.tracks .track:has(.track-main:is(button))')).toHaveCount(4, { timeout: 20_000 });
}
/** Everything that comes after the song now playing, as Up next shows it. */
async function upNext(page: Page) {
  await page.getByRole('button', { name: 'Open Now Playing' }).click(); await expect(page.locator('.ls-names h2')).toBeVisible();
  // a PC has it open beside the cover; on a phone the line at the foot opens it
  const peek = page.locator('.ls-peek.ls-phone'), tab = page.getByRole('tab', { name: 'Up next' });
  if (await tab.isVisible()) await tab.click(); else await peek.click({ timeout: 20_000 });
  await expect(page.locator('.upnext li.q-item:not(.q-played)').first()).toBeVisible({ timeout: 20_000 });
  return (await page.locator('.upnext li.q-item:not(.q-played) .q-row b').allTextContents()).map((s) => s.trim());
}

for (const [w, h] of [[1440, 900], [390, 844]] as const) test.describe(`${w}x${h}`, () => {
  test.use({ viewport: { width: w, height: h } });
  test('one song of a single with only its remixes: other songs come after it', async ({ page }) => {
    await album(page, 'Lab Joy', 'Dreamer'); await page.locator('.tracks .track-main').nth(1).click();
    const next = await upNext(page);
    await expect(page.locator('.ls-names h2')).toContainText('Dreamer');
    expect(next.length, 'something comes after it').toBeGreaterThan(0);
    expect(next.filter((t) => /dreamer/i.test(t))).toEqual([]);
    expect(next.filter((t) => /\(live\)/i.test(t)), 'nor a live take of another song after a club mix').toEqual([]);
  });
  test('Play on that single plays all of it', async ({ page }) => {
    await album(page, 'Lab Joy', 'Dreamer'); await page.locator('.detail-head').getByRole('button', { name: /^Play/ }).first().click();
    expect((await upNext(page)).slice(0, 3).filter((t) => /dreamer/i.test(t))).toHaveLength(3);
  });
  test('one song of an album: the album goes on, without that song live', async ({ page }) => {
    await album(page, 'Nova Lane', 'Night Roads'); await page.locator('.tracks .track-main').nth(1).click();
    const next = await upNext(page);
    // (the song before the pressed one stays in Up next and comes first, 4z9; then the album goes on)
    expect(next.slice(0, 2)).toEqual(['Signals', 'Paper Moon']); expect(next.filter((t) => /long way down/i.test(t))).toEqual([]);
  });
});

test('with Autoplay off nothing comes after it and that is said; on again, other songs do', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await album(page, 'Lab Joy', 'Dreamer'); await page.locator('.tracks .track-main').nth(1).click(); await upNext(page);
  const on = page.getByRole('switch', { name: /Autoplay/ }).first(), rows = page.locator('.upnext li.q-item:not(.q-played)');
  if (!await on.isVisible()) await page.locator('.upnext, .ls-queue').getByRole('button', { name: /more|options/i }).first().click();
  await on.uncheck(); await expect(rows).toHaveCount(0); await expect(page.getByText('Nothing after this song')).toBeVisible();
  await on.check(); await expect(rows.first()).toBeVisible({ timeout: 20_000 });
  expect((await rows.locator('b').allTextContents()).filter((t) => /dreamer/i.test(t))).toEqual([]);
});

test('one song of all songs A to Z: the versions beside it do not follow it', async ({ page }) => {
  await album(page, 'Lab Joy', 'Dreamer'); await page.goto(base + '/songs');
  const row = page.getByRole('button', { name: /^Play Dreamer \(Club Mix\)/ }).first(); await expect(row).toBeVisible({ timeout: 20_000 }); await sl(1000); await row.click();
  const next = await upNext(page); await expect(page.locator('.ls-names h2')).toContainText('Dreamer');
  expect(next.length).toBeGreaterThan(0); expect(next.filter((t) => /dreamer/i.test(t))).toEqual([]);
});
