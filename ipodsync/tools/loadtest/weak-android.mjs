// Emulator walk of FLACie on a weak line and none (owner, 9 Dec, driving: "…"). Started by run-android.ps1 -Driver weak-android.mjs (it boots the emulator and installs the APK); standalone with an
// emulator up:  node weak-android.mjs --port 8296 [--out weak.json] [--shots <dir>] [--adb <adb.exe>]
// Steps: sign in with Quick Connect, play a song, then the emulator's line slowed to EDGE with GPRS's delay and the mock made slow: the songs still play
// (skips land), and the phone says "Weak signal" under the song; airplane mode: "No signal"; the line back: the note goes. Every check lands in the JSON.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireEmulator, adb, sh, sleep, setAdb, dump, has, find, label, tapNode, tapAt, typeText, key, shot, waitUi, mediaSession, openSongs } from './adbui.mjs';
import { requireMock } from './require-mock.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const PORT = Number(arg('port', 8296)), ITEMS = Number(arg('items', 10000));
const OUT = arg('out', path.join(here, 'weak-android.json'));
const SHOTS = arg('shots', 'C:\\wt\\android-shots\\weak');
setAdb(arg('adb', ''));
const PKG = 'app.flacie';
const MOCK = `http://127.0.0.1:${PORT}`, DEVICE_MOCK = `http://10.0.2.2:${PORT}`;
// on a weak line the phone asks for the small copy, which the mock makes with ffmpeg: GitHub's machine had none, every copy was a 500 and every song silent (27 Dec)
if (spawnSync('ffmpeg', ['-version']).status !== 0) { console.log('FAIL cannot measure: ffmpeg is not on this machine, nothing was walked'); process.exit(2); }
const checks = [];
const check = (name, pass, detail = '') => { checks.push({ name, pass: !!pass, detail: String(detail) }); console.error(`[weak] ${pass ? 'PASS' : 'FAIL'} ${name} ${detail}`); };
const S = (n) => path.join(SHOTS, n + '.png');

let mock = null;
async function startMock() {
  mock = spawn('node', [path.join(here, 'mock.mjs'), '--port', String(PORT), '--host', '127.0.0.1', '--items', String(ITEMS), '--wavsec', '180'], { stdio: 'ignore', windowsHide: true });
  for (let i = 0; i < 100; i++) { try { if ((await fetch(`${MOCK}/System/Info/Public`)).ok) break; } catch { } await sleep(200); }
  await fetch(`${MOCK}/__profile?name=fast`); await fetch(`${MOCK}/__reset`);
}
const stopMock = () => { if (mock) { try { mock.kill('SIGKILL'); } catch { } mock = null; } };
process.on('exit', stopMock);

