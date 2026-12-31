// "What's this song?" on the emulator (owner, 7 Dec: a weak 24% guess, "still learning", the notification listening again): a stand-in FLACie
// Web answers /api/recognise go by go (a weak guess, then the same song again), the shared profile pointing the phone at it. Checks: the
// background listen ends on the song after two goes; the answer's tap shows that answer, not a new listen; opening FLACie shows it too; the
// screen says it is listening and offers Stop and Keep going in the background. Started by run-android.ps1 -Driver recognise-android.mjs.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireEmulator, sh, sleep, setAdb, dump, has, find, label, tapNode, tapAt, typeText, key, keysAway, shot, waitUi, mediaSession, openSignIn } from './adbui.mjs';
import { requireMock } from './require-mock.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const PORT = Number(arg('port', 8296)), SHOTS = arg('shots', 'C:/wt/android-shots/recognise');
setAdb(arg('adb', ''));
fs.mkdirSync(SHOTS, { recursive: true });
const PKG = 'app.flacie', MOCK = `http://127.0.0.1:${PORT}`, DEVICE_MOCK = `http://10.0.2.2:${PORT}`;
const mock = spawn('node', [path.join(here, 'mock.mjs'), '--port', String(PORT), '--host', '127.0.0.1', '--items', '200'], { stdio: 'ignore', windowsHide: true });
process.on('exit', () => { try { mock.kill('SIGKILL'); } catch { } });
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${MOCK}/System/Info/Public`)).ok) break; } catch { } await sleep(200); }
await fetch(`${MOCK}/__profile?name=fast`); await fetch(`${MOCK}/__reset`);

// the stand-in FLACie Web: go 1 a weak guess (24%, the owner's), go 2 the song, sure, while the server still says it is learning
const WEB = PORT + 2; let goes = 0, lastClip = null;
const answer = (g) => JSON.stringify(g === 0
  ? { ready: true, found: null, guesses: [{ path: 'x:1', title: 'Song 99', artist: 'Artist 099', sure: 24, at: 3 }, { path: 'x:5', title: 'Song 5', artist: 'Artist 005', sure: 20, at: 30 }], progress: { done: 1, total: 1 } }
  : { ready: false, found: { path: 'x:5', title: 'Song 5', artist: 'Artist 005', sure: 88, at: 40 }, guesses: [], progress: { done: 1, total: 2 } });
const web = http.createServer((req, res) => {
  const chunks = []; req.on('data', (c) => chunks.push(c)); req.on('end', () => {
    if (req.url.startsWith('/api/recognise')) { lastClip = Buffer.concat(chunks); const g = goes++; res.writeHead(200, { 'content-type': 'application/json' }); res.end(answer(g % 2)); return; }
    if (req.url.startsWith('/healthz')) { res.writeHead(200); res.end('"ok"'); return; }
    res.writeHead(404); res.end();
  });
}).listen(WEB, '0.0.0.0');
process.on('exit', () => { try { web.close(); } catch { } });
await fetch(`${MOCK}/DisplayPreferences/ipodplayer?userId=x&client=ipodplayer`, { method: 'POST', headers: { 'content-type': 'application/json', 'X-Emby-Token': 'mock-token' },
  body: JSON.stringify({ CustomPrefs: { 'ipodplayer.profile': JSON.stringify({ services: { flacieweb: { url: `http://10.0.2.2:${WEB}` } } }) }, Client: 'ipodplayer' }) });

const results = [];
const check = (name, ok, info = '') => { results.push([name, ok]); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${info ? '  (' + info + ')' : ''}`); };
const done = () => { const f = results.filter((r) => !r[1]).length; console.log(`dock: ${results.length - f} passed, ${f} failed`); process.exit(f ? 1 : 0); };

requireEmulator(); await requireMock(MOCK); sh(`am force-stop ${PKG}`); sh(`pm clear ${PKG}`);
sh(`pm grant ${PKG} android.permission.POST_NOTIFICATIONS`, { quiet: true });
sh(`pm grant ${PKG} android.permission.RECORD_AUDIO`, { quiet: true });
sh(`pm revoke ${PKG} android.permission.READ_MEDIA_AUDIO`, { quiet: true });
sh(`am start -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true });

