// A configurable stand-in for a big Jellyfin, for load tests of FLACie (web server, Windows app, phones).
//
//   node mock.mjs [--port 8196] [--host 0.0.0.0] [--items 10000] [--latency 0] [--jitter 0] [--flaky 0] [--ratelimit 0]
//
//   --latency ms   fixed delay before every answer          --jitter ms   plus a random 0..jitter
//   --flaky p      fraction (0..1) answered 503             --ratelimit n  more than n requests in one second get 429 + Retry-After: 1
//   --capacity n   the server works on at most n requests at once; the rest wait their turn (a small, busy Jellyfin: more parallel
//                  requests do not finish sooner, they only wait longer). 0 = unlimited.
//   --streamms ms  an audio answer takes this long to send (so a stream the client abandons is seen as aborted, not as complete)
//   --first ms     an audio answer waits this long before its first byte (a real Jellyfin opening a big FLAC from disk; song-starts-web.mjs)
//   --wavsec 3     length of every song's audio in seconds (3; use 180 to test seeking)  --nopic 1  three songs the server has no picture for at all
//   --loud 1       every song is a tone that swells and falls, so Now Playing's loudness frame has a shape to show (the same in the app and on the web)
//   --album-art 1  tracks also carry their album's cover (AlbumId + AlbumPrimaryImageTag), as a Jellyfin with embedded art does (default 1)
//   --played n     the account has played the first n songs (Filters=IsPlayed answers them with play counts, last played 3 days ago), so the
//                  app's Quick picks have a history to work from and Home shows its dial (dial-android.mjs); default 0, none played
//   --long 1       every 4th song has a long title, artist and album (featured artists, remaster notes), for the no-"…" checks (nocut-android.mjs)
//   --untagged 1   three songs by "Untagged Lab" with no tags, as the web's mock has (3b6): "Quiet Copy" twice (an untagged file, then a tagged copy on
//                  Quiet Album, 2011, Ambient, track 4) and "Lone Tagless" with no other copy (info-copy-android.mjs); default 0, so other counts stay
// The same switches can be changed while it runs:  GET /__config?latency=300&jitter=100&flaky=0.1&ratelimit=40
// Account: tester / pw (administrator), token "mock-token". Library: user id "u1", 10,000 audio items by default.
//   GET /__stats   requests by kind, per-second peak, in flight now and peak, image variants, streams opened/aborted, since the last /__reset
//   GET /__profile?name=fast|slow|flaky|ratelimit   set the four switches at once (slow = 300 ms, flaky = 10 % 5xx, ratelimit = 20 req/s)
//   GET /__reset   zero the counters           GET /__touch?n=5   change n songs (DateLastSaved = now) and tell sockets LibraryChanged
//   GET /__delete?n=3   remove n songs and tell sockets LibraryChanged   GET /__event?type=UserDataChanged   push any socket message
// Listens on 0.0.0.0 by default so phones on the LAN can use it: point them at http://<this-pc-ip>:8196
import { coverPng } from './covers.mjs';
import zlib from 'node:zlib';
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { deflateSync } from 'node:zlib';
import { spawn } from 'node:child_process';

const arg = (name, def) => { const i = process.argv.indexOf('--' + name); return i > 0 ? process.argv[i + 1] : (process.env[name.toUpperCase()] ?? def); };
const PORT = Number(arg('port', 8196)), HOST = arg('host', '0.0.0.0'), N = Number(arg('items', 10000));
const cfg = { latency: Number(arg('latency', 0)), jitter: Number(arg('jitter', 0)), flaky: Number(arg('flaky', 0)), ratelimit: Number(arg('ratelimit', 0)), capacity: Number(arg('capacity', 0)), streamms: Number(arg('streamms', 0)), first: Number(arg('first', 0)), nocopy: Number(arg('nocopy', 0)) };
const ALBUM_ART = Number(arg('album-art', 1)) !== 0;
const PLAYED = Number(arg('played', 0)), LONG = Number(arg('long', 0)) !== 0;
// the long names: real-world shapes that run past a phone's row (owner, 7 Dec: "Smack…" cut in the song list)
const LONG_TITLES = ['Smack That (feat. Eminem) [Extended Club Mix]', 'The Boy Is Mine (Remastered 2022) [Live at the Apollo Theater]', 'Everything Now (Continued) - Single Version with Orchestra', 'Stop Making Sense: Once in a Lifetime (Live in Hollywood)'];
const LONG_ARTISTS = ['Akon, Eminem & The Very Long Featured Orchestra', 'Brandy & Monica with The London Philharmonic', 'Arcade Fire and Friends of the Neighbourhood', 'Talking Heads Featuring Bernie Worrell & Friends'];
const PROFILES = { fast: { latency: 0, jitter: 0, flaky: 0, ratelimit: 0, capacity: 0 }, slow: { latency: 300, jitter: 100, flaky: 0, ratelimit: 0, capacity: 8 },
  flaky: { latency: 30, jitter: 20, flaky: 0.1, ratelimit: 0, capacity: 0 }, ratelimit: { latency: 30, jitter: 20, flaky: 0, ratelimit: 20, capacity: 0 } };

