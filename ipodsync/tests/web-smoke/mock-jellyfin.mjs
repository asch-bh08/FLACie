// A tiny stand-in for Jellyfin, just enough for FLACie Web to sign in and show a library. Account: tester / pw (an administrator).
import http from 'node:http';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
// song 1 is an Apple Lossless .m4a (a real file), which browsers cannot play: FLACie Web has to decode it itself
const alacFile = fs.readFileSync(path.join(here, 'fixtures', 'tone-alac.m4a'));

const PORT = Number(process.env.PORT || 8196);
const coverDir = path.join(here, 'fixtures', 'covers');
const realCovers = process.argv.includes('--shots') || process.env.MOCK_COVERS === '1' ? fs.readdirSync(coverDir).filter((f) => f.endsWith('.jpg')).sort().map((f) => fs.readFileSync(path.join(coverDir, f))) : [];
const artists = ['Aurora Vale', 'Brass Monkeys', 'Cobalt Sky', 'Delta Hum', 'Echo Harbour'];
const genres = ['Rock', 'Jazz', 'Electronic', 'Pop', 'Classical'];
const words = ['Sunrise', 'Harbour', 'Static', 'Velvet', 'Lantern', 'Meridian', 'Orbit', 'Paper'];
const songs = [];
let theirs = null;
for (let a = 0; a < artists.length; a++) {
  for (let al = 0; al < 2; al++) {
    for (let t = 1; t <= 4; t++) {
      const n = songs.length + 1;
      songs.push({
        Id: `s${n}`,
        Name: `${words[(n * 3) % 8]} ${n}`,
        Artists: [artists[a]],
        AlbumArtist: artists[a],
        Album: `${artists[a].split(' ')[0]} Album ${al + 1}`,
        AlbumId: `al${a}${al}`,
        IndexNumber: t,
        ParentIndexNumber: 1,
        RunTimeTicks: (150 + n * 7) * 10_000_000,
        ProductionYear: 1990 + a * 7 + al * 3,
        Path: `/music/${artists[a]}/Album ${al + 1}/${String(t).padStart(2, '0')} song ${n}.${n === 1 ? 'm4a' : n === 22 ? 'opus' : 'flac'}`,
        Genres: [genres[a]],
        DateCreated: new Date(Date.UTC(2024, a, 1 + al * 10 + t)).toISOString(),
        ImageTags: { Primary: 'x' },
        MediaType: 'Audio',
      });
    }
  }
}
// BIG_SONGS=10000 (the Alexa load test, tests/alexa-e2e): that many more songs, so a 10,000 song library can be listed. Unset, nothing changes.
for (let i = 0; i < Number(process.env.BIG_SONGS || 0); i++) {
  const n = songs.length + 1, a = i % 400;
  songs.push({ Id: `b${i}`, Name: `Big Song ${i}`, Artists: [`Big Artist ${a}`], AlbumArtist: `Big Artist ${a}`, Album: `Big Album ${i % 1200}`, AlbumId: `bal${i % 1200}`, IndexNumber: 1 + (i % 12), ParentIndexNumber: 1,
    RunTimeTicks: 2_000_000_000, ProductionYear: 1970 + (i % 50), Path: `/music/big/${i}.flac`, Genres: [genres[i % 5]], DateCreated: new Date(Date.UTC(2023, 0, 1) + i * 60_000).toISOString(), ImageTags: { Primary: 'x' }, MediaType: 'Audio' });
}
// ---- Hi-Res lab (1e-hires.spec.ts): exact MediaStreams, so the badge can be checked against the real facts. Deterministic, no randomness ----
// [codec, container, bitDepth, sampleRate, bitRate bps, file name, expected badge]
const labSpec = [
  ['flac', 'flac', 24, 96000, 2800000, 'Lab 1.flac'],
  ['flac', 'flac', 16, 44100, 1700000, 'Lab 2.flac'],
  ['flac', 'flac', 16, 44100, 2000000, 'Lab 3.flac'],
  ['flac', 'flac', 16, 44100, 1411000, 'Lab 4 [Hi-Res].flac'],   // named Hi-Res, really CD quality
  ['flac', 'flac', 24, 44100, 1900000, 'Lab 5.flac'],
  ['flac', 'flac', 16, 48000, 1300000, 'Lab 6.flac'],            // the one whose first Jellyfin item request fails (HTTP 500 once)
  ['mp3', 'mp3', 0, 44100, 320000, 'Lab 7.mp3'],
  ['flac', 'flac', 24, 192000, 5000000, 'Lab 8.flac'],
];
const lab = labSpec.map((s, i) => ({
  Id: `h${i + 1}`,
  Name: s[5].replace(/\.\w+$/, ''),
  Artists: ['Hires Lab'],
  AlbumArtist: 'Hires Lab',
  Album: 'Lab Album',
  AlbumId: 'alLab',
  IndexNumber: i + 1,
  ParentIndexNumber: 1,
  RunTimeTicks: 120 * 10_000_000,
  ProductionYear: 2020,
  Path: `/music/Hires Lab/Lab Album/${s[5]}`,
  Genres: ['Electronic'],
  NormalizationGain: -6,   // the loudness gain Jellyfin measured (the loud lab songs are turned down 6 dB when volume levelling is on)
  DateCreated: new Date(Date.UTC(2025, 0, 1 + i)).toISOString(),
  ImageTags: { Primary: 'x' },
  MediaType: 'Audio',
}));
songs.push(...lab);
// ---- search page (1r-search-artist.spec.ts): "prodigy" is The Prodigy (two albums, a single, an EP, 12 songs) far more than Prodigy (3 songs) ----
const prodigy = [   // (titles that sort after "Harbour", so the iPod lists keep their order: 1m-ipod.spec.ts)
  ['The Prodigy', 'The Fat of the Land', 1997, ['Smack My Bitch Up', 'Mindfields', 'Serial Thrilla', 'Narayan', 'Spitfire']],
  ['The Prodigy', 'Music for the Jilted Generation', 1994, ['Voodoo People', 'Poison', 'No Good (Start the Dance)', 'One Love']],
  ['The Prodigy', 'Out of Space', 1992, ['Out of Space']],
  ['The Prodigy', 'What Evil Lurks EP', 1991, ['What Evil Lurks', 'We Are the Ruffest']],
  ['Prodigy', 'H.N.I.C.', 2000, ['Keep It Thoro', 'Rock Dat Shit', 'Wanna Be Thugs']],
  // the search page (1z-search-top.spec.ts, owner, 25 Nov): "…" is a song the library has, so it is the Top result, above playlists and downloads
  ['Yeah Yeah Yeahs', "It's Blitz!", 2009, ['Zero', 'Heads Will Roll', 'Soft Shock', 'Skeletons']],
];
for (const [artist, album, year, titles] of prodigy) {
  titles.forEach((t, i) => {
    const n = songs.length + 1;
    songs.push({ Id: `p${n}`, Name: t, Artists: [artist], AlbumArtist: artist, Album: album, AlbumId: `pal-${album.replace(/\W/g, '')}`, IndexNumber: i + 1, ParentIndexNumber: 1,
      RunTimeTicks: (200 + i * 11) * 10_000_000, ProductionYear: year, Path: `/music/${artist}/${album}/${String(i + 1).padStart(2, '0')} ${t}.flac`, Genres: ['Electronic'],
      DateCreated: new Date(Date.UTC(2024, 6, 1 + n % 28)).toISOString(), ImageTags: { Primary: 'x' }, MediaType: 'Audio' });
  });
}
// VERSIONS=1 (4j7-after-one-song.spec.ts, on a mock of its own): a single that holds only its own versions, one under the remixer's name, and an album with two of one song
if (process.env.VERSIONS) for (const [by, album, titles] of [
  ['Lab Joy', 'Dreamer', ['Dreamer (Radio Edit)', 'Dreamer (Club Mix)', 'Dreamer Extended Mix', 'Dreamer (Loveland Remix)']],
  ['Nova Lane', 'Night Roads', ['Signals', 'Long Way Down', 'Long Way Down (Live)', 'Paper Moon']],
]) titles.forEach((t, i) => songs.push({ Id: `p9${album === 'Dreamer' ? 1 : 2}${i}`, Name: t, Artists: [t.includes('Loveland') ? 'Loveland' : by], AlbumArtist: by, Album: album, AlbumId: `val-${album.replace(/\W/g, '')}`, IndexNumber: i + 1, ParentIndexNumber: 1,
  RunTimeTicks: (200 + i * 11) * 10_000_000, ProductionYear: 1994, Path: `/music/${by}/${album}/0${i + 1} ${t}.flac`, Genres: ['Electronic'], DateCreated: new Date(Date.UTC(2024, 6, 1 + i)).toISOString(), ImageTags: { Primary: 'x' }, MediaType: 'Audio' }));
