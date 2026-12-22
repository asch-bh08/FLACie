// The first tap after a fresh start (22 Dec: twice the tap on "Sign in with Jellyfin" did nothing). Ten fresh starts, one tap as soon as the button is
// there; for a tap that did nothing, what Android wrote about the app's window and the touch.   run-android.ps1 -Driver first-tap-android.mjs
import { requireEmulator, sh, sleep, setAdb, has, find, tapNode, waitUi, dump } from './adbui.mjs';
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
setAdb(arg('adb', '')); requireEmulator();
const PKG = 'app.flacie', RUNS = Number(arg('runs', 10)); let lost = 0;
for (let i = 0; i < RUNS; i++) {
  sh(`am force-stop ${PKG}`); sh(`pm clear ${PKG}`); sh('logcat -b all -c', { quiet: true });
  sh(`pm grant ${PKG} android.permission.POST_NOTIFICATIONS`, { quiet: true });
  const t0 = Date.now(); sh(`am start -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true });
  const ui = await waitUi((n) => has(n, 'Sign in with Jellyfin'), 60000, 200); if (!ui) { console.log(`run ${i}: no sign-in screen`); lost++; continue; }
  const seen = Date.now() - t0; tapNode(find(ui, 'Sign in with Jellyfin')); const tapped = Date.now() - t0;
  const next = await waitUi((n) => has(n, 'Sign in with Quick Connect'), 8000, 500);
  console.log(`run ${i}: button seen after ${seen} ms, tapped by ${tapped} ms: ${next ? 'opened' : 'NOTHING'}`);
  if (!next) {
    lost++; const log = sh('logcat -d -b events,main,system -v time', { quiet: true }).split('\n').filter((l) => /app\.flacie|FLACie|input_|InputDispatcher/i.test(l) && /wm_|am_|input|recreat|relaunch|Displayed|focus|ANR|Dropp|slow|Skipped/i.test(l));
    console.log(log.slice(-28).map((l) => '    ' + l.slice(0, 200)).join('\n'));
    const again = dump(); if (again) { tapNode(find(again, 'Sign in with Jellyfin')); await sleep(1500); console.log(`    a second tap: ${has(dump(), 'Sign in with Quick Connect') ? 'opened' : 'NOTHING'}`); }
  }
}
console.log(`${RUNS - lost} of ${RUNS} first taps worked`); process.exit(lost ? 1 : 0);
