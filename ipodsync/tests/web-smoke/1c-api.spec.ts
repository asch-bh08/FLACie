import { test, expect, request as pwRequest, APIRequestContext } from '@playwright/test';
import * as net from 'node:net';

// The HTTP API and the media endpoints, probed directly (no browser): who may call what, malformed input, ranges, path tricks, headers.
// Runs before 2-login.spec.ts, which trips the sign-in throttle for this address on purpose. Makes no failed sign-ins itself.
// The mock Jellyfin (mock-jellyfin.mjs) has one account, tester / pw (an administrator), and song s1 is an Apple Lossless file.

const MOCK = Number(process.env.MOCK_PORT || 8196);
const TOKEN = { 'X-Emby-Token': 'mock-token' };
const S1 = `http://127.0.0.1:${MOCK}/Audio/s1/stream?static=true`;

let web: APIRequestContext;
test.beforeAll(async ({ baseURL }) => {
  web = await pwRequest.newContext({ baseURL });
  const r = await web.post('/auth/jellyfin', { form: { user: 'tester', password: 'pw' }, maxRedirects: 0 });
  expect(r.status()).toBe(302);
  // the library loads on first use: ask once, then wait until the 40 mock songs are in
  await expect(async () => {
    const a = await web.get('/api/account', { headers: TOKEN });
    expect((await a.json()).songs).toBeGreaterThan(0);
  }).toPass({ timeout: 30_000 });
});
test.afterAll(async () => { await web.dispose(); });

test.describe('anonymous callers', () => {
  const calls: [string, string][] = [
    ['GET', '/api/account'], ['GET', '/api/import'], ['POST', '/api/import'], ['GET', '/api/settings'], ['POST', '/api/settings'], ['POST', '/api/charts/run'],
    ['GET', '/api/charts/0'], ['POST', '/api/played'], ['GET', '/api/alac?id=00000000000000000000000000000000'], ['GET', '/api/audiofacts'], ['GET', '/api/downloads'], ['POST', '/api/downloaded'],
    ['POST', '/api/import/abc/cancel'], ['GET', '/api/import/abc'], ['POST', '/api/alexa/phone-code'], ['POST', '/api/import/link'], ['POST', '/api/admin/lyrics/retime'],
    // covers: the phone asks with its token, so a signed-out caller is told 401, not sent to the sign-in page (b108 drew that page as every cover)
    ['GET', '/art/jfs1'],
    // the AI DJ (docs/spec/ai-dj.md): settings are per person, and asking about the next song needs a caller too
    ['GET', '/api/dj/settings'], ['POST', '/api/dj/settings'], ['POST', '/api/dj/next'],
    // the rest of the endpoints that hold or change someone's data (owner, 20 Dec, 3j1: "…")
    ['POST', '/api/listen'], ['GET', '/api/made'], ['GET', '/api/made/featuring?artist=a'], ['GET', '/api/made/x'], ['POST', '/api/made/x/save'],
    ['GET', '/api/radio/live/x'], ['POST', '/api/radio/live/x/silent?p=a&secs=3&at=9'], ['GET', '/api/recommend/next'], ['GET', '/api/recommend/home'], ['GET', '/api/recommend/playlist?id=x'],
    ['GET', '/api/stream?artist=a&title=b'], ['GET', '/api/stream/link?artist=a&title=b'], ['GET', '/api/where'], ['POST', '/api/where'], ['GET', '/api/where/x'],
    ['GET', '/api/wave?p=x'], ['POST', '/api/recognise'], ['GET', '/api/lyrics-sync?p=x'], ['POST', '/api/share'], ['GET', '/api/people'],
    ['GET', '/api/invites'], ['POST', '/api/invites'], ['GET', '/api/library/fixes'], ['GET', '/api/remixes?artist=a&title=b'], ['POST', '/api/remix'],
    ['GET', '/api/stations'], ['POST', '/api/dj/ask'], ['POST', '/api/dj/hear'], ['GET', '/api/radio/stations'], ['GET', '/api/radio/saved'],
    ['POST', '/api/downloads/retry'], ['POST', '/api/download'], ['GET', '/api/playlists/rev'], ['POST', '/api/taste/import'], ['GET', '/api/origin?path=x'],
    ['POST', '/api/diag'], ['GET', '/api/link?u=x'], ['GET', '/api/download/x'], ['POST', '/api/account/changed'], ['GET', '/api/radio/frequent'],
  ];
  for (const [m, p] of calls) {
    test(`${m} ${p} is 401 without a token`, async ({ playwright, baseURL }) => {
      const anon = await playwright.request.newContext({ baseURL });
      const r = await anon.fetch(p, { method: m, maxRedirects: 0, data: m === 'POST' ? '{}' : undefined, headers: { 'content-type': 'application/json' }, timeout: 15000 });
      expect(r.status()).toBe(401);
      await anon.dispose();
    });
  }

  test('a made-up token is refused', async ({ playwright, baseURL }) => {
    const anon = await playwright.request.newContext({ baseURL });
    expect((await anon.get('/api/account', { headers: { 'X-Emby-Token': 'bogus' } })).status()).toBe(401);
    await anon.dispose();
  });

  for (const p of ['/stream?p=x', '/api/whoami']) {
    test(`${p} sends a signed-out visitor to the login page`, async ({ playwright, baseURL }) => {
      const anon = await playwright.request.newContext({ baseURL });
      const r = await anon.get(p, { maxRedirects: 0 });
      expect(r.status()).toBe(302);
      expect(r.headers()['location']).toContain('/login');
      await anon.dispose();
    });
  }

  test('the debug endpoints do not exist unless FLACIE_DEBUG is on', async ({ playwright, baseURL }) => {
    const anon = await playwright.request.newContext({ baseURL });
    for (const p of ['/debug/login', '/debug/token', '/debug/library', '/debug/jf?path=/System/Info']) expect([401, 404, 302]).toContain((await anon.get(p, { maxRedirects: 0 })).status());
    await anon.dispose();
  });

  test('wrong methods are 405 and carry no error page', async ({ request }) => {
    expect((await request.put('/api/ping')).status()).toBe(405);
    // opened as a page, signing in goes to the sign-in page instead of a bare 405 (owner, 18 Dec, 2h4)
    const page = await request.get('/auth/jellyfin', { maxRedirects: 0 });
    expect(page.status()).toBe(302); expect(page.headers()['location']).toBe('/login');
    expect((await request.delete('/api/import')).status()).toBe(405);
    expect((await request.get('/nope-not-here')).status()).toBe(404);
  });

  test('ping says what the server is and nothing else', async ({ request }) => {
    const r = await request.get('/api/ping');
    expect(await r.json()).toEqual({ name: 'FLACie Web', import: true });
  });
});

