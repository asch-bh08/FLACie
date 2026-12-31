import { test, expect, type APIRequestContext, type Page } from '@playwright/test';
import { setupDone } from './setup-done';
import fs from 'node:fs';
import path from 'node:path';

// Live radio over time: what happens in an ad break and after it, and songs known by their sound. Apart from 1z-radio.spec.ts so the two can run beside
// each other: these wait for a station's own minutes.
const MOCK = `http://127.0.0.1:${process.env.MOCK_PORT || 8196}`;
test.use({ locale: 'en-GB' });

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

/** Makes FLACie Web learn the library again from the tunes (anything learned from the plain mock sound goes), and waits until Lab 1 is in its index. It
 *  starts two minutes after the server does, then looks every five; asking for a song's shape, as every player does, starts it at once, so it does not
 *  matter how long the server has been up. Nothing may play meanwhile: it never reads files beside a song someone hears.
 *  Only a read by the learning itself counts, so the mock's list is emptied first: a spec that played Lab 1 with the tunes on (1z-song-start) was taken for it,
 *  nothing was learned again and no station was ever known by its sound (25 Dec, run 51733932409: ready after four looks instead of a minute). */
let learned = false;
async function learn(page: Page, request: APIRequestContext) {
  const dir = path.join(__dirname, '.pub-smoke', process.env.SMOKE_DATA || '.data-smoke', 'fingerprints'), index = path.join(dir, 'index3.fp');
  await request.get(`${MOCK}/__tunes?on=1${learned ? '' : '&forget=1'}`);
  const read = async () => (await (await request.get(`${MOCK}/__tunes?on=1`)).json()).read.includes('h1');
  let since = learned ? 1 : 0;   // (an earlier test of this file may have done it)
  if (!since) fs.rmSync(dir, { recursive: true, force: true });
  await expect.poll(async () => {
    await page.request.get('/api/wave?p=none&known=1');
    if (!since && await read()) since = Date.now();
    return since > 0 && fs.existsSync(index) && fs.statSync(index).mtimeMs > since;
  }, { timeout: 300_000, intervals: [2000] }).toBe(true);
  learned = true;
}

// an ad break (the station names no song for 20 s) is covered with one of the songs it played, from the library, the DJ saying so, and the station
// comes back after it (owner, 14 Dec: "…")
test('a radio ad break plays one of its songs from the library, then the station again', async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await page.goto('/radio');
  const live = page.getByRole('list', { name: 'DAB stations' });
  await expect(live).toBeVisible({ timeout: 20_000 });
  await live.getByRole('button', { name: 'Play Lab Ads UK' }).click();
  await expect(page.locator('.toast')).toContainText('Lab Ads UK is on an ad break', { timeout: 150_000 });
  // another of that artist's, never the very song the station has just played (owner, 17 Dec, 1x7: "…")
  const words = page.locator('.player .bar-text');
  // (the song's own line: the station stands beside it, in "Ad break", all the time)
  await expect(words.locator('b')).not.toHaveText('Lab Ads UK', { timeout: 15_000 });
  await expect.poll(() => page.evaluate(() => navigator.mediaSession.metadata?.artist)).toBe('Aurora Vale'); await expect(words.locator('b')).not.toHaveText('Velvet 1');
  await expect.poll(async () => (await page.request.get('/api/radio/frequent')).status()).toBe(200);
});

