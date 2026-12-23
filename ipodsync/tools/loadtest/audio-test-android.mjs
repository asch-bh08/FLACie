// The phone's Audio test as a report (3u0), on the emulator against the mock library: the four checks fill in, Back and Stop end one without an
// answer, a single test shows its spectrum at the foot. Run it with run-android.ps1 -Driver audio-test-android.mjs; pictures land in --shots.
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireEmulator, sh, sleep, setAdb, dump, has, find, label, tapNode, tapAt, typeText, key, shot, waitUi } from './adbui.mjs';
import { requireMock } from './require-mock.mjs';
import { signIn } from './signin-ui.mjs';

const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const PORT = Number(arg('port', 8397)), SHOTS = arg('shots', '.'), PKG = 'app.flacie', MOCK = `http://127.0.0.1:${PORT}`;
setAdb(arg('adb', ''));
const mock = spawn(process.execPath, [path.join(path.dirname(fileURLToPath(import.meta.url)), 'mock.mjs'), '--port', String(PORT), '--host', '127.0.0.1', '--items', '200', '--streamms', '300'], { stdio: 'ignore', windowsHide: true });
process.on('exit', () => { try { mock.kill('SIGKILL'); } catch { } });
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${MOCK}/System/Info/Public`)).ok) break; } catch { } await sleep(200); }
await fetch(`${MOCK}/__profile?name=fast`);
requireEmulator(); await requireMock(MOCK);

const seen = () => (dump() || []).map(label).filter(Boolean).slice(0, 40).join(' | ');
const fail = (m) => { console.log(`not found: ${m}\non screen: ${seen()}`); try { shot(path.join(SHOTS, 'audio-failed.png')); } catch { } process.exit(1); };
const at = (n, re) => n.find((x) => re.test(label(x)));
const until = async (what, re, ms = 15000) => { const n = await waitUi((u) => !!at(u, re), ms, 400); if (!n) fail(what); console.log(`ok: ${what}`); return n; };
const gone = async (what, re) => { if (!await waitUi((u) => !at(u, re), 10000, 400)) fail(`${what} (still there)`); console.log(`ok: ${what}`); };
const tap = async (re, ms = 15000) => tapNode(at(await until(`tap ${re}`, re, ms), re));

// (the shared sign-in, which copes with a slow machine)
try { await signIn(`http://10.0.2.2:${PORT}`); } catch (e) { fail(e.message); }
await tap(/^Settings$/, 60000);
// its own row in the list of sections at the top of Settings, under About (3r8). It was sought from About, at the page's end: more settings than twelve swipes now
const testRow = (u) => u.find((x) => /^Audio test/.test(label(x)) && x.cy > 300 && x.cy < 2000);   // whole on the screen, not behind the tabs
let row; for (let i = 0; i < 6 && !row; i++) { const u = await waitUi(testRow, i ? 2000 : 10000, 400); if (u) row = testRow(u); else { sh('input swipe 540 1500 540 1100 400'); await sleep(800); } }
if (!row) fail('Audio test in Settings'); tapNode(row); console.log('ok: Audio test in Settings');

await until('the empty report', /Nothing tested yet/); shot(path.join(SHOTS, 'audio-report.png'));
const LEFT = /^Left$/, sheet = /Which ear is it in\?/;
await tap(/^Left and right/); await until('the question', sheet); shot(path.join(SHOTS, 'audio-question.png'));
key('KEYCODE_BACK'); await gone('Back ends the check only', sheet); await until('still on the page, nothing noted', /Nothing tested yet/);
await tap(/^Left and right/); await tap(LEFT); await sleep(500); await tap(/^Right$/); await until('both ears right', /Left and right are correct/); await until('counted', /1 of 4 done/);
await tap(/^The middle/); await tap(LEFT); await until('a fault is told', /Louder on the left/);
await tap(/^Deep sounds/); await tap(/^I hear it$/); await until('the lowest heard', /You hear from \d+ Hz/);
await tap(/^High sounds/); await until('climbing to its end', /You hear past 20 kHz/, 25000);
await until('the whole report', /1 thing to look at/); shot(path.join(SHOTS, 'audio-done.png'));
await tap(/^The middle/); await tap(/^Stop$/); await gone('Stop ends a check', /Where does it sit/);

for (let i = 0; i < 5 && !at(dump() || [], /^Amp tips/); i++) sh('input swipe 540 1300 540 700 250');
await tap(/^Test tunes/); await tap(/^Bass groove/); await until('what to listen for', /the kick should punch, the bass line/); await until('the spectrum', /Live spectrum/);
await sleep(400); shot(path.join(SHOTS, 'audio-single.png'));
await tap(/^Stop$/); await gone('the foot is small again', /Live spectrum/);
console.log('ALL OK'); process.exit(0);