// ---- the library: deterministic, realistic streams (CD FLAC, hi-res FLAC, MP3, AAC) ----
const artists = Array.from({ length: 400 }, (_, i) => `Artist ${String(i + 1).padStart(3, '0')}`);
const kinds = [
  ['flac', 'flac', 16, 44100, 950000], ['flac', 'flac', 16, 44100, 1010000], ['flac', 'flac', 16, 44100, 880000], ['flac', 'flac', 16, 44100, 1100000], ['flac', 'flac', 16, 44100, 990000],
  ['flac', 'flac', 24, 96000, 2900000], ['flac', 'flac', 24, 48000, 1700000], ['mp3', 'mp3', 0, 44100, 320000], ['mp3', 'mp3', 0, 44100, 256000], ['aac', 'm4a', 0, 44100, 256000],
];
const hex = (i) => (0xa0000000 + i).toString(16).padStart(8, '0').repeat(4);   // 32 hex chars, like Jellyfin's ids
const songs = [];
const base = Date.UTC(2024, 0, 1);
for (let i = 0; i < N; i++) {
  const k = kinds[i % kinds.length], a = artists[i % artists.length], al = Math.floor(i / 12);
  const id = hex(i), ext = k[1];
  songs.push({
    Id: id, Name: `Song ${i + 1}`, Artists: [a], AlbumArtist: a, Album: `${a} Album ${(al % 5) + 1}`, AlbumId: hex(1_000_000 + (al % (artists.length * 5))),
    IndexNumber: (i % 12) + 1, ParentIndexNumber: 1, RunTimeTicks: (140 + (i % 200)) * 10_000_000, ProductionYear: 1980 + (i % 44),
    Path: `/music/${a}/Album ${(al % 5) + 1}/${String((i % 12) + 1).padStart(2, '0')} Song ${i + 1}.${ext}`, Genres: [['Rock', 'Jazz', 'Electronic', 'Pop', 'Classical'][i % 5]],
    DateCreated: new Date(base + i * 60_000).toISOString(), DateLastSaved: new Date(base + i * 60_000).toISOString(),
    ImageTags: { Primary: 'tag' + (i % 997) }, ...(ALBUM_ART ? { AlbumPrimaryImageTag: 'alb' + (al % (artists.length * 5)) } : {}), MediaType: 'Audio', Type: 'Audio', _kind: k,
  });
  if (LONG && i % 4 === 1) {
    const x = songs[songs.length - 1], j = Math.floor(i / 4) % LONG_TITLES.length;
    x.Name = LONG_TITLES[j]; x.Artists = [LONG_ARTISTS[j]]; x.AlbumArtist = LONG_ARTISTS[j]; x.Album = `${LONG_ARTISTS[j]}: The Complete Deluxe Anniversary Edition ${(al % 5) + 1}`;
  }
}
// songs the server has no picture for at all (not for the song, not for its album): the app must look one up in the public catalog, one lookup per album (--nopic 0 turns them off)
if (Number(arg('nopic', 1)) !== 0) for (let j = 0; j < 3; j++) {
  const i = N + j, id = hex(i), k = kinds[0];
  songs.push({ Id: id, Name: ['Out of Space', 'Charly', 'Fire'][j], Artists: ['The Prodigy'], AlbumArtist: 'The Prodigy', Album: 'Experience', AlbumId: hex(2_000_000), IndexNumber: j + 1, ParentIndexNumber: 1,
    RunTimeTicks: 150 * 10_000_000, ProductionYear: 1992, Path: `/music/The Prodigy/Experience/0${j + 1} ${['Out of Space', 'Charly', 'Fire'][j]}.flac`, Genres: ['Electronic'],
    DateCreated: new Date(base + i * 60_000).toISOString(), DateLastSaved: new Date(base + i * 60_000).toISOString(), ImageTags: {}, MediaType: 'Audio', Type: 'Audio', _kind: k, _nopic: true });
}
// songs with no tags (3b6, owner 19 Dec: "…"): files Jellyfin knows only by name, as a download or a lossless swap
// can be. "Quiet Copy" is in the library twice, the untagged file first, then a fully tagged copy; "Lone Tagless" has no other copy. The web's mock has the same.
if (Number(arg('untagged', 0)) !== 0) {
  const bare = (j, name, extra) => ({ Id: hex(N + 100 + j), Name: name, Artists: ['Untagged Lab'], RunTimeTicks: 180 * 10_000_000, Path: `/music/Untagged Lab/${name}.flac`,
    DateCreated: new Date(Date.UTC(2019, 0, 1)).toISOString(), DateLastSaved: new Date(Date.UTC(2019, 0, 1)).toISOString(), ImageTags: { Primary: 'x' }, MediaType: 'Audio', Type: 'Audio', _kind: kinds[0], ...extra });
  songs.push(
    bare(0, 'Quiet Copy', {}),
    bare(1, 'Quiet Copy', { AlbumArtist: 'Untagged Lab', Album: 'Quiet Album', AlbumId: hex(2_000_100), IndexNumber: 4, ParentIndexNumber: 1, ProductionYear: 2011, Genres: ['Ambient'],
      Path: '/music/Untagged Lab/Quiet Album/04 Quiet Copy.flac' }),
    bare(2, 'Lone Tagless', {}),
  );
}
// --versions 1 (4j7, one-song-android.mjs): a single that holds only its own versions, one under the remixer's name, and an album with one song twice. The web's mock has the same under other names: these are words no real song has, or Search, which asks the internet on GitHub's machines, opens a real one (25 Dec).
if (Number(arg('versions', 0)) !== 0) {
  let j = 0; for (const [n, by, album, titles] of [[0, 'Lab Joy', 'Zorvanka', ['Zorvanka (Radio Edit)', 'Zorvanka (Club Mix)', 'Zorvanka Extended Mix', 'Zorvanka (Loveland Remix)']], [1, 'Nova Lane', 'Quillbarrow', ['Signals', 'Long Way Down', 'Long Way Down (Live)', 'Paper Moon']]])
    titles.forEach((t, i) => songs.push({ Id: hex(N + 200 + j++), Name: t, Artists: [t.includes('Loveland') ? 'Loveland' : by], AlbumArtist: by, Album: album, AlbumId: hex(2_000_200 + n), IndexNumber: i + 1, ParentIndexNumber: 1, RunTimeTicks: (200 + i * 11) * 10_000_000,
      ProductionYear: 1994, Path: `/music/${by}/${album}/0${i + 1} ${t}.flac`, Genres: ['Electronic'], DateCreated: new Date(base + i * 60_000).toISOString(), DateLastSaved: new Date(base + i * 60_000).toISOString(), ImageTags: { Primary: 'x' }, MediaType: 'Audio', Type: 'Audio', _kind: kinds[0] }));
}
// --also "Artist|Album|Title|track;...": songs of a real album, so the catalogue knows the rest of it (1o0: an album with songs the library lacks)
for (const [j, x] of arg('also', '').split(';').filter(Boolean).entries()) { const [a, al, t, n] = x.split('|');
  songs.push({ Id: hex(N + 200 + j), Name: t, Artists: [a], AlbumArtist: a, Album: al, AlbumId: hex(2_000_200), IndexNumber: Number(n), ParentIndexNumber: 1, RunTimeTicks: 240 * 10_000_000, Path: `/music/${a}/${al}/${n} ${t}.flac`,
    DateCreated: new Date(base + 9e10).toISOString(), DateLastSaved: new Date(base).toISOString(), ImageTags: { Primary: 'x' }, MediaType: 'Audio', Type: 'Audio', _kind: kinds[0] }); }
const noPic = new Set(songs.filter((x) => x._nopic).flatMap((x) => [x.Id, x.AlbumId]));
const sources = (x) => ({ ...strip(x), MediaSources: [{ Container: x._kind[1], Path: x.Path, Size: 20_000_000, Bitrate: x._kind[4], RunTimeTicks: x.RunTimeTicks,
  MediaStreams: [{ Type: 'Audio', Codec: x._kind[0], Channels: 2, BitRate: x._kind[4], SampleRate: x._kind[3], ...(x._kind[2] ? { BitDepth: x._kind[2] } : {}) }] }] });
const strip = (x) => { const { _kind, _nopic, ...r } = x; return r; };