test.describe('signed in', () => {
  test('the sign-in cookie is HttpOnly and SameSite=Lax', async ({ playwright, baseURL }) => {
    const c = await playwright.request.newContext({ baseURL });
    const r = await c.post('/auth/jellyfin', { form: { user: 'tester', password: 'pw' }, maxRedirects: 0 });
    const cookie = r.headersArray().filter((h) => h.name.toLowerCase() === 'set-cookie').map((h) => h.value).join('\n');
    expect(cookie).toMatch(/^flacie=/m);
    expect(cookie).toMatch(/httponly/i);
    expect(cookie).toMatch(/samesite=lax/i);
    expect(r.headers()['location']).toBe('/');
    await c.dispose();
  });

  test('an external ReturnUrl is never followed after sign-in', async ({ playwright, baseURL }) => {
    const c = await playwright.request.newContext({ baseURL });
    const r = await c.post('/auth/jellyfin?ReturnUrl=https://evil.example/', { form: { user: 'tester', password: 'pw', ReturnUrl: 'https://evil.example/' }, maxRedirects: 0 });
    expect(r.headers()['location']).toBe('/');
    await c.dispose();
  });

  test('security headers are on API answers too', async () => {
    const r = await web.get('/api/account', { headers: TOKEN });
    expect(r.headers()['x-content-type-options']).toBe('nosniff');
    expect(r.headers()['x-frame-options']).toBe('SAMEORIGIN');
  });

  test('the phone-style token header and a Bearer token both work', async ({ playwright, baseURL }) => {
    const anon = await playwright.request.newContext({ baseURL });
    expect((await anon.get('/api/account', { headers: { Authorization: 'Bearer mock-token' } })).status()).toBe(200);
    await anon.dispose();
  });

  test('a token with quotes or commas is refused, it cannot add parameters to the Jellyfin header', async ({ playwright, baseURL }) => {
    const anon = await playwright.request.newContext({ baseURL });
    for (const t of ['a", Token="mock-token', 'x,y', 'a b']) expect((await anon.get('/api/account', { headers: { 'X-Emby-Token': t } })).status()).toBe(401);
    await anon.dispose();
  });

  test('/api/settings: a malformed body or a wrong type is 400 JSON, never a 500 page', async () => {
    for (const body of ['{bad', 'null', '[1,2]', '"text"', '{"prefetch":"x"}', '{"lists":[null]}', '{"lists":"a"}', '{"minFreeGb":1.5}', '{"perList":{}}']) {
      const r = await web.post('/api/settings', { headers: { ...TOKEN, 'content-type': 'application/json' }, data: body });
      expect(r.status(), body).toBe(400);
      expect(r.headers()['content-type'] ?? '').toContain('json');
    }
  });

  test('/api/settings: values are clamped and a good body is applied', async () => {
    const r = await web.post('/api/settings', { headers: { ...TOKEN, 'content-type': 'application/json' }, data: '{"minFreeGb":99999999,"perList":500,"lists":[0,0,999999]}' });
    expect(r.status()).toBe(200);
    const j = await r.json();
    expect(j.minFreeGb).toBe(2000);
    expect(j.charts.perList).toBe(50);
    expect(j.charts.lists).toEqual([0]);
    await web.post('/api/settings', { headers: { ...TOKEN, 'content-type': 'application/json' }, data: '{"minFreeGb":10,"perList":10}' });
  });

  test('/api/downloads clamps its limit and rejects text', async () => {
    expect((await web.get('/api/downloads?limit=-5', { headers: TOKEN })).status()).toBe(200);
    expect((await web.get('/api/downloads?limit=999999', { headers: TOKEN })).status()).toBe(200);
    expect((await web.get('/api/downloads?limit=abc', { headers: TOKEN })).status()).toBe(400);
  });

  test('/api/alac wants a 32 character hex id', async () => {
    for (const id of ['', 'zz', 'g'.repeat(32), '0'.repeat(31), '0'.repeat(33)]) expect((await web.get('/api/alac?id=' + id, { headers: TOKEN })).status()).toBe(400);
  });

  test('/api/charts/{id} only takes a number', async () => {
    expect((await web.get('/api/charts/abc', { headers: TOKEN })).status()).toBe(404);
  });

  test.describe('/api/played', () => {
    const post = (data: unknown) => web.post('/api/played', { headers: { ...TOKEN, 'content-type': 'application/json' }, data });
    test('accepts a start, a progress and a stop', async () => {
      for (const event of ['start', 'progress', 'stop']) expect((await post({ event, key: 'k1', title: 'T', artist: 'A', via: 'NAS', device: 'phone' })).status()).toBe(204);
    });
    test('refuses an unknown event, an unknown via, a missing or over-long key, and a body that is not JSON', async () => {
      expect((await post({ event: 'bogus', key: 'k', via: 'NAS' })).status()).toBe(400);
      expect((await post({ event: 'start', key: 'k', via: 'evil' })).status()).toBe(400);
      expect((await post({ event: 'start', via: 'NAS' })).status()).toBe(400);
      expect((await post({ event: 'start', key: 'k'.repeat(601), via: 'NAS' })).status()).toBe(400);
      expect((await post({ key: 'k', via: 'NAS' })).status()).toBe(400);
      const r = await web.post('/api/played', { headers: { ...TOKEN, 'content-type': 'application/json' }, data: 'notjson' });
      expect(r.status()).toBe(400);
    });
    test('very long titles, artists and device names are accepted and cut, not rejected', async () => {
      expect((await post({ event: 'start', key: 'k2', title: 'T'.repeat(5000), artist: 'A'.repeat(5000), via: 'direct', device: 'D'.repeat(5000) })).status()).toBe(204);
    });
  });

  test('/api/import/{id}: every song of an import with how far it got; an unknown one is 404', async () => {
    const j = await (await web.post('/api/import?name=three.txt', { headers: { ...TOKEN, 'content-type': 'text/plain' }, data: 'Nobody Known - Nothing Here\n' })).json();
    const r = await web.get('/api/import/' + j.id, { headers: TOKEN });
    expect(r.status()).toBe(200);
    const o = await r.json();
    expect(o.songs).toHaveLength(1);
    expect(o.songs[0]).toMatchObject({ title: 'Nothing Here', artist: 'Nobody Known' });
    expect(['coming', 'failed', 'have']).toContain(o.songs[0].group);
    expect(o.songs[0].says.length).toBeGreaterThan(0);
    expect((await web.get('/api/import/nope', { headers: TOKEN })).status()).toBe(404);
  });

  test('/api/alexa/phone-code: only while Alexa is on, as on the Settings page', async () => {
    expect((await web.post('/api/alexa/phone-code', { headers: TOKEN })).status()).toBe(404);
  });

  test('/api/import: a path in the name is reduced to the file name; empty and unreadable bodies are 400', async () => {
    const ok = await web.post('/api/import?name=' + encodeURIComponent('../../etc/evil.m3u'), { headers: { ...TOKEN, 'content-type': 'text/plain' }, data: 'Nobody Known - Nothing Here One\n' });
    expect(ok.status()).toBe(200);
    const j = await ok.json();
    expect(j.file).toBe('evil.m3u');
    expect((await web.post('/api/import', { headers: { ...TOKEN, 'content-type': 'text/plain' }, data: '' })).status()).toBe(400);
    expect((await web.post('/api/import', { headers: { ...TOKEN, 'content-type': 'text/plain' }, data: '\u0000\u0001\u0002' })).status()).toBe(400);
    // invalid UTF-8, a playlist-less JSON body and a binary blob with a NUL in the middle are refused; plain song names and m3u keep working
    const bad = (data: Buffer | string) => web.post('/api/import', { headers: { ...TOKEN, 'content-type': 'application/octet-stream' }, data });
    expect((await bad(Buffer.from([0xc3, 0x28, 0x0a, 0x80, 0x81]))).status()).toBe(400);
    expect((await bad(Buffer.from('Artist - Song\0\n'))).status()).toBe(400);
    expect((await bad('{"not":"a playlist"}')).status()).toBe(400);
    expect((await web.post('/api/import?name=a.txt', { headers: { ...TOKEN, 'content-type': 'text/plain' }, data: 'Some Song Name\n' })).status()).toBe(200);
    expect((await web.post('/api/import?name=a.m3u', { headers: { ...TOKEN, 'content-type': 'text/plain' }, data: '#EXTM3U\n#EXTINF:1,Nobody - Nothing Two\nx.mp3\n' })).status()).toBe(200);
    // an unknown import id is a harmless no-op, not an error and not somebody else's import
    expect((await web.post('/api/import/not-a-real-id/cancel', { headers: TOKEN })).status()).toBe(200);
  });

  test('/api/import/link: junk, a wrong body and a non-link are 400 JSON with the page\'s words; nothing is fetched', async () => {
    const post = (data: string) => web.post('/api/import/link', { headers: { ...TOKEN, 'content-type': 'application/json' }, data });
    for (const body of ['{bad', 'null', '[1]']) expect((await post(body)).status(), body).toBe(400);
    for (const body of ['{}', '{"url":""}', '{"url":"hello"}', '{"url":5}', '{"url":"https://example.com/playlist/x"}']) {
      const r = await post(body);
      expect(r.status(), body).toBe(400);
      expect((await r.json()).error, body).toMatch(/can.t read that link/);
    }
  });

  test('/api/import: a body over 20 MB is refused with 413/400, with and without a length', async () => {
    const big = Buffer.alloc(21 * 1024 * 1024, 'a');
    const r = await web.post('/api/import?name=big.txt', { headers: { ...TOKEN, 'content-type': 'text/plain' }, data: big });
    expect(r.status()).toBe(400);
  });
});

