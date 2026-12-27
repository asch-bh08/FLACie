// Speed on a real phone with a real library (4p8, 4q0): the numbers that count, an emulator's do not. The test copy (gradlew :app:assembleRelease -Ptrial), or with PKG=app.flacie a released beta on a phone that has no FLACie of its own.
//   ANDROID_SERIAL=<phone> node real-phone.mjs setup --apk <file> --login <private file: address=, user=, password=>     installs it, blocks its sound, signs it in with Quick Connect
//   ANDROID_SERIAL=<phone> node real-phone.mjs measure [--rounds 5] [--only start|open|scroll|sound] [--out <file>]
// Silent by rule: before and after every part QUIET (a command that must say SILENT) is asked, and Android itself refuses this app every sound. It only reads and plays.
import fs from 'node:fs'; import { spawnSync } from 'node:child_process';
import { adb, sh, sleep, dump, label, find, has, tapNode, key, waitUi, onScreen } from './adbui.mjs';
import { typeAddress } from './signin-ui.mjs'; import { frames, opening, sound, flicks, flickLines, line } from './feel.mjs';

const PKG = process.env.PKG || 'app.flacie.trial', MAIN = `${PKG}/com.ipodemu.ui.MainActivity`, args = process.argv.slice(2), opt = (n, d) => { const i = args.indexOf(`--${n}`); return i < 0 ? d : args[i + 1]; };
const q = { quiet: true }, rounds = Number(opt('rounds', 5)), NAME = opt('name', 'phone'), out = [];
const say = (l) => { out.push(l); console.log(l); };
/** A real library is only ever played from by an account made for tests: never a person's own. */
export const testOnly = (user) => { if (!/^flacie-test\b/.test(user ?? '')) throw new Error('only the test account (flacie-test) may be used here'); };
export function silent() {
  const cmd = process.env.QUIET; if (!cmd) throw new Error('QUIET is not set: the command that says SILENT');
  const r = spawnSync('bash', [cmd, 'check'], { encoding: 'utf8', windowsHide: true }); if (!/^SILENT$/m.test(r.stdout)) throw new Error(`the phone is not silent: ${r.stdout.trim().slice(-200)}`);
  if (sh(`pm list packages ${PKG}`, q).includes(PKG) && !/PLAY_AUDIO: ignore/.test(sh(`cmd appops get ${PKG} PLAY_AUDIO`, q))) throw new Error('the test copy could make a sound');
}
const mute = () => sh(`cmd appops set ${PKG} PLAY_AUDIO ignore; pm grant ${PKG} android.permission.POST_NOTIFICATIONS`, q);

