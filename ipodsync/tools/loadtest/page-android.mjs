// One of phone-shot.mjs's pages as a walk, so GitHub's emulators can take its pictures and run its checks (23 Dec: this PC's emulator was too slow to sign in):
//   node squad/test/check.mjs --walk "page-android.mjs --page song-menu" "page-android.mjs --page long-play --only album,artist,playlist" --no-wait
// --run retro-android.mjs --only looks --old v1.0.0-b149.111: any other walk the same way, the release first and then this build, on one emulator (4h4)
const at = process.argv.indexOf('--page'), run = process.argv.indexOf('--run'), other = run < 0 ? '' : process.argv[run + 1];
if (other && (!/^[a-z0-9-]+-android\.mjs$/.test(other) || !process.argv.includes('--old'))) { console.log('Error: --run takes a walk of this folder, and --old'); process.exit(2); }
if (at < 0 && !other) { console.log('Error: name a page, --page song-menu'); process.exit(2); }
if (at >= 0) process.env.SQUAD_PHONE_PAGE = process.argv[at + 1];
// --old v1.0.0-b149.111: first that release, then the build of the walk, one after the other on this emulator: numbers of two machines, or of one PC at two
// moments, say nothing (24 Dec: 812 ms and 2446 ms for the same page). The words "old:" and "new:" stand before each line
const was = process.argv.indexOf('--old');
if (was < 0) await import('../../../squad/shots/phone-driver.mjs');
else {
  const fs = await import('node:fs'), path = await import('node:path'), { spawnSync } = await import('node:child_process'), { fileURLToPath } = await import('node:url'), { adb, setAdb, requireEmulator } = await import('./adbui.mjs');
  const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; }, tag = process.argv[was + 1], shots = arg('shots', '/tmp/shots'), dir = '/tmp/apk';
  if (!/^v[0-9a-z.-]+$/.test(tag)) { console.log('FAIL not a release: ' + tag); process.exit(1); }
  setAdb(arg('adb', '')); requireEmulator(); /* it takes the app off and puts another on: never on a real phone */ const r = await fetch(`https://github.com/asch-bh08/FLACie/releases/download/${tag}/FLACie-${tag.replace(/^v(\d+\.\d+)\.\d+/, '$1')}.apk`); if (!r.ok) { console.log(`FAIL ${tag} could not be fetched: ${r.status}`); process.exit(1); }
  const old = path.join(shots, '..', 'old.apk'); fs.writeFileSync(old, Buffer.from(await r.arrayBuffer())); let code = 0;
  for (const [which, apk] of [['old', old], ['new', path.join(dir, fs.readdirSync(dir).find((f) => f.endsWith('.apk')))]]) {
    adb(['uninstall', 'app.flacie'], { quiet: true }); if (/Failure/.test(String(adb(['install', '-r', apk], { timeout: 180000 }) ?? ''))) { console.log(`FAIL the ${which} build does not install`); process.exit(1); }
    await new Promise((ok) => setTimeout(ok, 15000)); const mine = path.join(shots, which); fs.mkdirSync(mine, { recursive: true });
    const args = process.argv.slice(2).filter((a, i, l) => !['--old', '--run'].includes(a) && !['--old', '--run'].includes(l[i - 1])).map((a, i, l) => l[i - 1] === '--shots' ? mine : a);
    const w = spawnSync(process.execPath, [other ? path.join(path.dirname(fileURLToPath(import.meta.url)), other) : fileURLToPath(import.meta.url), ...args], { encoding: 'utf8', timeout: 14 * 60000, env: { ...process.env, WALK_BUILD: which } });   /* (a walk that judges by the two writes on 'old' and reads on 'new') */
    for (const l of (w.stdout + w.stderr).split('\n').filter(Boolean)) console.log(/^(NUMBER|scroll:) /.test(l) ? `NUMBER ${which} ${l.replace(/^NUMBER /, '')}` : /* (numbers go into the run's note, which a PC without gh can read) */ `${which}: ${which === 'old' ? l.replace(/^(\[[\w-]+\] )?FAIL /, '$1LACKS ') : l}`); /* what the last release cannot do yet is no failure of this build (24 Dec) */ if (w.status === null) console.log(`${which === 'new' ? 'FAIL' : 'NOTE'} the walk of the ${which} build was cut off after 14 minutes, what came after its last line is not known`); if (which === 'new') code = w.status ?? 1;
  }
  process.exit(code);
}