// sign in (smoke-android.mjs's steps)
let ui = await waitUi((n) => has(n, 'Sign in with Jellyfin'), 120000, 2000);
if (!ui) { check('login screen', false); shot(path.join(SHOTS, '0-nologin.png')); done(); }
ui = await openSignIn(ui);
const field = ui?.find((n) => /EditText/.test(n.cls));
for (let i = 0; i < 4; i++) {
  tapAt(field.cx, field.cy); await sleep(600); key('KEYCODE_MOVE_END'); key('--longpress KEYCODE_DEL'); await sleep(300);
  for (let k = 0; k < 3; k++) key('KEYCODE_DEL ' + 'KEYCODE_DEL '.repeat(12));
  typeText(DEVICE_MOCK); await sleep(1000);
  if ((dump() || []).some((n) => /EditText/.test(n.cls) && n.text === DEVICE_MOCK)) break;
}
await keysAway(800);
ui = await waitUi((n) => has(n, 'Sign in with Quick Connect'), 20000, 1000);
tapNode(find(ui, 'Sign in with Quick Connect'));
check('signed in', !!await waitUi((n) => !has(n, 'Sign in with Quick Connect') && !has(n, 'Jellyfin server') && !has(n, 'Signing in'), 60000, 1500));
await sleep(5000);
{ const u = dump(); const g = u && find(u, 'Got it'); if (g) { tapNode(g); await sleep(800); } }


const notes = () => sh('dumpsys notification --noredact', { quiet: true, timeout: 30000 }) || '';
const answerNote = () => { const d = notes(); const i = d.indexOf('id=4712'); return i < 0 ? '' : d.slice(i, i + 2500); };
const opened = (u) => u.some((x) => /Close Now Playing/.test(label(x) || x.desc || '')) && /recognise: carry on with Song 5 from \d+ ms/.test(sh('logcat -d', { quiet: true, timeout: 60000 }) || '');
// Android reads no screen that never rests, and Now Playing moves while a song plays: the music rests for the look (26 Dec, read as "not open" on GitHub's emulator)
const openedNow = async () => { key('KEYCODE_MEDIA_PAUSE'); await sleep(1000); const u = await waitUi((n) => n.some((x) => /Close Now Playing/.test(label(x) || x.desc || '')), 12000, 800); return !!u && opened(u); };
// to the phone's own home screen, and there: the key pressed once was not always taken by a slow emulator, and FLACie was still in front (26 Dec)
const focusNow = () => (sh('dumpsys window', { quiet: true, timeout: 30000 }) || '').match(/mCurrentFocus=.*$/m)?.[0] || '';
// which activity is in front is asked of the activity manager: the window manager's focus still named MainActivity with the home screen in front and in the
// run's own shots (26 Dec, run 51958169999). A window of FLACie's other than that left-over one holding the focus is still a fault (the overlays')
const topNow = () => /(?:topResumedActivity|mResumedActivity)[=:]\s*(ActivityRecord\{[^}]*\})/.exec(sh('dumpsys activity activities', { quiet: true, timeout: 30000 }) || '')?.[1] || '';
const inFront = () => { const top = topNow(), focus = focusNow(); return { open: !top || top.includes(PKG) || (focus.includes(PKG) && !focus.includes('.MainActivity}')), info: `in front: ${top || 'not said'}; ${focus}` }; };
const home = async () => { for (let i = 0; i < 6; i++) { sh('input keyevent KEYCODE_HOME'); await sleep(1500); if (!topNow().includes(PKG)) return; } console.log(`NOTE the home screen did not come: ${inFront().info}`); };
const waitFor = async (f, ms) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await f()) return true; await sleep(1500); } return false; };
await sleep(4000);

