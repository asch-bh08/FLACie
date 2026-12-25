// The music services a pasted song link leads to, pretended (1d2, 25 Dec): each answers in its own shape, and the catalogue knows none of the songs.
// FLACie Web asks them here with FLACIE_CATALOG_REDIRECT. For 1d2-links.spec.ts and link-search-android.mjs.
import http from 'node:http';

export const LINK_SONGS = [
  { service: 'Spotify', link: 'https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC?si=abc', title: 'Paper Lanterns', artist: 'Nova Lane', art: 'https://i.scdn.co/image/lanterns' },
  { service: 'Apple Music', link: 'https://music.apple.com/gb/album/night-roads/1558533900?i=1558534271', title: 'Glass Harbour', artist: 'Nova Lane', art: 'https://is1-ssl.mzstatic.com/image/thumb/x/600x600bb.jpg' },
  { service: 'YouTube', link: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', title: 'Slow Comet', artist: 'Nova Lane', art: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/maxresdefault.jpg', names: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg' },
  // (names: the picture YouTube itself names, with black bars; art: the one without them that is shown)
  { service: 'SoundCloud', link: 'https://soundcloud.com/nova-lane/copper-rain', title: 'Copper Rain', artist: 'Nova Lane', art: 'https://i1.sndcdn.com/artworks-x-t500x500.jpg' },
];
/** An album and two playlists behind a link, and what the catalogue knows with mood.catalogue on (4l2): songs named like the linked ones by others, and albums. */
export const LINK_ALBUM = { link: 'https://open.spotify.com/album/4aawyAB9vmqN3uQ7FjRGTy', name: 'Lantern Season', artist: 'Mara Quill', songs: Array.from({ length: 12 }, (_, i) => `Season Song ${i + 1}`) };
export const LINK_LISTS = { named: { link: 'https://open.spotify.com/playlist/37i9dQZF1DX4WYpdgoIcn6', name: 'Lantern' }, plain: { link: 'https://open.spotify.com/playlist/37i9dQZF1DX4WYpdgoIcn7', name: 'My playlist' } };
const KNOWN = [['Nova Lane', 'Lantern', 'Night Roads'], ['Mara Quill', 'Lantern Street', 'Lantern Season'], ['Tin Harbour', 'Old Lantern', 'Low Tide'], ['Mara Quill', 'Heads Will Roll Again', 'Lantern Season'], ['Nova Lane', 'Paper Lanterns', 'Night Roads'], ['Tin Harbour', 'Paper Lanterns at Sea', 'Low Tide']];
/** [art]: one picture for all of them, for a phone that really fetches it. [mood] can be changed while it runs: slowCatalogue and slowLink in ms, down (no
 *  service answers), name and artist (Spotify's song is called this, by them), catalogue (it knows KNOWN), asked (a list: every search the catalogue got), old (the YouTube video has no sharp picture). */
export function linkServices({ art, mood = {} } = {}) {
  const [spotify, apple, youtube, soundcloud] = LINK_SONGS.map((s) => ({ ...s, art: art ?? s.art }));
  return http.createServer(async (req, res) => {
    const p = new URL(req.url, 'http://x').pathname, json = (o) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
    const link = /^\/(open\.spotify\.com|www\.youtube\.com|soundcloud\.com|itunes\.apple\.com\/lookup)/.test(p), wait = link ? mood.slowLink : mood.slowCatalogue;
    if (wait) await new Promise((ok) => setTimeout(ok, wait));
    if (link && mood.down) { res.writeHead(503); return res.end(); }
    const list = [LINK_ALBUM, ...Object.values(LINK_LISTS)].find((l) => p === `/open.spotify.com/embed${new URL(l.link).pathname}`);
    if (list) {
      res.writeHead(200, { 'content-type': 'text/html' });
      return res.end(`<html><script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { pageProps: { state: { data: { entity: { type: list.songs ? 'album' : 'playlist', name: list.name,
        trackList: (list.songs ?? LINK_ALBUM.songs.slice(0, 6)).map((title) => ({ title, subtitle: LINK_ALBUM.artist })) } } } } } })}</script></html>`);
    }
    if (p.startsWith('/open.spotify.com/embed/track/')) {
      res.writeHead(200, { 'content-type': 'text/html' });
      return res.end(`<html><script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { pageProps: { state: { data: { entity: { type: 'track', name: mood.name ?? spotify.title, duration: 180000, artists: [{ name: mood.artist ?? spotify.artist }],
        coverArt: { sources: [{ url: spotify.art, height: 640 }] } } } } } } })}</script></html>`);
    }
    if (p === '/itunes.apple.com/lookup') return json({ results: [{ wrapperType: 'track', trackName: apple.title, artistName: apple.artist, trackTimeMillis: 200000, artworkUrl100: apple.art.replace('600x600', '100x100') }] });
    if (p === '/www.youtube.com/oembed') return json({ title: `${youtube.artist} - ${youtube.title}`, author_name: youtube.artist, thumbnail_url: art ?? youtube.names });
    if (p.startsWith('/i.ytimg.com/vi/')) { res.writeHead(mood.old ? 404 : 200, { 'content-type': 'image/jpeg' }); return res.end(); }
    if (p === '/soundcloud.com/oembed') return json({ title: `${soundcloud.title} by ${soundcloud.artist}`, author_name: soundcloud.artist, thumbnail_url: soundcloud.art });
    if (/^\/api\.deezer\.com\/search(\/album)?$/.test(p)) {
      const q = new URL(req.url, 'http://x').searchParams.get('q') ?? '', words = q.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean); mood.asked?.push(q);
      const known = mood.catalogue ? KNOWN.filter((k) => words.every((w) => k.join(' ').toLowerCase().includes(w))) : [], cover_xl = art ?? 'https://e-cdns-images.dzcdn.net/images/cover/x/1000x1000.jpg';
      if (p.endsWith('/album')) return json({ data: [...new Map(known.map(([by, , album]) => [album, { id: album.length * 100 + 1, title: album, nb_tracks: 12, record_type: 'album', cover_xl, artist: { name: by } }])).values()] });
      return json({ data: known.map(([by, title, album]) => ({ title, duration: 150 + title.length, artist: { name: by }, album: { title: album, cover_xl } })) });
    }
    if (p.startsWith('/api.deezer.com/')) return json({ data: [] });
    if (p.startsWith('/itunes.apple.com/')) return json({ results: [] });
    res.writeHead(404); res.end();
  });
}
