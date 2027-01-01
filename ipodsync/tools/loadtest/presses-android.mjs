// Every button of the phone's main pages pressed on the last release and on this build, on one emulator, and timed: slower is red (4u2, the round before a release).
//   node squad/test/check.mjs --walk "presses-android.mjs --part one" "presses-android.mjs --part two" "presses-android.mjs --part three" "presses-android.mjs --part four" --no-wait
// How: the release, then this build, each signed in to the same stand-in server; every button three times. The time is Android's own (when the finger came down, when the
// app's next picture was done), so what adb takes is not in it. What looks slower is pressed three times more on both, and is red only when it is slower again. An emulator is
// no phone: the two columns compare, the numbers themselves say nothing. Of rows that differ by their number only (Song 1, Song 2) the first one is pressed.
// Not pressed: what signs out, removes or leaves the app (LEAVE), and what moves by itself while nothing is touched can't be timed; both are named at the end.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { adb, requireEmulator, sh, sleep, setAdb, dump, label, tapNode, key, shot } from './adbui.mjs';
import { signIn, welcomeAway } from './signin-ui.mjs';
import { requireMock } from './require-mock.mjs';
import { go } from './phone-go.mjs';
import { pressed, slowerPresses } from './round-judge.mjs';

const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const here = path.dirname(fileURLToPath(import.meta.url)), PKG = 'app.flacie', PORT = Number(arg('port', 8299)), SHOTS = arg('shots', '.'), TIMES = 3;
// (page+1 = the same page, one screen further down; four parts, an emulator each: a walk has 45 minutes, and six pages in one did not come to the last two)
const PARTS = { one: 'home,home+1,search,radio', two: 'library,library+1,albums,album,artist', three: 'playing,settings,settings+1', four: 'songs,liked,playlists' };
const PAGES = arg('pages', PARTS[arg('part', 'one')] ?? '').split(',').filter(Boolean), MOST = Number(arg('most', 16)) * 60000;
const LEAVE = /sign out|log out|delete|remove|clear|erase|reset|uninstall|share|open in|browser|github|update|switch account|retro|ipod|car mode/i;
const APKS = String(process.env.MF_APKS ?? '').split(',').filter(Boolean); if (APKS.length !== 2 || !PAGES.length) { console.log('FAIL nothing to compare: MF_APKS=<release.apk>,<this.apk>, and a --part'); process.exit(2); }
if (arg('adb')) setAdb(arg('adb')); requireEmulator();
const mock = spawn(process.execPath, [path.join(here, 'mock.mjs'), '--port', String(PORT), '--host', '127.0.0.1', '--items', '200', '--played', '30', '--wavsec', '180'], { stdio: 'ignore', windowsHide: true }), MOCK = `http://127.0.0.1:${PORT}`;
process.on('exit', () => { try { mock.kill('SIGKILL'); } catch { } });
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${MOCK}/System/Info/Public`)).ok) break; } catch { } await sleep(200); }
await requireMock(MOCK);

const plain = (s) => s.replace(/\s+/g, ' ').trim().replace(/\d+/g, '#').slice(0, 60);
/** The buttons on the screen: a name each (its own words, else the first ones inside it), the first of every sort. The tabs and the bar stand on every page: pressed on the first one only. */
function buttons(ui, bars) {
  const out = new Map();
  for (const n of ui) {
    if (!n.clickable || n.w < 20 || n.h < 20 || n.cy < 90 || n.cy > 2330 || (!bars && n.cy > 1880)) continue;
    const name = plain(label(n) || label(ui.find((x) => label(x) && x !== n && x.x1 >= n.x1 && x.x2 <= n.x2 && x.y1 >= n.y1 && x.y2 <= n.y2) ?? { text: '' }));
    if (name && !out.has(name)) out.set(name, n);
  }
  return out;
}
const still = () => sh('cmd media_session dispatch pause', { quiet: true });
async function open(page) {
  const [name, down] = page.split('+'); still();
  sh(`am force-stop ${PKG}; am start -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true }); await sleep(6000);
  // (the app comes back with Now Playing open when it was: the list behind it was looked for in vain, 31 Dec)
  if (name !== 'playing' || !(dump() ?? []).some((n) => /^Close Now Playing/.test(label(n)))) await go[name]();
  await sleep(1500); still(); for (let i = 0; i < Number(down ?? 0); i++) { sh('input swipe 540 1600 540 500 600'); await sleep(1200); }
  return dump() ?? [];
}
/** Whether the page still stands there: most of its buttons are seen again. */
const same = (names, ui) => { const b = buttons(ui, true); return names.filter((n) => b.has(n)).length >= names.length * .7; };
const skipped = new Set(), moving = new Set(), gone = new Set();
async function build(which, only) {
  const got = new Map(), t0 = Date.now();
  adb(['uninstall', PKG], { quiet: true }); const put = String(adb(['install', '-r', APKS[which === 'old' ? 0 : 1]], { timeout: 180000 }) ?? ''); if (/Failure/.test(put)) { console.log(`FAIL the ${which} build does not install: ${put.trim().slice(0, 160)}`); process.exit(1); }
  // both translated to machine code whole: else what was pressed first pays for that
  sh(`cmd package compile -m speed -f ${PKG}`, { quiet: true, timeout: 240000 });
  await signIn(`http://10.0.2.2:${PORT}`); await welcomeAway(); await go.playing(); await sleep(2000); still();   // (a song in the bar from here on, paused: a playing one draws all the time)
  for (const [k, page] of PAGES.entries()) {
    if (only && ![...only].some((n) => n.startsWith(page + ' | '))) continue; if (Date.now() - t0 > MOST) { console.log(`${which}: no time left for ${page}`); gone.add(page); continue; }
    let ui; try { ui = await open(page); } catch (e) { console.log(`${which}: ${page} did not open: ${e.message.slice(0, 200)}`); gone.add(page); continue; }
    const list = buttons(ui, k === 0 || page === 'playing'), names = [...list.keys()]; shot(path.join(SHOTS, `${which}-${page}.png`));
    for (const [name, first] of list) {
      const id = `${page} | ${name}`; if (only && !only.has(id)) continue; if (LEAVE.test(name)) { skipped.add(id); continue; } if (Date.now() - t0 > MOST) { gone.add(id); continue; }
      for (let i = 0; i < TIMES; i++) {
        // back on the page first: Back once, else from the start
        if (!same(names, ui)) { key('KEYCODE_BACK'); await sleep(900); ui = dump() ?? []; }
        if (!same(names, ui)) { try { ui = await open(page); } catch { break; } }
        const now = buttons(ui, true).get(name), at = now ?? ui.find((n) => n.clickable && Math.abs(n.cx - first.cx) < 12 && Math.abs(n.cy - first.cy) < 12); if (!at) break;   // (a heart is called something else once it is pressed)
        const said = sh(`dumpsys gfxinfo ${PKG} reset > /dev/null; sleep 0.4; input tap ${at.cx} ${at.cy}; sleep 1.7; dumpsys input | grep 'action=DOWN'; echo ==F; dumpsys gfxinfo ${PKG} framestats | grep -E '^(Flags|[0-9]|---)'; cmd media_session dispatch pause`, { quiet: true, timeout: 60000 }), [input, stats] = said.split('==F');
        const p = pressed(input ?? '', stats ?? ''); if (p?.moving) { moving.add(id); break; } if (p) got.set(id, [...(got.get(id) ?? []), p]); await sleep(300); ui = dump() ?? [];
      }
    }
  }
  console.log(`${which}: ${got.size} buttons, ${[...got.values()].reduce((n, l) => n + l.length, 0)} presses, ${Math.round((Date.now() - t0) / 1000)} s`); return got;
}
const old = await build('old'), now = await build('new'), first = slowerPresses(old, now); let red = [];
const mid = (l, k) => l.map((x) => x[k]).sort((a, b) => a - b)[l.length >> 1];
for (const [id, l] of now) if (old.has(id)) console.log(`NUMBER ${id} | lit ${mid(old.get(id), 'lit')} -> ${mid(l, 'lit')} | there ${mid(old.get(id), 'there')} -> ${mid(l, 'there')}`);
if (first.out.length) {
  console.log(`once more: ${first.out.map((x) => `${x.name} (${x.what} ${x.was} -> ${x.is})`).join('; ')}`); const only = new Set(first.out.map((x) => x.name));
  const o = await build('old', only), n = await build('new', only), again = slowerPresses(o, n);
  red = [...again.out, ...first.out.filter((x) => (o.get(x.name)?.length ?? 0) < 3 || (n.get(x.name)?.length ?? 0) < 3)];   // (slower once and then not to be timed again stays red)
  const back = first.out.length - red.length; if (back) console.log(`${back} of ${first.out.length} were not slower the second time`);
}
for (const [what, l] of [['not pressed on purpose', skipped], ['moves by itself', moving], ['not reached', gone], ['only in the release', new Set([...old.keys()].filter((k) => !now.has(k)))], ['only in this build', new Set([...now.keys()].filter((k) => !old.has(k)))]]) if (l.size) console.log(`${what}: ${[...l].join('; ').slice(0, 900)}`);
for (const x of red) console.log(`FAIL slower: ${x.name}: ${x.what === 'lit' ? 'first picture after' : 'all there after'} ${x.was} ms on the release, ${x.is >= 1600 ? 'nothing seen' : x.is + ' ms'} now`);
const few = first.both < 4 * PAGES.length; if (few) console.log(`FAIL too few buttons to compare: ${first.both} on ${PAGES.length} pages`);
if (!red.length && !few) console.log(`PASS ${first.both} buttons timed on both, none slower than on the last release`);
console.log(`presses: ${first.both} buttons, ${red.length} slower`); process.exit(red.length || few ? 1 : 0);