// VARIOUS=1 (4n1-go-to-artist.spec.ts, on a mock of its own): a collection filed under "Various Artists", each song by somebody
if (process.env.VARIOUS) [['Paper Kites', 'Loveland'], ['Stone Steps', 'Nova Lane']].forEach(([t, by], i) => songs.push({ Id: `p93${i}`, Name: t, Artists: [by], AlbumArtist: 'Various Artists', Album: 'Lab Party', AlbumId: 'val-LabParty', IndexNumber: i + 1, ParentIndexNumber: 1,
  RunTimeTicks: 45 * 10_000_000, ProductionYear: 2001, Path: `/music/Various Artists/Lab Party/0${i + 1} ${t}.flac`, Genres: ['Electronic'], DateCreated: new Date(Date.UTC(2024, 6, 1 + i)).toISOString(), ImageTags: { Primary: 'x' }, MediaType: 'Audio' }));
// like a real Jellyfin: every item names its album's picture (AlbumPrimaryImageTag) as well as its own, and says when it was last saved
const saved0 = new Date(Date.UTC(2025, 5, 1)).toISOString();
for (const x of songs) { x.AlbumPrimaryImageTag = 'at-' + x.AlbumId; x.DateLastSaved = saved0; }
// ---- songs with no tags (3b6-info-untagged.spec.ts, owner 19 Dec: "…"): files Jellyfin knows only by name,
// as a download or a lossless swap can be, so no album, year, genre or track number. "Quiet Copy" is in the library twice, as the same recording: the
// untagged file first (so it is the copy a lookup by name finds), then a fully tagged one. "Lone Tagless" has no other copy: only the MusicBrainz match
// the person chooses knows its album and year. Old dates, so neither shows among the recently added. ----
const bare = (id, name, extra) => ({ Id: id, Name: name, Artists: ['Untagged Lab'], RunTimeTicks: 180 * 10_000_000, Path: `/music/Untagged Lab/${name}.flac`,
  DateCreated: new Date(Date.UTC(2019, 0, 1)).toISOString(), DateLastSaved: saved0, ImageTags: { Primary: 'x' }, MediaType: 'Audio', ...extra });
songs.push(
  bare('s901', 'Quiet Copy', {}),
  bare('s902', 'Quiet Copy', { AlbumArtist: 'Untagged Lab', Album: 'Quiet Album', AlbumId: 'alQuiet', AlbumPrimaryImageTag: 'at-alQuiet', IndexNumber: 4, ParentIndexNumber: 1,
    ProductionYear: 2011, Genres: ['Ambient'], Path: '/music/Untagged Lab/Quiet Album/04 Quiet Copy.flac' }),
  bare('s903', 'Lone Tagless', {}),
);
const labItem = (x) => {
  const s = labSpec[Number(x.Id.slice(1)) - 1];
  const stream = { Type: 'Audio', Codec: s[0], Channels: 2, BitRate: s[4], SampleRate: s[3] };
  if (s[2] > 0) stream.BitDepth = s[2];
  return { ...x, MediaSources: [{ Container: s[1], Path: x.Path, Size: 5_000_000, Bitrate: s[4], RunTimeTicks: x.RunTimeTicks, MediaStreams: [stream] }] };
};
// a tiny silent WAV for the lab songs (the browser plays it whatever the "format" claims)
const wav = (() => {
  const rate = 8000, n = rate * 3, b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  return b;
})();
// 1s7: with /__tunes?on=1 every song plays a tune of its own (notes every quarter second, from its id), so FLACie Web can fingerprint the library
// and place a station's sound in a song; "Lab Sync UK" plays Lab 1's tune from 10 s in while naming it
let tunes = false; const tuneCache = new Map(), staticReads = new Set();
const tunePcm = (id, secs = 45) => { let seed = [...id].reduce((a, c) => a * 31 + c.charCodeAt(0), 7) % 2147483648, f = 300; const n = 8000 * secs, b = Buffer.alloc(n * 2);
  const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  for (let i = 0; i < n; i++) { if (i % 2000 === 0) f = 220 + Math.floor(rnd() * 24) * 40; b.writeInt16LE(Math.round(5000 * Math.sin(i * 2 * Math.PI * f / 8000)), i * 2); } return b; };
