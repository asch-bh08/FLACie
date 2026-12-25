// The music services a pasted song link leads to, pretended (1d2, 25 Dec): each answers in its own shape, and the catalogue knows none of the songs.
// FLACie Web asks them here with FLACIE_CATALOG_REDIRECT. For 1d2-links.spec.ts and link-search-android.mjs.
import http from 'node:http';

export const LINK_SONGS = [
  { service: 'Spotify', link: 'https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC?si=abc', title: 'Paper Lanterns', artist: 'Nova Lane', art: 'https://i.scdn.co/image/lanterns' },
  { service: 'Apple Music', link: 'https://music.apple.com/gb/album/night-roads/1558533900?i=1558534271', title: 'Glass Harbour', artist: 'Nova Lane', art: 'https://is1-ssl.mzstatic.com/image/thumb/x/600x600bb.jpg' },
  { service: 'YouTube', link: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', title: 'Slow Comet', artist: 'Nova Lane', art: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg' },
  { service: 'SoundCloud', link: 'https://soundcloud.com/nova-lane/copper-rain', title: 'Copper Rain', artist: 'Nova Lane', art: 'https://i1.sndcdn.com/artworks-x-t500x500.jpg' },
];
/** [art]: one picture for all of them, for a phone that really fetches it. */
export function linkServices({ art } = {}) {
  const [spotify, apple, youtube, soundcloud] = LINK_SONGS.map((s) => ({ ...s, art: art ?? s.art }));
  return http.createServer((req, res) => {
    const p = new URL(req.url, 'http://x').pathname, json = (o) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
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
}
