// A picture of one page of the phone app, on the Android emulator of the Windows PC, against the mock library.
//   node squad/shots/phone-shot.mjs --page home|songs|albums|album|artists|artist|shelves|playlist|liked|library|search|devices|settings|radio|menu|playing|albumplaying|audiotest|says-chip|says-bar|says-done|make-version|hand-over|one-cover|visuals|song-menu|long-play|signin --out file.jpg [--apk app.apk] [--width 390]
//   --also songs,album,liked   these pages too, from the same start and sign-in: each as <page>.jpg beside --out
// Without --apk: the newest one built in this worktree (cd android && ./gradlew.bat :app:assembleRelease -q). Waits its turn in heavy.ps1's phone lane.
// Prints the file path and size, never the picture. Exit 1 = failed, 3 = this computer can't do it.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Refused, cli, sleep } from '../board/lib.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, '..', '..'), tools = path.join(root, 'ipodsync', 'tools', 'loadtest');
const arg = (n) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : ''; };
const PAGES = ['home', 'home-speed', 'songs', 'albums', 'album', 'artists', 'artist', 'shelves', 'playlist', 'liked', 'library', 'search', 'devices', 'devices-page', 'settings', 'radio', 'menu', 'playing', 'albumplaying', 'audiotest', 'says-chip', 'says-bar', 'says-done', 'make-version', 'hand-over', 'one-cover', 'visuals', 'song-menu', 'long-play', 'liked-page', 'library-page', 'library-empty', 'library-long', 'library-speed', 'signin'];

/** No emulator here: the runner asks the PC that has one, through the hub, and puts the picture in the shot folder. */
async function ask(page, out) {
  const shots = process.env.SQUAD_SHOT_DIR; if (!shots) throw new Refused('The phone emulator is only on the Windows PC, and no runner is here to ask it', 3);
  const dir = path.join(shots, '..', 'requests'), id = `${Date.now()}-shot`, got = path.join(shots, `phone-${id}.jpg`);
  fs.mkdirSync(dir, { recursive: true });
  // one at a time: four asked together all came back as the picture of the first (26 Dec). A turn older than 15 minutes was left behind by one that was stopped
  const turn = path.join(shots, '..', 'phone-shot.turn');
  for (let i = 0; ; i++) {
    try { fs.mkdirSync(turn); break; } catch (e) { if (e.code !== 'EEXIST') throw e; }
    try { if (Date.now() - fs.statSync(turn).mtimeMs > 9e5) { fs.rmdirSync(turn); continue; } } catch { continue; }
    if (i > 1200) throw new Refused('another phone picture is still being made', 4); await sleep(1000);
  }
  process.on('exit', () => { try { fs.rmdirSync(turn); } catch { } });
  fs.writeFileSync(path.join(dir, id), JSON.stringify({ type: 'shot', kind: 'phone', page, file: path.basename(got) })); fs.renameSync(path.join(dir, id), path.join(dir, `${id}.json`));
  for (let i = 0; i < 270; i++) { if (fs.existsSync(got)) { if (path.resolve(got) !== out) { fs.mkdirSync(path.dirname(out), { recursive: true }); fs.copyFileSync(got, out); } console.log(`${out} (${Math.round(fs.statSync(out).size / 1024)} KB)`); return 0; } await sleep(2000); }
  throw new Refused(`still waiting for the emulator: it will be ${got}`, 4);
}