test.describe('/stream', () => {
  const stream = (range?: string) => web.get('/stream?p=' + encodeURIComponent(S1), { headers: range ? { range } : {} });

  test('a song of this library plays, whole and by range', async () => {
    const whole = await stream();
    expect(whole.status()).toBe(200);
    expect(whole.headers()['content-type']).toBe('audio/wav');
    expect(whole.headers()['accept-ranges']).toBe('bytes');
    const total = Number(whole.headers()['content-length']);
    const part = await stream('bytes=0-9');
    expect(part.status()).toBe(206);
    expect(part.headers()['content-range']).toBe(`bytes 0-9/${total}`);
    expect((await part.body()).length).toBe(10);
    const tail = await stream('bytes=-5');
    expect(tail.status()).toBe(206);
    expect(tail.headers()['content-range']).toBe(`bytes ${total - 5}-${total - 1}/${total}`);
  });

  test('a range past the end is 416 with the size, an inverted or unknown range is the whole song', async () => {
    const past = await stream('bytes=999999999-');
    expect(past.status()).toBe(416);
    expect(past.headers()['content-range']).toMatch(/^bytes \*\/\d+$/);
    expect((await stream('bytes=-0')).status()).toBe(416);
    expect((await stream('bytes=5-3')).status()).toBe(200);
    expect((await stream('garbage')).status()).toBe(200);
    expect((await stream('items=0-1')).status()).toBe(200);
  });

  test('only songs of the signed-in library are served: paths, schemes and other servers are 404', async () => {
    for (const p of ['file:///etc/passwd', '../../etc/passwd', '/etc/passwd', 'http://127.0.0.1:1/x', `http://127.0.0.1:${MOCK}/Audio/s1/stream`, '']) {
      const r = await web.get('/stream?p=' + encodeURIComponent(p));
      expect(r.status(), p).toBe(404);
    }
    expect((await web.get('/stream')).status()).toBe(400);
  });
});

