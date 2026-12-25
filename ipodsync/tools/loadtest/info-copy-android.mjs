// Song info of a file with no tags (3b6, owner 19 Dec: "…"), on the emulator: the untagged "Quiet Copy" shows
// Album, Year, Genre and Track from the library's tagged copy of the same song, and "Lone Tagless" (no other copy) shows no made-up album.
// The mock's --untagged 1 songs are the web mock's (3b6-info-untagged.spec.ts). Shots in --shots; PASS/FAIL lines and a last "info-copy:" line.
// Started by run-android.ps1 -Driver info-copy-android.mjs (its sign-in is smoke-android.mjs's).
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireEmulator, sh, sleep, setAdb, dump, has, find, label, tapNode, tapAt, typeText, key, shot, waitUi, mediaSession, openSongs } from './adbui.mjs';
import { requireMock } from './require-mock.mjs';
import { fitsEverywhere } from './sizes.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const PORT = Number(arg('port', 8296)), SHOTS = arg('shots', 'C:/wt/android-shots/infocopy');
setAdb(arg('adb', ''));
fs.mkdirSync(SHOTS, { recursive: true });
const PKG = 'app.flacie', MOCK = `http://127.0.0.1:${PORT}`, DEVICE_MOCK = `http://10.0.2.2:${PORT}`;
// a small library of ten-minute songs (so the song stays put while its Info is read), so the Untagged Lab songs sit on the first screen of Songs (titles sort "Lone Tagless", "Quiet Copy", "Song 1"...)
const mock = spawn('node', [path.join(here, 'mock.mjs'), '--port', String(PORT), '--host', '127.0.0.1', '--items', '20', '--nopic', '0', '--untagged', '1', '--wavsec', '600'], { stdio: 'ignore', windowsHide: true });
process.on('exit', () => { try { mock.kill('SIGKILL'); } catch { } });
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${MOCK}/System/Info/Public`)).ok) break; } catch { } await sleep(200); }
await fetch(`${MOCK}/__profile?name=fast`); await fetch(`${MOCK}/__reset`);

// the mock's ids of the three songs (they follow the 20 numbered ones)
const items = (await (await fetch(`${MOCK}/Users/u1/Items?IncludeItemTypes=Audio&Recursive=true`, { headers: { 'X-Emby-Token': 'mock-token' } })).json()).Items;
const untagged = items.find((x) => x.Name === 'Quiet Copy' && !x.Album)?.Id, tagged = items.find((x) => x.Name === 'Quiet Copy' && x.Album)?.Id;
const lone = items.find((x) => x.Name === 'Lone Tagless')?.Id;
console.log(`ids: untagged ${untagged}, tagged ${tagged}, lone ${lone}`);

const results = [];
const check = (name, ok, info = '') => { results.push([name, ok]); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${info ? '  (' + info + ')' : ''}`); };
const done = () => { const f = results.filter((r) => !r[1]).length; console.log(`info-copy: ${results.length - f} passed, ${f} failed`); process.exit(f ? 1 : 0); };