const tuneOf = (id) => { if (!tuneCache.has(id)) { const pcm = tunePcm(id, id === 'h1' ? 150 : 45), h = Buffer.from(wav.subarray(0, 44)); h.writeUInt32LE(36 + pcm.length, 4); h.writeUInt32LE(pcm.length, 40); tuneCache.set(id, Buffer.concat([h, pcm])); } return tuneCache.get(id); };
// 4t6: with /__long?secs=240 every song's sound lasts that long, as real ones do (0: the 3 s again). A song of 3 s over a station's adverts ends before anything is known of them
let longWav = null;
// 4n1: with /__flac?on=1 Lab 1 is a real FLAC of 150 s, written here (no ffmpeg on every machine) as most are: with no table of where each second lies, so a
// browser that jumps in it asks for one place after another until it has found the second. Loud and quiet parts take turns, so it can't guess the place from the length.
let flacOn = false, flacFile = null;
const flacSong = () => flacFile ??= (() => {
  const table = (width, poly) => Array.from({ length: 256 }, (_, i) => { let c = i << (width - 8); for (let k = 0; k < 8; k++) c = c & (1 << (width - 1)) ? (c << 1) ^ poly : c << 1; return c & ((1 << width) - 1); });
  const t8 = table(8, 0x07), t16 = table(16, 0x8005), crc8 = (b) => b.reduce((c, x) => t8[c ^ x], 0), crc16 = (b) => { let c = 0; for (const x of b) c = ((c << 8) & 0xffff) ^ t16[(c >> 8) ^ x]; return c; };
  const BLOCK = 4096, RATE = 44100, frames = Math.floor(150 * RATE / BLOCK), out = [];
  const info = Buffer.alloc(42); info.write('fLaC'); info.writeUInt32BE(0x80000000 + 34 >>> 0, 4); info.writeUInt16BE(BLOCK, 8); info.writeUInt16BE(BLOCK, 10);
  info.writeBigUInt64BE((BigInt(RATE) << 44n) | (1n << 41n) | (15n << 36n) | BigInt(frames * BLOCK), 18); out.push(info);   // (44.1 kHz, two channels, 16 bit)
  const loud = Buffer.alloc(1 + BLOCK * 2); loud[0] = 0x02; for (let i = 0; i < BLOCK; i++) loud.writeInt16BE(Math.round(4000 * Math.sin(i * 2 * Math.PI * 40 / BLOCK) + 300 * Math.sin(i * i)), 1 + i * 2);
  const still = Buffer.from([0x00, 0, 0]);
  for (let n = 0; n < frames; n++) {
    const no = n < 0x80 ? [n] : [0xc0 | (n >> 6), 0x80 | (n & 63)], head = [0xff, 0xf8, 0xc9, 0x18, ...no], sec = n * BLOCK / RATE, quiet = Math.floor(sec / 13) % 3 === 1 || n % 5 === 0;
    const body = Buffer.concat([Buffer.from([...head, crc8(head)]), quiet ? still : loud, quiet ? still : loud]), end = Buffer.alloc(2); end.writeUInt16BE(crc16(body)); out.push(body, end);
  }
  return Buffer.concat(out);
})();
let syncMp3 = null;
const syncSound = () => syncMp3 ??= (() => { const secs = 200, pcm = Buffer.alloc(8000 * 2 * secs), lab1 = tunePcm('h1', 150);
  lab1.copy(pcm, 0, 10 * 16000, 150 * 16000);   // Lab 1 (2.5 min) from 10 s to its end (140 s), then quiet
  return execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-f', 's16le', '-ar', '8000', '-ac', '1', '-i', 'pipe:0', '-ar', '44100', '-ac', '1', '-b:a', '128k', '-write_xing', '0', '-f', 'mp3', 'pipe:1'], { input: pcm, maxBuffer: 64 << 20 }); })();
let flakyFailed = false;
const radioAsks = [], radioPlays = []; let radioDown = false, radioRefused = 0;
let longSession = false, sessionPaused = false, sessionDeaf = false; const LONG = 'A very long name that goes on and on, with a remix, a feature and the year it came out, far wider than any screen';
let noLyrics = new Set(), heldLyrics = null, untimedWords = new Set(['s7']);
// this one never has any: a server that looked ahead for its words before 1z-made-lyrics.spec.ts asked for none would keep them, and show those
// (s40 gets made-by-ear words from 1z-made-lyrics, and the server keeps them: a spec that needs a song without any takes s39, which no spec makes words for; 4j8, 25 Dec)
const wordless = ['s40', 's39'];
const streamLog = [];
const counts = { sessions: 0, usersMe: 0, items: 0, item: 0, stream: 0, image: 0, streamAborted: 0, streamCapped: 0, streamHung: 0, imageRepeats: 0, imageFull: 0, imageRow: 0, jamNew: 0 };
// every picture asked for, by item + tag + size, so a test can see a cover fetched twice or at a size nobody should use
const images = new Map();
// GET /__stream?delay=ms makes the song streams slow (ms between chunks), so a stream the server drops half way is visible as streamAborted
let streamDelay = 0, firstByte = 0;
// GET /__stream?hang=next: the next song whose stream is asked for never gets an answer (no headers, nothing), on every request for it, like a Jellyfin
// that takes the request and goes quiet (1z-jellyfin-no-reply). Any other /__stream call without hang= clears it.
let hang = '', hungId = '';
let itemHang = '';
// GET /__swapped?ids=s4,s5 (or all): those songs' files were swapped for better ones: their own ids are gone (404) and Jellyfin has them under a new one (new-s4), which its
// name search finds; no ids clears it (1z-swapped-song, 4x1)
let swapped = new Set();
let outageUntil = 0;
let droppedRevoked = false, droppedSignIns = 0;   // /__revoke
let prefsDelay = 0;
// the library listing carries MediaSources/MediaStreams when asked (Fields=MediaSources,MediaStreams), like Jellyfin: plain songs are CD-quality FLAC.
// The Hi-Res lab songs are left out on purpose, so 1e-hires.spec.ts keeps exercising the per-song read (with its one HTTP 500).
const withSources = (x) => ((x.Id.startsWith('s') || x.Id.startsWith('p')) && x.Id !== 's1'
  ? { ...x, MediaSources: [{ Container: 'flac', Path: x.Path, Size: 20_000_000, Bitrate: 1_000_000, RunTimeTicks: x.RunTimeTicks, MediaStreams: [{ Type: 'Audio', Codec: 'flac', Channels: 2, BitRate: 1_000_000, SampleRate: 44100, BitDepth: 16 }] }] }
  : x);
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
let filmSession = false;
let phoneSession = false; const sessionAsks = [];
const me = { Id: 'u1', Name: 'tester', Policy: { IsAdministrator: true } };
// listener / pw: a normal user (not an administrator) with the same library, for the admin-only checks (ONE APP 1i)
const listener = { Id: 'u2', Name: 'listener', Policy: { IsAdministrator: false } };
// newcomer / pw: an account nothing has ever been played on, for what a page says then (4e2-devices-hard; no test may play a song as this one)
const newcomer = { Id: 'u4', Name: 'newcomer', Policy: { IsAdministrator: false } };
let prefs = { Id: 'ipodplayer', Client: 'ipodplayer', CustomPrefs: {} };
// "sharer" (u5) and "guest" (u6), for the playlists people share (2d1): the tester's library, a profile of their own each, and playlists as Jellyfin 10.9 keeps them:
// one owner, whom it never names, open or not, shared by name; nobody else may change one. GET /__lists says what is there and who wrote it.
const pair = { u5: { Id: 'u5', Name: 'sharer', Policy: { IsAdministrator: false } }, u6: { Id: 'u6', Name: 'guest', Policy: { IsAdministrator: false } } };
const pairPrefs = { u5: { CustomPrefs: {} }, u6: { CustomPrefs: {} } };
let pairLists = [], pairWrites = [], pairN = 0, pairDown = false, pairRefused = false;
async function pairAsks(who, p, q, m, req, res) {
  const sees = (l) => l.owner === who || l.OpenAccess || l.Shares.some((s) => s.UserId === who);
  if (p === '/Users/Me') return json(res, 200, pair[who]);
  if (p.startsWith('/DisplayPreferences/')) { if (m !== 'POST') return json(res, 200, pairPrefs[who]); pairPrefs[who] = JSON.parse((await readBody(req)) || '{}'); return json(res, 204); }
  if (p === '/Users/u1/Items' && q.get('IncludeItemTypes') === 'Playlist') { const l = pairLists.filter(sees); return json(res, 200, { Items: l.map((x) => ({ Id: x.Id, Name: x.Name, Type: 'Playlist', MediaType: 'Audio' })), TotalRecordCount: l.length }); }
  const [, a, id, sub] = p.split('/');
  if (a === 'Playlists' && pairDown) return json(res, 400, { error: 'away' });
  if (a === 'Playlists' && pairRefused && m === 'POST') { await readBody(req); return json(res, 403, {}); }
  if (a === 'Playlists' && !id && m === 'POST') {
    const b = JSON.parse(await readBody(req)); const l = { Id: `pair${++pairN}`, owner: who, Name: b.Name, OpenAccess: b.IsPublic ?? true, Shares: b.Users ?? [], ItemIds: b.Ids ?? [] };
    pairLists.push(l); pairWrites.push([who, 'makes', b.Name]); return json(res, 200, { Id: l.Id });
  }
  const l = pairLists.find((x) => x.Id === id && sees(x));
  if (a === 'Playlists' && id) {
    if (!l) return json(res, 404, {});
    if (m === 'POST' && !sub) { pairWrites.push([who, 'writes', l.Name]); if (l.owner !== who) return json(res, 403, {}); const b = JSON.parse(await readBody(req)); if (b.Name != null) l.Name = b.Name; if (b.IsPublic != null) l.OpenAccess = b.IsPublic; if (b.Users) l.Shares = b.Users; if (b.Ids) l.ItemIds = [...new Set(b.Ids)]; return json(res, 204); }
    if (sub === 'Users') { const s = l.Shares.find((x) => x.UserId === who); return l.owner === who ? json(res, 200, { UserId: who, CanEdit: true }) : s ? json(res, 200, s) : json(res, 404, {}); }
    if (m === 'GET' && !sub) return json(res, 200, { OpenAccess: l.OpenAccess, Shares: l.Shares, ItemIds: l.ItemIds });
  }
  if (a === 'Items' && l && m === 'DELETE') { pairWrites.push([who, 'deletes', l.Name]); if (l.owner !== who) return json(res, 403, {}); pairLists = pairLists.filter((x) => x !== l); return json(res, 204); }
  return false;
}

const json = (res, code, body) => {
  res.writeHead(code, { 'content-type': 'application/json' });
  res.end(body === undefined ? '' : JSON.stringify(body));
};
const readBody = (req) =>
  new Promise((resolve) => {
    let b = '';
    req.on('data', (c) => (b += c));
    req.on('end', () => resolve(b));
  });

// Jams (Jellyfin's SyncPlay), only once GET /__jam?on=1 has been asked (3d-sweep-h.spec.ts, S14): the socket Jellyfin tells a group's news on, and the
// few SyncPlay calls a Jam makes (New, Join, Leave, List). Off, the socket is refused as before, so no other spec sees a connected socket.
let jamOn = false, jamN = 0;
const jamSocks = new Map(), jamGroups = new Map();   // token -> sockets; group id -> { id, name, people: [{ token, name }] }
const wsFrame = (text) => { const p = Buffer.from(text); const h = p.length < 126 ? Buffer.from([0x81, p.length]) : Buffer.from([0x81, 126, p.length >> 8, p.length & 255]); return Buffer.concat([h, p]); };
const jamTell = (token, data) => { for (const s of jamSocks.get(token) ?? []) try { s.write(wsFrame(JSON.stringify({ MessageType: 'SyncPlayGroupUpdate', Data: data }))); } catch { } };
const jamToken = (req) => /Token="([^"]+)"/.exec(req.headers.authorization || '')?.[1] ?? req.headers['x-emby-token'] ?? 'mock-token';
const jamName = (token) => token === 'mock-token-listener' ? 'listener' : 'tester';
const jamLeave = (token) => { for (const g of jamGroups.values()) if (g.people.some((x) => x.token === token)) {
  g.people = g.people.filter((x) => x.token !== token); jamTell(token, { GroupId: g.id, Type: 'GroupLeft', Data: g.id });
  for (const o of g.people) jamTell(o.token, { GroupId: g.id, Type: 'UserLeft', Data: jamName(token) });
  if (!g.people.length) jamGroups.delete(g.id); } };
