// From the press to the sound, taken apart (4q1): the finger, the app, the line, the server, the player, the speaker, as the app itself says them (FLACieTap, TapClock.kt).
// On each line a phone meets: Wi-Fi, 5G, ordinary 4G and a weak one; a song tapped that was never on the phone, and Next. An emulator's numbers show where the time goes
// and guard against getting slower; they are no result for a real phone (4p8).
//   node squad/test/check.mjs --walk "tap-steps-android.mjs" --no-wait        next to a release: "page-android.mjs --run tap-steps-android.mjs --old <tag>"
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireEmulator, adb, sh, sleep, setAdb, dump, label, tapNode, tapAt, key, openSongs, onScreen, mediaSession } from './adbui.mjs';
import { signIn, welcomeAway } from './signin-ui.mjs';
import { requireMock } from './require-mock.mjs';
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const here = path.dirname(fileURLToPath(import.meta.url)), PORT = Number(arg('port', 8298)), TAPS = Number(arg('taps', 4));
if (arg('adb')) setAdb(arg('adb')); requireEmulator();
const mock = spawn(process.execPath, [path.join(here, 'mock.mjs'), '--port', String(PORT), '--host', '127.0.0.1', '--items', '2000'], { stdio: 'ignore', windowsHide: true });
process.on('exit', () => { try { mock.kill('SIGKILL'); } catch { } });
for (let i = 0; i < 100; i++) { try { if ((await fetch(`http://127.0.0.1:${PORT}/System/Info/Public`)).ok) break; } catch { } await sleep(200); }
await requireMock(`http://127.0.0.1:${PORT}`);
let bad = 0; const check = (n, ok, more = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${n}${more ? `  (${more})` : ''}`); if (!ok) bad++; };
// [kbit up:down] and the delay there and back
const LINES = [['Wi-Fi', 'full', 'none'], ['5G', '50000:200000', '20:30'], ['4G', '10000:20000', '50:80'], ['weak', '500:1500', '150:400']];
const line = (speed, delay) => { adb(['emu', 'network', 'speed', speed], { quiet: true }); adb(['emu', 'network', 'delay', delay], { quiet: true }); };
process.on('exit', () => { try { line('full', 'none'); } catch { } });
/** What the app said of the song asked for by [press]: { 'app asks': 12, ... , speaker: 300, from }. */
async function heard(press, most) {
  sh('logcat -c', { quiet: true }); press();
  for (const t0 = Date.now(); Date.now() - t0 < most;) { await sleep(400); const l = /FLACieTap: (.*)/.exec(sh('logcat -d -s FLACieTap:I', { quiet: true }))?.[1]; if (l) return { said: l.trim(), ...Object.fromEntries([...l.matchAll(/([a-z ]+?) (\d+)(?=,| ms)/g)].map((m) => [m[1].trim().replace(/^\w+: /, ''), Number(m[2])])) }; }
  console.log(`NOTHING SAID: session ${JSON.stringify(mediaSession()).slice(0, 260)} | on screen: ${String(onScreen()).slice(0, 300)} | ${(sh("logcat -d -v brief | grep -E 'FLACie|ExoPlayer|AudioTrack|AndroidRuntime' | tail -8", { quiet: true }) || '').slice(0, 900)}`);
  if (++silent === 2) { console.log('FAIL the app says nothing of a song twice: stopped here'); process.exit(1); }   // (32 waits of 40 s told nothing more, 27 Dec)
  return null;
}
let silent = 0;
const mid = (l) => { const s = l.filter(Number.isFinite).sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : null; };
await signIn(`http://10.0.2.2:${PORT}`); await welcomeAway();
// Library > Songs: on Search, where the app opens, there is no Songs row, and what was tapped there played nothing (27 Dec)
for (let i = 0, there = false; i < 6 && !there; i++) { const tab = (dump() ?? []).find((x) => /^Library$/.test(label(x)) && x.cy >= 1900); if (tab) { tapNode(tab); await sleep(2500); } there = await openSongs(); if (!there && i === 5) { console.log('FAIL no Songs in the Library', onScreen()); process.exit(1); } }
await sleep(3000);
for (const [name, speed, delay] of LINES) {
  line(speed, delay); await sleep(1500);
  for (const kind of ['tap', 'next']) {
    const got = [];
    for (let i = 0; i < TAPS; i++) {
      if (kind === 'tap') {   // other songs each time, never played, so none of them is on the phone already
        sh('input swipe 540 1700 540 600 350; sleep 0.6; input swipe 540 1700 540 600 350; sleep 1.5', { quiet: true });
        const n = (dump() ?? []).find((x) => /^Song \d+$/.test(label(x)) && x.cy > 700 && x.cy < 1700); if (!n) { console.log(`no song on the page: ${onScreen()}`); continue; }
        got.push(await heard(() => tapAt(500, n.cy), 40000));
      } else { await sleep(1500); got.push(await heard(() => key('KEYCODE_MEDIA_NEXT'), 40000)); }
    }
    key('KEYCODE_MEDIA_PAUSE'); const ok = got.filter(Boolean);
    for (const g of ok) console.log(`${name}, ${kind}: ${g.said}`);
    check(`${name}: ${kind === 'tap' ? 'a tapped song' : 'Next'} is heard`, ok.length === TAPS, `${ok.length} of ${TAPS}`);
    for (const s of ['app asks', 'line opens', 'server answers', 'first bytes', 'decoder', 'player ready', 'speaker']) { const l = ok.map((g) => g[s]); if (mid(l) != null) console.log(`NUMBER ${name}, ${kind}, ${s} | ${mid(l)} ms | ${l.map((x) => x ?? '-').join(' ')}`); }
  }
}
process.exit(bad ? 1 : 0);
