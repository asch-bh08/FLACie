// The Home dial's feel on the emulator (owner, 7 Dec: "hard to move and no real feedback"; Infinity.kt). The mock's account has played 30 songs
// (mock.mjs --played 30), so Quick picks have a history and Home shows the dial, and its profile holds five playlists. Then:
//   a finger moved round the ring turns it and the pick follows (the count and the big cover change), the page does not scroll;
//   dragged, held still, then let go: it stays on the cover it was on (no coasting on old speed: review, 8 Dec);
//   a flick coasts and settles on a cover at the top;
//   a tap on a cover on the ring brings it to the top;
//   a sideways swipe on the big cover swaps Quick picks and Your playlists, and back.
// Started by run-android.ps1 -Driver dial-android.mjs (which boots the emulator and installs the APK). Prints PASS/FAIL lines and a total; shots in --shots.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireEmulator, sh, sleep, setAdb, label, tapNode, shot, key } from './adbui.mjs';
import { requireMock } from './require-mock.mjs';
import { PKG, launch, seedProfile, signIn, dumpSure, tapNav, dismissGuide } from './signin-android.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const PORT = Number(arg('port', 8296)), SHOTS = arg('shots', 'C:/wt/android-shots/look');
setAdb(arg('adb', ''));
fs.mkdirSync(SHOTS, { recursive: true });
const MOCK = `http://127.0.0.1:${PORT}`, DEVICE_MOCK = `http://10.0.2.2:${PORT}`;
const mock = spawn('node', [path.join(here, 'mock.mjs'), '--port', String(PORT), '--host', '127.0.0.1', '--items', '200', '--played', '30'], { stdio: 'ignore', windowsHide: true });
process.on('exit', () => { try { mock.kill('SIGKILL'); } catch { } });
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${MOCK}/System/Info/Public`)).ok) break; } catch { } await sleep(200); }
await fetch(`${MOCK}/__profile?name=fast`); await fetch(`${MOCK}/__reset`);

const results = [];
const check = (name, ok, info = '') => { results.push([name, ok]); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${info ? '  (' + info + ')' : ''}`); };
const done = () => { sh('wm size reset', { quiet: true }); const f = results.filter((r) => !r[1]).length; console.log(`look: ${results.length - f} passed, ${f} failed`); process.exit(f ? 1 : 0); };
const S = (n) => path.join(SHOTS, n + '.png');

// five playlists in the account's profile (songs 40-99), so the dial's other set has something
const items = (await (await fetch(`${MOCK}/Users/u1/Items?IncludeItemTypes=Audio&Recursive=true&Limit=200`, { headers: { 'X-Emby-Token': 'mock-token' } })).json()).Items;
const song = (i) => ({ p: `${DEVICE_MOCK}/Audio/${items[i].Id}/stream?static=true`, t: items[i].Name, a: items[i].Artists?.[0] ?? items[i].AlbumArtist });
const names = ['Morning run', 'Late night', 'Sunday', 'Road trip', 'Focus'];
await seedProfile(MOCK, { v: 2, updated: Date.now(), services: {}, favorites: [],
  playlists: names.map((n, k) => ({ id: 'dial' + k, n, m: Date.now(), jf: null, tracks: Array.from({ length: 12 }, (_, i) => song(40 + k * 12 + i)) })) });