// 0. over another app (owner, 7 Dec: "…"): with "…" allowed, the glow (touches pass through) and the pill
// while it listens, then the song's card over the home screen; Carry on plays it without opening FLACie
sh(`appops set ${PKG} SYSTEM_ALERT_WINDOW allow`, { quiet: true });
const overlays = () => (sh('dumpsys window windows', { quiet: true, timeout: 30000 }) || '').split(/\n(?=  Window #)/).filter((w) => /ty=APPLICATION_OVERLAY|type=2038|TYPE_APPLICATION_OVERLAY/.test(w) && w.includes(PKG));
goes = 0; sh('logcat -c', { quiet: true });
await home();
sh(`am start -n ${PKG}/com.ipodemu.ui.RecogniseTrampoline`, { quiet: true });
await sleep(2500);
{
  const w = overlays();
  shot(path.join(SHOTS, '0-overlay-listening.png'));
  check('overlay: the glow and the pill show over the home screen while it listens', w.length >= 2, `${w.length} windows`);
  check('overlay: the glow lets touches through', w.some((x) => /NOT_TOUCHABLE/.test(x)));
  const now = inFront();
  check('overlay: the app underneath keeps the focus, FLACie does not open', !now.open, now.info);
}
// the card stays 10 s: found by its window as soon as it's up, the screenshot taken after the tap (a slow emulator's screenshot and dumps used to
// take most of those 10 s, and the tap landed on nothing)
const cardUp = () => overlays().some((x) => { const m = !/NOT_TOUCHABLE/.test(x) && /frame=\[\d+,(\d+)\]\[\d+,(\d+)\]/.exec(x); return !!m && Number(m[2]) - Number(m[1]) > 300; });
for (let i = 0; i < 40 && !cardUp(); i++) await sleep(700);
await sleep(1200);   // the card's grow-in settled (a tap in its first moments fell on the pill it was growing from)
{
  // the screen reader's dump doesn't see other windows: the card is found by its window (the touchable overlay) and tapped where Carry on is
  const card = overlays().find((x) => !/NOT_TOUCHABLE/.test(x));
  const f = card && /frame=\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]/.exec(card);
  check('overlay: the card is up after the answer', !!f && Number(f[4]) - Number(f[2]) > 300, f ? f[0] : 'no card window');
  if (f) {
    const [l, t, r, bt] = f.slice(1).map(Number);
    // Carry on: the left button of the bottom row (the row sits above the 3 px timer, ~12 dp in)
    tapAt(Math.round(l + (r - l) * 0.22), Math.round(bt - (bt - t) * 0.3));
    shot(path.join(SHOTS, '0-overlay-card.png'));
    await sleep(2500);
    // the stand-in's audio is a few seconds long, so carrying on from 0:46 runs past its end at once: the check is that FLACie's player took Song 5
    // (and Autoplay then adds another, so what plays a few seconds on isn't Song 5: the app's own line says what Carry on started; 8 Dec)
    const log = sh('logcat -d', { quiet: true, timeout: 60000 }) || '';
    const m = mediaSession(); const ok = /recognise overlay: play Song 5 from \d+ ms/.test(log) || /Song 5/.test(m.description || '');
    check("overlay: Carry on gives the song to FLACie's player", ok, JSON.stringify(m));
    if (!ok) fs.writeFileSync(path.join(SHOTS, 'logcat-carry-on.txt'), log || '(no log)');
    const now = inFront();
    check('overlay: ...without opening FLACie', !now.open, now.info);
  }
  await sleep(1500);
  check('overlay: the card is gone after Carry on', overlays().length === 0, `${overlays().length} windows`);
  sh('input keyevent KEYCODE_MEDIA_PAUSE', { quiet: true });
}
// 0b. Stop on the pill (owner, 18 Dec, 2g0: "…"): the pill, glow and notification all go at once
await home();
sh(`am start -n ${PKG}/com.ipodemu.ui.RecogniseTrampoline`, { quiet: true });
{
  let pill = null;
  for (let i = 0; i < 20 && !pill; i++) { await sleep(150); pill = overlays().find((x) => !/NOT_TOUCHABLE/.test(x)); }
  const f = pill && /frame=\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]/.exec(pill);
  check('Stop: the pill is up', !!f, f ? f[0] : 'no pill');
  if (f) {
    // a person presses Stop once the pill has slid up and they can read it: a window Android has listed but not yet drawn passes taps to the app
    // under it (18 Dec: this tap went 0.15 s after the window appeared and fell on the launcher; the shot 2 s later said "2 s" listened)
    sh('logcat -c', { quiet: true }); await sleep(1500);
    // the window read again once it has settled: only as big as the pill, so the rest of the screen still belongs to the app underneath
    const again = overlays().find((x) => !/NOT_TOUCHABLE/.test(x));
    const g = (again && /frame=\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]/.exec(again)) || f;
    const [l, t, r, bt] = g.slice(1).map(Number);
    check('Stop: the pill\'s window is only the pill, not the whole screen', bt - t < 600, g[0]);
    // Stop is the pill's right-hand button
    tapAt(r - Math.round((r - l) * 0.08), Math.round((t + bt) / 2));
    await sleep(2000);
    shot(path.join(SHOTS, '0b-after-stop.png'));
    fs.writeFileSync(path.join(SHOTS, 'logcat-stop.txt'), (sh('logcat -d', { quiet: true, timeout: 60000 }) || '').split('\n').filter((l) => /FLACie|Input|input|Touch/.test(l)).slice(-200).join('\n'));
    check('Stop: the pill and glow are gone within 2 s', overlays().length === 0, `${overlays().length} windows`);
    check('Stop: the listening notification is gone', !/id=4711/.test(notes()));
  }
}
await sleep(3000);
sh(`am start -n ${PKG}/com.ipodemu.ui.MainActivity -a app.flacie.action.RECOGNISED_SHOW`, { quiet: true }); await sleep(1500); key('KEYCODE_BACK'); await sleep(800);
sh(`appops set ${PKG} SYSTEM_ALERT_WINDOW deny`, { quiet: true });

