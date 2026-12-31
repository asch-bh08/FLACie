import { test, expect, Page } from '@playwright/test';
import http from 'node:http';
import { signIn } from './sharp-helpers';

// 1o0 (24 Dec): an album with songs the library lacks shows them like its other songs, numbered in their place, with no word and no button; the server is asked for them as
// the page opens. The stand-in catalogue and download stack run in here (as in 1i-download-tags.spec.ts): nothing is ever found, so the rows stay.
const FM = Number(process.env.FM_PORT || 8197), asked: string[] = []; let away = false, streams = false;   // streams: the helper finds Copper Rain to listen to
const AAC = () => `http://127.0.0.1:${FM}/song.m4a`;      // away: the catalogue answers nothing
const song = (n: number, title: string) => ({ id: 8800 + n, title, duration: 200, track_position: n, disk_number: 1, artist: { name: 'Brass Monkeys' }, album: { id: 8800, title: 'Brass Album 1' } });
const SONGS = ['Velvet 9', 'Copper Rain', 'Orbit 10', 'Harbour 11', 'Lantern 12', 'Tin Parade'].map((t, i) => song(i + 1, t));
// 4w6: "Brass Album 2" is known only under a longer name, so only its songs lead to it
const TAPES = ['Paper 13', 'Static 14', 'Glasswork', 'Meridian 15', 'Sunrise 16', 'Tin Roof'].map((t, i) => ({ ...song(i + 1, t), id: 8900 + i, album: { id: 8900, title: 'Brass Album 2: The Harbour Tapes' } }));
const server = http.createServer((req, res) => {
  let body = ''; req.on('data', (c) => (body += c)); req.on('end', () => {
    const u = new URL(req.url!, 'http://x'), p = u.pathname, json = (o: unknown) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (p === '/slskd/api/v0/searches' && req.method === 'POST') { asked.push(String(JSON.parse(body || '{}').searchText)); return json({}); }
    if (p.startsWith('/slskd/api/v0/searches/')) return json(u.searchParams.get('includeResponses') ? { responses: [] } : { isComplete: true, state: 'Completed', responseCount: 0 });
    if (p === '/fm/resolve') { const b = JSON.parse(body || '{}'); return streams && b.title === 'Copper Rain' ? json({ streamUrl: AAC(), source: 'youtube', format: 'AAC', bitrate: 131, durationSec: 200, bytes: 4000 }) : (res.writeHead(404), res.end()); }
    if (away && !p.startsWith('/slskd')) { res.writeHead(503); return res.end(); }
    if (p === '/api.deezer.com/search/album' && /brass album/i.test(u.searchParams.get('q') ?? '')) return json({ data: [{ id: 8800, title: 'Brass Album 1', artist: { name: 'Brass Monkeys' }, nb_tracks: 6, record_type: 'album', cover_xl: '' }] });
    if (p === '/api.deezer.com/album/8800/tracks') return json({ data: SONGS });
    if (p === '/api.deezer.com/search') return json({ data: TAPES.filter((t) => (u.searchParams.get('q') ?? '').toLowerCase().endsWith(t.title.toLowerCase())) });
    if (p === '/api.deezer.com/album/8900/tracks') return json({ data: TAPES });
    if (p.startsWith('/itunes.apple.com/')) return json({ results: [] });
    return json({ data: [] });
  });
});
test.beforeAll(async () => { await new Promise<void>((ok) => server.listen(FM, '127.0.0.1', ok)); });
test.afterAll(async () => { (server as any).closeAllConnections?.(); await new Promise<void>((ok) => server.close(() => ok())); });

/** The account's download services, filled in on the Dashboard ([on]) or emptied again, so no other test on this server finds them. */
async function services(page: Page, on: boolean) {
  const ws = page.waitForEvent('websocket', { predicate: (w) => w.url().includes('_blazor'), timeout: 20_000 }); await page.goto('/dashboard'); await ws; await page.waitForTimeout(600);
  await expect(page.locator('#downloads')).toBeVisible({ timeout: 20_000 });
  for (const [box, words] of [['#sl', `http://127.0.0.1:${FM}/slskd`], ['#slk', 'test-key-slskd'], ['#slp', 'downloads'], ['#fm', `http://127.0.0.1:${FM}/fm`], ['#fmk', 'test-key-fm']]) {
    if (!on && !['#sl', '#fm'].includes(box)) continue;
    await page.locator(box).fill(on ? words : ''); await page.locator(box).dispatchEvent('change');   // (a bound field takes its value on the change event)
  }
  await page.getByRole('button', { name: 'Save downloads' }).click(); await expect(page.locator('#downloads .hint', { hasText: 'Saved.' })).toBeVisible();
}
test.afterEach(async ({ page }) => { await services(page, false); });

// the catalogue's silence was remembered until a restart, so the album never showed what it lacks (25 Dec; before the other test: a found list is kept)
test('an album opened while the catalogue is away has its missing songs the next time', async ({ page }) => {
  test.setTimeout(90_000); await signIn(page); const coming = page.getByTestId('coming-song'), open = async () => { await page.goto('/albums'); await page.locator('main a[href^="/album/"]', { hasText: 'Brass Album 1' }).first().click(); };
  away = true; try { await open(); await expect(page.locator('.tracks > .track')).toHaveCount(4); await page.waitForTimeout(5000); await expect(coming).toHaveCount(0); } finally { away = false; }
  await open(); await expect(coming).toHaveCount(2, { timeout: 30_000 });
});