// --audio FILE streams a real song for every item (so the player's loudness frame and live graphs have music to show); without it, a short silent WAV
// --audiofor "Song 4": only that song plays the --audio file, every other one the plain tone (1s7: a station playing it can be told apart by its sound)
const audioFor = arg('audiofor', '');
const wavAll = arg('audio', '') && !audioFor ? fs.readFileSync(arg('audio', '')) : (() => {
  const rate = 8000, n = rate * Number(arg('wavsec', 3)), b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  // --loud: a tone whose loudness moves like a song's: verses, louder choruses, a quiet middle
  if (Number(arg('loud', 0))) for (let i = 0; i < n; i++) { const t = i / n, part = t < .06 ? .25 : t > .94 ? .3 : t > .55 && t < .66 ? .35 : Math.floor(t * 9) % 2 ? .95 : .62, wave = .72 + .28 * Math.sin(t * 210) * Math.sin(t * 67 + 1);
    b.writeInt16LE(Math.round(24000 * part * wave * Math.sin(i * 2 * Math.PI * 220 / rate)), 44 + i * 2); }
  // with --audiofor the other songs get a tune too (other notes from the one given), so the server's fingerprints have something in every song
  if (audioFor) { let seed = 99, f = 300; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    for (let i = 0; i < n; i++) { if (i % 2000 === 0) f = 250 + Math.floor(rnd() * 24) * 37; b.writeInt16LE(Math.round(5000 * Math.sin(i * 2 * Math.PI * f / rate)), 44 + i * 2); } }
  return b;
})();
// a picture Android's decoder accepts (a 1x1 PNG, sent for every size and format: clients only sniff it); the earlier hand-made 1x1 JPEG did not decode, which a cover test would show as "no cover"
// --cover FILE sends that picture instead, for screenshots that need a real cover
// --covers: every item a made-up album cover that looks like a real one (covers.mjs).
// --colours: every item a picture of its own (a disc on a plain ground, the hue from its id), for pictures of pages that wear their cover's colour.
// --grey 3,5: with --colours, those songs' pictures (Song 3, Song 5) are greys: a cover with no colour of its own
// (the 1x1 picture below is half see-through, which the apps rightly read as no colour at all)
let remixAt = 0;
const covers = new Map(), greys = new Set(arg('grey', '').split(',').filter(Boolean).map((n) => songs[Number(n) - 1]?.Id));
function colourCover(id) {
  if (covers.has(id)) return covers.get(id);
  let h = 7; for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const hue = (h % 12) * 30 + 8, N = 160, rgb = (l, s0, s = greys.has(id) ? 0 : s0) => [0, 8, 4].map((n) => { const k = (n + hue / 30) % 12; return Math.round(255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); });
  const ground = rgb(.3, .75), disc = rgb(.58, .8), raw = Buffer.alloc(N * (1 + N * 3));
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const p = Math.hypot(x - 95, y - 70) < 46 ? disc : ground; raw.set(p, y * (1 + N * 3) + 1 + x * 3); }
  const crc = (b) => { let c = ~0; for (const v of b) { c ^= v; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xEDB88320 : 0); } return ~c >>> 0; };
  const chunk = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]), o = Buffer.alloc(b.length + 8); o.writeUInt32BE(d.length, 0); b.copy(o, 4); o.writeUInt32BE(crc(b), b.length + 4); return o; };
  const head = Buffer.alloc(13); head.writeUInt32BE(N, 0); head.writeUInt32BE(N, 4); head[8] = 8; head[9] = 2;
  const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
  covers.set(id, png); return png;
}
const jpeg = arg('cover', '') ? fs.readFileSync(arg('cover', '')) : Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const me = { Id: 'u1', Name: 'tester', Policy: { IsAdministrator: true } };
// a second person on the same server (invites, 2c6): "Dad", token "mock-token-dad"; asks for anything else are answered as the tester's
const dad = { Id: 'u2', Name: 'Dad', Policy: { IsAdministrator: false } };
const jfLists = new Map();
const listDeletes = [];
const isDad = (req) => /Token="mock-token-dad"/.test(req.headers.authorization || '') || req.headers['x-emby-token'] === 'mock-token-dad';
let prefs = { Id: 'ipodplayer', Client: 'ipodplayer', CustomPrefs: {} }, dadPrefs = { ...prefs, CustomPrefs: {} };   // (Dad's account is his own)

// ---- stats ----
const newStats = () => ({ total: 0, byKind: {}, inFlight: 0, peakInFlight: 0, peakPerSecond: 0, throttled: 0, failed: 0, since: Date.now(), imageVariants: {}, imageUrls: 0, imageRepeats: 0, notModified: 0,
  streamsOpened: 0, streamsAborted: 0, streamsCompleted: 0, itemsPages: 0, itemsDeltas: 0, itemsWithStreams: 0, latencyMsSum: 0, latencyN: 0, maxLatencyMs: 0, streamOrder: [] });
const stats = newStats();
const imageSeen = new Map();   // url -> times asked
const perSec = new Map();
// GET /__cover?v=2: from now on every cover is another picture (green), as when a song got another album's copy; the listing's tags stay (3g4)
let coverV = 1; const green = (() => { const crc = (b) => { let c = ~0; for (const x of b) { c ^= x; for (let i = 0; i < 8; i++) c = c >>> 1 ^ (c & 1 ? 0xEDB88320 : 0); } return ~c >>> 0; };
  const part = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]), o = Buffer.alloc(b.length + 8); o.writeUInt32BE(d.length); b.copy(o, 4); o.writeUInt32BE(crc(b), b.length + 4); return o; };
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), part('IHDR', Buffer.from([0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0, 0, 0])), part('IDAT', deflateSync(Buffer.from([0, 20, 200, 60]))), part('IEND', Buffer.alloc(0))]); })();
// the other device's clock runs: /__session?play=song&at=60 starts it at that second; Stop and Pause do what they say; &deaf=1: nothing reaches it, &silent=1: /Sessions itself fails (3k1)
let otherAt = 80.88, otherSince = 0, otherPaused = false, otherDeaf = false, noWord = false; const otherNow = () => otherAt + (otherSince && !otherPaused ? (Date.now() - otherSince) / 1000 : 0);
let songsAre = 'there';
let otherPlays = '';   // what the account's other device plays (/__session)
const whereThen = () => ({ id: 'w1', at: Date.now() - 20_000, title: songs[4].Name, artist: songs[4].Artists?.[0] ?? '', itemId: songs[4].Id, positionMs: Math.max(0, Math.round((otherNow() - 20) * 1000)), durationMs: songs[4].RunTimeTicks / 1e4, paused: false, context: 'Road trip', queueLength: 6 });
const sentThere = [];   // what FLACie sent that other device
const kindOf = (p) => (p === '/Users/Me' ? 'users/me' : /^\/Items\/[^/]+\/Images\//.test(p) ? 'image' : /^\/Audio\//.test(p) ? 'stream' : /^\/Users\/[^/]+\/Items\/[^/]+$/.test(p) ? 'info' : /^\/Users\/[^/]+\/Items$/.test(p) ? 'items' : 'other');
const resetStats = () => { Object.assign(stats, newStats(), { inFlight: stats.inFlight }); perSec.clear(); imageSeen.clear(); };
const note = (kind) => {
  stats.total++; stats.byKind[kind] = (stats.byKind[kind] ?? 0) + 1;
  const s = Math.floor(Date.now() / 1000); const n = (perSec.get(s) ?? 0) + 1; perSec.set(s, n);
  if (perSec.size > 120) perSec.delete([...perSec.keys()][0]);
  stats.peakPerSecond = Math.max(stats.peakPerSecond, n);
};

const qc = new Map();   // quick connect secrets
const waiting = []; let working = 0;
const takeSlot = (cap) => new Promise((resolve) => { if (working < cap) { working++; resolve(); } else waiting.push(resolve); });
function releaseSlot() { if (cfg.capacity <= 0) return; const next = waiting.shift(); if (next) next(); else working = Math.max(0, working - 1); }

const sockets = new Set();
let songsHeld = false;   // the song list is kept back until it is let go (lively-android.mjs, 8F)
let lyr = { asked: 0 }, noWords = false, lyricsMoved = 0, lyricsOn = false, qcHold = false;
const remix = { on: false, asked: [], at: 0 };
let mixesAsked = 0, mixes = null;   // null: no FLACie Web with mixes; else the number its songs start at (/__mixes?from=)
let djOn = null;   // null: no FLACie Web, so no DJ; else whether the DJ talks
const LYRICS = ['Under the city lights we run', 'Every heartbeat calling out your name',
  'Hold on hold on we are almost home', 'Turn it up and let the night begin', 'Nothing ever felt as good as this', 'Sing it loud and never let it go',
  'We were young and we were burning bright', 'Every word you said is in my head', 'Dancing slow beneath the neon sky', 'This is where the story starts again'];
const LONG_LYRICS = ['Under the city lights we run and we run and we never look behind us until the morning finds us somewhere by the sea with all of our friends', 'Supercalifragilisticexpialidociousandeverythingafterit', ...LYRICS.slice(2)];
const frame = (text) => { const p = Buffer.from(text); const h = p.length < 126 ? Buffer.from([0x81, p.length]) : Buffer.from([0x81, 126, p.length >> 8, p.length & 255]); return Buffer.concat([h, p]); };
const push = (type, data = {}) => { for (const s of sockets) try { s.write(frame(JSON.stringify({ MessageType: type, Data: data }))); } catch { } };

// Jams (Jellyfin's SyncPlay), only once GET /__jam?on=1 has been asked (sweep-jam-android.mjs, the sweep's S14), as the web specs' mock-jellyfin.mjs:
// a group's news told on the socket of each person in it (sockets known by their ApiKey), and the few SyncPlay calls a Jam makes (New, Join, Leave,
// List). Off, nothing changes for the other drivers.
let jamOn = false, jamN = 0;
const jamSocks = new Map(), jamGroups = new Map();   // token -> sockets; group id -> { id, name, people: [{ token, name }] }
const jamTell = (token, data) => { for (const s of jamSocks.get(token) ?? []) try { s.write(frame(JSON.stringify({ MessageType: 'SyncPlayGroupUpdate', Data: data }))); } catch { } };
const jamToken = (req) => /Token="([^"]+)"/.exec(req.headers.authorization || '')?.[1] ?? req.headers['x-emby-token'] ?? 'mock-token';
const jamName = (token) => token === 'mock-token-dad' ? 'Dad' : 'tester';
const jamLeave = (token) => { for (const g of jamGroups.values()) if (g.people.some((x) => x.token === token)) {
  g.people = g.people.filter((x) => x.token !== token); jamTell(token, { GroupId: g.id, Type: 'GroupLeft', Data: g.id });
  for (const o of g.people) jamTell(o.token, { GroupId: g.id, Type: 'UserLeft', Data: jamName(token) });
  if (!g.people.length) jamGroups.delete(g.id); } };