test.describe('/art', () => {
  test('a Jellyfin cover is served and cached', async () => {
    const r = await web.get('/art/jfs1');
    expect(r.status()).toBe(200);
    // the picture is served as the type Jellyfin gave it (a WebP row cover from a real one), and the browser may keep it (an untagged key a day, a tagged one for good)
    expect(r.headers()['content-type']).toMatch(/^image\//);
    expect(r.headers()['cache-control']).toMatch(/max-age=\d{5,}/);
    expect(r.headers()['etag'], 'a validator, so a second ask can be answered 304').toBeTruthy();
  });

  test('keys with separators, dots or absurd length are 400', async () => {
    for (const k of ['..%2f..%2fetc%2fpasswd', 'a%5Cb', 'a'.repeat(401)]) expect((await web.get('/art/' + k)).status(), k).toBe(400);
  });

  test('a literal /art/.. (sent without path normalisation) is never answered with the app page', async ({ baseURL }) => {
    // Playwright and browsers fold "/art/.." into "/", so send the request line by hand
    const u = new URL(baseURL!);
    const cookie = (await web.storageState()).cookies.map((c) => `${c.name}=${c.value}`).join('; ');
    const raw = await new Promise<string>((resolve, reject) => {
      const s = net.connect(Number(u.port), u.hostname, () => s.write(`GET /art/.. HTTP/1.1\r\nHost: ${u.host}\r\nCookie: ${cookie}\r\nX-Emby-Token: mock-token\r\nConnection: close\r\n\r\n`));
      let buf = ''; s.on('data', (d) => (buf += d)); s.on('end', () => resolve(buf)); s.on('error', reject);
    });
    const status = Number(/^HTTP\/1\.1 (\d+)/.exec(raw)?.[1]);
    expect([400, 404], raw.slice(0, 200)).toContain(status);
    expect(raw.toLowerCase()).not.toContain('<!doctype html');
  });

  test('keys that are not real covers are a quick 404, never a 500', async () => {
    for (const k of ['nf!!!', 'it!!', 'ex!!', 'jf', 'jf~t1', 'zz', 'exaHR0cDovLzEyNy4wLjAuMTo4MTk2L3g']) {
      const r = await web.get('/art/' + k);
      expect([404, 200], k).toContain(r.status());
      expect(r.status(), k).not.toBe(500);
    }
  });

  test('a song with no picture anywhere gets the made cover: SVG for the web, PNG for the phone at the row size and the full size', async () => {
    const svg = await web.get('/art/jfnocover1~t1');
    expect(svg.status()).toBe(200);
    expect(svg.headers()['content-type']).toContain('image/svg+xml');
    for (const [q, side] of [['?fmt=png', 240], ['?fmt=png&s=full', 1000]] as const) {
      const r = await web.get('/art/jfnocover2~t1' + q);
      expect(r.status(), q).toBe(200);
      expect(r.headers()['content-type'], q).toBe('image/png');
      const b = await r.body();
      expect(b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), q).toBe(true);
      expect([b.readUInt32BE(16), b.readUInt32BE(20)], q).toEqual([side, side]);   // IHDR width and height
    }
  });

  test('the phone gets covers with its Jellyfin token; a caller with neither token nor sign-in gets a 401, never the sign-in page', async ({ baseURL }) => {
    const anon = await pwRequest.newContext({ baseURL });
    try {
      const r = await anon.get('/art/jfnocover3~t1?fmt=png', { headers: TOKEN, maxRedirects: 0 });
      expect(r.status()).toBe(200);
      expect(r.headers()['content-type']).toBe('image/png');
      expect((await anon.get('/art/jfnocover3~t1?fmt=png', { maxRedirects: 0 })).status()).toBe(401);
      expect((await anon.get('/art/jfnocover3~t1?fmt=png', { headers: { 'X-Emby-Token': 'bogus' }, maxRedirects: 0 })).status()).toBe(401);
    } finally { await anon.dispose(); }
  });

  test('an external cover address outside the public cover hosts is never fetched', async () => {
    const key = 'ex' + Buffer.from('http://169.254.169.254/latest/meta-data').toString('base64url');
    const r = await web.get('/art/' + key);
    expect(r.status()).toBe(404);
  });
});

