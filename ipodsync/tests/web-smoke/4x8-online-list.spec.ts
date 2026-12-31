import { test, expect, Page } from '@playwright/test';
import http from 'node:http';
import { signIn } from './sharp-helpers';
import { ownServer } from './own-server';

// 4x8 (29 Dec): a playlist found online shows whole and like the library's own: the songs you have are known under an upload's name, the others are just songs (no Download,
// no "Not downloaded yet", no service's name), the count is the list's, they are asked for from the top, and a list not read yet never says it has no songs.
// The two lists are planted in a server of this test's own; the download stack and the catalogue stand in here and find nothing.
const now = new Date().toISOString(), up = (Title: string) => ({ Title, Artist: 'Brass Monkeys', DurationMs: 200000 }), web = (Id: string, Name: string, Tracks: unknown[]) => ({ List: { Source: 'soundcloud', Id: 'quillfen/sets/' + Id, Name, Kind: 4, Subject: Name, Tracks }, Fetched: now, Used: now });
const LISTS = [web('kept', 'Quillfen Kept', [up('Brass Monkeys - Velvet 9 feat Mira'), up('Brass Monkeys - Copper Rain'), up('Brass Monkeys - Orbit 10'), up('Tin Parade ft. Ella Reed')]), web('unread', 'Quillfen Unread', [])];
let own: Awaited<ReturnType<typeof ownServer>>; test.use({ baseURL: async ({}, use) => { await use(own?.base); } });
const FM = Number(process.env.FM_PORT || 8197), asked: string[] = [];
const server = http.createServer((req, res) => {
  let body = ''; req.on('data', (c) => (body += c)); req.on('end', () => {
    const u = new URL(req.url!, 'http://x'), p = u.pathname, json = (o: unknown, code = 200) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (p === '/slskd/api/v0/searches' && req.method === 'POST') { asked.push(String(JSON.parse(body || '{}').searchText).toLowerCase()); return json({}); }
    if (p.startsWith('/slskd/api/v0/searches/')) return json(u.searchParams.get('includeResponses') ? { responses: [] } : { isComplete: true, state: 'Completed', responseCount: 0 });
    if (p === '/fm/playlist') return setTimeout(() => json({ ok: true, name: 'Quillfen Unread', tracks: [{ title: 'Brass Monkeys - Harbour 11', artist: 'Brass Monkeys' }, { title: 'Brass Monkeys - Paper Moonrise', artist: 'Brass Monkeys' }] }), 2500);
    // an album found by Search: the catalogue's search says five songs, its list has four (the page counts what it shows), and the list comes late
    const nightfall = { id: 9900, title: 'Quillfen Nightfall', artist: { name: 'Brass Monkeys' }, nb_tracks: 5, record_type: 'album', cover_xl: COVER };
    if (p === '/api.deezer.com/search/album' && /quillfen nightfall/i.test(u.searchParams.get('q') ?? '')) return json({ data: [nightfall] });
    if (p === '/api.deezer.com/album/9900/tracks') return setTimeout(() => json({ data: ['Copper Rain', 'Velvet 9', 'Tin Parade', 'Orbit 10'].map((title, i) => ({ id: 9901 + i, title, duration: 200, track_position: i + 1, disk_number: 1, artist: { name: 'Brass Monkeys' } })) }), 2500);
    return json({ data: [], results: [] });
  });
});
const COVER = 'https://covers.example/nightfall.jpg', coverKey = 'ex' + Buffer.from(COVER).toString('base64url');   // (as Art.ExternalKey writes it)
test.beforeAll(async () => { await new Promise<void>((ok) => server.listen(FM, '127.0.0.1', ok));
  test.setTimeout(120_000); own = await ownServer({}, { env: { FLACIE_WEB_PLAYLISTS: 'on', FLACIE_DOWNLOADS: 'on', FLACIE_CATALOG_REDIRECT: `http://127.0.0.1:${FM}` }, plant: { 'web-playlists.json': LISTS } }); });
test.afterAll(async () => { await own?.stop(); (server as any).closeAllConnections?.(); await new Promise<void>((ok) => server.close(() => ok())); });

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

const at = (id: string) => '/made/' + encodeURIComponent('web:soundcloud:quillfen/sets/' + id);