// 1. in the background, from the tile's trampoline: two goes, then the song
goes = 0; sh('logcat -c', { quiet: true });
await home();
sh(`am start -n ${PKG}/com.ipodemu.ui.RecogniseTrampoline`, { quiet: true });
// (asked until it is there: a slow emulator starts the service later than three seconds)
let listeningNote = ''; for (let i = 0; i < 20 && !/Listening[\s\S]*Stop|Stop[\s\S]*Listening/.test(listeningNote); i++) { await sleep(500); listeningNote = notes(); }
check('the listening notification says it is listening, with Stop', /Listening/.test(listeningNote) && /Stop/.test(listeningNote));
check('background: the answer comes after it listened again', await waitFor(() => /Song 5/.test(answerNote()), 45000), `goes ${goes}`);
check('background: it asked twice, not stopping at the 24% guess', goes === 2, `goes ${goes}`);
check('background: the answer is the song, not "still learning" or the weak guess', !/Still learning|Song 99/.test(answerNote()));
// 2. the answer's tap: that answer on screen, not a new listen
const before = goes;
sh(`am start -n ${PKG}/com.ipodemu.ui.MainActivity -a app.flacie.action.RECOGNISED_SHOW`, { quiet: true });
await sleep(4000);
ui = dump() || [];
shot(path.join(SHOTS, '1-answer.png'));
// a sure answer plays at once in Now Playing (owner, 14 and 15 Dec). The stand-in's songs last a few seconds, so another may be on by now: the app's own line says which it carried on with
check('the answer\'s tap does not listen again', goes === before && !ui.some((x) => /^Listening/.test(label(x))), `goes ${goes}`);
check('the notification opens the answer, playing', await openedNow());
key('KEYCODE_BACK'); await sleep(1500);

// 3. another background answer, then FLACie opened from the launcher: the answer, unseen, shows
goes = 0; sh('logcat -c', { quiet: true });
await home();
sh(`am start -n ${PKG}/com.ipodemu.ui.RecogniseTrampoline`, { quiet: true });
await waitFor(() => /Song 5/.test(answerNote()), 45000);
sh(`monkey -p ${PKG} -c android.intent.category.LAUNCHER 1`, { quiet: true });
await sleep(4000);
ui = dump() || [];
check('opening FLACie after a background answer plays it', await openedNow());
key('KEYCODE_BACK'); await sleep(1500);

