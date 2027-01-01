import { test, expect, Page } from '@playwright/test';
import http from 'node:http';
import { signIn } from './sharp-helpers';

// 4x1: an album with songs on their way, on the smallest phone, a phone and a wide window, also with big text (200 % at 360): its rows are whole and none lies over another, and a
// pressed missing song plays. 4w3: opening an album page and Now Playing asks nothing of any address but FLACie's own, so a browser has no reason to ask for
// permission to reach the local network. The stand-in catalogue and download stack run in here (as in 1o0-album-whole.spec.ts).
const FM = Number(process.env.FM_PORT || 8197);
const song = (n: number, title: string) => ({ id: 8800 + n, title, duration: 200, track_position: n, disk_number: 1, artist: { name: 'Brass Monkeys' }, album: { id: 8800, title: 'Brass Album 1' } });
const SONGS = ['Velvet 9', 'Copper Rain', 'Orbit 10', 'Harbour 11', 'Lantern 12', 'Tin Parade'].map((t, i) => song(i + 1, t));
const server = http.createServer((req, res) => {
  let body = ''; req.on('data', (c) => (body += c)); req.on('end', () => {
    const u = new URL(req.url!, 'http://x'), p = u.pathname, json = (o: unknown) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (p === '/slskd/api/v0/searches' && req.method === 'POST') return json({});
    if (p.startsWith('/slskd/api/v0/searches/')) return json(u.searchParams.get('includeResponses') ? { responses: [] } : { isComplete: true, state: 'Completed', responseCount: 0 });
    if (p === '/fm/resolve') { const b = JSON.parse(body || '{}'); return b.title === 'Copper Rain' ? json({ streamUrl: `http://127.0.0.1:${FM}/song.m4a`, source: 'youtube', format: 'AAC', bitrate: 131, durationSec: 200, bytes: 4000 }) : (res.writeHead(404), res.end()); }
    if (p === '/api.deezer.com/search/album' && /brass album/i.test(u.searchParams.get('q') ?? '')) return json({ data: [{ id: 8800, title: 'Brass Album 1', artist: { name: 'Brass Monkeys' }, nb_tracks: 6, record_type: 'album', cover_xl: '' }] });
    if (p === '/api.deezer.com/album/8800/tracks') return json({ data: SONGS });
    if (p.startsWith('/itunes.apple.com/')) return json({ results: [] });
    return json({ data: [] });
  });
});
test.beforeAll(async () => { await new Promise<void>((ok) => server.listen(FM, '127.0.0.1', ok)); });
test.afterAll(async () => { (server as any).closeAllConnections?.(); await new Promise<void>((ok) => server.close(() => ok())); });

async function services(page: Page, on: boolean) {
  const ws = page.waitForEvent('websocket', { predicate: (w) => w.url().includes('_blazor'), timeout: 20_000 }); await page.goto('/dashboard'); await ws; await page.waitForTimeout(600);
  await expect(page.locator('#downloads')).toBeVisible({ timeout: 20_000 });
  for (const [box, words] of [['#sl', `http://127.0.0.1:${FM}/slskd`], ['#slk', 'test-key-slskd'], ['#slp', 'downloads'], ['#fm', `http://127.0.0.1:${FM}/fm`], ['#fmk', 'test-key-fm']]) {
    if (!on && !['#sl', '#fm'].includes(box)) continue;
    await page.locator(box).fill(on ? words : ''); await page.locator(box).dispatchEvent('change');
  }
  await page.getByRole('button', { name: 'Save downloads' }).click(); await expect(page.locator('#downloads .hint', { hasText: 'Saved.' })).toBeVisible();
}
test.afterEach(async ({ page }) => { await page.evaluate(() => { document.documentElement.style.fontSize = ''; }); await page.setViewportSize({ width: 1440, height: 900 }); await services(page, false); });

