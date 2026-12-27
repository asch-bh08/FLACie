import { test, expect } from '@playwright/test';
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { Station, freePort, sl } from '../../tools/loadtest/radio-lab.mjs';

// 4m0 (26 Dec): a station's recording was begun anew while the page still counted in the one before. Its place, second 40, lay past the end of the new recording, so
// each try was given the last 0.4 s and nothing in hand, ran dry and asked again, about every ten seconds until the new recording had grown past that second.
// The sound, the song's cover and its lyrics have to be there again at once.
const MOCK = `http://127.0.0.1:${process.env.MOCK_PORT || 8196}`, PUB = path.join(__dirname, '.pub-smoke');
let station: any, web: ChildProcess, base = '', data = '';
const quit = () => new Promise<void>((r) => { if (!web || web.exitCode !== null) return r(); web.once('exit', () => r()); web.kill('SIGKILL'); });

test.beforeAll(async () => {
  test.setTimeout(120_000);
  data = fs.mkdtempSync(path.join(os.tmpdir(), 'flacie-place-')); station = new Station(); await station.open(); station.show = () => 'Aurora Vale - Velvet 1';
  const port = await freePort(); base = `http://127.0.0.1:${port}`;
  web = spawn('dotnet', ['FLACie.Server.dll'], { cwd: PUB, windowsHide: true, stdio: 'ignore', env: { ...process.env, ASPNETCORE_URLS: base, ASPNETCORE_ENVIRONMENT: 'Production', FLACIE_JELLYFIN_URL: MOCK, FLACIE_JELLYFIN_INTERNAL_URL: MOCK,
    FLACIE_DATA: data, FLACIE_WEB_PLAYLISTS: 'off', FLACIE_DOWNLOADS: 'off', FLACIE_HUM_URL: 'off', FLACIE_RATE_SCALE: '50', FLACIE_RADIO_DIRECTORY: `http://127.0.0.1:${station.port}` } });
  await expect.poll(async () => { try { return (await fetch(base + '/healthz')).ok; } catch { return false; } }, { timeout: 60_000 }).toBe(true);
});
test.afterAll(async () => { station?.close(); await quit(); fs.rmSync(data, { recursive: true, force: true }); });

test('the station is recorded anew while it plays: the sound goes on, with the cover and the lyrics', async ({ browser }) => {
  test.setTimeout(150_000);
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-GB', baseURL: base })).newPage();
  await page.addInitScript(() => { const play = HTMLMediaElement.prototype.play; (window as any).__played = new Set(); HTMLMediaElement.prototype.play = function () { (window as any).__played.add(this); return play.call(this); }; });
  await page.goto('/login'); await page.locator('#jf-form summary').click(); await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click(); await page.waitForURL((u) => !u.pathname.startsWith('/login')); await page.waitForLoadState('load'); await sl(1500);
  await page.goto('/radio'); await page.getByRole('button', { name: 'Play Lab Drops FM' }).first().click({ timeout: 20_000 });
  const look = () => page.evaluate(() => { const a = [...(window as any).__played].filter((x: HTMLAudioElement) => /\/api\/radio\/live\//.test(x.currentSrc)).pop() as HTMLAudioElement | undefined; return { at: a?.currentTime ?? -1, src: a?.currentSrc ?? '', heard: !!a && !a.paused && !a.muted && a.playbackRate >= 0.5 }; });
  await expect.poll(async () => { const s = await look(); return s.heard && s.at > 35; }, { timeout: 80_000, intervals: [500] }).toBe(true);
  // the same player asks for the station from its start: the recording it was hearing ends, a new one begins
  await page.evaluate(async (src) => { const u = new URL(src); for (const k of ['r', 'at', 'of']) u.searchParams.delete(k); const stop = new AbortController(); await fetch(u, { signal: stop.signal }); setTimeout(() => stop.abort(), 6000); }, (await look()).src);
  const gaps: number[] = []; let last = (await look()).at, since = 0; const t0 = Date.now();
  while (Date.now() - t0 < 35_000) { await sl(100); const s = await look(), now = Date.now(); if (!s.heard || s.at === last) since ||= now; else if (since) { if (now - since > 500) gaps.push(now - since); since = 0; } last = s.at; }
  if (since) gaps.push(Date.now() - since);
  const log = fs.readFileSync(path.join(data, 'radio-log.txt'), 'utf8');
  expect(gaps.filter((g) => g > 1500), `silences (ms): ${gaps.join(', ')}\n${log}`).toEqual([]);
  await page.getByRole('button', { name: 'Open Now Playing' }).first().click();
  await expect(page.locator('.np-live-song')).toHaveText(/Velvet 1/, { timeout: 15_000 });
  await expect(page.locator('.np-onair img').first()).toBeVisible();
  await page.locator('button[aria-label="Lyrics"]:visible').first().click();
  await expect(page.locator('#lyrics li').first()).toBeVisible({ timeout: 15_000 });
});
