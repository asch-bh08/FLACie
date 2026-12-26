import { test, expect, type Page } from '@playwright/test';
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { freePort, sl } from '../../tools/loadtest/radio-lab.mjs';

// 4n1: "Go to artist" on a song of a collection went to "Various Artists", which is nobody's page, while its row names who sings it.
// On a mock library and a FLACie of its own, so no other test's numbers change.
const PUB = path.join(__dirname, '.pub-smoke'); let on: ChildProcess[] = [], base = '', data = '';
async function up(url: string) { for (let i = 0; i < 300; i++) { try { if ((await fetch(url)).ok) return; } catch { } await sl(200); } throw new Error('did not start: ' + url); }
test.beforeAll(async () => {
  test.setTimeout(120_000); data = fs.mkdtempSync(path.join(os.tmpdir(), 'flacie-various-'));
  const mock = await freePort(), web = await freePort(), JF = `http://127.0.0.1:${mock}`; base = `http://127.0.0.1:${web}`;
  on.push(spawn(process.execPath, ['mock-jellyfin.mjs'], { cwd: __dirname, windowsHide: true, stdio: 'ignore', env: { ...process.env, PORT: String(mock), VARIOUS: '1' } }));
  await up(JF + '/__mock');
  on.push(spawn('dotnet', ['FLACie.Server.dll'], { cwd: PUB, windowsHide: true, stdio: 'ignore', env: { ...process.env, ASPNETCORE_URLS: base, ASPNETCORE_ENVIRONMENT: 'Production', FLACIE_JELLYFIN_URL: JF, FLACIE_JELLYFIN_INTERNAL_URL: JF,
    FLACIE_CATALOG_REDIRECT: JF, FLACIE_DATA: data, FLACIE_WEB_PLAYLISTS: 'off', FLACIE_DOWNLOADS: 'off', FLACIE_HUM_URL: 'off', FLACIE_RATE_SCALE: '50' } }));
  await up(base + '/healthz'); await fetch(JF + '/__tunes?on=1');   // songs of 45 s
});
test.afterAll(async () => { for (const p of on) { const gone = new Promise((r) => p.once('exit', r)); p.kill('SIGKILL'); await gone; } fs.rmSync(data, { recursive: true, force: true }); });

async function party(page: Page) {
  test.setTimeout(120_000); await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => localStorage.setItem('flacie.playerTips', '3'));
  await page.goto(base + '/login'); await page.locator('#jf-form summary').click(); await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click(); await page.waitForURL((u) => !u.pathname.startsWith('/login')); await page.waitForLoadState('load'); await sl(1000);
  await page.goto(`${base}/artist/Loveland`); await page.locator('main a[href^="/album/"]', { hasText: 'Lab Party' }).first().click(); await page.waitForURL(/\/album\//);
  await expect(page.locator('.tracks .track')).toHaveCount(2, { timeout: 20_000 });
}
const onPage = async (page: Page, name: string) => { await page.waitForURL((u) => decodeURIComponent(u.pathname) === `/artist/${name}`, { timeout: 15_000 }); await expect(page.locator('.page-artist h1')).toContainText(name); };

test('a song of a collection goes to who sings it, from its row', async ({ page }) => {
  await party(page);
  await page.locator('.tracks .track', { hasText: 'Stone Steps' }).locator('button[aria-label^="More"]').click();
  const go = page.getByRole('menuitem', { name: /^Go to artist/ }); await expect(go).toContainText('Nova Lane'); await go.click();
  await onPage(page, 'Nova Lane');
});

test('and from Now Playing: its name there, and its menu', async ({ page }) => {
  await party(page);
  await page.locator('.tracks .track-main').first().click(); await page.getByRole('button', { name: 'Open Now Playing' }).click();
  await expect(page.locator('.ls-artist a').first()).toHaveAttribute('href', '/artist/Loveland');
  await page.locator('.ls-artist a').first().click(); await onPage(page, 'Loveland');
});
