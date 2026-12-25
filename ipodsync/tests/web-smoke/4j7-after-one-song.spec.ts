import { test, expect, type Page } from '@playwright/test';
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { freePort, sl } from '../../tools/loadtest/radio-lab.mjs';

// What plays after one song (4j7, 24 Dec): never another version of it, also when it comes from a single that holds only its remixes; that single started
// with its own Play button still plays in full. A library and a FLACie of its own, so no other spec sees the single.
const PUB = path.join(__dirname, '.pub-smoke'), kids: ChildProcess[] = [];
let base = '', data = '';
async function start(cmd: string, args: string[], cwd: string, env: Record<string, string>, url: string) {
  kids.push(spawn(cmd, args, { cwd, windowsHide: true, stdio: 'ignore', env: { ...process.env, ...env } }));
  for (let i = 0; i < 300; i++) { try { if ((await fetch(url)).ok) return; } catch { } await sl(200); }
  throw new Error(`${args[0]} did not start`);
}
test.beforeAll(async () => {
  test.setTimeout(120_000); data = fs.mkdtempSync(path.join(os.tmpdir(), 'flacie-single-'));
  const m = await freePort(), w = await freePort(), mock = `http://127.0.0.1:${m}`; base = `http://127.0.0.1:${w}`;
  await start('node', ['mock-jellyfin.mjs'], __dirname, { PORT: String(m), REMIX_SINGLE: '1' }, `${mock}/System/Info/Public`);
  await start('dotnet', ['FLACie.Server.dll'], PUB, { ASPNETCORE_URLS: base, ASPNETCORE_ENVIRONMENT: 'Production', FLACIE_JELLYFIN_URL: mock, FLACIE_JELLYFIN_INTERNAL_URL: mock, FLACIE_DATA: data,
    FLACIE_WEB_PLAYLISTS: 'off', FLACIE_DOWNLOADS: 'off', FLACIE_HUM_URL: 'off', FLACIE_RATE_SCALE: '50' }, `${base}/healthz`);
});
test.afterAll(async () => {
  for (const k of kids) if (k.exitCode === null) { const gone = new Promise((r) => k.once('exit', r)); k.kill('SIGKILL'); await gone; }
  fs.rmSync(data, { recursive: true, force: true });
});

async function openSingle(page: Page) {
  test.setTimeout(120_000);
  await page.goto(base + '/login'); await page.locator('#jf-form summary').click(); await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click(); await page.waitForURL((u) => !u.pathname.startsWith('/login')); await page.waitForLoadState('load'); await sl(1000);
  await page.goto(base + '/artist/Nadia%20Volt'); await page.getByRole('link', { name: /Paper Moon/ }).first().click();
  await expect(page.locator('.tracks .track')).toHaveCount(4, { timeout: 20_000 });
}
/** The songs still to come, as Up next shows them. */
async function upNext(page: Page) {
  if (!await page.locator('.np').isVisible()) await page.getByRole('button', { name: 'Open Now Playing' }).click();
  await page.locator('.np').getByRole('button', { name: /^Up next/ }).first().click();
  const titles = page.locator('.np .upnext li:not(.now) .q-row b, .np .upnext li:not(.now) button b');
  await expect.poll(() => titles.count(), { timeout: 20_000 }).toBeGreaterThan(2);
  return titles.allTextContents();
}
const versions = (titles: string[]) => titles.filter((t) => /Paper Moon/i.test(t));

for (const [n, what] of [[0, 'the song itself'], [1, 'a mix named without brackets'], [2, 'a remix filed under its remixer']] as const)
  test(`one song pressed in a single of its remixes: other songs come after it (${what})`, async ({ page }) => {
    await openSingle(page); await page.locator('.tracks .track-main').nth(n).click();
    await expect(page.getByRole('button', { name: 'Open Now Playing' })).toBeVisible({ timeout: 20_000 });
    const next = await upNext(page);
    expect(versions(next), `after it: ${next.join(', ')}`).toEqual([]);
  });

test('the single started with its own Play plays in full, and then other songs come', async ({ page }) => {
  await openSingle(page); await page.getByRole('button', { name: /^Play( album| Paper Moon)?$/ }).first().click();
  await expect(page.getByRole('button', { name: 'Open Now Playing' })).toBeVisible({ timeout: 20_000 });
  const next = await upNext(page);
  expect(next.slice(0, 3)).toEqual(['Paper Moon Extended Mix', 'Paper Moon (Kilo Remix)', 'Paper Moon (Live)']);
  expect(versions(next.slice(3)), `after the single: ${next.slice(3).join(', ')}`).toEqual([]);
});
