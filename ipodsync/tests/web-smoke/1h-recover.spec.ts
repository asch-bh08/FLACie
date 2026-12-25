import { test, expect, type Page } from '@playwright/test';
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { Line, freePort, sl } from '../../tools/loadtest/radio-lab.mjs';

// The server restarts, or the line comes back: FLACie never starts playing by itself (4j6, 24 Dec). The page reloads (flacie.autoRecover) with the song where it
// was, paused, and one press on Play goes on from there. A short drop while music plays is not heard at all.
// It runs a FLACie of its own (it is killed here) behind a line of its own (it is cut here), on the lane's mock library.
const MOCK = `http://127.0.0.1:${process.env.MOCK_PORT || 8196}`, PUB = path.join(__dirname, '.pub-smoke');
let web: ChildProcess | null = null, webPort = 0, data = '', line: any;
async function startWeb() {
  web = spawn('dotnet', ['FLACie.Server.dll'], { cwd: PUB, windowsHide: true, stdio: 'ignore', env: { ...process.env, ASPNETCORE_URLS: `http://127.0.0.1:${webPort}`, ASPNETCORE_ENVIRONMENT: 'Production', FLACIE_JELLYFIN_URL: MOCK, FLACIE_JELLYFIN_INTERNAL_URL: MOCK,
    FLACIE_DATA: data, FLACIE_WEB_PLAYLISTS: 'off', FLACIE_DOWNLOADS: 'off', FLACIE_HUM_URL: 'off', FLACIE_RATE_SCALE: '50' } });
  for (let i = 0; i < 300; i++) { try { if ((await fetch(`http://127.0.0.1:${webPort}/healthz`)).ok) return; } catch { } await sl(200); }
  throw new Error('FLACie did not start');
}
const stopWeb = async () => { const w = web; web = null; if (!w || w.exitCode !== null) return; const gone = new Promise((r) => w.once('exit', r)); w.kill('SIGKILL'); await gone; };
test.beforeAll(async () => { test.setTimeout(120_000); data = fs.mkdtempSync(path.join(os.tmpdir(), 'flacie-recover-')); webPort = await freePort(); await startWeb(); line = new Line(); await line.open(() => webPort); });
// (the mock is shared with the specs after this one: left at 45 s, 3v2's album could not end in time; 25 Dec)
test.afterAll(async () => { await fetch(`${MOCK}/__tunes?on=0`); line?.close(); await stopWeb(); fs.rmSync(data, { recursive: true, force: true }); });

type Song = { at: number; paused: boolean; error: boolean };
/** The song's own element, wherever the page keeps it: the one that was told to play or to load a song. */
const song = (page: Page): Promise<Song | null> => page.evaluate(() => { const a = (window as any).__song as HTMLAudioElement | undefined; return a ? { at: a.currentTime, paused: a.paused, error: !!a.error } : null; }).catch(() => null);
const starts = (page: Page): Promise<number> => page.evaluate(() => (window as any).__starts ?? 0);
const button = (page: Page, name: 'Play' | 'Pause') => page.getByRole('button', { name, exact: true }).first();
async function playing(page: Page) {
  test.setTimeout(180_000);
  await fetch(`${MOCK}/__tunes?on=1`);   // songs of 45 s
  await page.addInitScript(() => {
    const w = window as any, mark = (el: HTMLMediaElement) => { if (String(el.src).includes('/stream?') && !String(el.src).includes('pre=1') && !w.__song) { w.__song = el; el.addEventListener('playing', () => { w.__starts = (w.__starts ?? 0) + 1; }); } };
    for (const f of ['play', 'pause'] as const) { const was = HTMLMediaElement.prototype[f]; (HTMLMediaElement.prototype as any)[f] = function (this: HTMLMediaElement) { mark(this); return was.call(this); }; }
  });
  const base = `http://127.0.0.1:${line.port}`;
  await page.goto(base + '/login'); await page.locator('#jf-form summary').click(); await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click(); await page.waitForURL((u) => !u.pathname.startsWith('/login')); await page.waitForLoadState('load'); await sl(1000);
  await page.goto(base + '/artist/Hires%20Lab'); await page.getByRole('link', { name: /Lab Album/ }).first().click();
  await expect(page.locator('.tracks .track')).toHaveCount(8, { timeout: 20_000 });
  await page.locator('.tracks .track-main').nth(1).click();
  await expect.poll(async () => (await song(page))?.at ?? 0, { timeout: 20_000 }).toBeGreaterThan(5);
}
/** FLACie is killed and started again; the page has come back by itself, with the song in the bar. */
async function restart(page: Page) {
  const back = page.waitForEvent('load', { timeout: 90_000 });
  await stopWeb(); await sl(3000); await startWeb(); await back;
  await expect(page.getByRole('button', { name: 'Open Now Playing' })).toBeVisible({ timeout: 40_000 });
}
async function quietThenPlay(page: Page, from: number) {
  await expect(button(page, 'Play')).toBeVisible({ timeout: 20_000 });
  await sl(5000);
  expect(await starts(page), 'nothing plays by itself').toBe(0);
  expect((await song(page))?.paused ?? true).toBe(true);
  await button(page, 'Play').click();
  await expect.poll(async () => (await song(page))?.at ?? 0, { timeout: 15_000 }).toBeGreaterThan(from);
  expect((await song(page))!.at, 'from the second it was at, not from somewhere else').toBeLessThan(from + 25);
  await expect(button(page, 'Pause')).toBeVisible();
}

