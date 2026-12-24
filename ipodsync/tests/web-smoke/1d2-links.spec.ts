import { test, expect } from '@playwright/test';
import http from 'node:http';
import { signIn } from './sharp-helpers';

// One pasted song link of each service (1d2, 24 Dec): that very song first, with its cover, and nothing searched from the address. The services are a
// stand-in inside this spec (FLACIE_CATALOG_REDIRECT to FM_PORT), answering in each one's own shape; the catalogue knows none of the songs.
const FM = Number(process.env.FM_PORT || 8197);
const SONGS = [
  { service: 'Spotify', link: 'https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC?si=abc', title: 'Paper Lanterns', artist: 'Nova Lane', art: 'https://i.scdn.co/image/lanterns' },
  { service: 'Apple Music', link: 'https://music.apple.com/gb/album/night-roads/1558533900?i=1558534271', title: 'Glass Harbour', artist: 'Nova Lane', art: 'https://is1-ssl.mzstatic.com/image/thumb/x/600x600bb.jpg' },
  { service: 'YouTube', link: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', title: 'Slow Comet', artist: 'Nova Lane', art: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg' },
  { service: 'SoundCloud', link: 'https://soundcloud.com/nova-lane/copper-rain', title: 'Copper Rain', artist: 'Nova Lane', art: 'https://i1.sndcdn.com/artworks-x-t500x500.jpg' },
];
const [spotify, apple, youtube, soundcloud] = SONGS;
const server = http.createServer((req, res) => {
  const p = new URL(req.url!, 'http://x').pathname, json = (o: unknown) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
  if (p.startsWith('/open.spotify.com/embed/track/')) {
    res.writeHead(200, { 'content-type': 'text/html' });
    return res.end(`<html><script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { pageProps: { state: { data: { entity: { type: 'track', name: spotify.title, duration: 180000, artists: [{ name: spotify.artist }],
      coverArt: { sources: [{ url: spotify.art, height: 640 }] } } } } } } })}</script></html>`);
  }
  if (p === '/itunes.apple.com/lookup') return json({ results: [{ wrapperType: 'track', trackName: apple.title, artistName: apple.artist, trackTimeMillis: 200000, artworkUrl100: apple.art.replace('600x600', '100x100') }] });
  if (p === '/www.youtube.com/oembed') return json({ title: `${youtube.artist} - ${youtube.title}`, author_name: youtube.artist, thumbnail_url: youtube.art });
  if (p === '/soundcloud.com/oembed') return json({ title: `${soundcloud.title} by ${soundcloud.artist}`, author_name: soundcloud.artist, thumbnail_url: soundcloud.art });
  if (p.startsWith('/api.deezer.com/')) return json({ data: [] });
  if (p.startsWith('/itunes.apple.com/')) return json({ results: [] });
  res.writeHead(404); res.end();
});
test.beforeAll(async () => { await new Promise<void>((ok) => server.listen(FM, '127.0.0.1', ok)); });
test.afterAll(async () => { (server as any).closeAllConnections?.(); await new Promise<void>((ok) => server.close(() => ok())); });

const PIC = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
/** The cover's own address, from the server's cover address ("/art/ex" and the address in base64). */
const artOf = (src: string) => { const key = decodeURIComponent(new URL(src, 'http://x').pathname).split('/').find((x) => x.startsWith('ex')) ?? ''; return Buffer.from(key.slice(2).replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString(); };

for (const [w, h] of [[1280, 900], [390, 844]]) test(`a link of each service gives that song first, with its cover (${w}x${h})`, async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: w, height: h });
  await page.route('**/art/ex**', (r) => r.fulfill({ contentType: 'image/png', body: PIC }));   // (the pictures themselves are on the internet)
  await signIn(page);
  for (const s of SONGS) await test.step(s.service, async () => {
    await page.goto('/search?q=' + encodeURIComponent(s.link));
    const hero = page.getByRole('region', { name: 'Top result' }).first();
    await expect(hero.locator('.sr-hero-title')).toHaveText(s.title, { timeout: 20_000 });
    await expect(hero).toContainText(s.artist);
    const img = hero.locator('.sr-art img').first(); await expect(img).toBeVisible();
    expect(artOf((await img.getAttribute('src'))!)).toBe(s.art);
    await expect.poll(() => img.evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 0)).toBe(true);
    await expect(page.locator('main')).not.toContainText(new URL(s.link).hostname);
    await expect(page.locator('main')).not.toContainText("couldn't read that link");
  });
});