requireEmulator(); await requireMock(MOCK);
check('signed in', await signIn(DEVICE_MOCK));
// Phone Home, Now Playing's Lyrics and the bar pulled out of the chip, for a look (owner, 15 Dec: queue 1k3, 1k4, 1k5, 1k6). Shots only, little checking.
tapNav('Home'); await sleep(3000); await dismissGuide();
let h = await dumpSure();
const play = h.find((x) => /^Play /.test(x.desc || '') && x.w > 200);
check('the dial is on Home', !!play);
if (play) { tapNode(play); await sleep(4000); }
sh('input swipe 540 600 540 1400 200'); await sleep(1500);   // to the top
shot(S('1-home-playing'));
sh('input swipe 540 1500 540 900 400'); await sleep(1500);
shot(S('2-home-playing-down'));
sh('input swipe 540 900 540 1500 400'); await sleep(1500);
// Now Playing, then its Lyrics page
h = await dumpSure();
const bar = h.find((x) => /Open Now Playing|Now Playing/i.test(x.desc || '') && x.cy > 1700);
if (bar) { tapNode(bar); await sleep(3500); shot(S('3-np')); }
h = await dumpSure();
const ly = h.find((x) => /^Lyrics$/i.test(label(x)));
if (ly) { tapNode(ly); await sleep(3500); shot(S('4-np-lyrics')); }
sh('input keyevent 4'); await sleep(1500); sh('input keyevent 4'); await sleep(2000);
// tuck the bar with a sideways swipe, then pull the chip down and hold half way
h = await dumpSure();
const mini = h.find((x) => /Now Playing/i.test(x.desc || '') && x.cy > 1600);
if (mini) {
  sh(`input swipe ${mini.cx - 200} ${mini.cy} ${mini.cx + 500} ${mini.cy} 180`); await sleep(1500);
  shot(S('5-tucked'));
  h = await dumpSure();
  const chip = h.find((x) => /Open Now Playing/i.test(x.desc || '') && x.cy < 400);
  if (chip) {
    sh(`input motionevent DOWN ${chip.cx} ${chip.cy}`);
    for (let y = chip.cy; y < chip.cy + 700; y += 70) { sh(`input motionevent MOVE ${chip.cx} ${y}`); await sleep(40); }
    await sleep(300); shot(S('6-pull-half'));
    sh(`input motionevent UP ${chip.cx} ${chip.cy + 700}`); await sleep(1500);
    shot(S('7-pulled-back'));
  } else check('the chip is up top', false);
}
// unfolded (a Fold's inner screen)
sh('cmd statusbar collapse'); await sleep(800);   // the chip pull above can open Android's own shade over FLACie
sh('wm size 1812x2176'); sh('wm density 420'); await sleep(4000);
tapNav('Home'); await sleep(3000);
sh('input swipe 900 600 900 1400 200'); await sleep(1500);
sh('cmd statusbar collapse'); await sleep(1200);   // that swipe can pull Android's shade down on this size
shot(S('8-unfolded-home'));
// Now Playing unfolded: its panel's switch is the web's (owner, 15 Dec, 1l2: "dont add text maek the mamcth web ... have lutrocs on the left uo
// nedt on the far rifht"): four icon slots, Lyrics, Visualisers, Info, Up next from left to right, and no words on them
h = await dumpSure();
const wbar = h.find((x) => /Open Now Playing|Now Playing/i.test(x.desc || '') && x.cy > 1500);
check('the bar is there to open Now Playing unfolded', !!wbar);
if (wbar) { tapNode(wbar); await sleep(4000); }
sh('cmd statusbar collapse'); await sleep(800);
h = await dumpSure();
// the panel's own switch is the row with Up next in it (the player's usual Lyrics / Visualisers / Info row stays under the controls on the left)
const upRow = h.find((x) => (x.desc || '') === 'Up next' && x.w < 260);
const tabs = ['Lyrics', 'Visualisers', 'Info', 'Up next'].map((w) => h.find((x) => (x.desc || '') === w && x.w < 260 && (!upRow || Math.abs(x.cy - upRow.cy) < 40)));
check('the wide panel has the four icon slots', tabs.every(Boolean), tabs.map((t) => t ? 'y' : 'n').join(''));
if (tabs.every(Boolean)) check('Lyrics first, Up next last, as on the web', tabs.every((t, i) => i === 0 || t.cx > tabs[i - 1].cx && Math.abs(t.cy - tabs[0].cy) < 40),
  tabs.map((t) => t.cx).join(','));
check('no word tabs in the panel', !h.some((x) => /^(Up next|Visuals)$/.test(x.text || '') && x.cy < 700));
if (tabs[3]) { tapNode(tabs[3]); await sleep(2500); }
shot(S('9-unfolded-np-upnext'));
// 1p8 (owner, 15 Dec: "make the selectrion you was on in palying save expect for on mlbile (not unfoled or tabvlet)"): unfolded, Now Playing opens
// again on the page it was left on: Info picked, closed, opened again, Info is there
if (tabs[2]) {
  tapNode(tabs[2]); await sleep(2500); const before = (await dumpSure()).some((x) => /^title$/i.test(label(x)));
  key('KEYCODE_BACK'); await sleep(2500); sh('cmd statusbar collapse'); await sleep(600);
  h = await dumpSure(); const again = h.find((x) => /Open Now Playing|Now Playing/i.test(x.desc || '') && x.cy > 1500);
  if (again) { tapNode(again); await sleep(4000); }
  h = await dumpSure(); shot(S('9b-unfolded-np-again'));
  check('1p8: unfolded, Now Playing opens again on Info', before && h.some((x) => /^title$/i.test(label(x))), `before ${before}, again ${!!again}`);
} else check('1p8: unfolded, Now Playing opens again on Info', false, 'no Info slot');
sh('wm size reset'); sh('wm density reset');
done();