/** Rows of the list that are cut off sideways, lie over the row before, or have something over their title. */
const faults = (page: Page) => page.evaluate(() => {
  const out: string[] = [], rows = [...document.querySelectorAll<HTMLElement>('.tracks > .track')]; let low = -1e9;
  for (const r of rows) {
    r.scrollIntoView({ block: 'center', behavior: 'instant' });
    const box = r.getBoundingClientRect(), t = r.querySelector<HTMLElement>('.track-title')!, tb = t.getBoundingClientRect(), name = t.textContent!.trim();
    if (box.left < -0.5 || box.right > innerWidth + 0.5) out.push(`${name}: row ${Math.round(box.left)}..${Math.round(box.right)} of ${innerWidth}`);
    if (tb.height < 8 || tb.width < 24) out.push(`${name}: title ${Math.round(tb.width)}x${Math.round(tb.height)}`);
    const hit = document.elementFromPoint(tb.left + Math.min(tb.width, 40) / 2, tb.top + tb.height / 2); if (!hit || !r.contains(hit)) out.push(`${name}: under ${hit?.tagName}.${hit?.className}`);
    const top = box.top + scrollY; if (top < low - 0.5) out.push(`${name}: lies ${Math.round(low - top)} px over the row before`); low = box.bottom + scrollY;
  }
  if (document.documentElement.scrollWidth > innerWidth + 1) out.push(`the page is ${document.documentElement.scrollWidth} wide in ${innerWidth}`);
  return out;
});

test('an album with songs on their way: rows whole at every size, a missing song plays, and nothing is asked of another address', async ({ page, context }) => {
  test.setTimeout(150_000);
  const own: string[] = [], other: string[] = [];
  const see = (url: string) => { if (/^(data|blob|about):/.test(url)) return; const u = new URL(url); (u.host === new URL(test.info().project.use.baseURL!).host ? own : other).push(u.protocol + '//' + u.host + u.pathname); };
  context.on('request', (r) => see(r.url())); page.on('websocket', (w) => see(w.url()));
  await signIn(page); await services(page, true);
  await page.goto('/albums'); await page.locator('main a[href^="/album/"]', { hasText: 'Brass Album 1' }).first().click();
  const coming = page.getByTestId('coming-song'); await expect(coming).toHaveCount(2, { timeout: 30_000 });
  await coming.nth(0).scrollIntoViewIfNeeded(); await expect(coming.nth(0).locator('.s-lb')).toHaveText('Streaming AAC 131k', { timeout: 20_000 });
  const wrong: string[] = [];
  for (const [w, h, text] of [[320, 640, 100], [320, 640, 150], [360, 740, 200], [390, 844, 100], [390, 844, 150], [1440, 900, 100], [1440, 900, 150], [1920, 1080, 100]]) {
    await page.setViewportSize({ width: w, height: h }); await page.mouse.move(2, 2);
    await page.evaluate((text) => { document.documentElement.style.fontSize = text === 100 ? '' : text + '%'; }, text);
    await page.waitForTimeout(900);
    for (const f of await faults(page)) wrong.push(`${w}x${h} text ${text}%: ${f}`);
    await coming.nth(0).evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'instant' })); await page.waitForTimeout(300);
    await page.screenshot({ path: test.info().outputPath(`4x1-album-${w}-${text}.png`) });
  }
  expect.soft(wrong).toEqual([]);
  await page.evaluate(() => { document.documentElement.style.fontSize = ''; });
  await page.setViewportSize({ width: 390, height: 844 });
  const played = page.waitForRequest((r) => r.url().includes('/api/stream?') && r.url().includes('Copper'), { timeout: 20_000 });
  await coming.nth(0).locator('.track-main').click(); await played;
  await expect(page.locator('.player')).toContainText('Copper Rain', { timeout: 20_000 });
  // a song of the library too, then Now Playing and its panes
  await page.locator('.tracks > .track:not(.coming) .track-main').first().click(); await page.waitForTimeout(2500);
  await page.locator('.player .bar-song:visible, .player [aria-label="Open Now Playing"]:visible').first().click();
  await expect(page.locator('.ls-stage .ls-play')).toBeVisible({ timeout: 15_000 }); await page.waitForTimeout(4000);
  await page.screenshot({ path: test.info().outputPath('4w3-now-playing-390.png') });
  console.log(`4w3 requests to FLACie's own address: ${own.length}; to any other: ${other.length} ${[...new Set(other)].join(' ')}`);
  expect(own.length).toBeGreaterThan(10);
  expect([...new Set(other)], 'asked of another address').toEqual([]);
});