test('missing songs of an album look like the others and are asked for without a click', async ({ page }) => {
  test.setTimeout(90_000);
  await signIn(page); await services(page, true); await page.goto('/albums'); await page.locator('main a[href^="/album/"]', { hasText: 'Brass Album 1' }).first().click();
  const rows = page.locator('.tracks > .track'), coming = page.getByTestId('coming-song'); await expect(coming).toHaveCount(2, { timeout: 30_000 }); await expect(rows).toHaveCount(6);
  await expect(coming.locator('.track-title')).toHaveText(['Copper Rain', 'Tin Parade']); await expect(coming.locator('.track-no')).toHaveText(['2', '6']);
  await expect(rows.locator('.track-no')).toHaveText(['1', '2', '3', '4', '5', '6']);
  await expect.poll(() => ['copper rain', 'tin parade'].filter((t) => asked.some((a) => a.toLowerCase().includes(t))).length, { timeout: 30_000 }).toBe(2);
  // still no word and no button on them once the search came to nothing
  await page.waitForTimeout(1500); await expect(page.getByTestId('pending-state')).toHaveCount(0); await expect(page.locator('main')).not.toContainText(/Not downloaded yet|Searching|Couldn't find/);
  // 4l0: each is just a song: its length, the heart and the menu of its neighbours, the album counts it, and a press plays it with the rest of the album after it
  await expect(coming.locator('.track-time')).toHaveText(['3:20', '3:20']); await expect(coming.getByRole('button', { name: 'Add to liked songs' })).toHaveCount(2); await expect(coming.getByRole('button', { name: /^More for/ })).toHaveCount(2);
  await expect(coming).not.toContainText([/Streaming|download/i, /Streaming|download/i]); await expect(page.locator('.detail-facts')).toContainText(/6\s+songs/);
  for (const [w, h] of [[320, 568], [390, 844], [1440, 900]]) {
    await page.setViewportSize({ width: w, height: h }); await page.mouse.move(2, 2); await page.waitForTimeout(400);   // (not on a row: that one lights up)
    const look = (r: string) => page.locator(r).first().evaluate((e) => { const t = e.querySelector('.track-title')!, c = getComputedStyle(t); return { ink: c.color, size: c.fontSize, faint: getComputedStyle(e).opacity, x: Math.round(t.getBoundingClientRect().x) }; });
    await expect(async () => expect(await look('.track.coming'), `${w}`).toEqual(await look('.tracks > .track:not(.coming):not(.now)'))).toPass({ timeout: 8000 });   // (colours glide to their new value)
    await page.screenshot({ path: `test-results/shots/1o0-${w}.png` });
  }
  await coming.first().locator('.track-main').click(); await expect(page.locator('.player')).toContainText('Copper Rain', { timeout: 20_000 });
});

// 4l8 (26 Dec): once a missing song can be heard its row says Streaming with the format and kbps, and a press plays it; the one nothing is found for says no word
test('a missing song of an album says Streaming with its format once it can be heard', async ({ page }) => {
  test.setTimeout(90_000); streams = true;
  try {
    await signIn(page); await services(page, true); await page.goto('/albums'); await page.locator('main a[href^="/album/"]', { hasText: 'Brass Album 1' }).first().click();
    const coming = page.getByTestId('coming-song'); await expect(coming).toHaveCount(2, { timeout: 30_000 });
    await coming.nth(0).scrollIntoViewIfNeeded();   // (looked up while its row is on screen, and the header is big: 4x6)
    await expect(coming.nth(0).locator('.s-lb')).toHaveText('Streaming AAC 131k', { timeout: 20_000 });
    await expect(coming.nth(1).locator('.s-lb')).toHaveCount(0); await expect(page.locator('main')).not.toContainText(/Not downloaded yet|Searching|Recently downloaded/);
    for (const [w, h] of [[320, 568], [390, 844], [1440, 900]]) {
      await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(400);
      expect(await coming.nth(0).locator('.track-sub').evaluate((e) => e.scrollWidth - e.clientWidth), `${w} cut off`).toBeLessThanOrEqual(0);
      await page.screenshot({ path: `test-results/shots/4l8-${w}.png` });
    }
    const played = page.waitForRequest((r) => r.url().includes('/api/stream?') && r.url().includes('Copper'), { timeout: 20_000 });
    await coming.nth(0).locator('.track-main').click(); await played;
  } finally { streams = false; }
});

// 4w6 (31 Dec): the rest of an album the catalogue has under another name; each row says its place on the album, as in the test above
test('an album known under another name is found by its songs', async ({ page }) => {
  test.setTimeout(90_000); await signIn(page); await page.goto('/albums'); await page.locator('main a[href^="/album/"]', { hasText: 'Brass Album 2' }).first().click();
  const rows = page.locator('.tracks > .track'), coming = page.getByTestId('coming-song'); await expect(coming).toHaveCount(2, { timeout: 30_000 });
  await expect(rows.locator('.track-title')).toHaveText(TAPES.map((t) => t.title)); await expect(coming.locator('.track-title')).toHaveText(['Glasswork', 'Tin Roof']);
  await expect(rows.locator('.track-no')).toHaveText(['1', '2', '3', '4', '5', '6']); await expect(page.locator('main h1')).toContainText('Brass Album 2');
  for (const [w, h] of [[320, 568], [390, 844], [1440, 900]]) {
    await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(400);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${w} too wide`).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `test-results/shots/4w6-${w}.png` });
  }
});