test('the server restarts while a song plays: it is there again, paused, and Play goes on', async ({ page }) => {
  await playing(page); const at = (await song(page))!.at;
  await restart(page); await expect(page.getByText('FLACie was away for a moment. Press play to go on.').first()).toBeVisible({ timeout: 20_000 });   // why it is quiet
  await quietThenPlay(page, at - 1);
});
test('Now Playing opened after a restart says why it is quiet', async ({ page }) => {
  await playing(page); await restart(page);
  await expect(page.getByText('FLACie was away for a moment. Press play to go on.').first()).toBeAttached({ timeout: 20_000 });
  await page.getByRole('button', { name: 'Open Now Playing' }).click();
  // the page's own chip says it, where it can be seen (the bar, which said it first, is under the page now)
  await expect(page.locator('.np .says').filter({ hasText: 'FLACie was away for a moment' })).toBeInViewport({ timeout: 3000 });
  // and is gone once Play was pressed, not 8 s later (25 Dec, found by walking through it)
  await page.locator('.np').getByRole('button', { name: 'Play', exact: true }).first().click();
  await expect(page.getByText('FLACie was away for a moment')).toHaveCount(0, { timeout: 2500 });
});
test('the server restarts while a song is paused: it stays paused where it was', async ({ page }) => {
  await playing(page); await button(page, 'Pause').click(); await sl(700); const at = (await song(page))!.at;
  await restart(page); await expect(button(page, 'Play')).toBeVisible({ timeout: 20_000 }); await sl(1500);
  await expect(page.getByText('FLACie was away for a moment')).toHaveCount(0);   // it was paused by hand: nothing to explain
  await quietThenPlay(page, at - 1);
});
test('a short drop while a song plays is not heard', async ({ page }) => {
  await playing(page); const s0 = (await song(page))!.at, n = await starts(page), t0 = Date.now();
  await line.lose(3); await sl(4000);
  const s = (await song(page))!, went = (Date.now() - t0) / 1000;
  expect(s.paused).toBe(false); expect(await starts(page), 'it never stopped').toBe(n); expect(Math.abs(s.at - s0 - went)).toBeLessThan(1);
});
test('a paused song whose line breaks is not started by the tries to get it back', async ({ page }) => {
  await playing(page); await button(page, 'Pause').click(); await sl(700); const at = (await song(page))!.at, n = await starts(page);
  // the browser has the whole song in hand, so its element is told of the break itself
  await page.evaluate(() => { const a = (window as any).__song as HTMLAudioElement; Object.defineProperty(a, 'error', { configurable: true, get: () => ({ code: 2 }) }); a.dispatchEvent(new Event('error')); });
  await sl(4000);
  expect(await starts(page), 'nothing plays by itself').toBe(n); expect((await song(page))!.paused).toBe(true);
  await button(page, 'Play').click();
  await expect.poll(async () => (await song(page))!.at, { timeout: 15_000 }).toBeGreaterThan(at + 0.5);
  expect((await song(page))!.at).toBeLessThan(at + 12);
});
test('a page that broke while the server was there comes back with its music', async ({ page }) => {
  await playing(page);
  const back = page.waitForEvent('load', { timeout: 60_000 });
  await page.evaluate(() => { document.getElementById('blazor-error-ui')!.style.display = 'block'; }); await back;
  await expect(button(page, 'Pause')).toBeVisible({ timeout: 40_000 });
});
