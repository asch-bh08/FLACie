// The first tap after a fresh start (22 Dec: twice the tap on "Sign in with Jellyfin" did nothing). Ten fresh starts, one tap as soon as the button is
// there; for a tap that did nothing, what Android wrote about the app's window and the touch.   run-android.ps1 -Driver first-tap-android.mjs
import { requireEmulator, sh, sleep, setAdb, has, find, tapNode, waitUi, dump, onScreen } from './adbui.mjs';
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
setAdb(arg('adb', '')); requireEmulator();
const PKG = 'app.flacie', RUNS = Number(arg('runs', 10)); let lost = 0, unseen = 0;
for (let i = 0; i < RUNS; i++) {
  sh(`am force-stop ${PKG}`); sh(`pm clear ${PKG}`); sh('logcat -b all -c', { quiet: true });
  sh(`pm grant ${PKG} android.permission.POST_NOTIFICATIONS`, { quiet: true });
  const t0 = Date.now(); sh(`am start -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true });
  const ui = await waitUi((n) => has(n, 'Sign in with Jellyfin'), 60000, 200); if (!ui) {
    // (25 Dec: five of thirty starts ended here and the page at GitHub only said "first taps worked": what was in front, what could be read, and what Android did with the app)
    unseen++; const front = (/(?:topResumedActivity|mResumedActivity)[^\n]*? (\S+\/\S+)/.exec(sh('dumpsys activity activities', { quiet: true }) || '') || [])[1] || 'nothing', alive = (sh(`pidof ${PKG}`, { quiet: true }) || '').trim() || 'none';
    const log = (sh('logcat -d -b events,main,system -v time', { quiet: true }) || '').split('\n').filter((l) => /app\.flacie/.test(l) && /am_(kill|proc_(start|died|bound)|crash|anr)|Force stopping|Killing|START u0|wm_(create|on_resume|destroy|finish)|Displayed|ANR/i.test(l)).slice(-9).map((l) => l.slice(6, 135).replace(/\s+/g, ' '));
    console.log(`FAIL start ${i}: no sign-in screen in ${Date.now() - t0} ms | in front: ${front} | process: ${alive} | ${onScreen()} | ${log.join(' | ')}`.slice(0, 890)); continue;
  }
  const seen = Date.now() - t0; tapNode(find(ui, 'Sign in with Jellyfin')); const tapped = Date.now() - t0;
  const next = await waitUi((n) => has(n, 'Sign in with Quick Connect'), 8000, 500);
  console.log(`run ${i}: button seen after ${seen} ms, tapped by ${tapped} ms: ${next ? 'opened' : 'NOTHING'}`);
  if (!next) {
    lost++; const log = sh('logcat -d -b events,main,system -v time', { quiet: true }).split('\n').filter((l) => /app\.flacie|FLACie|input_|InputDispatcher/i.test(l) && /wm_|am_|input|recreat|relaunch|Displayed|focus|ANR|Dropp|slow|Skipped/i.test(l));
    console.log(log.slice(-28).map((l) => '    ' + l.slice(0, 200)).join('\n'));
    // what tells a tap the phone dropped from one the app did not take, on one FAIL line: only those reach the run's page at GitHub (25 Dec)
    const why = sh('logcat -d -b events,main,system -v time', { quiet: true }).split('\n').filter((l) => /InputDispatcher|input_(interaction|focus)|Skipped \d+ frames|wm_(on_|relaunch)|Dropp|ANR/i.test(l) && !/launcher/i.test(l)).slice(-12).map((l) => l.slice(6, 130).replace(/\s+/g, ' '));
    console.log(`FAIL first tap ${i}: button seen after ${seen} ms, tapped by ${tapped} ms, did nothing | ${why.join(' | ')}`.slice(0, 890));
    const again = dump(); if (again) { tapNode(find(again, 'Sign in with Jellyfin')); await sleep(1500); console.log(`    a second tap: ${has(dump(), 'Sign in with Quick Connect') ? 'opened' : 'NOTHING'}`); }
  }
}
console.log(`${RUNS - lost - unseen} of ${RUNS - unseen} first taps worked${unseen ? `, and ${unseen} of ${RUNS} starts showed no sign-in screen` : ''}`); process.exit(lost || unseen ? 1 : 0);