// the station is not come back to while its adverts are on, and then its next song is heard from its start (owner, 17 Dec, 1x7: "…")
test('after an ad break the next real song is heard from its start, and no adverts', async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await page.goto('/radio');
  const live = page.getByRole('list', { name: 'DAB stations' });
  await expect(live).toBeVisible({ timeout: 20_000 });
  await live.getByRole('button', { name: 'Play Lab Two Songs UK' }).click();
  await expect(page.locator('.toast')).toContainText('Lab Two Songs UK is on an ad break', { timeout: 60_000 });
  // every name the bar shows from here on (the test songs last 3 s, so several are needed: no two the same)
  // every screen says it is an ad break and which station (owner, 17 Dec, 1y0: "…")
  await expect(page.locator('.player .bar-text .ad-break')).toContainText('Ad break', { timeout: 15_000 });
  await page.locator('.player .bar-song').click();
  await expect(page.locator('.ls-chips .says.stays')).toContainText('Ad break'); await expect(page.locator('.ls-chips .says.stays')).toContainText('Lab Two Songs UK');
  await page.waitForTimeout(700); await page.screenshot({ path: 'test-results/shots/ad-break-PC.png' });
  await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(500); await page.screenshot({ path: 'test-results/shots/ad-break-390.png' });
  await page.setViewportSize({ width: 360, height: 780 }); await page.waitForTimeout(500); await page.screenshot({ path: 'test-results/shots/ad-break-360.png' });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole('button', { name: 'Close Now Playing' }).click();
  await page.evaluate(() => { const seen: string[] = (window as any).seen = []; setInterval(() => { const t = (document.querySelector('.player .bar-text') as HTMLElement)?.innerText.replace(/\s+/g, ' '); if (t && seen.at(-1) !== t) seen.push(t); }, 100); });
  await expect(page.locator('.player .bar-text')).toContainText(/Velvet 2.*Lab Two Songs UK/s, { timeout: 90_000 });
  const at = await page.evaluate(() => (document.querySelector('audio') as HTMLAudioElement | null)?.currentTime ?? -1);
  const seen: string[] = await page.evaluate(() => (window as any).seen); console.log(at, JSON.stringify(seen));
  const own = seen.filter((t) => t.includes(' Ad break')).map((t) => t.split(' Ad break')[0]).filter((t, i, l) => l[i - 1] !== t);
  expect(own.length).toBeGreaterThan(0); expect(new Set(own).size).toBe(own.length);
  expect(own.some((t) => /Velvet [129]\b/.test(t))).toBe(false);
  // back on the station once, at its song
  expect(seen.filter((t) => t.startsWith('Ad break'))).toEqual([]);
});

// tuning in during the adverts says "Ad break", in the bar and Now Playing, until the song is heard (owner, 16 Dec: "…")
test('tuning in during adverts says Ad break, then the song when it is heard', async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await page.goto('/radio');
  const live = page.getByRole('list', { name: 'DAB stations' });
  await expect(live).toBeVisible({ timeout: 20_000 });
  await live.getByRole('button', { name: 'Play Lab Break UK' }).click();
  await expect(page.locator('.player .bar-text .ad-break')).toContainText('Ad break', { timeout: 30_000 });
  await page.getByRole('button', { name: 'Open Now Playing' }).first().click();
  // and one of your own songs goes on over them, though nothing has been heard on the station yet (owner, 17 Dec, 1z7: "…")
  await expect(page.locator('.ls-chips .says.stays')).toContainText('Ad break', { timeout: 30_000 });
  await page.screenshot({ path: 'test-results/radio-ad-covered.png' });
  await expect(page.locator('.np-live-song')).toHaveText('Velvet 2', { timeout: 90_000 });
  await page.screenshot({ path: 'test-results/radio-after-break.png' });
  // opened again while the song is on, it is the song from the very first picture, not the station first (owner, 17 Dec, 1x5)
  await page.getByRole('button', { name: 'Close Now Playing' }).click(); await expect(page.locator('.np')).toHaveCount(0);
  await page.evaluate(() => { (window as any).names = []; new MutationObserver(() => { const t = document.querySelector('.np-live-song')?.textContent; if (t && (window as any).names.at(-1) !== t) (window as any).names.push(t); }).observe(document.body, { childList: true, subtree: true, characterData: true }); });
  await page.getByRole('button', { name: 'Open Now Playing' }).first().click();
  await expect(page.locator('.np-live-song')).toBeVisible(); await page.waitForTimeout(1500);
  expect(await page.evaluate(() => (window as any).names)).toEqual(['Velvet 2']);
  // Info: the song on air, then the station (owner, 16 Dec)
  await page.getByRole('tab', { name: /^Info/ }).first().click();
  await expect(page.locator('.kv-sec h4')).toHaveText(['Song on air', 'Station']);
  await expect(page.locator('.kv-sec').first()).toContainText('Velvet 2');
  await page.screenshot({ path: 'test-results/radio-info.png' });
  for (const [w, h] of [[390, 844], [320, 693]]) { await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(600); await page.screenshot({ path: `test-results/radio-info-${w}.png` }); }
});