const launch = () => sh(`am start -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true });
// the line back: full speed, no delay, Wi-Fi on, full bars
const lineNormal = () => {
  adb(['emu', 'network', 'speed', 'full'], { quiet: true }); adb(['emu', 'network', 'delay', 'none'], { quiet: true });
  adb(['emu', 'gsm', 'signal-profile', '4'], { quiet: true }); sh('svc wifi enable', { quiet: true });
};
const airplane = (on) => sh(`cmd connectivity airplane-mode ${on ? 'enable' : 'disable'}`, { quiet: true });
/** The signal line's words anywhere on screen (the mini bar or Now Playing). */
const signalText = (ui) => (ui ?? []).map(label).find((l) => /^(Weak signal|No signal)\b/.test(l.trim())) ?? null;
async function waitSignal(re, ms) {
  const until = Date.now() + ms;
  while (Date.now() < until) { const t = signalText(dump()); if (re ? (t && re.test(t)) : !t) return t ?? 'gone'; await sleep(2000); }
  return null;
}
async function skipLands(limitMs) {
  const was = mediaSession().description, t0 = Date.now(); key('KEYCODE_MEDIA_NEXT');
  for (let k = 0; k < limitMs / 100; k++) { const m = mediaSession(); if (m.state === 3 && m.description && m.description !== was) return Date.now() - t0; await sleep(100); }
  // a skip that did not land says what the player, the phone and the server were doing: "-1" alone told nothing (26 Dec, runs 51941252866, 51958787507)
  const m = mediaSession(), diag = (sh('logcat -d -v time -s FLACieDiag', { quiet: true }) ?? '').split('\n').filter((l) => /FLACieDiag/.test(l)).slice(-10).map((l) => l.trim().slice(6, 180)).join(' | ');
  let served = ''; try { served = JSON.stringify(await (await fetch(`${MOCK}/__stats`)).json()).slice(0, 700); } catch { }
  console.error(`[weak] a skip did not land in ${Math.round((Date.now() - t0) / 1000)} s: was "${was}", now state ${m.state} at ${m.position} ms "${m.description}"\n    ${diag}\n    server: ${served}`);
  return -1;
}

async function main() {
  await startMock();
  const ver = /versionName=(\S+)/.exec(sh(`dumpsys package ${PKG}`, { quiet: true }))?.[1];
  check('installed build', !!ver, ver);
  requireEmulator(); await requireMock(MOCK); sh(`am force-stop ${PKG}`); sh(`pm clear ${PKG}`);
  sh(`pm grant ${PKG} android.permission.POST_NOTIFICATIONS`, { quiet: true });
  sh(`pm revoke ${PKG} android.permission.READ_MEDIA_AUDIO`, { quiet: true });
  airplane(false); lineNormal();
  // a walk before this one may have left Wi-Fi off: wait until the phone reaches the mock before signing in
  let reach = false;
  for (let i = 0; i < 30 && !reach; i++) { reach = /1 received|1 packets received/.test(sh(`ping -c 1 -W 2 10.0.2.2`, { quiet: true }) ?? ''); if (!reach) await sleep(2000); }
  check('the phone reaches the mock before sign-in', reach, reach ? '' : `wifi: ${sh('dumpsys wifi | grep -m1 "Wi-Fi is"', { quiet: true })?.trim()}; airplane: ${sh('settings get global airplane_mode_on', { quiet: true })?.trim()}`);
  launch();

  // sign in (as smoke-android.mjs)
  let ui = await waitUi((n) => has(n, 'Sign in with Jellyfin'), 120000, 2000);
  if (!ui) throw new Error('no login screen');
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
  const gone = await waitUi((n) => !has(n, 'Sign in with Quick Connect') && !has(n, 'Jellyfin server') && !has(n, 'Signing in'), 60000, 1500);
  check('Quick Connect sign-in completes', !!gone);

  // a song plays from the list
  for (let i = 0; i < 8; i++) {
    ui = dump(); if (ui?.some((n) => /^Song \d+$/.test(label(n)) && n.cy > 700 && n.cy < 1800)) break;
    const lib = ui?.find((n) => label(n).toLowerCase() === 'library' && n.cy >= 1900); if (lib) { tapNode(lib); await sleep(2000); }
    await openSongs(); await sleep(1500);
  }
  let played = false;
  for (let i = 0; i < 5 && !played; i++) {
    const row = (dump() ?? []).filter((n) => /^Song \d+$/.test(label(n)) && n.cy > 700 && n.cy < 1800)[0];
    if (row) { tapAt(500, row.cy); for (let k = 0; k < 100; k++) { if (mediaSession().state === 3) { played = true; break; } await sleep(150); } }
    else await sleep(1500);
  }
  check('a song plays on a good line', played, mediaSession().description);
  await sleep(4000);
  check('a good line shows no signal note', !signalText(dump()), signalText(dump()) ?? 'none');
  shot(S('01-good-line'));

  // a weak line, as in the car: one bar, EDGE speed with GPRS's delay, and a slow server behind it.
  // (Wi-Fi stays on: with it off this emulator has no data at all, which is "no signal", not weak.)
  const weakSkips = [];
  try {
    adb(['emu', 'gsm', 'signal-profile', '1'], { quiet: true });
    adb(['emu', 'network', 'speed', 'edge'], { quiet: true }); adb(['emu', 'network', 'delay', 'gprs'], { quiet: true });
    await fetch(`${MOCK}/__profile?name=slow`);
    for (let i = 0; i < 3; i++) { await sleep(2000); weakSkips.push(await skipLands(40000)); }
    check('on a weak line skipped-to songs still play (each within 40 s)', weakSkips.every((ms) => ms >= 0), weakSkips.join(', ') + ' ms');
    // then the line gets worse: answers come slower than the 12 s read timeout, so loads fail as they do in a dead spot
    await fetch(`${MOCK}/__config?latency=13000`);
    for (let i = 0; i < 2; i++) { await skipLands(15000); }
    // a song that comes while the one before it still loads is watched as well, not left silent (26 Dec): tried afresh after 12 s, or, when nothing has come through
    // for half a minute by then, said to wait for signal. Which of the two hangs on how long the skips before it took; only the first was counted (27 Dec, run 52066964813)
    key('KEYCODE_MEDIA_NEXT'); await sleep(1500); key('KEYCODE_MEDIA_NEXT'); await sleep(1500);
    const second = (mediaSession().description ?? '').split(',')[0];
    const seen = () => { if (mediaSession().state === 3) return 'plays'; const log = sh('logcat -d -s FLACieDiag', { quiet: true }) ?? ''; return log.includes(`stuck: "${second}" loading`) ? 'tried afresh' : log.includes(`stuck: "${second}" waiting for signal`) ? 'waits for signal, and says so' : ''; };
    let watched = ''; for (const t0 = Date.now(); Date.now() - t0 < 35000 && !(watched = seen());) await sleep(1000);
    check('a song after one that still loads is watched too', !!second && !!watched, `${second}: ${watched || 'nothing was done for it'}`);
    // (nothing at all through for half a minute is "No signal", and says so)
    const w = await waitSignal(/^(Weak|No) signal/, 90000);
    check('a weak line says so under the song', !!w, w ?? 'no note in 90 s');
    shot(S('02-weak-line'));
    // the phone calls the line weak now, so new songs are asked for as the small copy. (Before the slow answers it did not yet, and the next songs were there
    // already: the check stood there and no copy was asked for, 27 Dec.) First a server that makes the copy, then one that cannot: there the song itself plays.
    const copies = async () => { const s = await (await fetch(`${MOCK}/__stats`)).json(); return { made: s.copiesMade ?? 0, refused: s.copiesRefused ?? 0, instead: (sh('logcat -d -s FLACieDiag', { quiet: true }) ?? '').split('would not play as Opus').length - 1 }; };   // instead: songs that went over to the original
    const skipUntil = async (kind) => { const was = (await copies())[kind], ms = []; let n = 0; for (let i = 0; i < 6 && !n; i++) { ms.push(await skipLands(40000)); await sleep(1500); n = (await copies())[kind] - was; } return { ms, n }; };
    await fetch(`${MOCK}/__profile?name=slow`);
    const small = await skipUntil('made');
    check('on a line known to be weak the small copy is asked for and plays', small.n > 0 && small.ms.every((ms) => ms >= 0), `${small.ms.join(', ')} ms, ${small.n} copies made`);
    await fetch(`${MOCK}/__config?nocopy=1`);
    const bare = await skipUntil('instead');
    check('a server that cannot make the small copy: the song itself plays', bare.n > 0 && bare.ms.every((ms) => ms >= 0), `${bare.ms.join(', ')} ms, ${(await copies()).refused} copies refused, ${bare.n} songs went over to the original`);
    console.error('[weak] quality: ' + (sh('logcat -d -v time -s FLACieDiag', { quiet: true }) ?? '').split('\n').filter((l) => /quality:|signal:/.test(l)).slice(-14).map((l) => l.trim().slice(6, 150)).join(' | '));
    // and a song that waits again, for the steps without a line
    await fetch(`${MOCK}/__config?nocopy=0&latency=13000`); key('KEYCODE_MEDIA_NEXT'); await sleep(1500);
  } finally { lineNormal(); await fetch(`${MOCK}/__config?nocopy=0`).catch(() => { }); await fetch(`${MOCK}/__profile?name=fast`).catch(() => { }); }

  // no line at all
  try {
    airplane(true);
    const n = await waitSignal(/^No signal/, 30000);
    const why = n ? '' : ` (default network: ${(sh('dumpsys connectivity', { quiet: true }) ?? '').split('\n').filter((l) => /Active default network|^\s*NetworkAgentInfo\{/.test(l)).map((l) => l.trim().slice(0, 160)).join(' | ')}; app: ${(sh('logcat -d -s FLACieDiag', { quiet: true }) ?? '').split('\n').filter((l) => /signal/.test(l)).slice(-4).map((l) => l.trim().slice(-60)).join(' | ')})`;
    check('airplane mode says "No signal" under the song', !!n, n ?? `no note in 30 s, "${signalText(dump())}"` + why);
    shot(S('03-no-signal'));
  } finally { airplane(false); }

  // the line back: the note goes (a failure counts against the line for a minute)
  // counted from the moment the phone itself gets an answer again: the emulator's own line is back later than it says, and that was counted as the app's (26 Dec)
  // (with nc, a part of every Android: curl gave no answer on GitHub's emulator while the app played over the same line in 227 ms)
  const answerMs = () => Number(/^(\d+) \d+$/m.exec(sh(`a=$(date +%s%3N); n=$(printf 'GET /System/Info/Public HTTP/1.0\\r\\n\\r\\n' | nc -w 8 10.0.2.2 ${PORT} | grep -c ' 200 '); b=$(date +%s%3N); [ "$n" -gt 0 ] && echo "$((b-a)) $n"`, { quiet: true }) ?? '')?.[1] ?? NaN);
  const reachMs = async () => { for (const t0 = Date.now(); Date.now() - t0 < 180000;) { if (answerMs() < 1500) return Date.now() - t0; await sleep(1000); } return -1; };
  const lineMs = await reachMs();
  check('the emulator itself has its line back (else nothing after this says anything of the app)', lineMs >= 0, lineMs + ' ms');
  const offAt = Date.now(), seen = [];
  let back = null;
  while (Date.now() - offAt < 150000 && !back) {
    const t = signalText(dump()), s = Math.round((Date.now() - offAt) / 1000);
    const net = /NetworkAgentInfo.*?(WIFI|CELLULAR|MOBILE)[^]*?Capabilities: ([A-Z_&]+)/.exec(sh('dumpsys connectivity', { quiet: true }) ?? '');
    const line = `${t ?? 'none'} / ${net ? net[1] + (net[2].includes('VALIDATED') ? ' checked' : ' unchecked') : 'no network'}`;
    if (seen.at(-1)?.line !== line) seen.push({ s, line });
    if (!t) back = `gone after ${s} s`; else await sleep(2000);
  }
  const diag = (sh('logcat -d -v time -s FLACieDiag', { quiet: true }) ?? '').split('\n').filter((l) => /signal|stall|error|fail/i.test(l)).slice(-25).map((l) => l.trim().slice(0, 170)).join('\n    ');
  console.error('[weak] after the line came back: ' + seen.map((x) => `${x.s}s ${x.line}`).join(', ') + '\n    ' + diag);
  check('the note goes once the line is back', !!back, back ?? `still "${signalText(dump())}" after 150 s`);
  await sleep(2000);
  const ms = await skipLands(20000);
  check('the line back: a skip plays within 20 s', ms >= 0, ms + ' ms');
  shot(S('04-line-back'));

  const crash = sh('logcat -b crash -d', { quiet: true }).split('\n').filter((l) => l.trim() && !/^-+ beginning/.test(l));
  check('no crash of FLACie in the crash buffer', !crash.some((l) => /app\.flacie|com\.ipodemu/.test(l)), crash.slice(0, 3).join(' / '));
  return { versionName: ver, weakSkips };
}

const result = { startedAt: new Date().toISOString(), checks };
try { fs.mkdirSync(SHOTS, { recursive: true }); Object.assign(result, await main()); }
catch (e) { result.error = String(e?.stack ?? e); console.error('WEAK FAILED', e); shot(S('99-failed')); }
finally {
  try { airplane(false); lineNormal(); } catch { }
  result.finishedAt = new Date().toISOString();
  result.passed = checks.filter((c) => c.pass).length; result.failed = checks.filter((c) => !c.pass).length;
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(result, null, 1));
  console.error(`weak: ${result.passed} passed, ${result.failed} failed${result.error ? ', ERROR' : ''}; wrote ${OUT}`);
  stopMock();
  process.exit(result.error || result.failed ? 1 : 0);
}
