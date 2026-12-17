import { test, expect, type Page } from '@playwright/test';

// FLACie's own live stations (owner, 16 Dec, queue 1v1 and 1w2): two people on one station hear the same second, a skip is asked for and voted on,
// whoever joins after a skip hears what the others hear, and a private copy goes its own way.
// the test songs are three seconds long: here every song is 6 minutes of quiet, which can be moved along like a real file
const wav = (() => { const n = 8000 * 360, h = Buffer.alloc(44); h.write('RIFF', 0); h.writeUInt32LE(36 + n, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(8000, 24); h.writeUInt32LE(8000, 28); h.writeUInt16LE(1, 32); h.writeUInt16LE(8, 34); h.write('data', 36); h.writeUInt32LE(n, 40); return Buffer.concat([h, Buffer.alloc(n, 128)]); })();
async function signIn(page: Page) {
  await page.addInitScript(() => { const A = window.Audio; (window as any).heard = []; (window as any).Audio = function (...a: any[]) { const e = new (A as any)(...a); (window as any).heard.push(e); return e; }; });
  await page.route(/\/stream\?p=/, (route) => {
    const m = /bytes=(\d+)-(\d*)/.exec(route.request().headers()['range'] ?? ''); const from = m ? +m[1] : 0, to = m && m[2] ? Math.min(+m[2], wav.length - 1) : wav.length - 1;
    return route.fulfill({ status: m ? 206 : 200, body: wav.subarray(from, to + 1), headers: { 'content-type': 'audio/wav', 'accept-ranges': 'bytes', ...(m ? { 'content-range': `bytes ${from}-${to}/${wav.length}` } : {}) } });
  });
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForTimeout(1500);
}
const song = (p: Page) => p.locator('.np .ls-title h2').innerText();
const second = (p: Page) => p.evaluate(() => ((window as any).heard as HTMLAudioElement[]).find((a) => !a.paused && a.src.includes('stream'))?.currentTime ?? -1);
async function join(p: Page) {
  await p.goto('/stations');
  await p.locator('.st-tile').first().click({ timeout: 30_000 });
  await expect(p.locator('.np.ls')).toBeVisible();
  await expect(p.getByTestId('station-strip')).toBeVisible({ timeout: 15_000 });
}

test('two listeners: the same second, a vote to skip, then a private copy', async ({ browser }) => {
  test.setTimeout(180_000);
  const a = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage(), b = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await signIn(a); await signIn(b);
  await a.goto('/radio'); await expect(a.locator('.st-row .st-tile').first()).toBeVisible({ timeout: 30_000 }); await a.screenshot({ path: 'test-results/st-radio.png' });
  await a.goto('/stations'); await expect(a.locator('.st-tile').first()).toBeVisible({ timeout: 30_000 }); await a.waitForTimeout(800); await a.screenshot({ path: 'test-results/st-wall.png' });
  await join(a);
  await expect(a.getByTestId('station-strip')).toContainText('Just you listening');
  // alone: a skip is at once
  const first = await song(a); await a.locator('.np .ls-next').click();
  await expect.poll(() => song(a), { timeout: 10_000 }).not.toBe(first);
  await a.waitForTimeout(6000);
  // someone joins after the skip: what the first one hears, at the same second
  await b.goto('/stations'); await b.waitForTimeout(1500); await b.screenshot({ path: 'test-results/st-wall-phone.png' });
  await join(b);
  await expect(b.getByTestId('station-strip')).toContainText('You and tester listening');
  await b.waitForTimeout(10_000);
  expect(await song(b)).toBe(await song(a));
  const [sa, sb] = await Promise.all([second(a), second(b)]); console.log('seconds', sa, sb);
  expect(sa).toBeGreaterThan(0); expect(Math.abs(sa - sb)).toBeLessThan(1.2);
  await a.screenshot({ path: 'test-results/st-np.png' }); await b.screenshot({ path: 'test-results/st-np-phone.png' });
  // a vote: b is asked, keeps it; asked again, skips it
  const was = await song(a); await a.locator('.np .ls-next').click();
  await expect(b.getByTestId('station-ask')).toContainText('tester wants to skip this song', { timeout: 8000 });
  await expect(a.getByTestId('station-strip')).toContainText('anyway in', { timeout: 8000 });
  await b.waitForTimeout(700); await b.screenshot({ path: 'test-results/st-ask-phone.png' }); await a.screenshot({ path: 'test-results/st-wait.png' });
  await b.getByRole('button', { name: 'Keep it', exact: true }).click();
  await expect(a.getByTestId('station-strip')).not.toContainText('anyway in'); expect(await song(a)).toBe(was);
  await a.locator('.np .ls-next').click(); await b.getByRole('button', { name: 'Skip it', exact: true }).click();
  await expect.poll(() => song(a), { timeout: 10_000 }).not.toBe(was); await expect.poll(() => song(b), { timeout: 10_000 }).toBe(await song(a));
  // the DJ asked in words: a change to the flow, so the other listener is asked first
  await a.locator('.np .ls-dj:visible').first().click(); const pop = a.getByTestId('dj-pop'); await pop.getByPlaceholder(/more 80s/).fill('no more Prodigy'); await pop.getByRole('button', { name: 'Ask', exact: true }).click();
  await expect(pop.locator('.st-answer')).toContainText("I've asked the others"); await a.screenshot({ path: 'test-results/st-dj.png' }); await pop.getByRole('button', { name: 'Close' }).click();
  await expect(b.getByTestId('station-ask')).toContainText('No more', { timeout: 8000 }); await b.getByTestId('station-ask').getByRole('button', { name: 'Yes' }).click();
  await expect.poll(() => a.locator('.np .upnext .q-item').allInnerTexts().then((t) => t.some((x) => /\bProdigy\b/.test(x) && !/The Prodigy/.test(x))), { timeout: 10_000 }).toBe(false);
  // b goes private: its skip stays its own
  await b.getByRole('button', { name: 'Go private' }).click();
  await expect(b.getByTestId('station-strip')).toContainText('Private, just you'); await expect(a.getByTestId('station-strip')).toContainText('Just you listening');
  const shared = await song(a); await b.locator('.np .ls-next').click();
  await expect.poll(() => song(b), { timeout: 10_000 }).not.toBe(shared); expect(await song(a)).toBe(shared);
  expect(await b.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  // pause, and play again where the station is now
  await a.locator('.np .ls-play').click(); await a.waitForTimeout(5000); await expect(a.getByTestId('station-strip')).toContainText('Paused');
  const before = await a.evaluate(() => Math.max(...((window as any).heard as HTMLAudioElement[]).map((x) => x.currentTime)));
  await a.locator('.np .ls-play').click(); await expect.poll(() => second(a), { timeout: 10_000 }).toBeGreaterThan(before + 4);
  // playing a song leaves the station
  await a.goto('/songs'); await a.waitForTimeout(1500); await a.locator('.track-main').first().click(); await expect(a.locator('.player .bar-live')).toHaveCount(0);
});
