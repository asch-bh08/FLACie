// No text cut with "…" on the phone (owner, 7 Dec: "I HATE when text and words get cut off"; NoCut.kt). A mock library where every 4th song has a
// long title, artist and album (mock.mjs --long 1), a played history (so Home has its dial) and playlists with long names; then at 412, 360 and
// 320 dp wide: Home (top and further down), Library's Songs, a search, Now Playing with a long song, Settings and Devices. Every page's text and
// descriptions are read (uiautomator) and any that end in "…" fail; "Listening…"-style progress words and a lone "…" are allowed.
// The screen reader's text of a Compose line is always its whole text, so a line cut by drawing alone cannot show up here: KitLintTest keeps
// TextOverflow.Ellipsis out of the code, and the shots (--shots) are for looking at.
// Started by run-android.ps1 -Driver nocut-android.mjs. Prints PASS/FAIL lines and a total.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireEmulator, sh, sleep, setAdb, label, find, tapNode, tapAt, typeText, key, shot, dump, mediaSession } from './adbui.mjs';
import { requireMock } from './require-mock.mjs';
import { seedProfile, signIn, dumpSure, tapNav, dismissGuide } from './signin-android.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const PORT = Number(arg('port', 8296)), SHOTS = arg('shots', 'C:/wt/android-shots/nocut');
setAdb(arg('adb', ''));
fs.mkdirSync(SHOTS, { recursive: true });
const MOCK = `http://127.0.0.1:${PORT}`, DEVICE_MOCK = `http://10.0.2.2:${PORT}`;
const mock = spawn('node', [path.join(here, 'mock.mjs'), '--port', String(PORT), '--host', '127.0.0.1', '--items', '200', '--played', '30', '--long', '1'], { stdio: 'ignore', windowsHide: true });
process.on('exit', () => { try { mock.kill('SIGKILL'); } catch { } });
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${MOCK}/System/Info/Public`)).ok) break; } catch { } await sleep(200); }
await fetch(`${MOCK}/__profile?name=fast`); await fetch(`${MOCK}/__reset`);

const results = [];
const check = (name, ok, info = '') => { results.push([name, ok]); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${info ? '  (' + info + ')' : ''}`); };
const done = () => { sh('wm size reset', { quiet: true }); const f = results.filter((r) => !r[1]).length; console.log(`nocut: ${results.length - f} passed, ${f} failed`); process.exit(f ? 1 : 0); };

const items = (await (await fetch(`${MOCK}/Users/u1/Items?IncludeItemTypes=Audio&Recursive=true&Limit=200`, { headers: { 'X-Emby-Token': 'mock-token' } })).json()).Items;
const song = (i) => ({ p: `${DEVICE_MOCK}/Audio/${items[i].Id}/stream?static=true`, t: items[i].Name, a: items[i].Artists?.[0] ?? items[i].AlbumArtist });
const names = ['Songs for a very long drive up the coast at night', 'Sunday', 'The everything-at-once mix of the whole year so far'];
await seedProfile(MOCK, { v: 2, updated: Date.now(), services: {}, favorites: [],
  playlists: names.map((n, k) => ({ id: 'nc' + k, n, m: Date.now(), jf: null, tracks: Array.from({ length: 10 }, (_, i) => song(40 + k * 10 + i)) })) });

/** Words that end in "…" but are whole: progress ("Listening…", "Loading…") and a lone "…" (a download's busy mark). */
const whole = (s) => /^…$/.test(s) || /\b\w+ing…$/.test(s);
const cutOf = (v) => v.map((x) => [x.text, x.desc]).flat().map((s) => (s || '').trim()).filter((s) => s.endsWith('…') || s.endsWith('...')).filter((s) => !whole(s));
function page(name, dp, v) {
  const cut = cutOf(v);
  check(`${dp} dp ${name}: no text ends in "…"`, cut.length === 0, cut.slice(0, 4).join(' | '));
  shot(path.join(SHOTS, `${dp}-${name}.png`));
}