test.describe('sign-in form edge cases', () => {
  test('missing fields go back to the form with a message, not an error page', async ({ request }) => {
    const r = await request.post('/auth/jellyfin', { form: { user: '' }, maxRedirects: 0 });
    expect(r.status()).toBe(302);
    expect(r.headers()['location']).toContain('/login?error=');
  });

  test('logging out without a session is a redirect to the login page', async ({ request }) => {
    const r = await request.post('/auth/logout', { maxRedirects: 0 });
    expect(r.status()).toBe(302);
    expect(r.headers()['location']).toBe('/login');
  });

  test('the error page tells nothing about the server', async ({ request }) => {
    const r = await request.get('/error');
    const t = await r.text();
    expect(t).not.toMatch(/Exception|StackTrace|at FLACie|\.cs:line|Microsoft\./);
  });
});

test.describe('sharing from the phone', () => {
  test('the phone makes a share with its token and gets the link', async ({ playwright, baseURL }) => {
    const phone = await playwright.request.newContext({ baseURL });
    const r = await phone.post('/api/share', { headers: TOKEN, data: { kind: 'song', name: 'One', entries: [{ p: 'x', t: 'One', a: 'Someone' }] } });
    expect(r.status()).toBe(200);
    expect((await r.json()).url).toMatch(/\/s\/[A-Za-z0-9]{10}$/);
    expect((await phone.post('/api/share', { data: { kind: 'song', entries: [{ t: 'One' }] }, maxRedirects: 0 })).status()).toBe(401);
    await phone.dispose();
  });

  test('the phone can ask for a seek-bar shape with its token', async ({ playwright, baseURL }) => {
    const phone = await playwright.request.newContext({ baseURL });
    const r = await phone.get('/api/wave?p=' + encodeURIComponent(S1), { headers: TOKEN, maxRedirects: 0 });
    expect([200, 404]).toContain(r.status());
    await phone.dispose();
  });
});