// a Jam's queue and commands (3h2, 1z-jam-in-line): Unpause is for a moment ahead, the same one for everyone, as Jellyfin does it. ?lag=ms on /__jam: the listener
// hears of each command this much later
let jamLag = 0; const jamShut = new Map();
const jamAt = (g) => g.pos + (g.on ? Math.max(0, Date.now() - g.from) : 0);
const jamQueue = (g, token, reason) => jamTell(token, { GroupId: g.id, Type: 'PlayQueue', Data: { Reason: reason, Playlist: g.queue, PlayingItemIndex: g.index, StartPositionTicks: Math.round(jamAt(g)) * 10000, IsPlaying: g.on, ShuffleMode: 'Sorted', RepeatMode: 'RepeatNone' } });
const jamCommand = (g, what, when) => { for (const o of g.people) setTimeout(() => { for (const s of jamSocks.get(o.token) ?? []) try { s.write(wsFrame(JSON.stringify({ MessageType: 'SyncPlayCommand', Data: { GroupId: g.id, Command: what, When: new Date(when).toISOString(), PositionTicks: Math.round(g.pos) * 10000, PlaylistItemId: g.queue?.[g.index]?.PlaylistItemId } }))); } catch { } }, o.token === 'mock-token-listener' ? jamLag : 0); };
const jamPlay = (g) => { if (g.on) return; g.on = true; g.from = Date.now() + 500; jamCommand(g, 'Unpause', g.from); };
const jamPause = (g) => { g.pos = jamAt(g); g.on = false; jamCommand(g, 'Pause', Date.now()); };
const jamJoined = (g, token) => jamTell(token, { GroupId: g.id, Type: 'GroupJoined', Data: { GroupId: g.id, GroupName: g.name, Participants: g.people.map((x) => x.name), State: 'Idle' } });