// a Jam's queue and commands (3h2, jam-line-android.mjs), as in the web specs' mock: Unpause is for a moment ahead, the same one for everyone. /__jam?skew=ms moves this
// server's clock on, so the group is suddenly that much further into the song than a phone thinks: off, as after a stall
let jamSkew = 0; const jamShut = new Map();
const jamNow = () => Date.now() + jamSkew, jamAt = (g) => (g.pos ?? 0) + (g.on ? Math.max(0, jamNow() - g.from) : 0);
const jamQueue = (g, token, reason) => jamTell(token, { GroupId: g.id, Type: 'PlayQueue', Data: { Reason: reason, Playlist: g.queue, PlayingItemIndex: g.index, StartPositionTicks: Math.round(jamAt(g)) * 10000, IsPlaying: g.on, ShuffleMode: 'Sorted', RepeatMode: 'RepeatNone' } });
const jamCommand = (g, what, when) => { for (const o of g.people) for (const s of jamSocks.get(o.token) ?? []) try { s.write(frame(JSON.stringify({ MessageType: 'SyncPlayCommand', Data: { GroupId: g.id, Command: what, When: new Date(when).toISOString(), PositionTicks: Math.round(g.pos) * 10000, PlaylistItemId: g.queue?.[g.index]?.PlaylistItemId } }))); } catch { } };
const jamPlay = (g) => { if (g.on) return; g.on = true; g.from = jamNow() + 500; jamCommand(g, 'Unpause', g.from); };
const jamPause = (g) => { g.pos = jamAt(g); g.on = false; jamCommand(g, 'Pause', jamNow()); };
const jamJoined = (g, token) => jamTell(token, { GroupId: g.id, Type: 'GroupJoined', Data: { GroupId: g.id, GroupName: g.name, Participants: g.people.map((x) => x.name), State: 'Idle' } });

const json = (res, code, body) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(body === undefined ? '' : JSON.stringify(body)); };
// as Jellyfin: one's own, those open to everyone and those shared with you by name; of any other you are told nothing
const seesList = (l, req) => { const me = isDad(req) ? 'u2' : 'u1'; return (l.Owner ?? 'u1') === me || !!l.IsPublic || (l.Users ?? []).some((x) => x.UserId === me); };
let listsDown = false, listsRefused = false;
const readBody = (req) => new Promise((r) => { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => r(b)); });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const authed = (req, u) => isDad(req) || /Token="mock-token"/.test(req.headers.authorization || '') || req.headers['x-emby-token'] === 'mock-token' || u.searchParams.get('ApiKey') === 'mock-token' || u.searchParams.get('api_key') === 'mock-token';

