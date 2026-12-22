// The phone in a Jam that plays (3h2), on the emulator against the mock library: in line with the group after joining, after pause and play, and again after it has fallen
// behind by itself (the group's clock jumps 1.5 s on; the phone reads that clock every minute, and nobody presses anything). What is measured is the player's own
// position (its media session) against the mock's group. Run it with run-android.ps1 -Driver jam-line-android.mjs
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireEmulator, sh, sleep, setAdb, dump, has, find, label, tapNode, tapAt, typeText, key, shot, waitUi, mediaSession } from './adbui.mjs';
import { requireMock } from './require-mock.mjs';

const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const PORT = Number(arg('port', 8397)), SHOTS = arg('shots', '.'), PKG = 'app.flacie', MOCK = `http://127.0.0.1:${PORT}`;
setAdb(arg('adb', ''));
const mock = spawn(process.execPath, [path.join(path.dirname(fileURLToPath(import.meta.url)), 'mock.mjs'), '--port', String(PORT), '--host', '127.0.0.1', '--items', '200', '--wavsec', '240'], { stdio: 'ignore', windowsHide: true });
process.on('exit', () => { try { mock.kill('SIGKILL'); } catch { } });
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${MOCK}/System/Info/Public`)).ok) break; } catch { } await sleep(200); }
await fetch(`${MOCK}/__profile?name=fast`);
requireEmulator(); await requireMock(MOCK);

const seen = () => (dump() || []).map(label).filter(Boolean).slice(0, 40).join(' | ');
const fail = (m) => { console.log(`not found: ${m}\non screen: ${seen()}`); try { shot(path.join(SHOTS, 'jam-failed.png')); } catch { } process.exit(1); };
const at = (n, re) => n.find((x) => re.test(label(x)));
const until = async (what, re, ms = 15000) => { const n = await waitUi((u) => !!at(u, re), ms, 400); if (!n) fail(what); console.log(`ok: ${what}`); return n; };
const gone = async (what, re) => { if (!await waitUi((u) => !at(u, re), 10000, 400)) fail(`${what} (still there)`); console.log(`ok: ${what}`); };
const tap = async (re, ms = 15000) => tapNode(at(await until(`tap ${re}`, re, ms), re));

sh(`am force-stop ${PKG}`); sh(`pm clear ${PKG}`); sh(`pm grant ${PKG} android.permission.POST_NOTIFICATIONS`, { quiet: true });
sh(`am start -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true });
if (!await waitUi((n) => has(n, 'Sign in with Jellyfin'), 120000, 1000)) fail('the sign-in screen');
const box = (n) => n.find((x) => /EditText/.test(x.cls)); let field;
for (let i = 0; i < 4 && !field; i++) { const b = find(dump() || [], 'Sign in with Jellyfin'); if (b) tapNode(b); field = box((await waitUi((n) => !!box(n), 8000, 500)) || []); }
if (!field) fail('the server box');
const url = `http://10.0.2.2:${PORT}`; let typed = false;   // (letters are lost while the keyboard is still opening: looked at, and typed again)
for (let i = 0; i < 4 && !typed; i++) {
  tapAt(field.cx, field.cy); await sleep(900); key('KEYCODE_MOVE_END'); if (i) for (let k = 0; k < url.length; k += 10) sh('input keyevent ' + 'KEYCODE_DEL '.repeat(10).trim());
  typeText(url); typed = !!await waitUi((n) => n.some((x) => label(x) === url || x.text === url), 4000, 500);
}
if (!typed) fail('the server address in its box');
key('KEYCODE_BACK'); await sleep(500);
await tap(/^(Continue: )?Sign in with Quick Connect$/, 20000);

