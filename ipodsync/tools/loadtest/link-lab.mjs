// The music services a pasted song link leads to, pretended (1d2, 25 Dec): each answers in its own shape, and the catalogue knows none of the songs.
// FLACie Web asks them here with FLACIE_CATALOG_REDIRECT. For 1d2-links.spec.ts and link-search-android.mjs.
import http from 'node:http';
import { pathToFileURL } from 'node:url';

export const LINK_SONGS = [
  { service: 'Spotify', link: 'https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC?si=abc', title: 'Paper Lanterns', artist: 'Nova Lane', art: 'https://i.scdn.co/image/lanterns' },
  { service: 'Apple Music', link: 'https://music.apple.com/gb/album/night-roads/1558533900?i=1558534271', title: 'Glass Harbour', artist: 'Nova Lane', art: 'https://is1-ssl.mzstatic.com/image/thumb/x/600x600bb.jpg' },
  { service: 'YouTube', link: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', title: 'Slow Comet', artist: 'Nova Lane', art: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/maxresdefault.jpg', names: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg' },
  // (names: the picture YouTube itself names, with black bars; art: the one without them that is shown)
  { service: 'SoundCloud', link: 'https://soundcloud.com/nova-lane/copper-rain', title: 'Copper Rain', artist: 'Nova Lane', art: 'https://i1.sndcdn.com/artworks-x-t500x500.jpg' },
];
/** [art]: one picture for all of them, for a phone that really fetches it. [mood] can be changed while it runs: slowCatalogue and slowLink in ms, down (no
 *  service answers), name (Spotify's song is called this), old (the YouTube video has no sharp picture). */
export function linkServices({ art, mood = {} } = {}) {
  const [spotify, apple, youtube, soundcloud] = LINK_SONGS.map((s) => ({ ...s, art: art ?? s.art }));
  return http.createServer(async (req, res) => {
    const p = new URL(req.url, 'http://x').pathname, json = (o) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
    const link = /^\/(open\.spotify\.com|www\.youtube\.com|soundcloud\.com|itunes\.apple\.com\/lookup)/.test(p), wait = link ? mood.slowLink : mood.slowCatalogue;
    if (wait) await new Promise((ok) => setTimeout(ok, wait));
    if (link && mood.down) { res.writeHead(503); return res.end(); }
    if (p.startsWith('/open.spotify.com/embed/track/')) {
      res.writeHead(200, { 'content-type': 'text/html' });
      return res.end(`<html><script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { pageProps: { state: { data: { entity: { type: 'track', name: mood.name ?? spotify.title, duration: 180000, artists: [{ name: spotify.artist }],
        coverArt: { sources: [{ url: spotify.art, height: 640 }] } } } } } } })}</script></html>`);
    }
    if (p === '/itunes.apple.com/lookup') return json({ results: [{ wrapperType: 'track', trackName: apple.title, artistName: apple.artist, trackTimeMillis: 200000, artworkUrl100: apple.art.replace('600x600', '100x100') }] });
    if (p === '/www.youtube.com/oembed') return json({ title: `${youtube.artist} - ${youtube.title}`, author_name: youtube.artist, thumbnail_url: art ?? youtube.names });
    if (p.startsWith('/i.ytimg.com/vi/')) { res.writeHead(mood.old ? 404 : 200, { 'content-type': 'image/jpeg' }); return res.end(); }
    if (p === '/soundcloud.com/oembed') return json({ title: `${soundcloud.title} by ${soundcloud.artist}`, author_name: soundcloud.artist, thumbnail_url: soundcloud.art });
    if (p.startsWith('/api.deezer.com/')) return json({ data: [] });
    if (p.startsWith('/itunes.apple.com/')) return json({ results: [] });
    res.writeHead(404); res.end();
  });
}

// On its own (node link-lab.mjs --port N --art <address>), for a phone walk: a walk stands still while it reads the phone's screen (seconds each time), and services in
// its own process stood still with it: an answer meant to take 3 s came after more than the 6 s FLACie waits (run 51753401613, 25 Dec). POST /__mood sets the mood, whole.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const arg = (n) => { const i = process.argv.indexOf(n); return i < 0 ? undefined : process.argv[i + 1]; }, mood = {}, services = linkServices({ mood, art: arg('--art') }), [answer] = services.listeners('request');
  services.removeListener('request', answer);
  services.on('request', (req, res) => {
    if (req.url !== '/__mood') return answer(req, res);
    let body = ''; req.on('data', (c) => (body += c)); req.on('end', () => { for (const k of Object.keys(mood)) delete mood[k]; Object.assign(mood, JSON.parse(body || '{}')); res.end('ok'); });
  });
  services.listen(Number(arg('--port')), '127.0.0.1');
}