test('an online list shows whole, knows the songs you have, and asks for the rest from the top', async ({ page }) => {
  test.setTimeout(90_000); await signIn(page); await services(page, true); await page.goto(at('kept'));
  const rows = page.locator('.tracks > .track'); await expect(rows).toHaveCount(4, { timeout: 30_000 });
  await expect(rows.locator('.track-title')).toHaveText([/^Velvet 9/, 'Copper Rain', /^Orbit 10/, /^Tin Parade/]);
  await expect(page.getByTestId('coming-song')).toHaveCount(2);   // the two the library has are its own files
  await expect(page.locator('.detail-facts')).toContainText(/4\s+songs/); await expect(page.getByTestId('fetch-all')).toHaveCount(0);
  await expect.poll(() => ['copper rain', 'tin parade'].filter((t) => asked.some((a) => a.includes(t))).length, { timeout: 30_000 }).toBe(2);
  // (three are looked for at once, so two may arrive either way round; from the top of the list is ListTurnsTests' own check)
  await page.waitForTimeout(1500);
  await expect(page.locator('main')).not.toContainText(/SoundCloud|Not downloaded|Searching|being fetched|Couldn't find|made for you|Download/);
  for (const w of [320, 390, 1440]) { await page.setViewportSize({ width: w, height: 900 }); await page.waitForTimeout(300); await page.screenshot({ path: test.info().outputPath(`list-${w}.png`) }); expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true); }
});

test('a list not read yet shows shapes, never no songs, then all of them', async ({ page }) => {
  test.setTimeout(90_000); await signIn(page); await services(page, true); await page.goto(at('unread'));
  let empty = false; const t0 = Date.now(); while (Date.now() - t0 < 9000 && !(await page.locator('.tracks > .track').count())) { empty ||= /\b0\s+songs/.test(await page.locator('main').innerText().catch(() => '')); await page.waitForTimeout(60); }
  expect(empty, 'never says 0 songs').toBe(false);
  await expect(page.locator('.tracks > .track .track-title')).toHaveText([/^Harbour 11/, 'Paper Moonrise'], { timeout: 20_000 }); await expect(page.locator('.detail-facts')).toContainText(/2\s+songs/);
});

test('an album found online opens at once with its cover, then all its songs like our own', async ({ page }) => {
  test.setTimeout(90_000); await signIn(page); await services(page, true);
  await page.route('**/art/**', (r) => r.request().url().includes(coverKey) ? r.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="60" height="60"><rect width="60" height="60" fill="#356"/></svg>' }) : r.fallback());
  await page.goto('/search?q=' + encodeURIComponent('quillfen nightfall'));
  const open = page.getByRole('button', { name: 'Open Quillfen Nightfall' }); await expect(open).toBeVisible({ timeout: 45_000 }); await open.click();
  const pre = page.locator('.cat-preview'), rows = pre.locator('.tracks > .track');
  // at once: the cover and the names, before the songs are read
  await expect(pre.locator('.detail-cover img')).toHaveAttribute('src', new RegExp(coverKey), { timeout: 2000 });
  await expect(pre.locator('h1')).toHaveText('Quillfen Nightfall'); expect(await rows.count()).toBe(0);
  await expect(pre).not.toContainText(/Download/);
  await expect(rows).toHaveCount(4, { timeout: 20_000 });
  await expect(rows.locator('.track-title')).toHaveText(['Copper Rain', /^Velvet 9/, 'Tin Parade', /^Orbit 10/]);
  await expect(rows.locator('.track-no')).toHaveText(['1', '2', '3', '4']);
  await expect(pre.getByTestId('coming-song')).toHaveCount(2);   // the two the library has are its own files
  await expect(pre.locator('.detail-facts')).toContainText(/4\s+songs/);
  // each is just a song: its length, the heart and the menu, no button or word of its own
  await expect(pre.getByTestId('coming-song').locator('.track-time')).toHaveText(['3:20', '3:20']);
  await expect(rows.getByRole('button', { name: 'Add to liked songs' })).toHaveCount(4); await expect(rows.getByRole('button', { name: /^More for / })).toHaveCount(4);
  await expect(pre).not.toContainText(/Deezer|Not downloaded|Not in your library|Searching|Couldn't find|Download/);
  for (const w of [320, 390, 1440]) { await page.setViewportSize({ width: w, height: 900 }); await page.waitForTimeout(300); await page.screenshot({ path: test.info().outputPath(`album-${w}.png`) }); expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true); }
});