// "I also cliekd back to radio on the ad break song and it took me back but i cant go back to that song ... theres no way of telling its on add break" (17 Dec, 2a3);
// and what is carried on with after a reload is the station, not the song over its adverts (2a8)
test('going back during the adverts says Ad break and gives the song back', async ({ page }) => {
  test.setTimeout(200_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  // (the stand-in's songs last three seconds: slowed right down, so the one over the adverts is still on to be gone back from)
  // (and a listener before this one may be a minute into the shared song: never past the end of its three seconds)
  await page.addInitScript(() => { const ct = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'currentTime')!; Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', { configurable: true, get: ct.get, set(v) { ct.set!.call(this, /radio\/live|^blob:/.test(this.currentSrc) ? v : Math.min(v, 0.5)); } }); });
  await page.addInitScript(() => { const play = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { const slow = () => { const live = /radio\/live|^blob:/.test(this.currentSrc); this.playbackRate = live ? 1 : 0.0625; }; this.addEventListener('timeupdate', slow); this.addEventListener('playing', slow); return play.call(this); }; });
  await signIn(page);
  await page.goto('/radio');
  const live = page.getByRole('list', { name: 'DAB stations' });
  await expect(live).toBeVisible({ timeout: 20_000 });
  await live.getByRole('button', { name: 'Play Lab Break UK' }).click();
  const badge = page.locator('.player .bar-text .ad-break');
  await expect(badge).toContainText('Ad break', { timeout: 60_000 });
  const saved = await page.evaluate(() => Object.keys(localStorage).map(k => localStorage.getItem(k)!).find(v => v.startsWith('{"q"'))!);
  const q = JSON.parse(saved); expect(q.q[q.i]).toContain('/api/radio/live/');
  await page.locator('.player .bar-song').click();
  const notice = page.locator('.ls-chips .says.stays');
  await expect(notice).toContainText('Back'); await notice.click();
  await expect(notice).toContainText('Play a song', { timeout: 15_000 }); await expect(notice).toContainText('Ad break');
  await page.waitForTimeout(600); await page.screenshot({ path: 'test-results/shots/ad-break-back-PC.png' });
  await notice.click();
  await expect(notice).toContainText('Back', { timeout: 20_000 });
});

// the bar on Home shows the station's own logo, and the song on air with its cover, never a blank note (17 Dec, 2a2)
test('on Home the bar shows the station playing with its logo', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await page.goto('/radio');
  await page.getByRole('list', { name: 'DAB stations' }).getByRole('button', { name: /^Play Lab FM/ }).first().click();
  await expect(page.locator('section.player')).toBeVisible({ timeout: 20_000 });
  await page.locator('a[href="/"]').first().click();
  await setupDone(page);   // Home's top waits for the setup guide's Done
  // (Home itself shows what is picked, not what plays, 4y8: the bar carries the station)
  await expect(page.locator('section.player .cover-station').first()).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('section.player .cover-ph')).toHaveCount(0);
  await page.waitForTimeout(800); await page.screenshot({ path: 'test-results/shots/home-station.png' });
});

// "…" (17 Dec, 2b0): a page whose connection an error ended comes back by itself
test('a page an error has ended puts itself back', async ({ page }) => {
  await signIn(page);
  await page.evaluate(() => { (window as any).old = 1; document.getElementById('blazor-error-ui')!.style.display = 'block'; });
  await expect.poll(() => page.evaluate(() => (window as any).old ?? 0).catch(() => 1), { timeout: 15_000 }).toBe(0);
  await expect(page.locator('#blazor-error-ui')).toBeHidden();
});