/** The covers behind the sign-in never stand still, and such a page cannot be read: still while [f] runs, then as the phone had it. */
async function still(f) { const k = 'animator_duration_scale', was = sh(`settings get global ${k}`, q).trim(); sh(`settings put global ${k} 0`); try { return await f(); } finally { sh(was === 'null' ? `settings delete global ${k}` : `settings put global ${k} ${was}`, q); } }
async function setup() {
  silent(); console.log(adb(['install', '-r', opt('apk')]).trim().split('\n').at(-1)); mute(); silent();
  const f = Object.fromEntries(fs.readFileSync(opt('login'), 'utf8').split(/\r?\n/).map((l) => /^\s*(\w+)\s*[=:]\s*(.+?)\s*$/.exec(l)).filter(Boolean).map((m) => [m[1].toLowerCase(), m[2]])), base = f.address.replace(/\/$/, ''); testOnly(f.user);
  sh(`am force-stop ${PKG}; am start -n ${MAIN}`, q); let u = await waitUi((n) => has(n, 'Sign in with Jellyfin') || has(n, 'Library'), 40000, 1000); if (!u) throw new Error(onScreen().replaceAll(base, '<server>'));
  if (!has(u, 'Sign in with Jellyfin')) { console.log('signed in already'); return; }
  await sleep(800); tapNode(find(dump() ?? u, 'Sign in with Jellyfin')); u = await waitUi((n) => has(n, 'Sign in with Quick Connect') && n.some((x) => /EditText/.test(x.cls)), 20000, 800); if (!u) throw new Error('no address box');
  await typeAddress(u, base); u = await waitUi((n) => n.some((x) => /^\d{3}\s?\d{3}$/.test(label(x).trim())), 30000, 800); if (!u) throw new Error('no Quick Connect code came');
  const code = label(u.find((x) => /^\d{3}\s?\d{3}$/.test(label(x).trim()))).replace(/\s/g, ''), who = 'MediaBrowser Client="FLACie test", Device="PC", DeviceId="flacie-speed-test", Version="1"';
  const a = await (await fetch(`${base}/Users/AuthenticateByName`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: who }, body: JSON.stringify({ Username: f.user, Pw: f.password }) })).json();
  const r = await fetch(`${base}/QuickConnect/Authorize?code=${code}`, { method: 'POST', headers: { authorization: `${who}, Token="${a.AccessToken}"` } }); console.log(`Quick Connect: ${r.status}`);
  u = await waitUi((n) => has(n, 'Library') && !has(n, 'Quick Connect'), 90000, 1500); silent(); console.log(u ? 'signed in' : `not in: ${onScreen().replaceAll(base, '<server>')}`); if (!u) process.exitCode = 1;
}
const session = () => sh(`dumpsys media_session | grep -A 40 'package=${PKG}' | grep -m 1 'PlaybackState {'`, q);
/** ms from a press to the first sound, by the player's own clock; null when none came in 8 s. */
async function heard(press) { const said = sh(`cat /proc/uptime; ${press}; for i in $(seq 32); do sleep 0.25; dumpsys media_session | grep -A 40 'package=${PKG}' | grep -m 1 'PlaybackState {'; done`, q).split('\n'); return sound(Number(said[0].split(' ')[0]), said.slice(1)); }