http
  .createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x');
    if (u.pathname === '/__jam') {
      // ?drop=listener&hold=ms: that person's line breaks, and a new one is refused for so long (3h2)
      if (u.searchParams.has('drop')) { const t = 'mock-token' + (u.searchParams.get('drop') === 'listener' ? '-listener' : ''); jamShut.set(t, Date.now() + Number(u.searchParams.get('hold') || 0)); for (const s of jamSocks.get(t) ?? []) s.destroy(); }
      // a new start or an end: no group is left over from a run that broke off, and whoever was in one is told (the server remembers its Jams)
      if (u.searchParams.has('on')) { for (const g of [...jamGroups.values()]) for (const o of [...g.people]) jamLeave(o.token); }
      if (u.searchParams.has('on')) { jamOn = u.searchParams.get('on') === '1'; jamLag = 0; } if (u.searchParams.has('lag')) jamLag = Number(u.searchParams.get('lag')) || 0; return json(res, 200, { on: jamOn, sockets: Object.fromEntries([...jamSocks].map(([k, v]) => [jamName(k), v.size])), groups: [...jamGroups.values()].map((g) => ({ name: g.name, people: g.people.map((x) => x.name), at: Math.round(jamAt(g)), on: !!g.on })) }); }
    if (jamOn && u.pathname === '/GetUtcTime') { const at = new Date().toISOString(); return json(res, 200, { RequestReceptionTime: at, ResponseTransmissionTime: at }); }
    if (jamOn && u.pathname.startsWith('/SyncPlay/')) {
      const token = jamToken(req), what = u.pathname.slice(10);
      if (what === 'List') return json(res, 200, [...jamGroups.values()].map((g) => ({ GroupId: g.id, GroupName: g.name, Participants: g.people.map((x) => x.name), State: 'Idle' })));
      const b = req.method === 'POST' ? await readBody(req).then((t) => { try { return JSON.parse(t || '{}'); } catch { return {}; } }) : {};
      if (what === 'New') { counts.jamNew++; jamLeave(token); const g = { id: 'jam-' + (++jamN), name: b.GroupName || 'Jam', people: [{ token, name: jamName(token) }] }; jamGroups.set(g.id, g); jamJoined(g, token); }
      // (as Jellyfin does, the news comes on the socket a moment after the call is answered)
      else if (what === 'Join') { const g = jamGroups.get(b.GroupId); if (g?.people.some((x) => x.token === token)) { jamJoined(g, token); if (g.queue) jamQueue(g, token, 'NewPlaylist'); } else if (g) { jamLeave(token); for (const o of g.people) jamTell(o.token, { GroupId: g.id, Type: 'UserJoined', Data: jamName(token) }); g.people.push({ token, name: jamName(token) }); setTimeout(() => { jamJoined(g, token); if (g.queue) jamQueue(g, token, 'NewPlaylist'); }, 700); } }
      else if (what === 'Leave') jamLeave(token);
      else { const g = [...jamGroups.values()].find((x) => x.people.some((y) => y.token === token));
        if (g && what === 'SetNewQueue') { g.queue = (b.PlayingQueue ?? []).map((id, i) => ({ ItemId: id, PlaylistItemId: `${g.id}-${i}` })); g.held = false; g.index = b.PlayingItemPosition ?? 0; g.pos = (b.StartPositionTicks ?? 0) / 10000; g.on = false; for (const o of g.people) jamQueue(g, o.token, 'NewPlaylist'); }
        else if (g && what === 'Unpause') { g.held = false; jamPlay(g); }
        else if (g && what === 'Pause') { g.held = true; if (g.on) jamPause(g); }
        else if (g && what === 'Seek') { g.pos = (b.PositionTicks ?? 0) / 10000; g.on = false; jamCommand(g, 'Seek', Date.now()); }
        // everyone waits for a player that has just loaded the song, as Jellyfin's groups do, then they start together
        else if (g && what === 'Ready' && !g.held) { if (g.on) jamPause(g); clearTimeout(g.soon); g.soon = setTimeout(() => jamPlay(g), 400); } }
      res.writeHead(204); return res.end();
    }
    const asNew = (req.headers.authorization || '').includes('Token="mock-token-newcomer"');
    const asListener = asNew || (req.headers.authorization || '').includes('Token="mock-token-listener"');
    const asPair = /Token="mock-token-(u[56])"/.exec(req.headers.authorization || '')?.[1];
    // the listener (u2) and "dropped" (u3) see the same library: their user paths are answered as the tester's
    const p = u.pathname.replace(/^\/Users\/u[23456](?=\/|$)/, '/Users/u1'), q = u.searchParams, m = req.method;
    // request counter for the load tests: GET /__counts (totals by kind since the last POST /__reset). Not part of Jellyfin; no auth.
    if (p === '/__mock') return json(res, 200, { mock: true });
    // GET /__lists: the sharer's and guest's playlists and every write to them; ?down=1 no playlist can be read or written, down=0 again
    if (p === '/__lists') { if (q.has('down')) pairDown = q.get('down') === '1'; if (q.has('refuse')) pairRefused = q.get('refuse') === '1'; return json(res, 200, { lists: pairLists, writes: pairWrites }); }
    // "Shared with you" (2g2): POST /__theirs puts a playlist someone else (u9) made and shared with the tester into Jellyfin; ?off=1 takes them all away.
    // ?public=1&name=..&ids=s4,s5 adds one u9 made public for everyone, shared with nobody by name (3d2: listed with the tester's own); &times=100 has those songs a hundred times over (3y8)
    if (p === '/__theirs') {
      if (q.get('off')) theirs = null;
      else {
        const pub = q.get('public') === '1', one = { Id: pub ? 'plPub' + ((theirs ?? []).length + 1) : 'plDad', Name: q.get('name') || "Dad's mix", Ids: Array.from({ length: Number(q.get('times') || 1) }, () => (q.get('ids') || 's1,s2,s3').split(',')).flat(), Public: pub };
        theirs = [...(theirs ?? []).filter((x) => x.Id !== one.Id), one];
      }
      return json(res, 200, { ok: true });
    }
    { const t = (theirs ?? []).find((x) => p === `/Playlists/${x.Id}` || p.startsWith(`/Playlists/${x.Id}/`));
      if (t && p === `/Playlists/${t.Id}` && m === 'GET') return json(res, 200, { OpenAccess: t.Public, Shares: t.Public ? [] : [{ UserId: 'u1', CanEdit: false }], ItemIds: t.Ids });
      if (t && p === `/Playlists/${t.Id}/Users/u1` && m === 'GET') return t.Public ? json(res, 404, {}) : json(res, 200, { UserId: 'u1', CanEdit: false });
      if (t && p === `/Playlists/${t.Id}/Items` && m === 'GET') return json(res, 200, { Items: t.Ids.map((id) => songs.find((x) => x.Id === id)).filter(Boolean).map((x) => ({ ...x, Type: 'Audio' })), TotalRecordCount: t.Ids.length }); }
    // the radio station directory's stand-in (FLACIE_RADIO_DIRECTORY): radio-browser.info's answer shape, and an endless live stream
    if (p === '/__radio/down') { radioDown = new URL(req.url, 'http://x').searchParams.get('on') === '1'; return json(res, 200, { refused: radioRefused }); }
    if (p === '/__radio/json/stations/search') {
      if (radioDown) { radioRefused++; return json(res, 503, {}); }
      const u = new URL(req.url, 'http://x'); const cc = u.searchParams.get('countrycode') || ''; const tag = u.searchParams.get('tag') || ''; const name = (u.searchParams.get('name') || '').toLowerCase();
      radioAsks.push(u.search);
      // a station's own picture of a size (data: the page's rules take no http picture)
      const LOGO = (w, h) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="#c00"/></svg>`)}`;
      const st = (id, n, c, cn, tags, votes) => ({ stationuuid: id, name: n, url_resolved: `http://127.0.0.1:${PORT}/__radio/live/${id}`, favicon: '', tags, country: cn, countrycode: c,
        language: c === 'FR' ? 'french' : 'english', codec: 'MP3', bitrate: 128, votes, lastcheckok: 1 });
      let all = [st('lab-nl-1', 'Lab Gemeinschaftsrundfunk Oberammergau-Garmisch und Umgebung am Abend', 'NL', 'The Netherlands', 'pop', 90), st('lab-nl-2', 'Lab Kort', 'NL', 'The Netherlands', 'pop', 80), st('lab-nl-3', 'Lab Drie', 'NL', 'The Netherlands', 'pop', 70),   // (very long names, 4i4)
        st('lab-gb-1', 'Lab FM London', 'GB', 'The United Kingdom Of Great Britain And Northern Ireland', 'pop,hits', 500),
        st('lab-gb-2', 'Lab Jazz UK', 'GB', 'The United Kingdom Of Great Britain And Northern Ireland', 'jazz', 300),
        // their own pictures (4v7): one square and large enough (shown), one a wide banner (the drawn one is shown instead)
        { ...st('lab-fr-1', 'Lab Paris Jazz', 'FR', 'France', 'jazz,chill', 900), favicon: LOGO(128, 128) }, { ...st('lab-us-1', 'Lab Rock USA', 'US', 'The United States Of America', 'rock', 700), favicon: LOGO(400, 120) },
        // names a library song for 6 s, then goes quiet like an ad break (queue 1h2)
        st('lab-gb-ads', 'Lab Ads UK', 'GB', 'The United Kingdom Of Great Britain And Northern Ireland', 'talk', 5),
        // in the middle of its adverts when you tune in, as Bauer's stations mark them; then a library song (owner, 16 Dec, queue 1u8)
        st('lab-gb-inad', 'Lab Break UK', 'GB', 'The United Kingdom Of Great Britain And Northern Ireland', 'talk', 4),
        // a song, then 30 s of marked adverts, then another song (owner, 17 Dec, 1x7)
        st('lab-gb-brk', 'Lab Two Songs UK', 'GB', 'The United Kingdom Of Great Britain And Northern Ireland', 'talk', 3),
        // 1s7: Lab 1 from 10 s in, as MP3 like a real station (with /__tunes?on=1)
        st('lab-gb-sync', 'Lab Sync UK', 'GB', 'The United Kingdom Of Great Britain And Northern Ireland', 'talk', 2),
        // 2a9: the same sound, but the station never names the song (with /__tunes?on=1)
        st('lab-gb-quiet', 'Lab Quiet UK', 'GB', 'The United Kingdom Of Great Britain And Northern Ireland', 'talk', 1)];
      // more than a list of stations shows at first, for whoever searches "many" (1f5-show-more.spec.ts)
      if (name === 'many') return json(res, 200, Array.from({ length: 40 }, (_, i) => st('lab-many-' + i, `Lab Many ${i + 1}`, 'GB', 'The United Kingdom Of Great Britain And Northern Ireland', 'pop', 40 - i)));
      // a song, adverts, the word that they are over with no song named after it, adverts again, a song (4m4); only for whoever searches it
      if (name === 'lab stop') return json(res, 200, [st('lab-gb-stop', 'Lab Stop UK', 'GB', 'The United Kingdom Of Great Britain And Northern Ireland', 'talk', 1)]);
      // one preset with a long name, for a phone walk's picture of the keys (5c1); nobody else sets it
      if (process.env.LAB_LONG_NAME) all = all.map((x) => x.stationuuid === 'lab-gb-2' ? { ...x, name: process.env.LAB_LONG_NAME } : x);
      if (cc) all = all.filter((x) => x.countrycode === cc);
      if (tag) all = all.filter((x) => x.tags.split(',').includes(tag));
      if ('lab wave'.includes(name) && name.length > 5) all = [...all, ...Array.from({ length: 40 }, (_, i) => st('lab-wave-' + i, `Lab Wave ${i + 1}`, 'GB', 'The United Kingdom Of Great Britain And Northern Ireland', 'pop', 60 - i))];   // more than one page of them (1f5)
      if (name) all = all.filter((x) => x.name.toLowerCase().includes(name));
      return json(res, 200, all);
    }
    if (p === '/__radio/asks') return json(res, 200, radioAsks);
    if (p === '/__flac') { flacOn = q.get('on') === '1'; return json(res, 200, { flac: flacOn, bytes: flacOn ? flacSong().length : 0 }); }
    if (p === '/__long') { const n = Math.min(600, Number(q.get('secs')) || 0) * 16000, h = Buffer.from(wav.subarray(0, 44)); h.writeUInt32LE(36 + n, 4); h.writeUInt32LE(n, 40); longWav = n ? Buffer.concat([h, Buffer.alloc(n)]) : null; return json(res, 200, { secs: n / 16000 }); }
    if (p === '/__tunes') { tunes = q.get('on') === '1'; if (q.get('forget')) staticReads.clear(); return json(res, 200, { tunes, read: [...staticReads] }); }
    if (p === '/__radio/live/lab-gb-sync' || p === '/__radio/live/lab-gb-quiet') {
      const named = p.endsWith('sync'); radioPlays.push(p.slice(14));
      let snd; try { snd = syncSound(); } catch (e) { console.error(`station ${p}: no ffmpeg here (${e.code})`); res.writeHead(503); return res.end(); }   // (thrown, it took the whole server down and every station with it, 25 Dec)
      const per = 16000; let sec = 0;
      res.writeHead(200, { 'content-type': 'audio/mpeg', 'icy-metaint': String(per), 'icy-br': '128' });
      const meta = (t) => { const b = Buffer.from(`StreamTitle='${t}';`); const n = Math.ceil(b.length / 16); const m = Buffer.alloc(1 + n * 16); m[0] = n; b.copy(m, 1); return m; };
      const one = () => { const c = Buffer.alloc(per); snd.copy(c, 0, Math.min(sec * per, snd.length), Math.min((sec + 1) * per, snd.length)); sec++; res.write(c); res.write(meta(named && sec <= 140 ? 'Hires Lab - Lab 1' : '')); };
      for (let i = 0; i < 4; i++) one();   // a few seconds at once, as real stations send
      const from = Date.now(), t = setInterval(() => { if (res.destroyed || sec > 190) { clearInterval(t); return res.end(); } while (sec < 4 + (Date.now() - from) / 1000) one(); }, 250);
      req.on('close', () => clearInterval(t));
      return;
    }
    if (['/__radio/live/lab-gb-ads', '/__radio/live/lab-gb-inad', '/__radio/live/lab-gb-brk', '/__radio/live/lab-gb-stop'].includes(p)) {
      const stop = p.endsWith('stop'), brk = p.endsWith('brk'), inAd = p.endsWith('inad') || brk;
      radioPlays.push(p.slice(14));
      const metaInt = 16000;
      res.writeHead(200, { 'content-type': 'audio/wav', 'icy-metaint': String(metaInt), 'icy-br': '128' });
      const head = Buffer.from(wav.subarray(0, 44)); head.writeUInt32LE(0x7ffffff0, 4); head.writeUInt32LE(0x7fffffd0, 40);
      let pending = Buffer.from(head), sec = 0;
      const meta = (t) => { const b = Buffer.from(`StreamTitle='${t}';${inAd && !t ? "adw_ad='true';" : ''}`); const n = Math.ceil(b.length / 16); const m = Buffer.alloc(1 + n * 16); m[0] = n; b.copy(m, 1); return m; };
      const t = setInterval(() => {
        if (sec++ > (inAd && !brk || stop ? 400 : 150) || res.destroyed) { clearInterval(t); res.end(); return; }
        // (a real station hands over a few seconds at once; the advert one does too, so the player has its cushion)
        pending = Buffer.concat([pending, Buffer.alloc(inAd && !brk && sec === 1 ? 96000 : 16000)]);
        while (pending.length >= metaInt) { res.write(pending.subarray(0, metaInt)); res.write(meta(stop ? (sec < 5 ? 'Aurora Vale - Velvet 1' : sec < 30 ? 'AD 1' : sec < 90 ? 'STOP ADBREAK 1' : sec < 120 ? 'AD 1' : 'Aurora Vale - Velvet 2') : brk ? (sec < 5 ? 'Aurora Vale - Velvet 1' : sec < 10 ? 'Brass Monkeys - Velvet 9' : sec < 40 ? '' : 'Aurora Vale - Velvet 2') : inAd ? (sec % 90 < 45 ? '' : 'Aurora Vale - Velvet 2') : sec < 6 ? 'Aurora Vale - Velvet 1' : '')); pending = pending.subarray(metaInt); }
      }, 1000);
      req.on('close', () => clearInterval(t));
      return;
    }
    if (p.startsWith('/__radio/live/')) {
      radioPlays.push(p.slice(14));
      res.writeHead(200, { 'content-type': 'audio/wav' });
      const head = Buffer.from(wav.subarray(0, 44)); head.writeUInt32LE(0x7ffffff0, 4); head.writeUInt32LE(0x7fffffd0, 40);
      res.write(head);
      const chunk = Buffer.alloc(16000);   // a second of silence at a time, for up to two minutes
      let n = 0; const t = setInterval(() => { if (n++ > 120 || res.destroyed) { clearInterval(t); res.end(); return; } res.write(chunk); }, 1000);
      req.on('close', () => clearInterval(t));
      return;
    }
    if (p === '/__radio/plays') return json(res, 200, radioPlays);
   // marker: every test harness checks this before it talks to a Jellyfin
    if (p === '/__counts') return json(res, 200, counts);
    // GET /__nolyrics?ids=a,b: those songs have no lyrics in Jellyfin (1z-made-lyrics.spec.ts: lyrics made by ear)
    // GET /__holdlyrics?id=s7: that song's words are on their way until it is asked again without an id, and have no times then (3f7-menu-stays.spec.ts)
    if (p === '/__holdlyrics') { heldLyrics?.go(); heldLyrics = null; const id = u.searchParams.get('id'); if (id) { let go; const come = new Promise((r) => { go = r; }); heldLyrics = { id, come, go }; untimedWords.add(id); } return json(res, 200, {}); }
    if (p === '/__nolyrics') { noLyrics = new Set((u.searchParams.get('ids') ?? '').split(',').filter(Boolean)); return json(res, 200, [...noLyrics]); }
    if (p === '/__reset') { for (const k of Object.keys(counts)) counts[k] = 0; images.clear(); streamLog.length = 0; return json(res, 200, counts); }
    // each stream asked for since the last reset (the song, its range, its query): what a load test failing on the count can print
    if (p === '/__streamlog') return json(res, 200, streamLog);
    if (p === '/__images') return json(res, 200, { total: counts.image, distinct: images.size, repeats: counts.imageRepeats, variants: [...new Set([...images.keys()].map((k) => k.split('|').slice(2).join('|')))], urls: Object.fromEntries(images) });
    // first=ms: a wait before a song's first byte, like a real Jellyfin opening a big FLAC file from disk (1z-song-start)
    // /__prefs?delay=ms: the profile (DisplayPreferences) answers this much later, like a busy Jellyfin just after sign-in (1z-skeleton)
    if (p === '/__prefs') { prefsDelay = Number(q.get('delay') || 0); return json(res, 200, { delay: prefsDelay }); }
    // /__outage?ms=3000: for that long every Jellyfin request answers 503, like a Jellyfin restarting (1z-song-outage); ms=0 ends it
    if (p === '/__outage') { outageUntil = Date.now() + Number(q.get('ms') || 0); return json(res, 200, { until: outageUntil }); }
    // (the "dropped" account's token, in the Authorization header or as api_key / ApiKey in the address: see /__revoke. It sits out /__outage, so
    // 1z-signed-out and 1z-song-outage, run side by side, do not trip each other)
    const droppedAsks = (req.headers.authorization || '').includes('Token="mock-token-dropped-') || [q.get('api_key'), q.get('ApiKey'), q.get('apiKey')].some((k) => (k || '').startsWith('mock-token-dropped-'));
    if (!p.startsWith('/__') && p !== '/System/Info/Public' && Date.now() < outageUntil && !droppedAsks) return json(res, 503, { error: 'outage' });
    // /__revoke?on=1: the "dropped" account's token is refused from now on, as if removed in Jellyfin's dashboard while they listen (1z-signed-out);
    // on=0 ends it. Its own account, so no other test's sign-in is touched
    if (p === '/__revoke') { droppedRevoked = q.get('on') === '1'; return json(res, 200, { revoked: droppedRevoked }); }
    if (droppedAsks && droppedRevoked && !p.startsWith('/__') && p !== '/System/Info/Public') return json(res, 401, { error: 'Invalid token' });
    if (p === '/__stream') { streamDelay = Number(q.get('delay') || 0); firstByte = Number(q.get('first') || 0); hang = q.get('hang') || ''; hungId = ''; return json(res, 200, { delay: streamDelay, first: firstByte, hang }); }
    // /__touch?id=s5&name=New title: the song was saved again (what a metadata edit does); the next MinDateLastSaved question returns it
    if (p === '/__touch') {
      const x = songs.find((s) => s.Id === q.get('id'));
      if (!x) return json(res, 404, {});
      if (q.get('name')) x.Name = q.get('name');
      x.DateLastSaved = new Date().toISOString();
      return json(res, 200, { id: x.Id, saved: x.DateLastSaved });
    }
    // Hearts (4u8): /__hearts?on=1 makes this Jellyfin keep them, from none; ?give=Lab 1 or ?take=Lab 1 is one given or taken away in another Jellyfin app, told over the socket;
    // always answers their titles. Off (the default) a heart is taken and forgotten, so no spec finds another's in the liked songs
    if (p === '/__hearts') {
      if (q.has('on')) globalThis.__hearts = q.get('on') === '1' ? new Set() : null;
      const x = songs.find((s) => s.Name === (q.get('give') ?? q.get('take')));
      if (x && globalThis.__hearts) {
        if (q.has('give')) globalThis.__hearts.add(x.Id); else globalThis.__hearts.delete(x.Id);
        const told = wsFrame(JSON.stringify({ MessageType: 'UserDataChanged', Data: { UserId: 'u1', UserDataList: [{ ItemId: x.Id, IsFavorite: q.has('give') }] } }));
        for (const [t, l] of jamSocks) if (!t.includes('listener')) for (const s of l) try { s.write(told); } catch { }
      }
      return json(res, 200, [...(globalThis.__hearts ?? [])].map((id) => songs.find((s) => s.Id === id)?.Name).sort());
    }
    const heartM = /^\/(?:UserFavoriteItems|Users\/u1\/FavoriteItems)\/([^/]+)$/.exec(p);
    if (heartM && (m === 'POST' || m === 'DELETE')) {
      if (!songs.some((s) => s.Id === heartM[1])) return json(res, 404, {});
      if (m === 'POST') globalThis.__hearts?.add(heartM[1]); else globalThis.__hearts?.delete(heartM[1]);
      return json(res, 200, { IsFavorite: m === 'POST', ItemId: heartM[1] });
    }
    // the ratings (UserData.Rating) the app wrote: /__userdata lists them
    if (m === 'POST' && (/^\/UserItems\/[^/]+\/UserData$/.test(p) || /^\/Users\/u1\/Items\/[^/]+\/UserData$/.test(p))) {
      const id = p.split('/').filter(Boolean).at(-2); const body = await readBody(req).catch(() => '');
      let r = null; try { r = JSON.parse(body || '{}').Rating ?? null; } catch { }
      (globalThis.__ratings ??= {})[id] = r; return json(res, 204, {});
    }
    // Devices (1z-devices.spec.ts): GET /__sessions?on=1 makes /Sessions list a phone of this account playing "Static 6"; ?on=0 (the default) lists none, &long=1: with a very long title and device name, &deaf=1: nothing reaches it (3k1)
    if (p === '/__sessions') { phoneSession = q.get('on') === '1' || q.get('on') === 'film'; filmSession = q.get('on') === 'film'; longSession = q.get('long') === '1'; sessionPaused = false; sessionDeaf = q.get('deaf') === '1'; return json(res, 200, { on: phoneSession }); }
    // GET /__session-asks: what that phone was told to do (Pause, Stop, ...) since the last look
    if (p === '/__session-asks') return json(res, 200, sessionAsks.splice(0));
    if (m === 'POST' && p.startsWith('/Sessions/sess-phone/Playing/')) { if (sessionDeaf) return json(res, 500, {}); const ask = p.split('/').pop(); sessionAsks.push(ask); if (ask === 'PlayPause') sessionPaused = !sessionPaused; else if (ask === 'Pause') sessionPaused = true; else if (ask === 'Unpause') sessionPaused = false; return json(res, 204, null); }
    // the music sent there from FLACie (1z-devices.spec.ts)
    if (m === 'POST' && p === '/Sessions/sess-phone/Playing') { sessionAsks.push('PlayNow'); return json(res, 204, null); }
    if (p === '/Sessions' && m === 'GET') { counts.sessions++;
      if (!phoneSession) return json(res, 200, []);
      // ?on=film: the phone plays a film in Jellyfin's own player, which is not music (3m5)
      const np = filmSession ? { Id: 'f1', Name: 'Test Film', Type: 'Movie', MediaType: 'Video', RunTimeTicks: 90_000_000_000 } : { ...songs.find((x) => x.Id === 's6'), ...(longSession ? { Name: LONG } : {}) };
      return json(res, 200, [{ Id: 'sess-phone', UserId: 'u1', UserName: 'tester', DeviceName: longSession ? LONG : 'Pixel 8', DeviceId: 'phone-1', Client: 'FLACie', SupportsRemoteControl: true,
        LastActivityDate: new Date(Date.now() - 30_000).toISOString(), NowPlayingItem: np, PlayState: { PositionTicks: 61 * 10_000_000, IsPaused: sessionPaused },
        NowPlayingQueue: ['s6', 's7', 's8'].map((Id) => ({ Id })) }]);
    }
    if (p === '/__userdata') return json(res, 200, globalThis.__ratings ?? {});
    // GET /__item-hang?id=s1: that song's own record (the Info read) never gets an answer, like a Jellyfin busy rescanning (1z-viz-no-info); no id clears it
    if (p === '/__swapped') { swapped = new Set(q.get('ids') === 'all' ? songs.map((x) => x.Id).filter((x) => /^s([2-9]|[1-9]\d)$/.test(x)) : (q.get('ids') ?? '').split(',').filter(Boolean)); return json(res, 200, [...swapped]); }
    if (/^\/Audio\/[^/]+\/stream/.test(p) && swapped.has(p.split('/')[2])) { res.writeHead(404); return res.end(); }
    if (p === '/__item-hang') { itemHang = u.searchParams.get('id') ?? ''; return json(res, 200, { itemHang }); }
    if (itemHang && p === `/Users/u1/Items/${itemHang}`) return;
    if (p === '/Users/Me') counts.usersMe++;
    else if (/^\/Users\/u1\/Items\/[^/]+$/.test(p)) counts.item++;
    else if (p === '/Users/u1/Items') counts.items++;
    else if (/^\/Audio\/[^/]+\/stream/.test(p)) { counts.stream++; streamLog.push({ at: Date.now(), id: p.split('/')[2], range: req.headers.range ?? '', q: u.search ?? '' }); }
    else if (/^\/Items\/[^/]+\/Images\//.test(p)) counts.image++;
    if (p === '/System/Info/Public') return json(res, 200, { ServerName: 'Mock Jellyfin', Version: '10.10.0', Id: 'mock' });
    if (p === '/Users/AuthenticateByName' && m === 'POST') {
      const b = JSON.parse((await readBody(req)) || '{}');
      // 'revoked' signs in fine but its token is refused from then on (a token Jellyfin has dropped)
      if (b.Username === 'revoked' && b.Pw === 'pw') return json(res, 200, { User: { ...me, Name: 'revoked' }, AccessToken: 'dead-token' });
      // 'dropped': the tester's library under its own token, which /__revoke can drop
      if (b.Username === 'dropped' && b.Pw === 'pw') return json(res, 200, { User: { ...me, Name: 'dropped' }, AccessToken: `mock-token-dropped-${++droppedSignIns}` });   // (a new token each sign-in, as Jellyfin gives)
      // 'guessed': only 2-login.spec.ts signs in as this one, so the wrong passwords tried there hold nobody else up
      if (b.Username === 'guessed' && b.Pw === 'pw') return json(res, 200, { User: { ...me, Name: 'guessed' }, AccessToken: 'mock-token' });
      if (b.Username === 'listener' && b.Pw === 'pw') return json(res, 200, { User: listener, AccessToken: 'mock-token-listener' });
      for (const x of Object.values(pair)) if (b.Username === x.Name && b.Pw === 'pw') return json(res, 200, { User: x, AccessToken: `mock-token-${x.Id}` });
      if (b.Username === 'newcomer' && b.Pw === 'pw') return json(res, 200, { User: newcomer, AccessToken: 'mock-token-newcomer' });
      return b.Username === 'tester' && b.Pw === 'pw' ? json(res, 200, { User: me, AccessToken: 'mock-token' }) : json(res, 401, { error: 'bad' });
    }
    if (!(req.headers.authorization || '').includes('Token="mock-token"') && !asListener && !droppedAsks && !asPair) return json(res, 401, {});
    if (asPair && await pairAsks(asPair, p, q, m, req, res) !== false) return;
    // (a playlist's copy made for anybody else is taken and forgotten)
    if (p === '/Playlists' && m === 'POST') { await readBody(req); return json(res, 200, { Id: `made${++pairN}` }); }
    if (p === '/QuickConnect/Initiate') return json(res, 401, {});
    if (p === '/Users/Me') return json(res, 200, asNew ? newcomer : asListener ? listener : me);
    if (p.startsWith('/DisplayPreferences/')) {
      if (m !== 'POST' && prefsDelay > 0) await new Promise((r) => setTimeout(r, prefsDelay));
      if (m === 'POST') {
        prefs = JSON.parse((await readBody(req)) || '{}');
        return json(res, 204);
      }
      return json(res, 200, prefs);
    }
    // every song has synced lyrics, a line every 0.6 s (Jellyfin's shape: Start in 100 ns ticks); the iPod desk writes them into its journal
    const lyricsM = /^\/Audio\/([^/]+)\/Lyrics$/.exec(p);
    if (lyricsM && heldLyrics?.id === lyricsM[1]) await heldLyrics.come;
    if (lyricsM && (wordless.includes(lyricsM[1]) || noLyrics.has(lyricsM[1]))) return json(res, 404, {});
    // Meridian 7's lyrics have no times, as many files' do (3l4)
    if (lyricsM && untimedWords.has(lyricsM[1])) return json(res, 200, { Metadata: {}, Lyrics: Array.from({ length: 12 }, (_, i) => ({ Text: `mock lyric ${i + 1} without a time` })) });
    // Lab 1: a line every 3 s, the same words as 1z-radio-breaks puts on disk. The server keeps a song's words in memory, so whichever test asks first must get the same ones.
    if (lyricsM && lyricsM[1] === 'h1') return json(res, 200, { Metadata: {}, Lyrics: Array.from({ length: 50 }, (_, i) => ({ Start: i * 30_000_000, Text: `mock lyric ${i + 1} for h1` })) });
    if (lyricsM) return json(res, 200, { Metadata: {}, Lyrics: Array.from({ length: 12 }, (_, i) => ({ Start: i * 6_000_000, Text: `mock lyric ${i + 1} for ${lyricsM[1]}` })) });
    // one lab song's own item (its streams): the 6th fails once with HTTP 500, like a Jellyfin that hiccups during a burst of skips
    const itemM = /^\/Users\/u1\/Items\/(h[1-8])$/.exec(p);
    if (itemM) {
      if (itemM[1] === 'h6' && !flakyFailed) { flakyFailed = true; return json(res, 500, { error: 'hiccup' }); }
      return json(res, 200, labItem(songs.find((x) => x.Id === itemM[1])));
    }
    // a song Jellyfin takes 4 s to say it doesn't have (3v2-carry-on)
    if (/^\/Users\/u1\/Items\/slow-\d+$/.test(p)) { await new Promise((r) => setTimeout(r, 4000)); return json(res, 404, {}); }
    // any other song's own item, as Jellyfin answers it: with its streams (CD-quality FLAC, as in the library listing)
    const songM = /^\/Users\/u1\/Items\/(s\d+)$/.exec(p);
    if (songM && songs.some((x) => x.Id === songM[1])) {
      // its tags too (Song info, 10 Dec): the Brass Monkeys songs carry a release date, writers, a producer and a label
      const x = withSources(songs.find((y) => y.Id === songM[1]));
      const tags = /^Brass/.test(x.Album ?? '') ? { PremiereDate: '1997-03-14T00:00:00.0000000Z', People: [{ Name: 'Jo Brass', Type: 'Composer' }, { Name: 'Sam Monk', Type: 'Composer' }, { Name: 'Ray Tone', Type: 'Producer' }], Studios: [{ Name: 'Mock Records' }] } : {};
      return json(res, 200, { ...x, ...tags });
    }
    if (p === '/Users/u1/Items' && q.get('SearchTerm') && swapped.size) { const all = [...swapped].map((id) => songs.find((x) => x.Id === id)).filter((x) => x && x.Name.toLowerCase().includes(q.get('SearchTerm').toLowerCase())); return json(res, 200, { Items: all.map((x) => ({ ...x, Id: `new-${x.Id}` })) }); }
    if (/^\/Audio\/((?:new-)?s(?:[2-9]|[1-9]\d|9\d\d)|h[1-8]|p\d+)\/stream/.test(p)) {
      const mm = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
      const id = p.split('/')[2], flac = flacOn && id === 'h1', src = flac ? flacSong() : tunes ? tuneOf(id) : longWav ?? wav; if (tunes && !mm && /static=true/.test(req.url)) staticReads.add(id);   // (whole songs: a player asks for a part)
      const from = mm && mm[1] !== '' ? +mm[1] : 0, to = mm && mm[2] !== '' ? Math.min(+mm[2], src.length - 1) : src.length - 1;
      if (hang === 'next' && !hungId) hungId = id;
      if (hungId === id) { counts.streamHung++; return; }   // never answered: the request stays open until the caller lets go
      if (firstByte > 0) await new Promise((r) => setTimeout(r, firstByte));
      res.writeHead(mm ? 206 : 200, { 'content-type': flac ? 'audio/flac' : 'audio/wav', 'accept-ranges': 'bytes', 'content-length': to - from + 1, ...(mm ? { 'content-range': `bytes ${from}-${to}/${src.length}` } : {}) });
      // the server's early read of the next song asks for its start only: the first 30 s, 1 to 8 MiB (F4.2)
      if (mm && mm[1] === '0' && mm[2] !== '' && +mm[2] >= 1048575 && +mm[2] < 8 * 1048576) counts.streamCapped++;
      res.on('close', () => { if (!res.writableFinished) counts.streamAborted++; });
      const body = src.subarray(from, to + 1);
      if (streamDelay > 0) {
        const chunks = 6, size = Math.ceil(body.length / chunks);
        for (let i = 0; i < chunks; i++) { if (res.destroyed) return; res.write(body.subarray(i * size, (i + 1) * size)); await new Promise((r) => setTimeout(r, streamDelay)); }
        return res.end();
      }
      return res.end(body);
    }
    if (p === '/Users/u1/Items') {
      // what this account has played in any Jellyfin app: a few songs by Aurora Vale, played a lot
      if (q.get('Filters') === 'IsPlayed') {
        const played = songs.filter((x) => ['s2', 's3', 's5'].includes(x.Id)).map((x, i) => ({ ...x, UserData: { PlayCount: 9 - i, LastPlayedDate: new Date(Date.now() - (20 + i) * 86400000).toISOString(), IsFavorite: false } }));
        return json(res, 200, { Items: played, TotalRecordCount: played.length });
      }
      const hearted = (x) => ({ ...x, UserData: { PlayCount: 0, Played: false, IsFavorite: !!globalThis.__hearts?.has(x.Id) } });
      if (q.get('Filters') === 'IsFavorite') {
        const on = songs.filter((x) => globalThis.__hearts?.has(x.Id)), from = Number(q.get('StartIndex') || 0);
        return json(res, 200, { Items: on.slice(from, from + Number(q.get('Limit') || 1500)).map(hearted), TotalRecordCount: on.length });
      }
      if (q.has('Ids') && q.get('EnableUserData') === 'true') { const ids = q.get('Ids').split(','), l = songs.filter((x) => ids.includes(x.Id)).map(hearted); return json(res, 200, { Items: l, TotalRecordCount: l.length }); }
      if (q.get('IncludeItemTypes') === 'Playlist') return json(res, 200, { Items: (theirs ?? []).map((t) => ({ Id: t.Id, Name: t.Name, Type: 'Playlist', MediaType: 'Audio' })), TotalRecordCount: (theirs ?? []).length });
      if (q.get('IncludeItemTypes') === 'Audio') {
        const start = Number(q.get('StartIndex') || 0), limit = Number(q.get('Limit') || 1500);
        // MinDateLastSaved is inclusive, like Jellyfin's
        const since = q.get('MinDateLastSaved');
        const list = since ? songs.filter((x) => new Date(x.DateLastSaved) >= new Date(since)) : songs;
        const page = list.slice(start, start + limit);
        return json(res, 200, { Items: (q.get('Fields') || '').includes('MediaStreams') ? page.map(withSources) : page, TotalRecordCount: list.length, StartIndex: start });
      }
      return json(res, 200, { Items: [], TotalRecordCount: 0 });
    }
    if (p === '/Audio/s1/stream') {   // (a 2 s ALAC file; with /__tunes?on=1 45 s as every other song: 1z-viz-no-info paused it too late, 23 Dec)
      const file = tunes ? tuneOf('s1') : longWav ?? alacFile;
      // byte ranges, like Jellyfin's static stream
      const m = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
      const total = file.length;
      const from = m && m[1] !== '' ? +m[1] : 0, to = m && m[2] !== '' ? Math.min(+m[2], total - 1) : total - 1;
      res.writeHead(m ? 206 : 200, { 'content-type': tunes || longWav ? 'audio/wav' : 'audio/mp4', 'accept-ranges': 'bytes', 'content-length': to - from + 1, ...(m ? { 'content-range': `bytes ${from}-${to}/${total}` } : {}) });
      return res.end(file.subarray(from, to + 1));
    }
    if (/^\/Items\/[^/]+\/Images\//.test(p)) {
      // an item with no picture at all (1c-api.spec.ts: the made cover, as SVG and as PNG)
      if (p.split('/')[2].startsWith('nocover')) { res.writeHead(404); return res.end(); }
      const key = `${p.split('/')[2]}|${q.get('tag') || ''}|w=${q.get('maxWidth') || 'full'} q=${q.get('quality') || ''} ${q.get('format') || ''}`;
      if (images.has(key)) counts.imageRepeats++;
      images.set(key, (images.get(key) || 0) + 1);
      if (q.get('maxWidth')) counts.imageRow++; else counts.imageFull++;
      // --shots (squad/shots/web-shot.mjs, or MOCK_COVERS=1): the drawn covers of fixtures/covers, one per album, so a picture shows what a real library looks like
      if (realCovers.length) { const id = p.split('/')[2], s = songs.find((x) => x.Id === id), of = (s && `${s.AlbumArtist || ''}${s.Album || ''}`) || id; let h = 7; for (const c of of) h = (h * 31 + c.charCodeAt(0)) >>> 0;
        res.writeHead(200, { 'content-type': 'image/jpeg' }); return res.end(realCovers[(Math.imul(h ^ h >>> 15, 0x9E3779B1) >>> 12) % realCovers.length]); }
      res.writeHead(200, { 'content-type': 'image/png' });
      return res.end(png);
    }
    if (m === 'GET') return json(res, 200, { Items: [], TotalRecordCount: 0 });
    await readBody(req);
    return json(res, 204);
  })
  .on('upgrade', (req, sock) => {
    if (!(jamOn || globalThis.__hearts) || !/^\/socket/i.test(req.url)) return sock.destroy();
    const token = new URL(req.url, 'http://x').searchParams.get('ApiKey') || new URL(req.url, 'http://x').searchParams.get('api_key') || 'mock-token';
    if ((jamShut.get(token) ?? 0) > Date.now()) return sock.destroy();
    const accept = crypto.createHash('sha1').update((req.headers['sec-websocket-key'] || '') + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
    sock.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
    if (!jamSocks.has(token)) jamSocks.set(token, new Set()); jamSocks.get(token).add(sock);
    const gone = () => jamSocks.get(token)?.delete(sock);
    sock.on('data', () => { /* the client's keep-alives are not answered */ }); sock.on('close', gone); sock.on('error', gone);
  })
  .listen(PORT, '127.0.0.1', () => console.log(`mock jellyfin on ${PORT}`))
  // as Jellyfin's own (130 s): Node's 5 s hung up just as a sign-in or a heart went out, and that test failed
  .keepAliveTimeout = 130_000;