// owner, 16 Dec (1s7): "…". Joining a station mid-song, FLACie Web
// hears where the song is by its sound and the lyrics open there. The station plays Lab 1 from 10 s in; its lyrics have a line every 3 s.
test('joining a station mid-song, its lyrics open where the song is, found by its sound', async ({ page, request }) => {
  test.setTimeout(420_000);
  // a station's song gets its words by name (LRCLIB), which the tests never reach: Lab 1's are put where FLACie Web keeps the words it found
  // (the file is named from "Hires Lab" + "Lab 1"), a line every 3 s, the same words the mock's Jellyfin has for it: another test may have asked first
  const kept = path.join(__dirname, '.pub-smoke', process.env.SMOKE_DATA || '.data-smoke', 'lyrics'); fs.mkdirSync(kept, { recursive: true });
  const stamp = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}.00`;
  fs.writeFileSync(path.join(kept, '7F35C88038B3632FAB813BAFFFDEB4FF.lrc'), 'Jellyfin\t3\t\n' + Array.from({ length: 50 }, (_, i) => `[${stamp(i * 3)}]mock lyric ${i + 1} for h1`).join('\n'));
  try {
    // the player's own sound element (it is not in the page): the one that plays a station
    await page.addInitScript(() => { const play = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { if (this.src.includes('/api/radio/live/')) (window as any).__live = this; return play.call(this); }; });
    await page.setViewportSize({ width: 1440, height: 900 });
    await signIn(page);
    await learn(page, request);
    await page.goto('/radio');
    const live = page.getByRole('list', { name: 'DAB stations' });
    await expect(live).toBeVisible({ timeout: 20_000 });
    // every line opened to the station, by the player or by a silent copy the page's glows would read: a second one takes the server's ear off the first (25 Dec)
    const lines: string[] = []; page.on('request', (q) => { if (q.url().includes('/api/radio/live/lab-gb-sync')) lines.push(`${((Date.now() - t0) / 1000).toFixed(1)} s ${q.resourceType()} ${new URL(q.url()).search}`); });
    let t0 = Date.now(); await live.getByRole('button', { name: 'Play Lab Sync UK' }).click();
    t0 = Date.now();
    await page.getByRole('button', { name: 'Open Now Playing' }).first().click();
    await page.locator('button[aria-label="Lyrics"]:visible').first().click({ timeout: 15_000 });
    await expect(page.locator('#lyrics li').first()).toContainText('mock lyric 1 for h1', { timeout: 45_000 }).catch(async (e) => {
      console.log('1s7 web panel: ' + (await page.locator('.ls-panel').first().innerText().catch(() => '?')).slice(0, 300)); throw e; });
    // the words follow the song once the station's sound has been placed in it (a few seconds of sound are needed first)
    await expect.poll(async () => page.locator('#lyrics li.cur').count(), { timeout: 60_000 }).toBeGreaterThan(0).catch(async (e) => {
      console.log('1s7 web panel: ' + (await page.locator('.ls-panel').first().innerText().catch(() => '?')).slice(0, 200)); throw e; });
    await page.waitForTimeout(2000);
    // the line lit and the second the sound has reached, read in one go. Counted from the sound, not from the click: a slow PC began to play 20 s after it, and the
    // right line was called wrong (25 Dec). The station plays the song from its 10th second, a line every 3 s
    const { cur, at } = await page.evaluate(() => ({ cur: [...document.querySelectorAll('#lyrics li')].findIndex((l) => l.classList.contains('cur')) + 1, at: ((window as any).__live as HTMLAudioElement | undefined)?.currentTime ?? -1 }));
    const byEar = Math.floor((at + 10) / 3) + 1, tunedIn = Math.floor(at / 3) + 1, said = `line ${cur} lit with the sound at ${at.toFixed(1)} s (by ear ${byEar}, from tuning in ${tunedIn}), ${((Date.now() - t0) / 1000).toFixed(1)} s after the press; lines to the station: ${lines.join(' | ')}`;
    console.log(`1s7 web: ${said}`);
    expect(at, said).toBeGreaterThan(0);
    expect(Math.abs(cur - byEar), said).toBeLessThanOrEqual(1);
  } finally { await request.get(`${MOCK}/__tunes?on=0`); }
});

// owner, 17 Dec (2a9): "…": the station names nothing while a song plays. FLACie Web knows it by its sound and shows it.
test('a song the station does not name is known by its sound and shown', async ({ page, request }) => {
  test.setTimeout(420_000);
  try {
    await page.setViewportSize({ width: 1440, height: 900 });
    await signIn(page);
    await learn(page, request);
    await page.goto('/radio');
    const live = page.getByRole('list', { name: 'DAB stations' });
    await expect(live).toBeVisible({ timeout: 20_000 });
    await live.getByRole('button', { name: 'Play Lab Quiet UK' }).click();
    const t0 = Date.now();
    await expect(page.locator('.player')).toContainText('Lab 1', { timeout: 60_000 });
    console.log(`2a9 web: named by its sound ${((Date.now() - t0) / 1000).toFixed(1)} s after tuning in`);
    await page.getByRole('button', { name: 'Open Now Playing' }).first().click();
    await expect(page.locator('body')).toContainText('Hires Lab', { timeout: 10_000 });
  } finally { await request.get(`${MOCK}/__tunes?on=0`); }
});