const DAD = { Authorization: 'MediaBrowser Client="test", Device="test", DeviceId="dad", Version="1", Token="mock-token-dad"', 'content-type': 'application/json' };
const jam = async (q = '') => (await fetch(`${MOCK}/__jam${q}`)).json(), dad = (what, body = {}) => fetch(`${MOCK}/SyncPlay/${what}`, { method: 'POST', headers: DAD, body: JSON.stringify(body) });
/** How far the phone's sound is from the group, in ms (null: not playing). Both clocks are read around one call: half its time is the doubt. */
async function off() {
  const t0 = Date.now(), up0 = Number(sh('cat /proc/uptime', { quiet: true }).split(' ')[0]) * 1000, t1 = Date.now(), up = up0 - (t0 + t1) / 2;   // the phone's clock at our moment t is t + up
  const m = /package=app\.flacie[\s\S]{0,2500}/.exec(sh('dumpsys media_session', { quiet: true }))?.[0] ?? '', s = /PlaybackState \{state=(?:\w+\()?(\d+)\)?, position=(\d+)[^}]*?speed=([\d.]+), updated=(\d+)/.exec(m);
  if (!s || s[1] !== '3') return null;
  const g = await jam(), now = Date.now(); if (!g.groups[0]?.on) return null;
  return { ms: Math.round(Number(s[2]) + (now + up - Number(s[4])) * Number(s[3]) - g.groups[0].at), doubt: Math.round((t1 - t0) / 2) };
}
const said = [];
async function inLine(when, ms) {
  let last = null; for (const t = Date.now(); Date.now() - t < ms; await sleep(700)) { last = await off(); if (last && Math.abs(last.ms) <= 200 + last.doubt) { said.push(`${when}: ${last.ms} ms (doubt ${last.doubt}) after ${Math.round((Date.now() - t) / 1000)} s`); console.log('ok: ' + said.at(-1)); return; } }
  fail(`${when}: in line with the group (last ${JSON.stringify(last)}, ${JSON.stringify(await jam())})`);
}
await jam('?on=1');
for (let i = 0; i < 60 && !((await jam()).sockets.tester > 0); i++) await sleep(500);
if (!((await jam()).sockets.tester > 0)) fail("the phone's line to Jellyfin");
const songs = (await (await fetch(`${MOCK}/Users/u1/Items?IncludeItemTypes=Audio&Recursive=true&Limit=3`, { headers: { 'X-Emby-Token': 'mock-token' } })).json()).Items.map((x) => x.Id);
await dad('New', { GroupName: "Dad's Jam" }); await dad('SetNewQueue', { PlayingQueue: songs, PlayingItemPosition: 0, StartPositionTicks: 0 });
await tap(/^Library$/, 60000); await sleep(1500); await tap(/^Jams$/); await sleep(1500); await tap(/^Start a jam/); await sleep(1500); await tap(/^Join$/);
await inLine('joined', 40000);
for (let i = 1; i <= 2; i++) { await dad('Pause'); await sleep(2500); if (await off()) fail('the phone pauses with the group'); await dad('Unpause'); await sleep(2500); await inLine(`pause and play ${i}`, 8000); }
await jam('?skew=1500'); const fell = await off(); if (!fell || Math.abs(fell.ms) < 1000) fail(`behind the group after the jump (${JSON.stringify(fell)})`); console.log(`ok: ${fell.ms} ms off, by itself`);
await inLine('back in line by itself', 85000); shot(path.join(SHOTS, 'jam-line.png'));
// the phone's line breaks and Dad pauses meanwhile: once the line is back the phone is paused too, and in line after Play
await jam('?drop=tester&hold=3000'); await sleep(500); await dad('Pause'); await sleep(1000); if (mediaSession().state !== 3) fail('the pause was not heard'); let still = false;
for (let i = 0; i < 50 && !still; i++) { await sleep(500); still = mediaSession().state !== 3; } if (!still) fail('paused once the line is back'); console.log('ok: a pause it missed is caught up with');
await sleep(2500); await dad('Unpause'); await sleep(2500); await inLine('after the line was back', 12000);
console.log('ALL OK: ' + said.join('; ')); process.exit(0);
