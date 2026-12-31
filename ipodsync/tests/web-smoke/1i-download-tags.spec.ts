import { test, expect, Page, BrowserContext, request as pwRequest } from '@playwright/test';
import http from 'node:http';
import { menuUp } from './menu-up';
import { freshSongs } from './fresh-songs';

// Timing- and load-sensitive (stream counts, skips, clocks): late in a 45-minute run the same server is still busy with earlier specs' prefetches and
// downloads, which can tip one measurement over. One retry; a real failure fails twice.
test.describe.configure({ retries: 1 });

// "New download" labels and the download tags (beta 54): the small line under a song's artist ("Downloading · Searching Soulseek…", "Recently downloaded · 1s ago")
// in the player bar, Now Playing, the queue and every song list; the phone's POST /api/downloaded; the one hour window.
//
// A stand-in for the user's download stack runs inside this spec (port 8197): slskd (/slskd/api/v0/...) and the file mover (/fm/move, /fm/file). It has one song
// ("Lantern 12" by Brass Monkeys, a Hi-Res file) whose transfer stays "in progress" until the test releases it, so the running stage can be looked at.
// Finished downloads of known ages (5 minutes before the run, 2 hours, a week) are written into the account's log by global-setup.ts before the server is asked anything.
// The mock Jellyfin's songs: Brass Monkeys "Brass Album 1" = Velvet 9, Orbit 10, Harbour 11, Lantern 12.

const MOCK_TUNES = `http://127.0.0.1:${process.env.MOCK_PORT || 8196}`;
const FM = Number(process.env.FM_PORT || 8197);
const ORIGIN = `http://127.0.0.1:${FM}`;
const TOKEN = { 'X-Emby-Token': 'mock-token' };
const JSONH = { ...TOKEN, 'content-type': 'application/json' };

const wav = (() => {
  const rate = 8000, n = rate * 3, b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  return b;
})();
const LANTERN = '@@share\\Music\\Brass Monkeys\\Brass Monkeys - Lantern 12 [Hi-Res].flac';

// what the stand-in catalog (Deezer's address, redirected by FLACIE_CATALOG_REDIRECT) offers. A lookup of an artist's songs (what Autoplay asks when a song plays) answers
// with songs of that artist the library lacks, "Fetch Me One" ...; they are what Autoplay suggests and fetches. "Report Me" is what the Search page finds.
const FETCH_ALL = ['Fetch Me One', 'Fetch Me Two', 'Fetch Me Three', 'Fetch Me Four', 'Fetch Me Five'];
const OTHERS = ['Nova Lane', 'Kite Run', 'Moss Hollow', 'Pale Sun'];
const titleCase = (x: string) => x.replace(/\b\w/g, (c) => c.toUpperCase());
const deezerSong = (title: string, artist: string, i: number) => ({ id: 900 + i, title, duration: 200, artist: { name: artist }, album: { title: 'Phantom Album', cover_xl: '' } });
const fetchFile = (artist: string, t: string) => `@@share/Music/${artist}/${artist} - ${t}.flac`;

const state = { release: false, bytes: 0, suggest: FETCH_ALL.slice(0, 3), searchText: new Map<string, string>(), queued: [] as string[], moves: [] as { from: string; to: string }[], keys: new Set<string>(), files: 0 };
const server = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    const u = new URL(req.url!, ORIGIN), p = u.pathname;
    const json = (code: number, o: unknown) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (p.startsWith('/slskd/')) {
      state.keys.add('slskd:' + req.headers['x-api-key']);
      const api = p.slice('/slskd'.length);
      if (api === '/api/v0/searches' && req.method === 'POST') { const b = JSON.parse(body || '{}'); state.searchText.set(b.id, String(b.searchText)); return json(200, {}); }
      const sm = /^\/api\/v0\/searches\/([^/]+)$/.exec(api);
      if (sm) {
        if (req.method !== 'GET') return json(200, {});
        const text = state.searchText.get(sm[1]) ?? '';
        const files: unknown[] = [];
        if (/lantern/i.test(text)) files.push({ filename: LANTERN, size: 30_000_000, length: 234, bitDepth: 24, sampleRate: 96000 });
        if (/fetch me/i.test(text)) { const artist = titleCase(text.split(/ fetch me/i)[0].trim()); for (const t of FETCH_ALL) files.push({ filename: fetchFile(artist, t), size: 30_000_000, length: 200 }); }
        if (u.searchParams.get('includeResponses')) {
          return json(200, { responses: files.length ? [{ username: 'peer1', hasFreeUploadSlot: true, uploadSpeed: 2_000_000, queueLength: 0, files }] : [] });
        }
        return json(200, { isComplete: true, state: 'Completed, ResponseLimitReached', responseCount: files.length ? 1 : 0 });
      }
      if (api === '/api/v0/transfers/downloads/peer1') {
        if (req.method === 'POST') { for (const f of JSON.parse(body || '[]')) state.queued.push(f.filename); return json(200, {}); }
        return json(200, { directories: [{ directory: 'x', files: state.queued.map((f) => ({ filename: f, id: 't1', state: state.release ? 'Completed, Succeeded' : 'InProgress', bytesTransferred: state.release ? 30_000_000 : state.bytes })) }] });
      }
      if (api.startsWith('/api/v0/transfers/downloads/')) return json(200, {});
      return json(404, {});
    }
    if (p.startsWith('/fm/')) {
      state.keys.add('fm:' + req.headers['x-api-key']);
      if (p === '/fm/move' && req.method === 'POST') { state.moves.push(JSON.parse(body || '{}')); return json(200, {}); }
      if (p === '/fm/file') { state.files++; res.writeHead(200, { 'content-type': 'audio/wav', 'content-length': wav.length, 'accept-ranges': 'bytes' }); return res.end(wav); }
      return json(404, {});
    }
    // the public catalogs, as FLACie Web asks for them when FLACIE_CATALOG_REDIRECT points here (see playwright.config.ts): "/<host><path>"
    if (p === '/api.deezer.com/search') {
      const q = u.searchParams.get('q') ?? '';
      if (/report me/i.test(q)) return json(200, { data: [deezerSong('Report Me', 'Aurora Vale', 99)] });
      // Autoplay asks for the song's own artist and for the artists ListenBrainz calls similar (below), and keeps each one's own songs
      // (WebCatalog.RelatedAsync): the first suggestion is the asked artist's, each other one belongs to one of the similar artists
      const other = OTHERS.findIndex((a) => a.toLowerCase() === q.trim().toLowerCase());
      if (other >= 0) return json(200, { data: state.suggest[other + 1] ? [deezerSong(state.suggest[other + 1], OTHERS[other], other + 1)] : [] });
      return json(200, { data: state.suggest.map((t, i) => deezerSong(t, i === 0 ? titleCase(q.trim()) : OTHERS[i - 1], i)) });
    }
    // an album to preview before downloading (owner, 7 Nov): its search and its songs
    if (p === '/api.deezer.com/search/album' && /preview/i.test(u.searchParams.get('q') ?? ''))
      return json(200, { data: [{ id: 4242, title: 'Preview Album', artist: { name: 'Aurora Vale' }, cover_xl: '', nb_tracks: 2, record_type: 'album' }] });
    if (p === '/api.deezer.com/album/4242/tracks')
      return json(200, { data: [{ id: 1, title: 'Preview One', duration: 201, track_position: 1, disk_number: 1, artist: { name: 'Aurora Vale' } }, { id: 2, title: 'Preview Two', duration: 202, track_position: 2, disk_number: 1, artist: { name: 'Aurora Vale' } }] });
    if (p.startsWith('/api.deezer.com/')) return json(200, { data: [] });
    // the asked artist is known to MusicBrainz, and ListenBrainz says who its listeners also play: the other suggestions' artists
    if (p === '/musicbrainz.org/ws/2/artist') return json(200, { artists: [{ id: 'mock-mbid', name: (u.searchParams.get('query') ?? '').replace(/^artist:"?|"$/g, '') }] });
    if (p === '/labs.api.listenbrainz.org/similar-artists/json') return json(200, OTHERS.slice(0, Math.max(0, state.suggest.length - 1)).map((name) => ({ name })));
    if (p.startsWith('/musicbrainz.org/')) return json(200, { artists: [] });
    if (p === '/itunes.apple.com/search') return json(200, { results: [] });
    if (p.includes('/rss/topsongs')) return json(200, { feed: { entry: [] } });
    json(404, {});
  });
});