// a phone that drops its line in the middle of a request must not end the test server: it died so on GitHub after twenty quick skips, and the app fell silent (22 Dec)
for (const e of ['uncaughtException', 'unhandledRejection']) process.on(e, (x) => { if (x?.code === 'EADDRINUSE') { console.error(String(x)); process.exit(1); } console.error('mock went on after: ' + (x?.stack ?? x)); });
http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x'), p = u.pathname, q = u.searchParams, m = req.method;
  // the list of real stations (FLACIE_RADIO_DIRECTORY): without one the Radio page only ever showed that it was looking (4u1)
  if (p === '/__radio/json/stations/search') return json(res, 200, Array.from({ length: 60 }, (_, i) => ({ stationuuid: `mock-${i}`, name: `Station ${i + 1}`, url_resolved: `http://127.0.0.1:9/${i}`, favicon: '', tags: 'pop', country: 'The United Kingdom Of Great Britain And Northern Ireland', countrycode: q.get('countrycode') || 'GB', language: 'english', codec: 'MP3', bitrate: 128, votes: 900 - i, lastcheckok: 1 })));
  if (p === '/__mock') return json(res, 200, { mock: true });   // marker: every test harness checks this before it talks to a Jellyfin
  if (p === '/__stats') return json(res, 200, { ...stats, config: cfg, seconds: (Date.now() - stats.since) / 1000, sockets: sockets.size, libraryCount: songs.length,
    avgLatencyMs: stats.latencyN ? Math.round(stats.latencyMsSum / stats.latencyN) : 0 });
  // ?down=1: the account and its playlists cannot be saved, as with a server that is away; down=0 it is back (2d1)
  if (p === '/__playlists' && q.has('down')) listsDown = q.get('down') === '1';
  // ?refuse=1: Jellyfin answers and says no to every change of a playlist (403)
  if (p === '/__playlists' && q.has('refuse')) listsRefused = q.get('refuse') === '1';
  if (listsRefused && m === 'POST' && p.startsWith('/Playlists')) { await readBody(req); return json(res, 403, {}); }
  if (listsDown && m !== 'GET' && /^\/(Playlists|DisplayPreferences)/.test(p)) { await readBody(req); return json(res, 503, {}); }
  if (p === '/__playlists') return json(res, 200, [...jfLists.values()]);
  // ?drop=tester&hold=ms: that person's line breaks, and a new one is refused for so long (3h2)
  if (p === '/__jam' && q.has('drop')) { const t = 'mock-token' + (q.get('drop') === 'Dad' ? '-dad' : ''); jamShut.set(t, Date.now() + Number(q.get('hold') || 0)); for (const s of jamSocks.get(t) ?? []) s.destroy(); }
  if (p === '/__jam') { if (q.has('on')) jamOn = q.get('on') === '1'; if (q.has('skew')) jamSkew = Number(q.get('skew')) || 0; return json(res, 200, { on: jamOn, sockets: Object.fromEntries([...jamSocks].map(([k, v]) => [jamName(k), v.size])), groups: [...jamGroups.values()].map((g) => ({ id: g.id, name: g.name, people: g.people.map((x) => x.name), on: !!g.on, at: Math.round(jamAt(g)) })), now: Date.now() }); }
  if (jamOn && p === '/GetUtcTime') { const at = new Date(jamNow()).toISOString(); return json(res, 200, { RequestReceptionTime: at, ResponseTransmissionTime: at }); }
  if (jamOn && p.startsWith('/SyncPlay/')) {
    const token = jamToken(req), what = p.slice(10);
    if (what === 'List') return json(res, 200, [...jamGroups.values()].map((g) => ({ GroupId: g.id, GroupName: g.name, Participants: g.people.map((x) => x.name), State: 'Idle' })));
    const b = m === 'POST' ? await readBody(req).then((t) => { try { return JSON.parse(t || '{}'); } catch { return {}; } }) : {};
    if (what === 'New') { jamLeave(token); const g = { id: 'jam-' + (++jamN), name: b.GroupName || 'Jam', people: [{ token, name: jamName(token) }] }; jamGroups.set(g.id, g); setTimeout(() => jamJoined(g, token), 300); }
    // (as Jellyfin does, the news comes on the socket a moment after the call is answered)
    else if (what === 'Join') { const g = jamGroups.get(b.GroupId); if (g?.people.some((x) => x.token === token)) setTimeout(() => { jamJoined(g, token); if (g.queue) jamQueue(g, token, 'NewPlaylist'); }, 700); else if (g) { jamLeave(token); for (const o of g.people) jamTell(o.token, { GroupId: g.id, Type: 'UserJoined', Data: jamName(token) }); g.people.push({ token, name: jamName(token) }); setTimeout(() => { jamJoined(g, token); if (g.queue) jamQueue(g, token, 'NewPlaylist'); }, 700); } }
    else if (what === 'Leave') jamLeave(token);
    else { const g = [...jamGroups.values()].find((x) => x.people.some((y) => y.token === token));
      if (g && what === 'SetNewQueue') { g.queue = (b.PlayingQueue ?? []).map((id, i) => ({ ItemId: id, PlaylistItemId: `${g.id}-${i}` })); g.held = false; g.index = b.PlayingItemPosition ?? 0; g.pos = (b.StartPositionTicks ?? 0) / 10000; g.on = false; for (const o of g.people) jamQueue(g, o.token, 'NewPlaylist'); }
      else if (g && what === 'Unpause') { g.held = false; jamPlay(g); }
      else if (g && what === 'Pause') { g.held = true; if (g.on) jamPause(g); }
      else if (g && what === 'Seek') { g.pos = (b.PositionTicks ?? 0) / 10000; g.on = false; jamCommand(g, 'Seek', jamNow()); }
      else if (g && what === 'Ready' && !g.held) { if (g.on) jamPause(g); clearTimeout(g.soon); g.soon = setTimeout(() => jamPlay(g), 400); } }
    res.writeHead(204); return res.end();
  }
  if (p === '/__listdeletes') return json(res, 200, listDeletes);   // what the phone made in Jellyfin: names, Make public, the people (2d1)
  // a playlist Dad made and shared with the tester (1y5 gap): the phone plays it and never changes or deletes it on the server; every write to it is counted
  // ?public=1: one Dad made public for everyone, shared with nobody by name (3d2: it sits with the tester's own playlists); ?n= and ?from= pick its songs
  if (p === '/__theirs') {
    const id = 'pl' + (jfLists.size + 1), pub = q.get('public') === '1', from = Number(q.get('from') || 0), n = Number(q.get('n') || 3);
    jfLists.set(id, { Id: id, Name: q.get('name') || "Dad's mix", IsPublic: pub, Owner: 'u2', Users: pub ? [] : [{ UserId: 'u1', CanEdit: false }], Ids: songs.slice(from, from + n).map((x) => x.Id), writes: 0 });
    return json(res, 200, { id });
  }
  // another device of this account: /__session?play=film|song|none ("Chrome" in Jellyfin's own player); /Sessions lists it
  if (p === '/__session') { if (q.has('play')) { otherPlays = q.get('play') || 'none'; otherPaused = false; otherDeaf = q.get('deaf') === '1'; noWord = q.get('silent') === '1'; if (q.has('at')) { otherAt = Number(q.get('at')); otherSince = Date.now(); } } return json(res, 200, { play: otherPlays, sent: sentThere, at: otherNow(), paused: otherPaused, song: songs[4].Name }); }
  // the library's songs held back or refused, everything else answers (3w6, first-songs-android.mjs): /__songs?are=held|failing|there
  if (p === '/__songs') { songsAre = q.get('are') || songsAre; return json(res, 200, { are: songsAre }); }
  if (p === '/__cover') { if (q.has('v')) coverV = Number(q.get('v')); return json(res, 200, { v: coverV }); }
  const told = m === 'POST' && /^\/Sessions\/other1\/Playing\/(Stop|Pause|Unpause|PlayPause)$/.exec(p)?.[1];
  if (told && otherDeaf) return json(res, 500, {});
  if (told) { sentThere.push(told); otherAt = otherNow(); otherSince = Date.now(); if (told === 'Stop') otherPlays = 'none'; else otherPaused = told === 'Pause' || told === 'PlayPause' && !otherPaused; return json(res, 204, null); }
  // Where you were, from a FLACie Web on this port (/__remix?web=): the other device's newest moment, 20 s before where it is now
  if (remix.on && p === '/api/where' && m === 'GET') return json(res, 200, { devices: [{ deviceId: 'dev-chrome', device: 'Chrome', kind: 'Web', lastSeen: Date.now(), states: [whereThen()] }] });
  if (remix.on && p === '/api/where/w1') return json(res, 200, { ...whereThen(), queue: songs.slice(2, 8).map((x) => x.Id), index: 2 });
  if (p === '/Sessions' && m === 'GET') {
    if (noWord) return json(res, 500, {});
    if (!otherPlays) return json(res, 200, []);
    const item = otherPlays === 'film' ? { Id: 'film1', Name: 'Endless Voyage', Type: 'Movie', MediaType: 'Video', RunTimeTicks: 89570000000 }
      : otherPlays === 'song' ? { Id: songs[4].Id, Name: songs[4].Name, Type: 'Audio', MediaType: 'Audio', Artists: songs[4].Artists, RunTimeTicks: songs[4].RunTimeTicks } : null;
    return json(res, 200, [{ Id: 'other1', UserId: me.Id, UserName: me.Name, DeviceName: 'Chrome', Client: 'Jellyfin Web', DeviceId: 'dev-chrome', SupportsRemoteControl: true,
      LastActivityDate: new Date().toISOString(), PlayState: { PositionTicks: otherPlays === 'song' ? Math.round(otherSince ? otherNow() * 1e7 : 80880000) : 80880000000, IsPaused: otherPaused }, ...(item ? { NowPlayingItem: item } : {}) }]);
  }
  if (m === 'POST' && p === '/Sessions/other1/Playing') { sentThere.push(q.get('PlayCommand')); return json(res, 204, null); }   // the music sent there (3s5)
  if (p === '/__songshold') { songsHeld = q.get('hold') === '1'; return json(res, 200, { held: songsHeld }); }
  if (p === '/__quick') { qcHold = q.get('hold') === '1'; return json(res, 200, { hold: qcHold }); }   // the code is not approved yet (3r2)
  if (p === '/__reset') { resetStats(); return json(res, 200, { ok: true }); }
  if (p === '/__config') { for (const k of Object.keys(cfg)) if (q.has(k)) cfg[k] = Number(q.get(k)); return json(res, 200, cfg); }
  if (p === '/__profile') { Object.assign(cfg, PROFILES[q.get('name')] ?? PROFILES.fast); return json(res, 200, cfg); }
  if (p === '/__touch') { const n = Number(q.get('n') || 1), now = new Date().toISOString(); for (let i = 0; i < n; i++) songs[(i * 7) % songs.length].DateLastSaved = now; push('LibraryChanged', { ItemsUpdated: songs.slice(0, n).map((s) => s.Id) }); return json(res, 200, { touched: n }); }
  if (p === '/__delete') { const n = Number(q.get('n') || 1); const gone = songs.splice(songs.length - n, n); push('LibraryChanged', { ItemsRemoved: gone.map((s) => s.Id) }); return json(res, 200, { removed: n, left: songs.length }); }
  // GET /__lyrics?on=1: songs answer Jellyfin's lyrics call with timed lines, one every 2.5 s (lyrics-look-android.mjs); off by default
  // &words=http://10.0.2.2:PORT: this server is also the account's FLACie Web there, and says when each word is sung (a word every 0.4 s; 3t1), but every third line lights up whole
  // &web=<the same>: the account's FLACie Web without word times; &moved=<ms>: it has put the lines right by ear then, 1.2 s later (3z5)
  // and one of (3z5, lyrics-timing-android.mjs): &again=1 judged by an older rule and being heard again; &fit=1 put right stretch by stretch (the first five lines 0.7 s
  // later, the rest 2.6 s); &wrong=1 the song follows none of the lines; &plain=1 words without times; &none=1 no words; &long=1 very long lines; &many=1 seventy lines; &down=1 an error.
  // ?stats=1 only says how often the timing was asked for
  if (p === '/__lyrics' && q.has('stats')) return json(res, 200, { asked: lyr.asked });
  if (p === '/__lyrics' && q.has('come')) { lyr.slow = false; return json(res, 200, {}); }   // the words that were on their way arrive
  if (p === '/__lyrics') { lyr = { ...Object.fromEntries(['again', 'fit', 'wrong', 'plain', 'none', 'long', 'many', 'down', 'slow'].map((k) => [k, q.get(k) === '1'])), asked: 0 }; lyricsOn = q.get('on') === '1'; lyricsMoved = Number(q.get('moved') || 0); noWords = !q.get('words'); if (q.get('web')) prefs.CustomPrefs = { 'ipodplayer.profile': JSON.stringify({ v: 1, updated: Date.now(), services: { flacieweb: { url: q.get('web') } } }) }; if (q.get('words')) prefs.CustomPrefs = { 'ipodplayer.profile': JSON.stringify({ v: 1, updated: Date.now(), services: { flacieweb: { url: q.get('words') } } }) };
    return json(res, 200, { lyrics: lyricsOn }); }
  // GET /__remix?web=http://10.0.2.2:PORT: this server is also the account's FLACie Web there, with a remix studio that makes a version in about 6 s (3r1); ?asked=1 says what was asked
  if (p === '/__remix') { if (q.get('web')) { remix.on = true; prefs.CustomPrefs = { 'ipodplayer.profile': JSON.stringify({ v: 1, updated: Date.now(), services: { flacieweb: { url: q.get('web') } } }) }; } return json(res, 200, remix); }
  // GET /__mixes?web=http://10.0.2.2:PORT&from=100: this server is also the account's FLACie Web there and sends today's mixes, songs from that number on (4j9, mixes-android.mjs);
  // another from= later: the same mixes with other songs in them, as a server would send that had worked them out anew
  if (p === '/__mixes') { if (q.has('from')) mixes = Number(q.get('from')); if (q.get('web')) prefs.CustomPrefs = { 'ipodplayer.profile': JSON.stringify({ v: 1, updated: Date.now(), services: { flacieweb: { url: q.get('web') } } }) }; return json(res, 200, { from: mixes, asked: mixesAsked }); }
  if (mixes !== null && p === '/api/recommend/mixes') { mixesAsked++; return json(res, 200, { mixes: [['daily0', 'Daily Mix 1', 0], ['daily1', 'Daily Mix 2', 30]].map(([id, title, at]) => ({ id, title, subtitle: 'From the server',
    tracks: songs.slice(mixes + at, mixes + at + 30).map((x) => ({ path: 'jf:' + x.Id, title: x.Name, artist: x.Artists[0] })) })) }); }
  // GET /__dj?web=http://10.0.2.2:PORT[&on=1]: this server is also the account's FLACie Web there, with a DJ (off unless on=1), so the player's bars show its
  // DJ and microphone buttons as at home (4d4); nothing is ever said
  if (p === '/__dj') { if (q.get('web')) { djOn = q.get('on') === '1'; const had = JSON.parse(prefs.CustomPrefs?.['ipodplayer.profile'] ?? '{"v":1}'); prefs.CustomPrefs = { ...prefs.CustomPrefs, 'ipodplayer.profile': JSON.stringify({ ...had, updated: Date.now(), services: { ...had.services, flacieweb: { url: q.get('web') } } }) }; } return json(res, 200, { on: djOn }); }
  if (djOn !== null && p === '/api/dj/settings') { if (m === 'POST') { try { const b = JSON.parse(await readBody(req)); if (typeof b.enabled === 'boolean') djOn = b.enabled; } catch { } } return json(res, 200, { enabled: djOn, phone: true, auto: true, web: true, windows: true, voiceReady: true }); }
  if (remix.on && p === '/api/remix/styles') return json(res, 200, { ready: true, styles: ['bass', 'slowed', 'deeper', 'sped'].map((id) => ({ id, name: id, about: id })) });
  if (remix.on && m === 'POST' && p === '/api/remix') { let b = ''; for await (const c of req) b += c; remix.asked.push(JSON.parse(b)); remix.at = Date.now(); return json(res, 200, { id: 'job1' }); }
  if (remix.on && p === '/api/remix/job1') { const n = Math.min(100, Math.round((Date.now() - remix.at) / 60)); return json(res, 200, { words: n < 100 ? `Making it ${n}%` : 'Ready', done: n >= 100, failed: false }); }
  const words = lyr.long ? LONG_LYRICS : lyr.many ? Array.from({ length: 70 }, (_, i) => `${LYRICS[i % LYRICS.length]} ${i + 1}`) : LYRICS;
  if (lyricsOn && lyr.down && (p === '/api/lyrics-sync' || /^\/Audio\/[^/]+\/Lyrics$/.test(p))) { lyr.asked++; return json(res, 500, {}); }
  // &slow=1: the words are on their way until ?come=1. A space now and then keeps the phone from giving up (it waits 15 s for each)
  if (lyricsOn && lyr.slow && /^\/Audio\/[^/]+\/Lyrics$/.test(p)) { res.writeHead(200, { 'content-type': 'application/json' }); const mine = lyr; for (let i = 0; mine.slow && i < 60; i++) { res.write(' '); await new Promise((r) => setTimeout(r, 1500)); } return res.end(JSON.stringify({ Metadata: {}, Lyrics: words.map((t) => ({ Text: t })) })); }
  if (lyricsOn && p === '/api/lyrics-sync') lyr.asked++;
  if (lyricsOn && p === '/api/lyrics-sync' && (lyr.none || lyr.plain)) return json(res, 200, { checked: false, offset: 0, lines: [] });
  if (lyricsOn && p === '/api/lyrics-sync' && (lyr.again || lyr.fit || lyr.wrong)) return json(res, 200, { checked: true, offset: 0, wrong: lyr.wrong, made: lyr.fit, again: lyr.again, moved: lyr.fit ? lyricsMoved : 0, words: null,
    lines: words.map((text, i) => ({ t: i * 2500 + 500 + (lyr.fit ? (i < 5 ? 700 : 2600) : 0), text })) });
  if (lyricsOn && /^\/Audio\/[^/]+\/Lyrics$/.test(p) && lyr.none) return json(res, 404, {});
  if (lyricsOn && /^\/Audio\/[^/]+\/Lyrics$/.test(p) && lyr.plain) return json(res, 200, { Metadata: {}, Lyrics: words.map((t) => ({ Text: t })) });
  if (lyricsOn && p === '/api/lyrics-sync') return json(res, 200, { checked: true, offset: lyricsMoved ? 1200 : 0, wrong: false, again: false, moved: lyricsMoved, lines: words.map((text, i) => ({ t: i * 2500 + 500, text })),
    words: noWords ? null : LYRICS.map((text, i) => ({ t: i * 2500 + 500, text, w: i % 3 === 2 ? null : text.split(' ').flatMap((_, j) => [i * 2500 + 500 + j * 280, i * 2500 + 760 + j * 280]) })) });
  if (lyricsOn && /^\/Audio\/[^/]+\/Lyrics$/.test(p)) return json(res, 200, { Metadata: {}, Lyrics: words.map((t, i) => ({ Start: (i * 2.5 + 0.5) * 10_000_000, Text: t })) });
  if (p === '/__event') { push(q.get('type') || 'UserDataChanged'); return json(res, 200, { sockets: sockets.size }); }

  const kind = kindOf(p);
  note(kind);
  const t0 = Date.now();
  stats.inFlight++; stats.peakInFlight = Math.max(stats.peakInFlight, stats.inFlight);
  let done = false;   // the answer was fully sent
  res.on('finish', () => { done = true; const ms = Date.now() - t0; stats.latencyMsSum += ms; stats.latencyN++; stats.maxLatencyMs = Math.max(stats.maxLatencyMs, ms); });
  res.on('close', () => { stats.inFlight--; if (kind === 'stream') { if (done) stats.streamsCompleted++; else stats.streamsAborted++; } releaseSlot(); });
  if (cfg.ratelimit > 0 && (perSec.get(Math.floor(Date.now() / 1000)) ?? 0) > cfg.ratelimit) { stats.throttled++; res.writeHead(429, { 'retry-after': '1' }); done = true; return res.end(); }
  // a small busy server: only `capacity` requests are worked on at once
  if (cfg.capacity > 0) { await takeSlot(cfg.capacity); }
  if (cfg.latency || cfg.jitter) await sleep(cfg.latency + Math.random() * cfg.jitter);
  const finish = () => { };
  if (songsHeld && /\/Items$/.test(p) && /Audio/.test(q.get('IncludeItemTypes') ?? '')) while (songsHeld && !res.destroyed) await sleep(200);
  if (cfg.flaky > 0 && Math.random() < cfg.flaky) { stats.failed++; finish(); return json(res, 503, { error: 'flaky' }); }

  // Quick Connect: the mock approves a code as soon as it is asked about (so no password is ever typed on a test device)
  if (p === '/QuickConnect/Enabled') { finish(); res.writeHead(200, { 'content-type': 'application/json' }); return res.end('true'); }
  if (p === '/QuickConnect/Initiate') { const secret = crypto.randomBytes(16).toString('hex'); qc.set(secret, 0); finish(); return json(res, 200, { Authenticated: false, Secret: secret, Code: String(100000 + Math.floor(Math.random() * 899999)), DeviceId: 'mock', AppName: 'ipodplayer' }); }
  if (p === '/QuickConnect/Connect') { const sec = q.get('secret') ?? ''; const n = (qc.get(sec) ?? -1) + 1; if (n > 0) qc.set(sec, n); finish(); return qc.has(sec) ? json(res, 200, { Authenticated: n >= 1 && !qcHold, Secret: sec, Code: '000000' }) : json(res, 404, {}); }
  if (p === '/Users/AuthenticateWithQuickConnect' && m === 'POST') { await readBody(req); finish(); return json(res, 200, { User: me, AccessToken: 'mock-token' }); }

  if (p === '/System/Info/Public') return json(res, 200, { ServerName: 'Mock Jellyfin', Version: '10.10.0', Id: 'mock' });
  if (p === '/Users/AuthenticateByName' && m === 'POST') {
    const b = JSON.parse((await readBody(req)) || '{}');
    return b.Username === 'tester' && b.Pw === 'pw' ? json(res, 200, { User: me, AccessToken: 'mock-token' }) : json(res, 401, { error: 'bad' });
  }
  if (!authed(req, u)) return json(res, 401, {});
  if (p === '/Users/Me') return json(res, 200, isDad(req) ? dad : me);
  if (p === '/Users' && m === 'GET') return json(res, 200, [me, dad]);
  // playlists in Jellyfin (the phone keeps a copy of each of the account's there): kept as they are sent, with IsPublic and Users
  if (p === '/Playlists' && m === 'POST') { const b = JSON.parse((await readBody(req)) || '{}'); const id = 'pl' + (jfLists.size + listDeletes.length + 1); jfLists.set(id, { Id: id, Made: new Date().toISOString(), Owner: isDad(req) ? 'u2' : 'u1', writes: 0, Name: b.Name, IsPublic: b.IsPublic, Users: b.Users ?? [], Ids: b.Ids ?? [] }); return json(res, 200, { Id: id }); }
  // a playlist deleted: gone from the list, and noted (the phone must never delete someone else's)
  { const dm = /^\/Items\/([^/]+)$/.exec(p); if (dm && m === 'DELETE' && jfLists.has(dm[1])) { listDeletes.push(dm[1]); jfLists.delete(dm[1]); return json(res, 204); } }
  // whose a playlist is, as Jellyfin 10.9+ says it: its Shares, and the caller's own permission (CanEdit for the owner, else their share or 404)
  { const um = /^\/Playlists\/([^/]+)\/Users\/([^/]+)$/.exec(p); if (um && jfLists.has(um[1]) && m === 'GET') {
    const l = jfLists.get(um[1]), caller = isDad(req) ? 'u2' : 'u1';
    if ((l.Owner ?? 'u1') === caller) return json(res, 200, { UserId: caller, CanEdit: true });
    const sh = (l.Users ?? []).find((x) => x.UserId === um[2]); return sh ? json(res, 200, sh) : json(res, 404, {});
  } }
  { const pm = /^\/Playlists\/([^/]+)(\/Items)?$/.exec(p); if (pm && jfLists.has(pm[1])) {
    if (!seesList(jfLists.get(pm[1]), req)) return json(res, 404, {});
    const l = jfLists.get(pm[1]);
    if (!pm[2] && m === 'GET') return json(res, 200, { OpenAccess: !!l.IsPublic, Shares: l.Users ?? [], ItemIds: l.Ids });
    if (m !== 'GET') l.writes = (l.writes ?? 0) + 1;
    if (!pm[2] && m === 'POST') { const b = JSON.parse((await readBody(req)) || '{}'); Object.assign(l, { Name: b.Name ?? l.Name, IsPublic: b.IsPublic ?? l.IsPublic, Users: b.Users ?? l.Users }); return json(res, 204); }
    if (pm[2] && m === 'GET') return json(res, 200, { Items: l.Ids.map((x) => ({ Id: x, Type: 'Audio', PlaylistItemId: 'e' + x })), TotalRecordCount: l.Ids.length });
    if (pm[2]) { await readBody(req); return json(res, 204); }
  } }
  if (p.startsWith('/DisplayPreferences/') && isDad(req)) { if (m === 'POST') { dadPrefs = JSON.parse((await readBody(req)) || '{}'); return json(res, 204); } return json(res, 200, dadPrefs); }
  if (p.startsWith('/DisplayPreferences/')) { if (m === 'POST') { prefs = JSON.parse((await readBody(req)) || '{}'); return json(res, 204); } return json(res, 200, prefs); }
  if (p === '/Users/u1/Items' || (p === '/Users/u2/Items' && isDad(req))) {
    if (q.get('Filters') === 'IsPlayed' && PLAYED > 0) {
      // the first n songs, played a few times each, three days ago (older than the six hours Quick picks keep a just-played song out)
      const when = new Date(Date.now() - 3 * 86_400_000).toISOString();
      const played = songs.slice(0, PLAYED).map((x, i) => ({ ...strip(x), UserData: { Played: true, PlayCount: 2 + (i % 5), LastPlayedDate: when, IsFavorite: false } }));
      return json(res, 200, { Items: played, TotalRecordCount: played.length });
    }
    if (q.get('Filters') === 'IsPlayed' || q.get('Filters') === 'IsFavorite') return json(res, 200, { Items: [], TotalRecordCount: 0 });
    // the account's playlists in Jellyfin: the ones the phone made here (else a sync takes them for deleted on the server and drops them)
    if (q.get('IncludeItemTypes') === 'Playlist') { const l0 = [...jfLists.values()].filter((l) => seesList(l, req)); return json(res, 200, { Items: l0.map((l) => ({ Id: l.Id, Name: l.Name, Type: 'Playlist', MediaType: 'Audio', ...(l.Made && { DateCreated: l.Made }) })), TotalRecordCount: l0.length }); }
    if (q.get('IncludeItemTypes') !== 'Audio') return json(res, 200, { Items: [], TotalRecordCount: 0 });
    while (songsAre === 'held' && !req.destroyed) await sleep(150);
    if (songsAre === 'failing') return json(res, 503, {});
    const start = Number(q.get('StartIndex') || 0), limit = Number(q.get('Limit') || 100);
    const since = q.get('MinDateLastSaved');
    const all = since ? songs.filter((s) => s.DateLastSaved > since) : songs;
    const withStreams = /MediaStreams|MediaSources/.test(q.get('Fields') || '');
    stats.itemsPages++; if (since) stats.itemsDeltas++; if (withStreams) stats.itemsWithStreams++;
    const page = all.slice(start, start + limit).map((s) => (withStreams ? sources(s) : strip(s)));
    return json(res, 200, { Items: page, TotalRecordCount: all.length, StartIndex: start });
  }
  let mm = /^\/Users\/u1\/Items\/([0-9a-f]{32})$/.exec(p);
  if (mm) { const s = songs.find((x) => x.Id === mm[1]); return s ? json(res, 200, sources(s)) : json(res, 404, {}); }
  // Jellyfin's own conversion: a real Ogg Opus of the song's length at the bitrate asked for, sent without its size, as the real one does. The same noise each time (seed): asked for twice, a song is the same size twice, as from a real server
  if (/^\/Audio\/[^/]+\/universal/.test(p)) {
    if (cfg.nocopy) { stats.copiesRefused = (stats.copiesRefused ?? 0) + 1; return json(res, 500, {}); }   // __config?nocopy=1: a server whose converter is broken
    stats.copiesMade = (stats.copiesMade ?? 0) + 1;
    const it = songs.find((x) => x.Id === p.split('/')[2]), secs = Math.round((it?.RunTimeTicks ?? 1.2e9) / 1e7), k = Math.round(Number(q.get('AudioBitRate') || 128000) / 1000);
    const ff = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', `anoisesrc=d=${secs}:c=pink:a=0.2:seed=7`, '-c:a', 'libopus', '-b:a', `${k}k`, '-f', 'opus', 'pipe:1'], { windowsHide: true });
    ff.on('error', (e) => { console.error('the mock needs ffmpeg for a small copy: ' + e.message); if (!res.headersSent) res.writeHead(500); res.end(); });
    ff.on('spawn', () => { res.writeHead(200, { 'Content-Type': 'audio/ogg' }); ff.stdout.pipe(res); }); req.on('close', () => ff.kill()); return;
  }
  if (/^\/Audio\/[^/]+\/stream/.test(p)) {
    const wav = audioFor && songs.find((x) => x.Id === p.split('/')[2])?.Name === audioFor ? (globalThis.ownWav ??= fs.readFileSync(arg('audio', ''))) : wavAll;
    const r = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
    const from = r && r[1] !== '' ? +r[1] : 0, to = r && r[2] !== '' ? Math.min(+r[2], wav.length - 1) : wav.length - 1;
    stats.streamsOpened++;
    // the songs asked for, in order, since the last /__reset: the first is the one tapped, later ones the player reading ahead (info-copy-android.mjs)
    { const sid = p.split('/')[2]; if (!stats.streamOrder.includes(sid) && stats.streamOrder.length < 50) stats.streamOrder.push(sid); }
    if (cfg.first > 0) await sleep(cfg.first);
    if (res.destroyed) return;
    res.writeHead(r ? 206 : 200, { 'content-type': arg('audio', '') && !audioFor ? 'audio/flac' : 'audio/wav', 'accept-ranges': 'bytes', 'content-length': to - from + 1, ...(r ? { 'content-range': `bytes ${from}-${to}/${wav.length}` } : {}) });
    const body = wav.subarray(from, to + 1);
    if (!cfg.streamms || body.length < 8) return res.end(body);
    // sent over streamms in 8 pieces: a client that gives up before the end shows as an aborted stream
    const piece = Math.ceil(body.length / 8); let off = 0;
    const timer = setInterval(() => { if (res.destroyed || res.writableEnded) return clearInterval(timer); res.write(body.subarray(off, off + piece)); off += piece; if (off >= body.length) { clearInterval(timer); res.end(); } }, cfg.streamms / 8);
    res.on('close', () => clearInterval(timer));
    return;
  }
  mm = /^\/Items\/([^/]+)\/Images\/Primary/.exec(p);
  if (mm) {
    const tag = q.get('tag') || 'tag', etag = `"${mm[1].slice(0, 8)}-${tag}${coverV > 1 ? `-${coverV}` : ''}"`;
    const variant = `${q.get('maxWidth') || q.get('fillWidth') || 'orig'}px-${(q.get('format') || 'default').toLowerCase()}-q${q.get('quality') || '-'}`;
    stats.imageVariants[variant] = (stats.imageVariants[variant] ?? 0) + 1;
    const seen = (imageSeen.get(req.url) ?? 0) + 1; imageSeen.set(req.url, seen);
    if (seen === 1) stats.imageUrls++; else stats.imageRepeats++;
    if (req.headers['if-none-match'] === etag) { stats.notModified++; res.writeHead(304); return res.end(); }
    res.writeHead(200, { 'content-type': 'image/png', etag, 'cache-control': 'public, max-age=31536000' });
    return res.end(coverV > 1 ? green : process.argv.includes('--covers') ? coverPng(mm[1]) : process.argv.includes('--colours') ? colourCover(mm[1]) : jpeg);
  }
  if (m === 'GET') return json(res, 200, { Items: [], TotalRecordCount: 0 });
  await readBody(req);
  return json(res, 204);
}).on('upgrade', (req, sock) => {
  if (!/^\/socket/.test(req.url)) return sock.destroy();
  { const t = new URL(req.url, 'http://x').searchParams; if ((jamShut.get(t.get('ApiKey') || t.get('api_key') || 'mock-token') ?? 0) > Date.now()) return sock.destroy(); }
  const key = req.headers['sec-websocket-key'] || '';
  const accept = crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  sock.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
  sockets.add(sock); note('socket');
  { const t = new URL(req.url, 'http://x').searchParams; const token = t.get('ApiKey') || t.get('api_key') || 'mock-token';
    if (!jamSocks.has(token)) jamSocks.set(token, new Set()); jamSocks.get(token).add(sock); const gone = () => jamSocks.get(token)?.delete(sock); sock.on('close', gone); sock.on('error', gone); }
  sock.on('data', () => { /* client frames (pings, keep-alives) are ignored */ });
  sock.on('close', () => sockets.delete(sock)); sock.on('error', () => sockets.delete(sock));
}).listen(PORT, HOST, () => console.log(`mock jellyfin on ${HOST}:${PORT} (${N} items; config ${JSON.stringify(cfg)})`));