// 4. the listen screen: what it is doing, and what you can do
goes = 0; sh('logcat -c', { quiet: true });
sh(`am start -n ${PKG}/com.ipodemu.ui.MainActivity -a app.flacie.action.RECOGNISE`, { quiet: true });
await sleep(2000);
// (the screen moves while it listens, and Android reads only a screen at rest: asked until it answers, with what was there when it never does)
const said = (u) => u.map(label).filter(Boolean).slice(0, 12).join(' | ') || 'the screen could not be read';
ui = await waitUi((n) => n.some((x) => /istening…$/.test(label(x))), 9000, 300) || dump() || [];
shot(path.join(SHOTS, '2-listening.png'));
check('the screen says it is listening', ui.some((x) => /^Listening…$|^Not sure yet, still listening…$/.test(label(x))), said(ui));
check('the screen offers Stop listening and In the background', ui.some((x) => label(x) === 'Stop listening') && ui.some((x) => label(x) === 'In the background'), said(ui));
ui = await waitUi((n) => n.some((x) => /Not sure yet, still listening/.test(label(x))) || opened(n), 14000, 300) || dump() || [];
shot(path.join(SHOTS, '3-second-go.png'));
check('after a weak first go it says it is still listening', ui.some((x) => /Not sure yet, still listening/.test(label(x))) || opened(ui), said(ui));
check('the screen ends on the song, playing', await waitFor(() => opened(dump() || []), 30000));
shot(path.join(SHOTS, '4-found.png'));

// 5. a song playing in another app (owner, 13 Dec, 1b5): with "Always", Android asks for the phone's own sound and a yes hears the app itself, not the
// mic. The other app is whatever this phone opens a sound file with; it plays a plain 440 Hz tone, which the emulator's mic can't hear
const RATE = 16000, SECS = 60, tone = Buffer.alloc(44 + RATE * 2 * SECS);
tone.write('RIFF', 0); tone.writeUInt32LE(36 + RATE * 2 * SECS, 4); tone.write('WAVEfmt ', 8); tone.writeUInt32LE(16, 16); tone.writeUInt16LE(1, 20); tone.writeUInt16LE(1, 22);
tone.writeUInt32LE(RATE, 24); tone.writeUInt32LE(RATE * 2, 28); tone.writeUInt16LE(2, 32); tone.writeUInt16LE(16, 34); tone.write('data', 36); tone.writeUInt32LE(RATE * 2 * SECS, 40);
for (let i = 0; i < RATE * SECS; i++) tone.writeInt16LE(Math.round(Math.sin(i * 2 * Math.PI * 440 / RATE) * 12000), 44 + i * 2);
/** How much of a WAV's loudness is the 440 Hz tone (1 = all of it), and how loud it is: the middle one of its pieces of 50 ms. Measured over four seconds in one, each gap in a busy
 *  emulator's sound put the rest of the wave out of step, and a tone that was plainly there counted as 0.50 or 0.19 at full loudness (27 Dec). The mic hears none of it in any piece. */