const KEY_SLSKD = 'test-key-slskd', KEY_FM = 'test-key-fm';
const fmPath = (rel: string) => `${ORIGIN}/fm/file?path=${encodeURIComponent(rel)}`;
const RECENT = /^Recently downloaded · (just now|\d+s ago|\d+ min ago)$/;

let ctx: BrowserContext, page: Page;
let settingsBefore: { prefetch: boolean; chartsEnabled: boolean; forYou: boolean } = { prefetch: true, chartsEnabled: false, forYou: true };
let accepted = 0;     // reports the server took from this account in this spec (the limit is 200 an hour)

async function signIn(p: Page) {
  await p.goto('/login');
  await p.locator('#jf-form summary').click();
  await p.locator('#user').fill('tester');
  await p.locator('#password').fill('pw');
  await p.locator('#jf-form button[type="submit"]').click();
  await p.waitForURL((u) => !u.pathname.startsWith('/login'));
  await p.waitForLoadState('load');
  await p.waitForTimeout(1000);
}

// a page is only live once its circuit's socket is open: an event sent before that is lost without a trace
async function live(url: string) {
  const ws = page.waitForEvent('websocket', { predicate: (w) => w.url().includes('_blazor'), timeout: 20_000 });
  await page.goto(url);
  await ws;
  await page.waitForTimeout(600);
}

async function report(data: unknown, headers: Record<string, string> = JSONH) {
  const r = await page.request.post('/api/downloaded', { headers, data: typeof data === 'string' ? data : JSON.stringify(data) });
  if (r.status() === 200) accepted++;
  return r;
}
const account = async () => (await (await page.request.get('/api/account', { headers: TOKEN })).json()).songs as number;
const tagText = async (loc: ReturnType<Page['locator']>) => ((await loc.first().innerText()) || '').replace(/\s+/g, ' ').trim();

async function openAlbum() {
  await live('/artist/Brass%20Monkeys');
  await page.getByRole('link', { name: /Brass Album 1/ }).first().click();
  await expect(page.locator('.tracks .track')).toHaveCount(4, { timeout: 20_000 });
}
/** The song as search's Top result, whose card carries the line. */
async function found(title: string) {
  await live('/search?q=' + encodeURIComponent(title));
  const top = page.locator('.sr-hero.song', { has: page.locator('.sr-hero-title', { hasText: new RegExp(`^${title}$`) }) });
  await expect(top).toBeVisible({ timeout: 20_000 }); return top.locator('.dl-tag');
}
const row = (title: string) => page.locator('.tracks .track', { has: page.locator('.track-title', { hasText: new RegExp(`^${title}$`) }) });
const qrow = (title: string) => page.locator('.upnext li.q-item:not(.q-played)', { has: page.locator('b', { hasText: new RegExp(`^${title}$`) }) });