requireEmulator(); await requireMock(MOCK); sh(`am force-stop ${PKG}`); sh(`pm clear ${PKG}`);
sh(`pm grant ${PKG} android.permission.POST_NOTIFICATIONS`, { quiet: true });
sh(`pm revoke ${PKG} android.permission.READ_MEDIA_AUDIO`, { quiet: true });
sh(`am start -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true });

// the emulator's own "Bluetooth keeps stopping" box can sit over the app and hide it from the screen reads: closed whenever seen (never one about FLACie)
const systemBox = (n) => { const b = n && n.find((x) => /keeps stopping/.test(label(x)) && !/FLACie/.test(label(x))); const c = b && find(n, 'Close app'); if (c) { console.log('closed: ' + label(b)); tapNode(c); return true; } return false; };
// sign in (smoke-android.mjs's steps)
let ui = await waitUi((n) => { systemBox(n); return has(n, 'Sign in with Jellyfin'); }, 120000, 2000);
if (!ui) { check('login screen', false); shot(path.join(SHOTS, '0-nologin.png')); done(); }
tapNode(find(ui, 'Sign in with Jellyfin'));
ui = await waitUi((n) => has(n, 'Sign in with Quick Connect'), 30000, 1000);
const field = ui?.find((n) => /EditText/.test(n.cls));
for (let i = 0; i < 4; i++) {
  tapAt(field.cx, field.cy); await sleep(600); key('KEYCODE_MOVE_END'); key('--longpress KEYCODE_DEL'); await sleep(300);
  for (let k = 0; k < 3; k++) key('KEYCODE_DEL ' + 'KEYCODE_DEL '.repeat(12));
  typeText(DEVICE_MOCK); await sleep(1000);
  if ((dump() || []).some((n) => /EditText/.test(n.cls) && n.text === DEVICE_MOCK)) break;
}
key('KEYCODE_BACK'); await sleep(800);
ui = await waitUi((n) => has(n, 'Sign in with Quick Connect'), 20000, 1000);
tapNode(find(ui, 'Sign in with Quick Connect'));
check('signed in', !!await waitUi((n) => !has(n, 'Sign in with Quick Connect') && !has(n, 'Jellyfin server') && !has(n, 'Signing in'), 60000, 1500));
await sleep(5000);
{ const u = dump(); const g = u && find(u, 'Got it'); if (g) { tapNode(g); await sleep(800); } }

// a screen read now and then comes back empty on the emulator: read again until it has something
const dumpSure = async () => { for (let i = 0; i < 5; i++) { const u = dump(); if (systemBox(u)) { await sleep(800); continue; } if (u && u.length > 5) return u; await sleep(800); } return dump() || []; };
const tapNav = (name) => { const u = dump(); const n = u && u.find((x) => label(x).toLowerCase() === name.toLowerCase() && x.cy >= 2000); if (n) { tapNode(n); return true; } return false; };
const firstStream = async () => (await (await fetch(`${MOCK}/__stats`)).json()).streamOrder[0];
const still = (name) => shot(path.join(SHOTS, name + '.png'));

// play the copy of [title] whose id is [want]: each row of that title in Library > Songs in turn, until the first song the mock is asked for after the tap
// is the wanted file (the player then reads ahead to the next song, so only the first counts)
async function playCopy(title, want) {
  for (let attempt = 0; attempt < 2; attempt++) {
    tapNav('Library'); await sleep(1800);
    await openSongs();
    // back to the top of the list (it keeps its place from the last visit)
    for (let k = 0; k < 3; k++) { sh('input swipe 540 900 540 1900 250'); await sleep(500); }
    await sleep(800);
    let u = await dumpSure();
    const rows = u.filter((n) => label(n) === title && n.cy > 500 && n.cy < 2000).map((n) => n.cy);
    console.log(`${title} rows: ${rows.join(', ')}; song list: ${u.filter((n) => label(n) && n.cy > 500 && n.cy < 2000).map((n) => label(n)).slice(0, 24).join(' | ')}`);
    for (const cy of rows) {
      await fetch(`${MOCK}/__reset`);
      tapAt(500, cy);
      let s;
      for (let i = 0; i < 40 && !s; i++) { await sleep(250); s = await firstStream(); }
      console.log(`tapped ${title} at ${cy}: first song asked for ${s}`);
      if (s === want) { await sleep(1500); return true; }
      tapNav('Library'); await sleep(1500);
    }
  }
  return false;
}

// Now Playing from the bar, then its Song info (the exact button, not the hint text)
async function openInfo() {
  for (let i = 0; i < 4; i++) {
    const u = await dumpSure(); const b = u.find((x) => /Open Now Playing/.test(label(x)) && x.cy > 1500);
    if (b) { tapNode(b); await sleep(2500); } else await sleep(1000);
    if ((await dumpSure()).some((x) => label(x) === 'Close Now Playing')) break;
  }
  await sleep(3000);
  for (let i = 0; i < 4; i++) {
    const u = await dumpSure(); const t = u.find((x) => label(x) === 'Song info' || x.desc === 'Song info');
    if (t) { tapNode(t); await sleep(2500); return true; }
    const ok = u.find((x) => label(x) === 'OK'); if (ok) { tapNode(ok); await sleep(800); }
    await sleep(1000);
  }
  return false;
}
// every label of the Info page, scrolled through once (the Song card can sit below the first screen)
async function infoLabels(shotName) {
  const seen = new Set();
  for (let i = 0; i < 4; i++) {
    const u = await dumpSure(); for (const n of u) if (label(n)) seen.add(label(n));
    still(`${shotName}-${i}`);
    if (seen.has('LENGTH')) break;
    sh('input swipe 540 1700 540 900 400'); await sleep(1200);
  }
  return seen;
}
const back = async () => { for (let i = 0; i < 4; i++) { const u = await dumpSure(); if (u.some((x) => label(x).toLowerCase() === 'library' && x.cy >= 2000)) return; key('KEYCODE_BACK'); await sleep(1200); } };

// 1. the untagged "Quiet Copy": its Info rows come from the tagged copy
check('played the untagged Quiet Copy', await playCopy('Quiet Copy', untagged));
check('opened Song info (Quiet Copy)', await openInfo());
{
  const s = await infoLabels('1-quiet-copy-info');
  console.log('info labels: ' + [...s].join(' | '));
  check('Quiet Copy: Album shows Quiet Album', s.has('ALBUM') && s.has('Quiet Album'));
  check('Quiet Copy: Year shows 2011', s.has('YEAR') && s.has('2011'));
  check('Quiet Copy: Genre present (Ambient)', s.has('GENRE') && s.has('Ambient'));
  check('Quiet Copy: Track present (4)', s.has('TRACK') && s.has('4'));
  await fitsEverywhere({ name: 'song-info', there: /^Quiet Album$/, check, shots: SHOTS, at: [0.36, 0.22],   // (the panel scrolls, not the page under it)
    before: async (n) => {
      // unfolded: the info that was open is still open, nothing is pressed for it (the app showed the queue there, 25 Dec)
      if (n === 'open') { await waitUi((v) => v.some((x) => label(x) === 'One column') && v.some((x) => /^(TITLE|ALBUM)$/.test(label(x))), 12000, 800); return; }
      const u = dump() ?? []; if (!u.some((x) => /^(Back to the cover|TITLE|ALBUM)$/.test(label(x)))) { const i = u.find((x) => label(x) === 'Song info'); if (i) { tapNode(i); await sleep(1500); } } } });   // (25 Dec: unfolded, the panel beside the cover has no Back; a press on Song info then shut it)
}
await back();

// 2. "Lone Tagless" has no other copy: no album is made up for it
check('played Lone Tagless', await playCopy('Lone Tagless', lone));
check('opened Song info (Lone Tagless)', await openInfo());
{
  const s = await infoLabels('2-lone-tagless-info');
  console.log('info labels: ' + [...s].join(' | '));
  check('Lone Tagless: Info is showing (Title row)', s.has('TITLE') && s.has('Lone Tagless'));
  check('Lone Tagless: no made-up album', !s.has('ALBUM') && !s.has('Quiet Album'));
  check('Lone Tagless: no made-up year', !s.has('YEAR') && !s.has('2011'));
}
done();