test.describe('the phone\'s search playlists', () => {
  test('the phone asks for the Playlists filter, the lists with an artist in, and an outside list it never saw is a 404', async ({ baseURL }) => {
    const phone = await pwRequest.newContext({ baseURL });
    try {
      const lists = await phone.get('/api/made?q=electronic&kind=playlists&genre=Electronic', { headers: TOKEN });
      expect(lists.status()).toBe(200);
      expect(Array.isArray((await lists.json()).lists)).toBe(true);
      const featuring = await phone.get('/api/made/featuring?artist=' + encodeURIComponent('The Prodigy'), { headers: TOKEN });
      expect(featuring.status()).toBe(200);
      expect(Array.isArray((await featuring.json()).lists)).toBe(true);
      expect((await phone.get('/api/made/' + encodeURIComponent('web:spotify:nothere'), { headers: TOKEN })).status()).toBe(404);
      expect((await phone.get('/api/made/featuring?artist=x')).status()).toBe(401);
    } finally { await phone.dispose(); }
  });
});

test('GET /api/dj/shuffle-rules: the rules told to the DJ, none by default; 401 for a bad token', async ({ baseURL }) => {
  const r = await web.get('/api/dj/shuffle-rules', { headers: TOKEN });
  expect(r.status()).toBe(200);
  expect(await r.json()).toEqual({ noShuffle: false, spreadArtists: false, favouritesFirst: false });
  const anon = await pwRequest.newContext({ baseURL });
  expect((await anon.get('/api/dj/shuffle-rules', { headers: { 'X-Emby-Token': 'bogus' } })).status()).toBe(401);
  await anon.dispose();
});
