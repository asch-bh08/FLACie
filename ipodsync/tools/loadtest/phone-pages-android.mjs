// Pictures of several phone pages in one emulator run (one sign-in), for a before and an after:
//   check.mjs --walk "phone-pages-android.mjs --pages home,library --pictures home-now,library-now" --no-wait
//   run-android.ps1 -Apk <apk> -Driver phone-pages-android.mjs -Extra '--pages album,liked,search,playing --name before'   ->  <shots>/<page>-<name>.png
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sh, sleep, dump, label, tapNode, shot, setAdb, requireEmulator } from './adbui.mjs';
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

const tap = async (re, minY = 0, maxY = 1e9, scroll = false) => {
  for (let i = 0; i < 8; i++) {
    const n = dump()?.find((x) => re.test(label(x)) && x.cy > minY && x.cy < maxY);
    if (n) { tapNode(n); await sleep(2500); return; }
    if (scroll) sh('input swipe 540 1600 540 900 400');
    await sleep(1500);
  }
  throw new Error(`not found: ${re}; on screen: ${(dump() || []).map(label).filter(Boolean).slice(0, 25).join(' | ')}`);
};
const lib = async (re) => { await tap(/^(Library|Explore)$/, 1800); await tap(re, 300, 2050, true); };
const go = {
  home: async () => { },
  album: async () => { await lib(/^Albums$/); await tap(/Album \d+/, 600); },
  artist: async () => { await lib(/^Artists$/); await tap(/Artist \d+/, 600); },
  liked: () => lib(/^(Liked songs|Favou?rites)$/),
  search: () => tap(/^Search$/, 1800),
  library: () => tap(/^(Library|Explore)$/, 1800), settings: () => tap(/^Settings$/, 1800),
  songs: () => lib(/^Songs$/), albums: () => lib(/^Albums$/), playlists: async () => { await tap(/^(Library|Explore)$/, 1800); await tap(/^Account/, 0, 500); await tap(/^Playlists$/, 0, 1e9, true); }, radio: () => lib(/^Radio$/), import: () => lib(/^Import music/),
  // (What's this song? is there only with FLACie Web behind the app: recognise-android.mjs has that and photographs it)
  playing: async () => { await lib(/^Songs$/); await tap(/^Song \d+$/, 500, 1850); await tap(/^Song \d+$/, 1930, 2130); },
};
let bad = 0;
for (const p of arg('pages', 'home').split(',')) {
  try {
    sh(`am force-stop ${PKG}`); sh(`am start -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true }); await sleep(7000);
    await go[p](); await sleep(2500); shot(path.join(out, `${p}-${name}.png`)); console.log(`picture ${p}-${name}`);
  } catch (e) { bad++; console.log(`FAIL ${p}: ${e.message}`); }
}
process.exit(bad ? 1 : 0);