requireEmulator(); await requireMock(MOCK);
check('signed in', await signIn(DEVICE_MOCK));
tapNav('Home'); await sleep(2000); await dismissGuide();

// a long song playing, so Now Playing, the bar and the chip have a long title
tapNav('Library'); await sleep(1800);
{ const u = dump(); const chip = u && find(u, /^Songs$/); if (chip) { tapNode(chip); await sleep(2500); } }
{
  let tapped = false;
  for (let i = 0; i < 8 && !tapped; i++) { const u = await dumpSure(); const r = u.find((n) => /^Smack That/.test(label(n)) && n.cy > 500 && n.cy < 1900); if (r) { tapAt(500, r.cy); tapped = true; } else { sh('input swipe 540 1500 540 1100 300'); await sleep(1200); } }
  for (let i = 0; i < 60; i++) { if (mediaSession().state === 3) break; await sleep(200); }
  check('a long-named song plays', mediaSession().state === 3, mediaSession().description ?? '');
}

const dens = Number((/(\d+)/.exec(sh('wm density', { quiet: true }) || '') || [0, 420])[1]);
for (const dp of [412, 360, 320]) {
  sh(`wm size ${Math.round(dp * dens / 160)}x2400`, { quiet: true }); await sleep(2500);
  // Home: the top, then a few screens down
  tapNav('Home'); await sleep(2000);
  for (let i = 0; i < 5; i++) { sh('input swipe 540 700 540 1700 150'); await sleep(250); }
  await sleep(1200); page('home-top', dp, await dumpSure());
  sh('input swipe 540 1700 540 700 400'); await sleep(1500); page('home-2', dp, await dumpSure());
  sh('input swipe 540 1700 540 700 400'); await sleep(1500); page('home-3', dp, await dumpSure());
  // Library's songs (every 4th is long)
  tapNav('Library'); await sleep(1800);
  { const u = dump(); const chip = u && find(u, /^Songs$/); if (chip) { tapNode(chip); await sleep(2500); } }
  page('songs', dp, await dumpSure());
  key('KEYCODE_BACK'); await sleep(1200);
  { const u = dump(); const chip = u && find(u, /^Playlists$/); if (chip) { tapNode(chip); await sleep(2000); page('playlists', dp, await dumpSure()); key('KEYCODE_BACK'); await sleep(1200); } }
  // a search for the long ones
  if (tapNav('Search')) {
    await sleep(1800);
    const u = await dumpSure(); const f = u.find((n) => /EditText/.test(n.cls));
    if (f) { tapAt(f.cx, f.cy); await sleep(500); typeText('Remastered'); await sleep(2500); key('KEYCODE_BACK'); await sleep(1200); page('search', dp, await dumpSure()); }
  }
  // Now Playing (the bar's song)
  {
    const u = await dumpSure();
    const bar = u.find((x) => /Open Now Playing/.test(x.desc || '') || (/^Smack That|^The Boy|^Everything Now|^Stop Making/.test(label(x)) && x.cy > 1700));
    // (the bar itself has no name of its own: its song is left of the Next button)
    const next = u.find((x) => label(x) === 'Next' && x.cy > 1500 * dp / 412);
    if (bar || next) { bar ? tapNode(bar) : tapAt(Math.round(next.cx * 0.35), next.cy); await sleep(2500); page('now-playing', dp, await dumpSure()); key('KEYCODE_BACK'); await sleep(1500); }
    else check(`${dp} dp: the bar or chip to open Now Playing`, false);
  }
  // Settings, top and further down
  if (tapNav('Settings')) {
    await sleep(2000);
    for (let i = 0; i < 4; i++) { sh('input swipe 540 700 540 1700 150'); await sleep(250); }
    await sleep(800); page('settings', dp, await dumpSure());
    sh('input swipe 540 1700 540 600 400'); await sleep(1300); page('settings-2', dp, await dumpSure());
  }
  if (tapNav('Devices')) { await sleep(2000); page('devices', dp, await dumpSure()); key('KEYCODE_BACK'); await sleep(1000); }
}
sh('wm size reset', { quiet: true }); await sleep(1500);
done();