await cli(async () => {
  const page = arg('page'), out = path.resolve(arg('out') || ''), also = (arg('also') || '').split(',').filter(Boolean);
  if (also.some((p) => !PAGES.includes(p))) throw new Refused(`--also takes these pages, with commas: ${PAGES.join(', ')}`);
  if (!PAGES.includes(page)) throw new Refused(`--page is one of: ${PAGES.join(', ')}`);
  if (!arg('out') || !/\.jpe?g$/i.test(out)) throw new Refused('--out must be a .jpg file');
  if (process.platform !== 'win32') return ask(page, out);
  const heavy = process.env.SQUAD_HEAVY || 'C:\\FLACie-handoff\\heavy.ps1';
  if (!fs.existsSync(heavy)) throw new Refused('heavy.ps1 not found: set SQUAD_HEAVY', 3);
  let apk = arg('apk') && path.resolve(arg('apk'));
  if (!apk) {
    const dir = path.join(root, 'android', 'app', 'build', 'outputs', 'apk');
    apk = ['release', 'debug'].flatMap((d) => { try { return fs.readdirSync(path.join(dir, d)).filter((f) => f.endsWith('.apk')).map((f) => path.join(dir, d, f)); } catch { return []; } })
      .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0];
    if (!apk) throw new Refused('No APK in this worktree: build one (cd android && ./gradlew.bat :app:assembleRelease -q) or give --apk');
    console.log(`using ${path.relative(root, apk)} from ${fs.statSync(apk).mtime.toLocaleString('en-GB')}`);
  }
  if (!fs.existsSync(apk)) throw new Refused('that APK does not exist');
  const account = (process.env.SQUAD_ACCOUNT || 'me').replace(/[^a-z0-9_-]/gi, '').slice(0, 30) || 'me', runs = path.join(here, '.run', account), dir = path.join(runs, `phone-${process.pid}`);   // its own folder: two pictures can be made at once
  for (const f of [apk, dir]) if (!/^[\w:\\.~-]+$/.test(f)) throw new Refused(`the queue can't take this path (spaces or symbols): ${f}`);
  try { for (const f of fs.readdirSync(runs)) if (/^phone(-\d+)?$/.test(f) && Date.now() - fs.statSync(path.join(runs, f)).mtimeMs > 864e5) fs.rmSync(path.join(runs, f), { recursive: true, force: true }); } catch { }
  fs.mkdirSync(dir, { recursive: true }); fs.mkdirSync(path.dirname(out), { recursive: true });
  const png = path.join(dir, 'phone.png'); fs.rmSync(png, { force: true });

  // the page's name goes by environment variable, so nothing needs quoting through heavy.ps1 and cmd
  const cmd = `powershell -NoProfile -ExecutionPolicy Bypass -File run-android.ps1 -Apk ${apk} -Label squad-${account} -Driver ..\\..\\..\\squad\\shots\\phone-driver.mjs -Port 8397 -Shots ${dir}`;
  // output to a file, not a pipe: the adb server a run starts lives on and would hold a pipe open, so this would never end
  const log = path.join(dir, 'run.log'), fd = fs.openSync(log, 'w');
  spawnSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', heavy, '-Lane', 'phone', '-Dir', tools, '-Cmd', cmd],
    { stdio: ['ignore', fd, fd], windowsHide: true, env: { ...process.env, SQUAD_PHONE_PAGE: page, SQUAD_PHONE_ALSO: also.join(','), SQUAD_PHONE_WIDTH: String(Number(arg('width')) || '') } });
  fs.closeSync(fd); const said = fs.readFileSync(log, 'utf8');
  if (!fs.existsSync(png)) throw new Refused(`no picture: ${said.split(/\r?\n/).filter((l) => /not found|throw|error|online|CRASHED|did not|refus/i.test(l)).slice(-2).join(' | ').slice(0, 400) || 'see the log'} (${log})`);
  if (fs.statSync(png).size < 24000) throw new Refused('the emulator gave an empty picture (one colour): restart it and ask again');   // black ones were handed on as good (26 Dec)
  // PNG -> JPEG with what Windows has; the paths go by environment variable too
  const ps = '$ErrorActionPreference="Stop"; Add-Type -AssemblyName System.Drawing; $i=[Drawing.Image]::FromFile($env:SQ_IN); $c=[Drawing.Imaging.ImageCodecInfo]::GetImageEncoders()|?{$_.MimeType -eq "image/jpeg"}; foreach($q in 82,60,40){ $p=New-Object Drawing.Imaging.EncoderParameters 1; $p.Param[0]=New-Object Drawing.Imaging.EncoderParameter ([Drawing.Imaging.Encoder]::Quality),([long]$q); $i.Save($env:SQ_OUT,$c,$p); if((Get-Item $env:SQ_OUT).Length -lt 1000000){break} }; $i.Dispose()';
  const jpg = (from, to) => { const j = spawnSync('powershell', ['-NoProfile', '-Command', ps], { encoding: 'utf8', windowsHide: true, env: { ...process.env, SQ_IN: from, SQ_OUT: to } }); if (j.status !== 0) throw new Refused(`the JPEG failed: ${j.stderr.slice(0, 200)}`); };
  jpg(png, out);
  for (const p of also) { const from = path.join(dir, `also-${p}.png`), to = path.join(path.dirname(out), `${p}.jpg`); if (fs.existsSync(from)) { jpg(from, to); console.log(to); } else console.log(`no picture of ${p} (${log})`); }
  // (installing over a running copy logs one harmless "Failed to lookup info" crash; only a real one is worth a note)
  const crashes = /THE APP CRASHED/.test(said) ? fs.readFileSync(path.join(dir, 'crash.txt'), 'utf8').split('FATAL EXCEPTION').slice(1).filter((c) => /Process: app\.flacie/.test(c) && !/Failed to lookup info for package|callingPackage does not match UID/.test(c)) : [];
  if (crashes.length) console.log(`note: the app crashed during the run (${path.join(dir, 'crash.txt')})`);
  console.log(`${out} (${Math.round(fs.statSync(out).size / 1024)} KB)`);
});