const toneIn = (b) => {
  const at = b ? b.indexOf('RIFF') : -1; if (at < 0) return { share: 0, rms: 0 };
  const rate = b.readUInt32LE(at + 24), d = at + 44, n = Math.min((b.length - d) >> 1, rate * 4), from = d + Math.max(0, ((b.length - d) >> 1) - n) * 2, piece = Math.round(rate / 20), shares = [];
  let all = 0;
  for (let p = 0; p + piece <= n; p += piece) {
    let re = 0, im = 0, sq = 0;
    for (let i = p; i < p + piece; i++) { const v = b.readInt16LE(from + i * 2), w = i * 2 * Math.PI * 440 / rate; re += v * Math.cos(w); im += v * Math.sin(w); sq += v * v; }
    shares.push(sq ? 2 * (re * re + im * im) / piece / sq : 0); all += sq;
  }
  return { share: shares.sort((x, y) => x - y)[shares.length >> 1] ?? 0, rms: Math.round(Math.sqrt(all / Math.max(1, n))) };
};
sh('input keyevent KEYCODE_MEDIA_PAUSE', { quiet: true });
sh(`am force-stop ${PKG}`); sh(`am start -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true }); await sleep(6000);
ui = await waitUi((n) => has(n, 'Settings'), 30000, 1000); tapNode(find(ui, 'Settings')); await sleep(2500);
let row = null;
for (let i = 0; i < 14; i++) {
  ui = dump() || []; row = ui.find((x) => label(x) === 'Songs in other apps');
  if (row && row.cy < 1900 && ui.some((x) => label(x) === 'Always' && x.cy > row.cy)) break;
  sh('input swipe 500 1500 500 1000 400'); await sleep(900); row = null;
}
shot(path.join(SHOTS, '5-setting.png'));
check('Settings, Playback has "Songs in other apps"', !!row);
if (row) { tapNode(ui.filter((x) => label(x) === 'Always' && x.cy > row.cy).sort((a, b) => a.cy - b.cy)[0]); await sleep(1000); }
const TONE = path.join(SHOTS, 'tone.wav'); fs.writeFileSync(TONE, tone);
sh('mkdir -p /sdcard/Music', { quiet: true }); const { adb } = await import('./adbui.mjs'); adb(['push', TONE, '/sdcard/Music/flacie-tone.wav']);
sh('cmd media_session volume --stream 3 --set 10', { quiet: true });
sh('content call --uri content://media --method scan_volume --arg external_primary', { quiet: true }); await sleep(2500);
const id = /_id=(\d+)/.exec(sh(`content query --uri content://media/external/audio/media --projection _id --where "_display_name='flacie-tone.wav'"`, { quiet: true }) || '')?.[1];
sh('input keyevent KEYCODE_HOME'); await sleep(1000);
sh(`am start -a android.intent.action.VIEW -d content://media/external/audio/media/${id} -t audio/x-wav --grant-read-uri-permission`, { quiet: true }); await sleep(5000);
// (Android asks which app: the one that isn't FLACie, this once)
{ const u = dump() || [], o = u.find((x) => /YouTube Music|Music|Files|Player/.test(label(x)) && !/FLACie/.test(label(x))); if (has(u, 'Open with') && o) { tapNode(o); await sleep(800); const j = find(dump() || [], 'Just once'); if (j) tapNode(j); await sleep(6000); } }
for (let i = 0; i < 3; i++) { const b = (dump() || []).find((x) => /^(Allow|Got it|Skip|No thanks|Not now|OK)$/i.test(label(x))); if (!b) break; tapNode(b); await sleep(2500); }
const active = () => /state:started/.test((sh('dumpsys audio', { quiet: true, timeout: 30000 }) || '').split('players:')[1]?.split('ducked')[0] || '');
shot(path.join(SHOTS, '5-other-app.png'));
check('another app is playing the tone', active(), `media id ${id}`);
goes = 0; lastClip = null; sh('logcat -c', { quiet: true });
sh(`am start -n ${PKG}/com.ipodemu.ui.RecogniseTrampoline`, { quiet: true }); await sleep(3000);
ui = dump() || []; shot(path.join(SHOTS, '5-android-asks.png'));
let yes = ui.find((x) => /^(Start now|Start|Next|Share screen)$/i.test(label(x)));
check("Android asks for the phone's own sound", !!yes, ui.map(label).filter(Boolean).slice(0, 8).join(' | '));
if (yes) {
  tapNode(yes); await waitFor(() => !!lastClip, 30000);
  const t = toneIn(lastClip); check('a yes hears the other app itself', t.share > 0.6 && t.rms > 100, `tone ${t.share.toFixed(2)}, loudness ${t.rms}`);
  check('...and the answer comes', await waitFor(() => /Song 5/.test(answerNote()), 45000), `goes ${goes}`);
  check('the phone stops giving its sound afterwards', await waitFor(() => !/app\.flacie/.test(sh('dumpsys media_projection', { quiet: true }) || ''), 15000));
}
// a no is the mic instead, not nothing
sh(`am start -a android.intent.action.VIEW -d content://media/external/audio/media/${id} -t audio/x-wav --grant-read-uri-permission`, { quiet: true }); await sleep(4000);
goes = 0; lastClip = null; sh(`am start -n ${PKG}/com.ipodemu.ui.RecogniseTrampoline`, { quiet: true }); await sleep(3000);
key('KEYCODE_BACK');
check('a no listens with the mic instead', await waitFor(() => !!lastClip, 30000) && toneIn(lastClip).share < 0.8, `goes ${goes}`);
sh('rm -f /sdcard/Music/flacie-tone.wav', { quiet: true });
done();
