// Pictures of several phone pages in one emulator run (one sign-in), for a before and an after:
//   check.mjs --walk "phone-pages-android.mjs --pages home,library --pictures home-now,library-now" --no-wait
//   run-android.ps1 -Apk <apk> -Driver phone-pages-android.mjs -Extra '--pages album,liked,search,playing --name before'   ->  <shots>/<page>-<name>.png
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sh, sleep, dump, tapNode, shot, setAdb, requireEmulator, mediaSession } from './adbui.mjs';
import { go, tap } from './phone-go.mjs';
import { signIn } from './signin-ui.mjs';
import { requireMock } from './require-mock.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const PORT = Number(arg('port', 8297)), MOCK = `http://127.0.0.1:${PORT}`, PKG = 'app.flacie', out = arg('shots', '.'), name = arg('name', 'now');
setAdb(arg('adb', ''));
const mock = spawn(process.execPath, [path.join(here, 'mock.mjs'), '--port', String(PORT), '--host', '127.0.0.1', '--items', '200', '--streamms', '300'], { stdio: 'ignore', windowsHide: true });
process.on('exit', () => { try { mock.kill('SIGKILL'); } catch { } });
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${MOCK}/System/Info/Public`)).ok) break; } catch { } await sleep(200); }
await requireMock(MOCK);   // never a real Jellyfin
await fetch(`${MOCK}/__profile?name=fast`);
requireEmulator(); await requireMock(MOCK); await signIn(`http://10.0.2.2:${PORT}`);

/** A song that has been tapped and does not come (4u2): the loading ring was wrong for days, because every picture was taken at rest. The bar, then Now Playing. */
async function waiting(open) {
  await fetch(`${MOCK}/__config?first=600000`); await go.songs();   // (held before the list opens: the app may fetch ahead what it shows)
  await tap(/^Song \d+$/, 1000, 1750); await sleep(3000); if (mediaSession().state === 3) throw new Error('the song played, nothing was waiting');
  // (the page can't be read while the bars beside the song move, so the bar was "not there" in a run whose picture showed it, 31 Dec: opened as the widget opens it)
  if (open) { sh(`am start -a app.flacie.action.NOW_PLAYING -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true }); await sleep(2500); }
}
go['waits-bar'] = () => waiting(false); go['waits-playing'] = () => waiting(true);
let bad = 0;
for (const p of arg('pages', 'home').split(',')) {
  try {
    sh(`am force-stop ${PKG}`); sh(`am start -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true }); await sleep(7000);
    await go[p](); await sleep(2500); const f = path.join(out, `${p}-${name}.png`); shot(f); if (!fs.existsSync(f) || fs.statSync(f).size < 5000) throw new Error('no picture of it'); console.log(`PASS the page opened, picture ${p}-${name}`);   // (PASS is what the run's line counts: good runs said "0 passed", 1 Jan)
  } catch (e) { bad++; console.log(`FAIL ${p}: ${e.message}`); }
  if (/^waits/.test(p)) await fetch(`${MOCK}/__config?first=0`);
}
process.exit(bad ? 1 : 0);
