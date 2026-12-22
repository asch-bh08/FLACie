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
  const tile = p.locator('.st-tile').first(); await expect(tile).toBeVisible({ timeout: 30_000 });
  // Now Playing's chip says which one is on (22 Dec, 3s5); looked for from the tap, it is gone in a few seconds
  const said = expect(p.locator('.np .ls-chip.says').filter({ hasText: / is on$/ })).toBeVisible({ timeout: 15_000 });
  await tile.click(); await said;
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
  // no seeking on a station: the bar is the same bar, its line just can't be dragged
  await expect(a.locator('.player .seek input[type=range]')).toBeDisabled(); await expect(a.locator('.player .bar-progress')).toBeDisabled(); await a.keyboard.press('Escape'); await expect(a.locator('.np')).toHaveCount(0); await a.waitForTimeout(800); await a.locator('.player').screenshot({ path: 'test-results/bar-station.png' }); await a.getByRole('button', { name: 'Open Now Playing' }).click(); await expect(a.getByTestId('station-strip')).toBeVisible();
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
  await expect.poll(() => a.locator('.np .upnext .q-item small').allTextContents().then((t) => t.some((x) => /\bProdigy\b/.test(x) && !/The Prodigy/.test(x))), { timeout: 10_000 }).toBe(false);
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

test('the phone joins the same station over the server: same song, held beat answered by a vote, private copy', async ({ request }) => {
  const h = { 'X-Emby-Token': 'mock-token' }, at = (id: string, act: string, q: Record<string, string>) => request.post(`/api/stations/${id}/${act}?${new URLSearchParams(q)}`, { headers: h }).then((r) => { expect(r.status()).toBe(200); return r.json(); });
  expect((await request.get('/api/stations')).status()).toBe(401);
  let all: any[] = []; await expect.poll(async () => (all = await (await request.get('/api/stations', { headers: h })).json()).length, { timeout: 30_000 }).toBeGreaterThan(5);
  const id = all[2].id; expect(all[2]).toMatchObject({ name: expect.any(String), shelf: expect.any(String), title: expect.any(String) });
  const a = await at(id, 'beat', { p: 'one' }), b = await at(id, 'beat', { p: 'two' });
  expect(b.song.id).toBe(a.song.id); expect(b.people.length).toBe(2); expect(b.next.length).toBeGreaterThan(3);
  // the second phone waits for news; the first asks to skip: the wait ends at once with the request, which then counts as having reached it
  const t0 = Date.now(), held = at(id, 'beat', { p: 'two', turn: String(b.turn), shown: '0' });
  await new Promise((r) => setTimeout(r, 500)); const asked = await at(id, 'skip', { p: 'one' }); expect(asked.ask).toMatchObject({ mine: true, needed: 2, overrideIn: -1 });
  const news = await held; expect(Date.now() - t0).toBeLessThan(2500); expect(news.ask).toMatchObject({ mine: false, kind: 'skip' });
  const seen = at(id, 'beat', { p: 'two', turn: String(b.turn), shown: String(news.ask.id) }); await new Promise((r) => setTimeout(r, 300));
  expect((await at(id, 'beat', { p: 'one', turn: String(a.turn), shown: '0' })).ask.overrideIn).toBe(20);
  const after = await at(id, 'answer', { p: 'two', ask: String(news.ask.id), yes: 'true' }); await seen;
  expect(after.turn).toBe(a.turn + 1); expect(after.song.id).toBe(a.next[0].id);
  const mine = await at(id, 'beat', { p: 'two', alone: 'true' }); expect(mine).toMatchObject({ alone: true, people: ['You'], song: { id: after.song.id } });
  const skipped = await at(id, 'skip', { p: 'two', alone: 'true' }); expect(skipped.song.id).not.toBe(after.song.id);
  expect((await at(id, 'look', { p: 'three' })).song.id).toBe(after.song.id);
  expect((await at(id, 'ask', { p: 'one', words: 'add Nothing Like This' })).say).toContain("can't find");
  expect(await at(id, 'ask', { p: 'one', words: 'what is the weather' })).toMatchObject({ understood: false });
});