async function openNowPlaying() {
  await page.getByRole('button', { name: 'Open Now Playing' }).click();
  await expect(page.locator('.ls-names h2')).toBeVisible();
  // design I: the player opens on Up next (the panel beside the cover on a PC)
  await expect(page.getByRole('tab', { name: 'Up next' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('.ls-side .upnext')).toBeVisible();
}
async function closeNowPlaying() { await page.getByRole('button', { name: 'Close Now Playing' }).click(); await expect(page.locator('.ls-names h2')).toHaveCount(0); }
async function pause() {
  await page.getByRole('button', { name: 'Pause', exact: true }).first().click();
  await expect(page.getByRole('button', { name: 'Play', exact: true }).first()).toBeVisible();
}

test.describe.serial('download tags', () => {
  test.beforeAll(async ({ browser, baseURL }) => {
    await new Promise<void>((ok) => server.listen(FM, '127.0.0.1', ok));
    ctx = await browser.newContext({ baseURL });
    page = await ctx.newPage();
    await signIn(page);
    // the library loads on first use: wait until the mock's songs are in
    await expect(async () => { expect(await account()).toBeGreaterThan(0); }).toPass({ timeout: 30_000 });
    // no look-ahead and no daily-chart downloads while a spec is looking at what is downloading (the account's own settings are put back afterwards)
    const was = await (await page.request.get('/api/settings', { headers: TOKEN })).json();
    settingsBefore = { prefetch: was.prefetch, chartsEnabled: was.charts.enabled, forYou: was.forYou?.enabled ?? true };
    // nothing downloads by itself during these tests (Fetch songs for you, 2 Dec, fetched the catalog songs Autoplay was meant to)
    await page.request.post('/api/settings', { headers: JSONH, data: '{"prefetch":false,"chartsEnabled":false,"forYou":false}' });
  });
  test.afterAll(async () => {
    await fetch(`${MOCK_TUNES}/__tunes?on=0`);
    // put the account back as it was: no download services, look-ahead on
    try {
      await live('/dashboard');
      await expect(page.locator('#downloads')).toBeVisible({ timeout: 20_000 });
      for (const sel of ['#sl', '#fm']) { await page.locator(sel).fill(''); await page.locator(sel).dispatchEvent('change'); }
      await page.getByRole('button', { name: 'Save downloads' }).click();
      await expect(page.locator('#downloads .hint', { hasText: 'Saved.' })).toBeVisible();
      await page.request.post('/api/settings', { headers: JSONH, data: JSON.stringify(settingsBefore) });
    } catch (e) { /* the run is over; a leftover setting only matters to a second run on this server */ }
    await ctx.close();
    server.closeAllConnections?.();
    await new Promise<void>((ok) => server.close(() => ok()));
  });

  test('the dashboard takes the download services, so the Hi-Res menu and downloads work', async () => {
    await live('/dashboard');
    await expect(page.locator('#downloads')).toBeVisible({ timeout: 20_000 });
    // a bound field takes its value on the change event, which fill() alone does not send
    const set = async (sel: string, v: string) => { await page.locator(sel).fill(v); await page.locator(sel).dispatchEvent('change'); };
    await set('#sl', `${ORIGIN}/slskd`); await set('#slk', KEY_SLSKD); await set('#slp', 'downloads');
    await set('#fm', `${ORIGIN}/fm`); await set('#fmk', KEY_FM);
    await page.getByRole('button', { name: 'Save downloads' }).click();
    await expect(page.locator('#downloads .hint', { hasText: 'Saved.' })).toBeVisible();
    // kept in the account (what the Hi-Res menu and every download read), keys included: the labels say "(saved)"
    await live('/dashboard');
    await expect(page.locator('label[for="slk"]')).toContainText('(saved)', { timeout: 20_000 });
    await expect(page.locator('label[for="fmk"]')).toContainText('(saved)');
    await expect(page.locator('#sl')).toHaveValue(`${ORIGIN}/slskd`);
  });

  // ---- POST /api/downloaded ----

  test('POST /api/downloaded: no token is 401, a bad body is 400, a too big one 413', async ({ playwright, baseURL }) => {
    const anon = await playwright.request.newContext({ baseURL });
    expect((await anon.post('/api/downloaded', { headers: { 'content-type': 'application/json' }, data: '{"artist":"A","title":"T"}' })).status()).toBe(401);
    expect((await anon.post('/api/downloaded', { headers: { 'X-Emby-Token': 'bogus', 'content-type': 'application/json' }, data: '{"artist":"A","title":"T"}' })).status()).toBe(401);
    await anon.dispose();
    const bad = ['{bad', 'null', '[1,2]', '"text"', '{}', '{"artist":"A"}', '{"title":"T"}', '{"artist":"  ","title":"T"}', '{"artist":"A","title":""}', '{"artist":5,"title":"T"}', '{"artist":"A","title":["T"]}'];
    for (const body of bad) {
      const r = await report(body);
      expect(r.status(), body).toBe(400);
      expect(r.headers()['content-type'] ?? '').toContain('json');
    }
    expect((await report({ artist: 'A', title: 'T', album: 'x'.repeat(40_000) })).status()).toBe(413);
  });

  test('POST /api/downloaded: a report is accepted, never trusts a path that is not the user\'s file mover, and clamps the finish time', async () => {
    const before = await account();
    const base = { artist: 'Report Artist', album: 'Report Album', durationMs: 123000, source: 'soulseek' };
    // no path: logged and tagged, but nothing to play
    let r = await report({ ...base, title: 'No Path' });
    expect(r.status()).toBe(200);
    expect(await r.json()).toEqual({ ok: true, known: false });
    // a path that is not this user's file mover, another endpoint of it, a way out of the music folder: never added
    for (const path of ['http://evil.example/file?path=a%2Fb.flac', `${ORIGIN}/fm/move?path=a%2Fb.flac`, fmPath('../../etc/passwd'), fmPath('/etc/passwd'), `${ORIGIN}/fm/file?path=a.flac&path=b.flac`, 'file:///C:/Windows/system.ini']) {
      r = await report({ ...base, title: 'Bad Path', path });
      expect(r.status(), path).toBe(200);
      expect((await r.json()).known, path).toBe(false);
    }
    expect(await account()).toBe(before);
    // a path of the file mover: playable at once
    r = await report({ ...base, title: 'Good Path', path: fmPath('Report Artist/Report Artist - Good Path.flac') });
    expect(r.status()).toBe(200);
    expect(await r.json()).toEqual({ ok: true, known: true });
    expect(await account()).toBe(before + 1);
    // the finish time is kept within ten minutes back and never ahead, an unknown source is not echoed
    const now = Date.now();
    await report({ ...base, title: 'Clamp Old', finishedAtMs: now - 3 * 3600_000, source: 'soulseek' });
    await report({ ...base, title: 'Clamp Future', finishedAtMs: now + 3600_000, source: '<script>' });
    const log = (await (await page.request.get('/api/downloads?limit=40', { headers: TOKEN })).json()).log as { label: string; finishedAt: string; source: string | null; kind: string; outcome: string }[];
    const old = log.find((l) => l.label.startsWith('Clamp Old'))!, fut = log.find((l) => l.label.startsWith('Clamp Future'))!;
    expect(old.kind).toBe('Phone'); expect(old.outcome).toBe('done'); expect(old.source).toBe('soulseek');
    expect(Date.parse(old.finishedAt)).toBeGreaterThan(now - 10 * 60_000 - 15_000);
    expect(Date.parse(old.finishedAt)).toBeLessThan(now - 10 * 60_000 + 15_000);
    expect(Date.parse(fut.finishedAt)).toBeLessThan(Date.now() + 5_000);
    expect(fut.source).toBeNull();
  });

  // ---- the owner's story: "P" by JME downloaded on the phone ----

  test('a download the phone reported is found by Search, shows the blue "Streaming" badge and carries the tag', async () => {
    const before = await account();
    const r = await report({ artist: 'JME', title: 'P', album: 'Famous?', durationMs: 123000, path: fmPath('Music/JME/JME - P.flac'), source: 'soulseek', finishedAtMs: Date.now() - 1000 });
    expect(await r.json()).toEqual({ ok: true, known: true });
    expect(await account()).toBe(before + 1);
    await live('/search?q=' + encodeURIComponent('P JME'));
    // the song is the search's Top result now (25 Nov redesign), with the same badge and tag as its row had
    const hit = page.locator('.sr-hero.song', { has: page.locator('.sr-hero-title', { hasText: /^P$/ }) }).first();
    await expect(hit).toBeVisible({ timeout: 20_000 });
    // its one label says it plays from elsewhere than the library (4u6), with no Jellyfin mark; how it came in is the tag below
    await expect(hit.locator('.s-lb')).toHaveCount(1); await expect(hit.locator('.s-lb-i.jf')).toHaveCount(0);
    // the Top result card says how it came in, as its row used to
    await expect(hit.locator('.dl-tag')).toHaveText(RECENT, { timeout: 20_000 });
    // no second "Download" is offered for it in the same results
    await expect(page.locator('.track', { has: page.locator('.track-title', { hasText: /^P$/ }) }).getByRole('button', { name: /^Download$/ })).toHaveCount(0);
  });

  test('the player bar and Now Playing say it too, with the new wording, and the age ticks without the page being drawn again', async () => {
    await live('/search?q=' + encodeURIComponent('P JME'));
    const hit = page.locator('.sr-hero.song', { has: page.locator('.sr-hero-title', { hasText: /^P$/ }) }).first();
    await expect(hit).toBeVisible({ timeout: 20_000 });
    await hit.locator('.sr-go').click();
    await expect(page.locator('.bar-text b')).toHaveText('P', { timeout: 20_000 });
    await pause();
    // under the artist in the player card
    await expect(page.locator('.bar-text .dl-tag')).toHaveText(RECENT);
    expect(await page.locator('.bar-text small').first().innerText()).toBe('JME');
    await openNowPlaying();
    // the top line is the album (or what is playing), never the source: its chip says Streaming (owner, 12 Dec)
    await expect(page.locator('.ls-where')).not.toHaveText(/streaming|playing from/i);
    await expect(page.locator('.ls-chips .badge.cloud .ls-chip-main')).toHaveText('Streaming');
    await expect(page.locator('.ls-chips .badge.cloud')).toHaveCSS('color', 'rgb(109, 179, 255)');
    await expect(page.locator('.ls-names .dl-tag')).toHaveText(RECENT);
    await expect(page.locator('.upnext li.now .dl-tag')).toHaveText(RECENT);
    // one quiet line (a dot beside the words), not stacked: the queue lays its spans out in columns
    expect((await page.locator('.upnext li.now .dl-tag').boundingBox())!.height).toBeLessThan(22);
    // the Info panel names the source the same way
    await page.getByRole('tab', { name: 'Info' }).click();
    await expect(page.locator('.kv dt', { hasText: 'Source' }).locator('xpath=following-sibling::dd[1]')).toContainText('Streaming', { timeout: 20_000 });
    await page.getByRole('tab', { name: 'Up next' }).click();

    // the age ticks in the browser: paused, so nothing on the server changes, yet the words move on and the element is the same one
    const age = page.locator('.ls-names .dl-tag .dl-age');
    await age.evaluate((el) => { (el as any).__same = 1; });
    const t1 = await age.innerText();
    await expect.poll(async () => age.innerText(), { timeout: 15_000 }).not.toBe(t1);
    expect(await age.evaluate((el) => (el as any).__same)).toBe(1);
    expect(await age.innerText()).toMatch(/^(just now|\d+s ago)$/);
    // it does not move the line: the tag keeps its place while it ticks
    const box1 = await page.locator('.ls-names .dl-tag').boundingBox();
    await page.waitForTimeout(2200);
    const box2 = await page.locator('.ls-names .dl-tag').boundingBox();
    expect(Math.abs(box1!.y - box2!.y)).toBeLessThan(0.5);
    expect(Math.abs(box1!.height - box2!.height)).toBeLessThan(0.5);
    await closeNowPlaying();
  });

  test('the age label and the one hour window in the browser are the shared rule', async () => {
    const r = await page.evaluate(() => {
      const f = (window as any).flacieDl.ageLabel as (ms: number) => string | null;
      return [0, 4999, 5000, 59_999, 60_000, 61_000, 10 * 60_000, 3_599_999, 3_600_000, 3_600_001, 7 * 24 * 3600_000, -30_000, -60_000, -60_001].map((x) => f(x, false));
    });
    expect(r).toEqual(['just now', 'just now', '5s ago', '59s ago', '1 min ago', '1 min ago', '10 min ago', '59 min ago', null, null, null, 'just now', 'just now', null]);
    // a tag that reaches an hour goes away by itself (no server round trip): a stand-in 1 s short of the hour
    await page.evaluate(() => {
      const t = document.createElement('span');
      t.id = 'age-probe'; t.className = 'track-dl dl-tag ok';
      t.innerHTML = 'Recently downloaded · <time class="dl-age" data-age="3599000">59 min ago</time>';
      document.body.appendChild(t);
    });
    await expect(page.locator('#age-probe')).toBeHidden({ timeout: 10_000 });
    await page.evaluate(() => document.getElementById('age-probe')?.remove());
  });

  // ---- lists: a song downloaded minutes ago is tagged, one from 2 hours or a week ago and a plain library song are not ----

  test('lists: only the recent download is tagged; a download from two hours or a week ago is a normal library song', async () => {
    // an album's own page says nothing of a download that is in (4l8): its songs look alike; every other list still does
    await openAlbum(); await page.waitForTimeout(600); await expect(page.locator('.tracks .track .track-dl[data-dl="recent"]')).toHaveCount(0);
    for (const t of ['Velvet 9', 'Orbit 10']) await expect(row(t).locator('.dl-tag'), t).toHaveCount(0);
    // Lantern 12 failed two hours ago: no "Couldn't download"
    await expect(row('Lantern 12').locator('.dl-tag[data-dl="failed"]')).toHaveCount(0);
    const tag = await found('Harbour 11');
    await expect(tag).toHaveText(/^Recently downloaded · \d+ min ago$/);
    // written 5 minutes before the run started (global-setup.ts), so it is 5 + the minutes the run has taken by now
    const mins = Number(/(\d+) min ago/.exec(await tagText(tag))![1]);
    const setupAt = Number(require('fs').readFileSync(require('path').join(__dirname, '.pub-smoke', process.env.SMOKE_DATA || '.data-smoke', 'setup-at.txt'), 'utf8'));
    const expected = 5 + (Date.now() - setupAt) / 60_000;
    expect(mins).toBeGreaterThanOrEqual(Math.floor(expected) - 1);
    expect(mins).toBeLessThanOrEqual(Math.ceil(expected) + 1);
    // the same song in the Explore list, found by name
    await live('/search?q=' + encodeURIComponent('Harbour 11'));
    // the song is the search's Top result since the 25 Nov redesign; its card carries the line
    const top = page.locator('.sr-hero.song', { has: page.locator('.sr-hero-title', { hasText: /^Harbour 11$/ }) });
    await expect(top).toBeVisible({ timeout: 20_000 });
    await expect(top.locator('.dl-tag')).toHaveText(/^Recently downloaded · \d+ min ago$/);
    await live('/songs');
    await expect(page.locator('.tracks.virtual .track').first()).toBeVisible({ timeout: 20_000 });
    const songs = page.locator('.tracks.virtual .track', { has: page.locator('.track-title', { hasText: /^Harbour 11$/ }) });
    if (await songs.count()) await expect(songs.first().locator('.dl-tag')).toHaveText(/min ago$/);
    // Home: no tag on a shelf song unless it is recent (the shelves are the library's own songs)
    await live('/');
    await expect(page.locator('.shelf').first()).toBeVisible({ timeout: 20_000 });
    for (const tag of await page.locator('.shelf .dl-tag').allInnerTexts()) expect(tag.replace(/\s+/g, ' ')).toMatch(/^(Recently downloaded|Downloaded) · /);   // a card says it short
  });

  test('the queue: Up next tags the recent download, not the others', async () => {
    await openAlbum();
    await row('Velvet 9').locator('.track-main').click();
    await expect(page.locator('.bar-text b')).toHaveText('Velvet 9', { timeout: 20_000 });
    await pause();
    await expect(page.locator('.bar-text .dl-tag')).toHaveCount(0);       // the playing song is a plain library song
    await openNowPlaying();
    const autoplay = page.locator('.switch-row', { hasText: 'Add similar songs' }).locator('input');
    if (await autoplay.isChecked()) await autoplay.uncheck();            // an online catalog must not extend the queue while a spec looks at it
    // (songs Autoplay is still fetching show as pending rows: not the album's)
    await expect(page.locator('.upnext li.q-item:not(.q-played):not(.q-pending)')).toHaveCount(3, { timeout: 15_000 });
    await expect(qrow('Harbour 11').locator('.dl-tag')).toHaveText(/^Recently downloaded · \d+ min ago$/);
    await expect(qrow('Orbit 10').locator('.dl-tag')).toHaveCount(0);
    // (the Hi-Res check above starts a real Hi-Res fetch of Lantern 12: when it has finished by now it is rightly a recent download; nothing else)
    await expect(qrow('Lantern 12').locator('.dl-tag:not([data-dl="recent"])')).toHaveCount(0);
    await closeNowPlaying();
  });

  // ---- a download running now: its stage, in the list, the queue and the player card; then "Recently downloaded" ----

  test('a running download shows its stage live in the list, the queue and the player card, then turns into "Recently downloaded"', async () => {
    test.setTimeout(150_000);
    state.release = false; state.queued.length = 0;
    // songs of 45 s here: the usual ones are 3 s long, and on a slow machine Pause came when the next one was on already (30 Dec)
    await fetch(`${MOCK_TUNES}/__tunes?on=1`); await freshSongs(page);
    // a tall window: on a short page the last row's menu opens behind the player bar
    await page.setViewportSize({ width: 1280, height: 1000 });
    await openAlbum();
    await page.getByRole('button', { name: 'More for Lantern 12' }).click();
    await menuUp(page);
    await page.getByRole('menuitem', { name: 'More for this song' }).click();
    await page.getByRole('menuitem', { name: /Hi-Res version/ }).click();
    await page.getByRole('button', { name: 'Get Hi-Res' }).click();
    const listTag = row('Lantern 12').locator('.dl-tag');
    await expect(listTag).toHaveText(/^Downloading · /, { timeout: 20_000 });
    // it reaches the point where it waits for the peer (the mock holds the transfer)
    await expect(listTag).toHaveText('Downloading · Waiting for a peer…', { timeout: 40_000 });
    await expect(row('Lantern 12').locator('.track-dl')).toHaveCount(1);

    // in the queue and, once it is the song playing, in the player card
    await row('Velvet 9').locator('.track-main').click();
    await expect(page.locator('.bar-text b')).toHaveText('Velvet 9', { timeout: 20_000 });
    await pause();
    await openNowPlaying();
    await expect(qrow('Lantern 12').locator('.dl-tag')).toHaveText('Downloading · Waiting for a peer…');
    await qrow('Lantern 12').locator('.q-row').first().click();
    await expect(page.locator('.ls-names h2')).toHaveText('Lantern 12', { timeout: 10_000 });
    await pause();
    await expect(page.locator('.ls-names .dl-tag')).toHaveText('Downloading · Waiting for a peer…');
    await closeNowPlaying();
    await expect(page.locator('.bar-text b')).toHaveText('Lantern 12');
    await expect(page.locator('.bar-text .dl-tag')).toHaveText('Downloading · Waiting for a peer…');
    // under the artist, as for a Search result that says "Searching Soulseek…"
    expect(await page.locator('.bar-text small').first().innerText()).toBe('Brass Monkeys');
    const sub = await page.locator('.bar-text small').first().boundingBox(), tag = await page.locator('.bar-text .dl-tag').boundingBox();
    expect(tag!.y).toBeGreaterThanOrEqual(sub!.y + sub!.height - 1);

    // the transfer's own message already starts with "Downloading": it is shown as it is, the word is not said twice
    state.bytes = 10_000_000;
    await expect(page.locator('.bar-text .dl-tag')).toHaveText('Downloading 33%…', { timeout: 30_000 });
    expect(await page.locator('.bar-text .dl-tag').innerText()).not.toContain('Downloading · Downloading');

    // 1o8: how many are coming in now, on the row that opens them (3r8: in Settings, it was in the profile menu)
    await page.evaluate(() => (window as any).Blazor.navigateTo('/settings'));
    await expect(page.locator('.set-index').getByRole('link', { name: /^Downloads/ })).toContainText(/\d+ coming in/);

    // the transfer ends: the same song now says it was downloaded
    state.release = true; state.bytes = 0;
    // and the bar's second line says so for a moment (22 Dec, 3s5)
    await expect(page.locator('.player .bar-text .says')).toHaveText('Downloaded “Lantern 12”', { timeout: 60_000 });
    await expect(page.locator('.bar-text .dl-tag')).toHaveText(RECENT, { timeout: 60_000 });
    await expect(page.locator('.bar-text .dl-tag')).toHaveText(/^Recently downloaded · (just now|\d+s ago)$/);
    // asked of the file mover with the keys the user saved, and filed as "Artist - Title [Hi-Res].flac"
    expect(state.keys.has('slskd:' + KEY_SLSKD)).toBe(true);
    expect(state.keys.has('fm:' + KEY_FM)).toBe(true);
    expect(state.moves.some((m) => /Brass Monkeys - Lantern 12 \[Hi-Res\]\.flac$/.test(m.to))).toBe(true);
    const log = (await (await page.request.get('/api/downloads?limit=60', { headers: TOKEN })).json()).log as { label: string; outcome: string; source: string; kind: string }[];
    expect(log.some((l) => l.label.startsWith('Lantern 12') && l.outcome === 'done' && l.source === 'soulseek' && l.kind === 'Search')).toBe(true);
    // and the list row (a different component instance on another page) says the same after a fresh load
    await expect(await found('Lantern 12')).toHaveText(RECENT);
    await expect(await found('Harbour 11')).toHaveText(/min ago$/);
    // the usual 3 s songs again for the tests after this one
    await fetch(`${MOCK_TUNES}/__tunes?on=0`); await freshSongs(page, false);
  });


  // ---- Search "More music": a song the phone reported is no longer offered ----

  test('Search offers a catalog song to play, and once it is in the library (the phone reported it) it leaves the list: the library has it', async () => {
    await live('/search?q=' + encodeURIComponent('Report Me'));
    // (the song is also the Top result now, being named exactly what was typed: its row in the one Songs list, mixed with the library's since
    // 11 Dec, is the one to check)
    const more = page.getByRole('region', { name: 'Songs', exact: true }).locator('ul.tracks li.track', { has: page.locator('.track-title', { hasText: /^Report Me$/ }) });
    await expect(more).toBeVisible({ timeout: 20_000 });
    await expect(more.getByRole('button', { name: 'Play Report Me' }).last()).toBeEnabled();
    const r = await report({ artist: 'Aurora Vale', title: 'Report Me', album: 'Phantom Album', durationMs: 200000, path: fmPath('Aurora Vale/Aurora Vale - Report Me.flac'), source: 'soulseek' });
    expect(await r.json()).toEqual({ ok: true, known: true });
    // the page was not reloaded: the row goes (one list, each song once: owner, 10 Dec)
    await expect(more).toHaveCount(0, { timeout: 15_000 });
    // and a fresh search finds it among the library's songs, not under More music
    await live('/search?q=' + encodeURIComponent('Report Me'));
    // (as the Top result since the 25 Nov redesign: the library's own song, with its Streaming badge)
    // the library's copy is the Top result now (no source badge on search: one catalog, owner 11 Dec)
    const mine = page.locator('.sr-hero.song', { has: page.locator('.sr-hero-title', { hasText: /^Report Me$/ }) });
    await expect(mine).toBeVisible({ timeout: 20_000 });
    await expect(mine).not.toContainText('in your library', { ignoreCase: true });   // one catalog (4l0)
    await expect(page.locator('ul.tracks li.track', { has: page.locator('.track-title', { hasText: /^Report Me$/ }) })).toHaveCount(0);
  });

  // ---- More music: a song or album opens full screen first, nothing fetched until Download (owner, 7 Nov) ----

  test('an album opens full screen first, with its songs, and nothing downloads until Play', async () => {
    const fetchesBefore = state.queued.length;
    await live('/search?q=' + encodeURIComponent('Preview'));
    await page.getByRole('button', { name: 'Open Preview Album' }).click({ timeout: 20_000 });
    const sheet = page.getByRole('dialog', { name: 'Preview Album' });
    await expect(sheet).toBeVisible();
    await expect(sheet.getByRole('heading', { name: 'Preview Album' })).toBeVisible();
    await expect(sheet.getByText('Aurora Vale').first()).toBeVisible();
    await expect(sheet.locator('.tracks .track-title')).toHaveText(['Preview One', 'Preview Two'], { timeout: 15_000 });
    await expect(sheet.getByRole('button', { name: /^Play$/ })).toBeVisible();   // (Play, which saves it as it plays, since 10 Dec)
    expect(state.queued.length).toBe(fetchesBefore);   // opening it fetched nothing
    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);
    // (a song's title plays it since 10 Dec, saving it as it plays: owner, "…")
  });

  // ---- Autoplay: suggestions being fetched have rows of their own, then they are ordinary tagged rows ----

  test('Autoplay lists: a suggestion being fetched says "Downloading · ...", in the "up next after this" list and in the autoplay part of the queue, then "Recently downloaded"', async () => {
    test.setTimeout(240_000);
    state.release = false; state.bytes = 0; state.suggest = FETCH_ALL.slice(0, 3);
    await page.request.post('/api/settings', { headers: JSONH, data: '{"prefetch":true}' });
    await page.setViewportSize({ width: 1280, height: 1000 });
    await live('/artist/Aurora%20Vale');
    await page.getByRole('link', { name: /Aurora Album 1/ }).first().click();
    await expect(page.locator('.tracks .track')).toHaveCount(4, { timeout: 20_000 });
    // Autoplay on (a first song, then the switch), then the last song of the album starts: nothing is queued after it, so Autoplay's list is what comes next
    await row('Velvet 1').locator('.track-main').click();
    await expect(page.locator('.bar-text b')).toHaveText('Velvet 1', { timeout: 20_000 });
    await pause();
    await openNowPlaying();
    const autoplay = page.locator('.switch-row', { hasText: 'Add similar songs' }).locator('input');
    if (!(await autoplay.isChecked())) await autoplay.check();
    await closeNowPlaying();
    // (a pressed song leaves the ones before it in Up next, 4z9; one played from this list does not come again, 5a1: so each is pressed once, the last one last)
    const names = (await page.locator('.tracks .track .track-title').allInnerTexts()).map((x) => x.trim()).slice(1, 4);
    for (const name of names) {
      await row(name).locator('.track-main').click();
      await expect(page.locator('.bar-text b')).toHaveText(name, { timeout: 20_000 });
      await pause();
    }
    await openNowPlaying();
    const pending = page.locator('.upnext li.q-pending');
    // the three suggestions the catalog gave and the library lacks are being fetched: a row each, saying so, under the divider
    await expect(pending).toHaveCount(3, { timeout: 60_000 });
    await expect(page.locator('.upnext .q-divider', { hasText: 'Autoplay · up next after this' })).toBeVisible();
    for (const t of FETCH_ALL.slice(0, 3)) await expect(pending.filter({ has: page.locator('b', { hasText: new RegExp(`^${t}$`) }) }).locator('.dl-tag')).toHaveText(/^Downloading/);
    for (let i = 0; i < 3; i++) await expect(pending.nth(i).locator('.dl-tag')).toHaveText(/^Downloading · (Waiting for a peer|Searching Soulseek)…$/, { timeout: 60_000 });   // (a transfer that gets no bytes is searched for again after a while, so the three stand at different steps; the steps one by one are the test of a running download above)
    // a transfer's own "Downloading 33%…" is shown as it is
    state.bytes = 10_000_000;
    for (let i = 0; i < 3; i++) await expect(pending.nth(i).locator('.dl-tag')).toHaveText('Downloading 33%…', { timeout: 30_000 });
    // they land: no placeholder is left, each is an ordinary row of the list with "Recently downloaded"
    state.release = true; state.bytes = 0;
    await expect(pending).toHaveCount(0, { timeout: 90_000 });
    // (two landing at the same moment both stay: the library is rebuilt one arrival at a time, see DownloadedLibraryTests)
    for (const t of FETCH_ALL.slice(0, 3)) await expect(qrow(t).locator('.dl-tag'), t).toHaveText(RECENT, { timeout: 20_000 });

    // the autoplay part of the queue: the queue ran out, Autoplay's songs follow, each with its own tag. Autoplay goes on going by the song the person
    // chose, not by its own picks (owner, 12 Nov: "…"; AutoplaySpread.Lead), and that song's suggestions have landed: nothing new is
    // being fetched, so no "Downloading" row is left
    await page.getByRole('button', { name: 'Next', exact: true }).first().click();
    await pause();
    await expect(page.locator('.upnext .q-divider', { hasText: 'Autoplay · similar to what you were playing' })).toBeVisible({ timeout: 20_000 });
    // (played or still to come: the test's songs last three seconds, on a slow machine the three have already been on, 31 Dec)
    await expect(page.locator('.upnext li.q-item:not(.q-pending) .dl-tag').first()).toHaveText(RECENT);
    await page.waitForTimeout(3000);
    await expect(pending).toHaveCount(0);
    state.release = true;
    await page.request.post('/api/settings', { headers: JSONH, data: '{"prefetch":false}' });
    await closeNowPlaying();
  });

  // ---- narrow places: the short form, and the age is never the part that is cut ----

  test('narrow places say "Downloaded · 4m ago": the player bar on a phone, cards; the age is never cut off', async () => {
    // the one function the browser uses (the server's twin is DownloadTags.AgeLabel / DownloadTagStatus.Text)
    const t = await page.evaluate(() => {
      const f = (window as any).flacieDl.tagText as (ms: number, compact: boolean) => string | null;
      return [f(0, true), f(12_000, true), f(240_000, true), f(240_000, false), f(12_000, false), f(0, false), f(3_599_999, true), f(3_600_000, true), f(3_600_001, false)];
    });
    expect(t).toEqual(['Downloaded · just now', 'Downloaded · 12s ago', 'Downloaded · 4m ago', 'Recently downloaded · 4 min ago', 'Recently downloaded · 12s ago', 'Recently downloaded · just now', 'Downloaded · 59m ago', null, null]);

    // a card (Home shelves, album cards) is narrow whatever the window: a tag in one says it short even at 1280 px
    await page.evaluate(() => {
      const c = document.createElement('div');
      c.className = 'card'; c.id = 'card-probe'; c.style.width = '150px';
      c.innerHTML = '<span class="track-dl dl-tag ok"><i></i><span class="dl-tag-text"><span class="dl-pre" data-full="Recently downloaded" data-compact="Downloaded">Recently downloaded</span><span class="dl-dot"> · </span><time class="dl-age" data-age="240000">4 min ago</time></span></span>';
      document.body.appendChild(c);
      (window as any).flacieDl.tick();
    });
    await expect(page.locator('#card-probe .dl-tag')).toHaveText('Downloaded · 4m ago');
    await page.evaluate(() => document.getElementById('card-probe')?.remove());

    // the phone-wide player bar and list row of a real tag
    // (by the artist: a search for the song alone shows it only as the Top result, which the list under it leaves out since 25 Nov)
    await live('/search?q=' + encodeURIComponent('JME'));
    const hit = page.locator('ol.tracks li.track', { has: page.locator('.track-title', { hasText: /^P$/ }) }).first();
    await expect(hit.locator('.dl-tag')).toHaveText(RECENT, { timeout: 20_000 });
    await hit.locator('.track-main').click();
    await expect(page.locator('.bar-text b')).toHaveText('P', { timeout: 20_000 });
    await pause();
    await expect(page.locator('.bar-text .dl-tag')).toHaveText(RECENT);       // room: the full words
    await page.setViewportSize({ width: 420, height: 800 });
    const compact = /^Downloaded · (just now|\d+s ago|\d+m ago)$/;
    await expect(page.locator('.bar-text .dl-tag')).toHaveText(compact, { timeout: 10_000 });
    await expect(hit.locator('.dl-tag')).toHaveText(compact);
    // the age is whole: inside the column it sits in, to the end of its text
    const age = await page.locator('.bar-text .dl-age').boundingBox(), col = await page.locator('.bar-text').boundingBox();
    expect(age!.width).toBeGreaterThan(10);
    expect(age!.x + age!.width).toBeLessThanOrEqual(col!.x + col!.width + 1);
    const clipped = await page.locator('.bar-text .dl-age').evaluate((el) => el.scrollWidth > el.clientWidth + 1);
    expect(clipped).toBe(false);
    await page.setViewportSize({ width: 1280, height: 720 });
    await expect(page.locator('.bar-text .dl-tag')).toHaveText(RECENT, { timeout: 10_000 });
  });

  // ---- the limit on reports (last: it uses the hour's quota up) ----

  test('POST /api/downloaded: at most 200 reports an hour per user', async ({}, info) => {
    test.setTimeout(180_000);   // 230 reports one after another: more than the default half minute on a busy machine (the page was closed under it)
    // its own account (the mock's listener), so spending the hour's 200 never leaves the tests above (or their retries) with a 429 (5 Dec)
    const LISTENER = { 'X-Emby-Token': 'mock-token-listener', 'content-type': 'application/json' };
    const send = (title: string) => page.request.post('/api/downloaded', { headers: LISTENER, data: JSON.stringify({ artist: 'Limit Test', title }) });
    let first429 = -1, ok = 0;
    for (let i = 0; i < 230; i++) {
      const r = await send('Limit ' + i);
      if (r.status() === 429) { first429 = i; break; }
      expect(r.status()).toBe(200);
      ok++;
    }
    expect(first429).toBeGreaterThanOrEqual(0);
    // exactly 200 taken in this hour (the server counts per account and the run starts it afresh; a retry finds some already spent)
    if (info.retry === 0) expect(ok).toBe(200); else expect(ok).toBeLessThanOrEqual(200);
    expect((await send('Still over')).status()).toBe(429);
  });
});
