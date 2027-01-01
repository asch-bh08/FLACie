import { test, expect, Page } from '@playwright/test';
import http from 'node:http';
import { signIn } from './sharp-helpers';

// 5c7: a streamed song's label. In a list the word Streaming alone; on Now Playing also the codec and rate that are really sent, never what the finder promised (here AAC 256,
// while the stream is a WAV of 64 kbps), and the word alone until the stream's first bytes are there. The stand-in download stack runs in here (as in 1o0-album-whole.spec.ts).
const FM = Number(process.env.FM_PORT || 8197);
/** 200 s of silence, 8000 samples a second of 8 bits: 64 kbps. */
const WAV = (() => { const n = 8000 * 200, b = Buffer.alloc(44 + n, 128); b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(8000, 24); b.writeUInt32LE(8000, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36); b.writeUInt32LE(n, 40); return b; })();
let send = () => {}; const held = new Promise<void>((ok) => { send = ok; });   // the stream's bytes wait for this
const song = (n: number, title: string) => ({ id: 8800 + n, title, duration: 200, track_position: n, disk_number: 1, artist: { name: 'Brass Monkeys' }, album: { id: 8800, title: 'Brass Album 1' } });
const SONGS = ['Velvet 9', 'Copper Rain', 'Orbit 10', 'Harbour 11', 'Lantern 12', 'Tin Parade'].map((t, i) => song(i + 1, t));
const server = http.createServer((req, res) => {
  let body = ''; req.on('data', (c) => (body += c)); req.on('end', () => {
    const u = new URL(req.url!, 'http://x'), p = u.pathname, json = (o: unknown) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (p === '/slskd/api/v0/searches' && req.method === 'POST') return json({});
    if (p.startsWith('/slskd/api/v0/searches/')) return json(u.searchParams.get('includeResponses') ? { responses: [] } : { isComplete: true, state: 'Completed', responseCount: 0 });
    if (p === '/fm/resolve') { const b = JSON.parse(body || '{}'); return b.title === 'Copper Rain' ? json({ streamUrl: `http://127.0.0.1:${FM}/song`, source: 'youtube', format: 'AAC', bitrate: 256, durationSec: 200, bytes: 0 }) : (res.writeHead(404), res.end()); }
    if (p === '/song') return void held.then(() => {
      const m = /^bytes=(\d+)-(\d+)$/.exec(req.headers.range ?? ''), from = Number(m?.[1] ?? 0), to = Math.min(Number(m?.[2] ?? WAV.length - 1), WAV.length - 1);
      res.writeHead(206, { 'content-type': 'audio/wav', 'content-range': `bytes ${from}-${to}/${WAV.length}`, 'content-length': to - from + 1 }); res.end(WAV.subarray(from, to + 1));
    });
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
test.afterEach(async ({ page }) => { send(); await services(page, false); });

test('a streamed song says Streaming in the list, and what is really sent on Now Playing', async ({ page }) => {
  test.setTimeout(120_000); await signIn(page); await services(page, true);
  await page.goto('/albums'); await page.locator('main a[href^="/album/"]', { hasText: 'Brass Album 1' }).first().click();
  const row = page.getByTestId('coming-song').filter({ hasText: 'Copper Rain' }); await expect(row).toHaveCount(1, { timeout: 30_000 });
  await expect(async () => { await row.scrollIntoViewIfNeeded({ timeout: 2000 }); await expect(row.locator('.s-lb')).toHaveText('Streaming', { timeout: 2000 }); }).toPass({ timeout: 30_000 });   // (the list is drawn anew as the page arrives)
  for (const [w, h] of [[390, 844], [1440, 900]]) {
    await page.setViewportSize({ width: w, height: h }); await row.evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'instant' })); await page.waitForTimeout(400);
    await expect(row.locator('.s-lb')).toHaveText('Streaming'); await page.screenshot({ path: `test-results/shots/5c7-list-${w}.png` });
  }
  await row.locator('.track-main').click(); await expect(page.locator('.player')).toContainText('Copper Rain', { timeout: 20_000 });
  await page.getByRole('button', { name: 'Open Now Playing' }).click();
  const chip = page.locator('.ls-chips .ls-chip.cloud:visible'); await expect(chip).toHaveCount(1, { timeout: 20_000 });
  await page.waitForTimeout(1000); await expect(chip, 'nothing sent yet: no guess').toHaveText('Streaming');
  send(); await expect(chip.locator('.ls-chip-main')).toHaveText('Streaming'); await expect(chip.locator('.ls-chip-dim')).toHaveText('WAV 64 kbps', { timeout: 20_000 });
  for (const [w, h] of [[320, 568], [390, 844], [1440, 900]]) {
    await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(700); const at = (await chip.boundingBox())!;
    expect(at.x + at.width, `${w}: on the screen`).toBeLessThanOrEqual(w); expect(await chip.evaluate((e) => e.scrollWidth <= e.clientWidth + 1), `${w}: whole`).toBe(true);
    await page.screenshot({ path: `test-results/shots/5c7-playing-${w}.png` });
  }
});