async function measure() {
  const only = opt('only', ''), part = async (n, f) => { if (only && only !== n) return; try { silent(); await f(); } catch (e) { process.exitCode = 1; say(`FAIL ${n}: ${String(e.message).slice(0, 400)}`); } };
  mute(); const cool = () => Number(/temperature: (\d+)/.exec(sh('dumpsys battery', q))?.[1] ?? 0) / 10; say(`phone ${sh('getprop ro.product.model; getprop ro.build.version.release', q).trim().replace(/\s+/g, ', Android ')}, ${cool()} degrees`);
  await part('start', async () => { const ms = []; for (let i = 0; i < rounds; i++) { sh(`am force-stop ${PKG}`); await sleep(1500); ms.push(Number(/TotalTime: (\d+)/.exec(sh(`am start -W -n ${MAIN}`, q))?.[1] ?? NaN) || null); await sleep(2500); } say(line(NAME, 'cold start to the first picture', ms, 'ms')); });
  sh(`am start -n ${MAIN}`, q); await sleep(3000);
  // where a button stands is read once (2 to 6 s on a real phone), then only pressed
  const spot = {}, press = async (n, ms = 900) => { sh(`input tap ${spot[n].cx} ${spot[n].cy}`, q); await sleep(ms); }, look = async (names, lo = 150, hi = 9999) => { const u = dump() ?? dump() ?? []; for (const n of names) { const b = u.find((x) => label(x) === n && x.cy > lo && x.cy < hi); if (b) spot[n] = b; else throw new Error(`${n} is not there; ${onScreen()}`); } };
  const kept = opt('spots', ''), had = kept && fs.existsSync(kept) ? JSON.parse(fs.readFileSync(kept, 'utf8')) : null;   // (Home with its moving cover cannot be read for up to a minute)
  if (had) Object.assign(spot, had); else { await look(['Home', 'Search', 'Library', 'Settings'], 2600); await press('Search'); await press('Search', 1500); await look(['Songs', 'Albums', 'Artists'], 150, 2600); if (kept) fs.writeFileSync(kept, JSON.stringify(spot)); }
  await part('open', async () => {
    const P = [['Library', ['Home']], ['Search', ['Library']], ['Home', ['Library']], ['Settings', ['Library']], ['Albums', ['Home', 'Search'], 1], ['Artists', ['Home', 'Search'], 1], ['Songs', ['Home', 'Search'], 1]];
    for (const [what, from, back] of P) { const got = [], first = [];
      for (let i = 0; i < rounds; i++) { for (const f of from) await press(f); await sleep(500);
        const fr = frames(sh(`dumpsys gfxinfo ${PKG} reset > /dev/null; input tap ${spot[what].cx} ${spot[what].cy}; sleep 1.5; dumpsys gfxinfo ${PKG} framestats`, q)); got.push(opening(fr)); first.push(fr.length ? Math.round(fr[0].done - fr[0].due) : null); if (back) { key('KEYCODE_BACK'); await sleep(600); } }
      say(line(NAME, `open ${what}, first answer on the screen`, first, 'ms')); say(line(NAME, `open ${what}, all still`, got.map((o) => o?.ms), 'ms')); say(line(NAME, `open ${what}, longest frame`, got.map((o) => o?.longest), 'ms')); }
  });
  const songs = async () => { await press('Home'); await press('Search', 1200); await press('Songs', 2500); };
  await part('scroll', async () => { for (const [what, go] of [['Home', () => press('Home', 2000)], ['Songs', songs]]) { await go(); for (const l of flickLines(NAME, what, await flicks(PKG, { size: 1.3 }))) say(l); } });
  // 27 Dec: 849 MB of patterns made anew for every song, and the released app ended each time Home was scrolled; no emulator's small library showed it
  await part('memory', async () => {
    const native = () => { const m = /^\s*Native Heap +(?:\d+ +){6}(\d+)/m.exec(sh(`dumpsys meminfo ${PKG}`, q)); return m ? Math.round(Number(m[1]) / 1024) : null; }, pid = () => sh(`pidof ${PKG}`, q).trim();
    sh(`logcat -c -b crash; am force-stop ${PKG}; am start -W -n ${MAIN}`, q); await sleep(7000); const was = pid(), got = [native()];
    for (let i = 0; i < 3; i++) { for (const [a, b] of [[2300, 800], [900, 2400]]) sh(`for k in 1 2 3 4 5 6; do input swipe 700 ${a} 700 ${b} 250; sleep 0.3; done`, q); got.push(native()); }
    say(line(NAME, "memory outside Java's own: opened, then Home scrolled three times", got, 'MB')); const now = pid(); if (!now || now !== was) throw new Error(`THE APP ENDED while Home was scrolled: ${/Abort message: '([^']+)/.exec(sh('logcat -d -b crash', q))?.[1] ?? 'no reason given'}`);
  });
  await part('sound', async () => {
    await songs(); const got = [], next = [];
    for (let i = 0; i < rounds; i++) { sh('input keyevent KEYCODE_MEDIA_PAUSE; input swipe 700 2100 700 800 120; sleep 1.5'); got.push(await heard(`input tap 600 ${1100 + 37 * i}`)); silent(); }
    say(line(NAME, 'tap a song to its sound', got, 'ms')); for (let i = 0; i < rounds; i++) { await sleep(1500); next.push(await heard('input keyevent KEYCODE_MEDIA_NEXT')); } say(line(NAME, 'Next to its sound', next, 'ms')); if (got.every((x) => x == null)) throw new Error(`no song started; ${session().trim().slice(0, 120)}; ${onScreen()}`);
  });
  sh('input keyevent KEYCODE_MEDIA_PAUSE', q); silent(); say(`${cool()} degrees at the end`); if (opt('out')) fs.writeFileSync(opt('out'), out.join('\n') + '\n');
}
try { await (args[0] === 'setup' ? still(setup) : args[0] === 'measure' ? measure() : Promise.reject(new Error('setup or measure'))); } finally { sh('input keyevent KEYCODE_MEDIA_PAUSE', q); }
