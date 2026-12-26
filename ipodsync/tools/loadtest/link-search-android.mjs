// A link in the phone's Search is a link, never words (queue item 3; 1d2, 25 Dec):
//   - one song link each of Spotify, Apple Music, YouTube and SoundCloud: that very song as the Top result, with its cover, also when the catalogue doesn't know it
//   - an address FLACie can't read says so, and nothing else shows: no kind chips, no result rows (an address searched as text showed junk)
//   - the hard cases, as 1d2-links.spec.ts on the web: a slow catalogue, a slow service, one that is down, a very long name on the smallest phone, with big text and on a tablet
//   - under the song or the album stand the results of a search for its name (4l2), and the address is read only once all of it is in: no late letters behind the name
// Half an hour is not enough for all of it on one emulator (26 Dec), so it goes in two halves side by side:
//   node squad/test/check.mjs --walk "link-search-android.mjs --part results" "link-search-android.mjs --part hard"      FLACie Web is .pub-dj (dotnet publish src/FLACie.Server)
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireEmulator, adb, sh, sleep, setAdb, dump, label, tapAt, tapNode, typeText, key, shot, waitUi } from './adbui.mjs';
import { PKG, signIn, seedProfile, dismissGuide, dumpSure, tapNav } from './signin-android.mjs';
import { requireMock } from './require-mock.mjs';
import { freePort } from './radio-lab.mjs';
import { LINK_ALBUM, LINK_LISTS, LINK_SONGS } from './link-lab.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const SHOTS = arg('shots', '.'); setAdb(arg('adb', '')); requireEmulator(); fs.mkdirSync(SHOTS, { recursive: true });
const kids = []; process.on('exit', () => { for (const k of kids) try { k.kill('SIGKILL'); } catch { } });
const waitOk = async (url) => { for (let i = 0; i < 200; i++) { try { if ((await fetch(url)).ok) return; } catch { } await sleep(300); } throw new Error('did not start: ' + url); };
const PORT = await freePort(), WEB = await freePort(), FM = await freePort(), MOCK = `http://127.0.0.1:${PORT}`, data = path.join(here, '.data-links');
kids.push(spawn(process.execPath, [path.join(here, 'mock.mjs'), '--port', String(PORT), '--host', '0.0.0.0', '--items', '200'], { stdio: 'ignore', windowsHide: true }));
await waitOk(`${MOCK}/System/Info/Public`); await requireMock(MOCK);
// the phone fetches the cover itself, from the service: one picture that is really there, for all four
kids.push(spawn(process.execPath, [path.join(here, 'link-lab-serve.mjs'), '--port', String(FM), '--art', 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg'], { stdio: 'ignore', windowsHide: true }));
/** How the services are from now on: slowLink, slowCatalogue, down, name ({}: well again). */
const mood = async (m) => { for (let i = 0; ; i++) try { const res = await fetch(`http://127.0.0.1:${FM}/__mood`, { method: 'POST', body: JSON.stringify(m) }); if (!res.ok) throw new Error(`services: ${res.status}`); return; } catch (e) { if (i > 20) throw e; await sleep(300); } };
await mood({});
fs.rmSync(data, { recursive: true, force: true }); fs.mkdirSync(data, { recursive: true });
kids.push(spawn('dotnet', ['FLACie.Server.dll'], { cwd: path.join(here, '.pub-dj'), windowsHide: true, stdio: 'ignore', env: { ...process.env, ASPNETCORE_URLS: `http://0.0.0.0:${WEB}`, FLACIE_JELLYFIN_URL: MOCK, FLACIE_JELLYFIN_INTERNAL_URL: MOCK,
  FLACIE_DATA: data, FLACIE_WEB_PLAYLISTS: 'off', FLACIE_DOWNLOADS: 'off', FLACIE_HUM_URL: 'off', FLACIE_CATALOG_REDIRECT: `http://127.0.0.1:${FM}` } }));
await waitOk(`http://127.0.0.1:${WEB}/healthz`);
await seedProfile(MOCK, { services: { flacieweb: { url: `http://10.0.2.2:${WEB}` } } });

let bad = 0, n = 0; const words = () => (dump() ?? []).map(label).filter(Boolean).slice(0, 14).join(' | ');
const check = (name, yes, info = '') => { n++; if (!yes) { bad++; shot(path.join(SHOTS, `failed-${n}.png`)); } console.log(`${yes ? 'PASS' : 'FAIL'} ${name}${info && !yes ? `  (${info})` : ''}`); return yes; };
const done = () => { console.log(`link-search: ${n - bad} passed, ${bad} failed`); process.exit(bad ? 1 : 0); };
/** How many clearly different colours stand in a part of the screen: a cover has dozens, an empty place one or two. */
function colours(x0, y0, x1, y1) {
  const b = adb(['exec-out', 'screencap'], { buffer: true }), w = b.readUInt32LE(0), h = b.readUInt32LE(4), at = b.length - w * h * 4, seen = new Set();
  for (let y = y0; y < y1; y += 4) for (let x = x0; x < x1; x += 4) { const o = at + (y * w + x) * 4; seen.add(`${b[o] >> 4},${b[o + 1] >> 4},${b[o + 2] >> 4}`); } return seen.size;
}
const NAMES = [...LINK_SONGS.map((s) => s.title), LINK_ALBUM.name, ...Object.values(LINK_LISTS).map((l) => l.name), 'Song 12', 'Out of Space'];   // what a field may say once a link is read
async function paste(text) {
  for (let i = 0; i < 3; i++) {
    tapNav('Search'); await sleep(1500); const u = await dumpSure(), clear = u.find((x) => label(x) === 'Clear search'); if (clear) { tapNode(clear); await sleep(800); }
    const v = await dumpSure(), box = v.find((x) => /EditText/.test(x.cls) && x.cy < 1100) ?? v.find((x) => /^Songs, albums/.test(label(x))); if (!box) continue;
    tapAt(box.cx, box.cy); await sleep(800); typeText(text); await sleep(600);
    // a busy emulator loses letters in the middle, or stops so long that half an address is read as one: a person pastes it whole, so that is typed again (26 Dec)
    if (i < 2 && /^https:/.test(text)) { await sleep(1500); const f = (dump() ?? []).find((x) => /EditText/.test(x.cls)), t = f ? f.text || label(f) : text; if (t !== text && !NAMES.includes(t) && !NAMES.some((s) => t.startsWith(s + ' ') && [...LINK_SONGS.map((l) => l.artist), 'The Prodigy'].some((who) => t.endsWith(' ' + who)))) { console.log(`(typed again, the field said: ${t.slice(0, 80)})`); key('KEYCODE_BACK'); await sleep(800); continue; } }
    key('KEYCODE_BACK'); return true;
  }
  return false;
}

if (!check('signed in', await signIn(`http://10.0.2.2:${PORT}`))) done();
await dismissGuide(); await sleep(8000);

const PART = arg('part', '');
if (PART !== 'hard') {
for (const s of LINK_SONGS) {
  const is = (x) => label(x).startsWith(`Top result: ${s.title} by ${s.artist}`);
  await paste(s.link); const u = await waitUi((v) => v.some(is), 30000, 1000), top = u?.find(is);
  if (!check(`${s.service}: that very song is the Top result`, !!top, words())) continue;
  const field = (dump() ?? []).find((x) => /EditText/.test(x.cls)); check(`${s.service}: the field says the song's name, no letters of the address behind it`, !field || (field.text || label(field)) === `${s.title} ${s.artist}`, field?.text || (field && label(field)));
  let many = 0; for (let i = 0; i < 8 && many < 12; i++) { await sleep(1500); const c = (dump() ?? []).find(is) ?? top, y = c.cy - 60; many = Math.max(many, colours(90, y - 90, 330, y + 90)); }
  shot(path.join(SHOTS, `link-${s.service.toLowerCase().replace(/ /g, '-')}.png`)); check(`${s.service}: with its cover`, many >= 12, `${many} colours where the cover is`);
  const now = dump() ?? []; check(`${s.service}: the address is not searched for`, !now.some((x) => /couldn't read that link/i.test(label(x)) || (label(x).includes(new URL(s.link).hostname) && !/EditText/.test(x.cls))), now.map(label).filter(Boolean).slice(0, 14).join(' | '));
}

// shared from another app, words round it, as Spotify's Share does
{ const s = LINK_SONGS[0]; tapNav('Home'); await sleep(1500);
  sh(`am start -a android.intent.action.SEND -t text/plain --es android.intent.extra.TEXT 'Listen to this: ${s.link}' -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true });
  check('a song shared from another app is the Top result too', !!await waitUi((v) => v.some((x) => label(x).startsWith(`Top result: ${s.title} by ${s.artist}`)), 30000, 1000), words()); shot(path.join(SHOTS, 'shared.png')); }

// ---- what stands under it, as if its name had been typed (4l2) ----
await mood({ name: 'Song 12', artist: 'Nova Lane' });
{ await paste(LINK_SONGS[0].link); const seen = new Set(), look = () => (dump() ?? []).map((x) => label(x)), is = (t) => /^Top result: Song 12 by Nova Lane/.test(t);
  await waitUi((v) => v.some((x) => is(label(x))), 30000, 1000); await sleep(4000); for (const t of look()) seen.add(t); check("a link's song stays the Top result when the results are in", [...seen].some(is), words()); shot(path.join(SHOTS, 'results-under.png'));
  for (let i = 0; i < 4; i++) { sh('input swipe 540 1600 540 800 400', { quiet: true }); await sleep(1200); for (const t of look()) seen.add(t); }
  const own = [...seen].filter((t) => !/Nova Lane/.test(t) && /\bSong 12\d?\b/.test(t)); check('and under it the songs of that name', own.length > 0, [...seen].filter(Boolean).slice(0, 30).join(' | ')); }
await mood({ name: 'Out of Space', artist: 'The Prodigy' });
{ await paste(LINK_SONGS[0].link); check('a song the library has: its own copy is the Top result', !!await waitUi((v) => v.some((x) => /^Top result: Out of Space by The Prodigy/.test(label(x))) && v.some((x) => /^The Prodigy · /.test(label(x))), 30000, 1000), words()); shot(path.join(SHOTS, 'own-copy.png')); }
await mood({});
{ await paste(LINK_ALBUM.link); const u = await waitUi((v) => v.some((x) => label(x) === 'Import') && v.some((x) => /Season Song 3$|^Season Song 3\b/.test(label(x))), 30000, 1000);
  check('an album link: its first songs, with Play and Import', !!u && u.some((x) => label(x) === LINK_ALBUM.name) && !u.some((x) => /^Season Song 4\b/.test(label(x))), words());
  check('the rest a step at a time, and a search for its name under it', !!u && u.some((x) => /^Show (more|all)/.test(label(x))) && !!await waitUi((v) => v.some((x) => label(x) === 'All'), 15000, 1000), words()); shot(path.join(SHOTS, 'album-link.png')); }

// a playlist link: a name that means something is searched too, one that says nothing ("My playlist") is not, and shows all its songs at once
await mood({ catalogue: true });
{ await paste(LINK_LISTS.named.link); const seen = new Set(), look = (v) => { for (const x of v ?? []) seen.add(label(x)); }, u = await waitUi((v) => v.some((x) => label(x) === 'Import') && v.some((x) => /^Season Song 3\b/.test(label(x))), 30000, 1000); look(u);
  check('a playlist link: its first three songs, the rest a step at a time', !!u && !u.some((x) => /^Season Song 4\b/.test(label(x))) && u.some((x) => /^Show (more|all)/.test(label(x))), words());
  look(await waitUi((v) => v.some((x) => label(x) === 'All'), 15000, 1000)); shot(path.join(SHOTS, 'playlist-link.png'));
  for (let i = 0; i < 4 && ![...seen].some((t) => /^(Top result: Lantern|Lantern Street|Play Lantern)/.test(t)); i++) { sh('input swipe 540 1600 540 900 400', { quiet: true }); await sleep(1200); look(dump()); }
  check('and under it what its name finds', [...seen].some((t) => /^(Top result: Lantern|Lantern Street|Play Lantern)/.test(t)), [...seen].filter(Boolean).slice(0, 40).join(' | ')); }
{ await paste(LINK_LISTS.plain.link); const u = await waitUi((v) => v.some((x) => label(x) === LINK_LISTS.plain.name) && v.some((x) => /^Season Song 6\b/.test(label(x))), 30000, 1000);
  check('a playlist called "My playlist": all its songs', !!u && !u.some((x) => /^Show (more|all)/.test(label(x))), words());
  await sleep(4000); const v = dump() ?? []; shot(path.join(SHOTS, 'plain-playlist-link.png'));
  check('and nothing is searched for that name', v.length > 0 && !v.some((x) => label(x) === 'All' || /^(Top result: |All results for)/.test(label(x))), v.map(label).filter(Boolean).slice(0, 30).join(' | ')); }
await mood({});
}
if (PART === 'results') done();

// ---- the hard cases (25 Dec) ----
const S = LINK_SONGS[0], CANT = /couldn't read that link/i, isTop = (t) => (x) => label(x).startsWith(`Top result: ${t}`);
await mood({ slowCatalogue: 60000 });   // (the emulator itself needs up to 25 s for it)
{ await paste(S.link); const t0 = Date.now(), u = await waitUi((v) => v.some(isTop(S.title)), 45000, 500), ms = Date.now() - t0; check('the linked song stands there while the catalogue is still looking', !!u && ms < 50000, words()); console.log(`(linked song seen after ${ms} ms, the catalogue takes 60000)`); }
await mood({ slowLink: 3000 });
{ await paste(S.link); let said = false; const t0 = Date.now(); let u = null; while (!u && Date.now() - t0 < 40000) { const v = dump() ?? []; said ||= v.some((x) => CANT.test(label(x))); if (v.some(isTop(S.title))) u = v; else await sleep(500); }
  check('a slow service: the song comes, and never first that it could not be read', !!u && !said, `${u ? 'came' : 'did not come'}, said it could not: ${said}; ${words()}`); }
await mood({ down: true });
await paste(S.link); check('a service that is down is said in words', !!await waitUi((v) => v.some((x) => CANT.test(label(x))), 25000, 800), words()); shot(path.join(SHOTS, 'service-down.png'));
await paste(LINK_SONGS[3].link); check('an upload keeps the names in its address', !!await waitUi((v) => v.some(isTop(LINK_SONGS[3].title)), 25000, 800), words());
await mood({}); await paste(S.link); check('and once it is back the song is there', !!await waitUi((v) => v.some(isTop(S.title)), 25000, 800), words());

const LONG = 'The Very Long Evening Walk Along the Harbour Wall and Everything That Was Said There Before Winter (Extended Anniversary Version)'; await mood({ name: LONG });
const usual = () => sh('wm size reset; wm density reset; settings put system font_scale 1.0', { quiet: true }); process.on('exit', usual);
for (const [name, wm, dpi, font] of [['the smallest phone', '720x1280', 360, '1.0'], ['text twice as big', '1080x2400', 420, '2.0'], ['a tablet', '1600x2560', 320, '1.0']]) {
  sh(`wm size ${wm}; wm density ${dpi}; settings put system font_scale ${font}`, { quiet: true }); await sleep(5000);
  // brought in as a share: no keyboard and no place on the screen is needed for it
  tapNav('Home'); await sleep(1500); sh(`am start -a android.intent.action.SEND -t text/plain --es android.intent.extra.TEXT '${S.link}' -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true });
  const long = isTop('The Very Long Evening Walk'), u = await waitUi((v) => v.some(long), 40000, 1000), wide = Number(wm.split('x')[0]); await sleep(1500); const v = dump() ?? u ?? [];
  if (!check(`a very long name on ${name}`, !!u, words())) continue;
  const play = v.find((x) => /^Play The Very Long/.test(label(x))), more = v.find((x) => /^More for The Very Long/.test(label(x))); shot(path.join(SHOTS, `long-${name.replace(/ /g, '-')}.png`));
  check(`Play and More stay on ${name}`, !!play && !!more && [play, more].every((x) => x.cx > 20 && x.cx < wide - 20) && play.cx !== more.cx, `Play at ${play?.cx}, More at ${more?.cx}, ${wide} wide; ${words()}`);
}
usual(); await mood({}); await sleep(5000);

await paste('https://example.org/harbour/song-3');
check("an unknown address says FLACie couldn't read it", !!await waitUi((v) => v.some((x) => /couldn't read that link/i.test(label(x))), 15000, 800), words());
await sleep(3000); const now = dump() ?? []; shot(path.join(SHOTS, 'unknown-link.png'));
check('no kind chips', !now.some((x) => /^(Songs|Artists|Albums|Playlists)$/.test(label(x)) && x.cy > 300 && x.cy < 900), words());
check('no result rows', !now.some((x) => /^Song \d+$/.test(label(x)) || /^All results for/.test(label(x)) || /^Top result: /.test(label(x))), words());
done();
