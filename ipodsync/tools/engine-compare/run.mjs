// The slim iPod engine against the full one (owner, 17 Dec, 2d3: "keep all feartures ... just test the ipod shit"): the same requests on the same
// fake iPod (signed, hash58) through each, on the emulator; every reply must match once paths, times and tokens are set aside.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
const ADB = (process.env.LOCALAPPDATA ?? '') + '/Android/Sdk/platform-tools/adb.exe';
const sh = (c) => execFileSync(ADB, ['shell', c], { encoding: 'utf8', maxBuffer: 64 << 20 });
const push = (a, b) => execFileSync(ADB, ['push', a, b], { stdio: 'ignore' });
const D = '/data/local/tmp/et';
// built from today's code for the emulator's own CPU (x86_64): slim = today's project, full = the project before ca3d2f9c (the phone's arm64 builds are the same
// code; the emulator can't run those, it lacks their instruction set)
const libs = { slim: 'x64-slim.so', full: 'x64-full.so' };
sh(`rm -rf ${D}; mkdir -p ${D}`);
push('call64', `${D}/call`); push('song.mp3', `${D}/song.mp3`); push('libe_sqlite3-x64.so', `${D}/libe_sqlite3.so`); sh(`chmod 755 ${D}/call`);
const FW = ['000A27001234ABCD'];
const out = {};
for (const [name, lib] of Object.entries(libs)) {
  const R = `${D}/${name}`; sh(`mkdir -p ${R}/bk`); push(lib, `${R}/libipodsync.so`); push('root', `${R}/`);
  const call = (req, tag) => {
    fs.writeFileSync('req.json', JSON.stringify(req)); push('req.json', `${R}/req.json`);
    const t = Date.now(); let txt;
    try { txt = sh(`cd ${R} && LD_LIBRARY_PATH=${D}:${R} ${D}/call ${R}/libipodsync.so ${R}/req.json 2>&1`); } catch (e) { txt = String(e.stdout ?? e.message); }
    let j; try { j = JSON.parse(txt.trim().split('\n').pop()); } catch { j = { raw: txt.slice(0, 400) }; }
    console.log(`[${name}] ${tag}: status ${j.status ?? '?'} in ${Date.now() - t} ms`); return j;
  };
  const res = [];
  res.push(['selftest', call({ op: 'selftest' }, 'selftest')]);
  res.push(['library-empty', call({ op: 'library', root: `${R}/root` }, 'library')]);
  res.push(['health', call({ op: 'health', root: `${R}/root`, firewire: FW, backupRoot: `${R}/bk`, free: 1e9, total: 2e9 }, 'health')]);
  // every write the phone may make (RemoteEdits.AllowedOps), on the fixture's three songs (101-103) and its playlists
  const cs1 = { version: 1, ops: [{ op: 'createPlaylist', name: 'Night test' }, { op: 'setTrackRating', trackId: 102, stars: 4 },
    { op: 'setTrackFields', trackId: 101, fields: { title: 'Paranoid Android (night)', genre: 'Check', albumArtist: 'Radiohead' } }] };
  const apply = (cs, tag) => {
    const dry = call({ op: 'apply', root: `${R}/root`, backupRoot: `${R}/bk`, changeSet: cs, commit: false, firewire: FW }, tag + ' dry run');
    const tok = dry.body?.confirmToken ?? dry.body?.confirm ?? dry.body?.token;
    const done = call({ op: 'apply', root: `${R}/root`, backupRoot: `${R}/bk`, changeSet: cs, commit: true, confirm: tok, firewire: FW }, tag + ' write');
    return [dry, done];
  };
  const [d1, w1] = apply(cs1, 'playlist + rating + details'); res.push(['apply1-dry', d1], ['apply1', w1]);
  res.push(['library-1', call({ op: 'library', root: `${R}/root` }, 'library after')]);
  const cs2 = { version: 1, ops: [{ op: 'addTrackToPlaylist', trackId: 101, playlist: 'Night test' }, { op: 'addTrackToPlaylist', trackId: 103, playlist: 'Night test' },
    { op: 'reorderPlaylist', playlist: 'Night test', trackIds: [103, 101] }, { op: 'removeTrackFromPlaylist', trackId: 101, playlist: 'Night test' },
    { op: 'renamePlaylist', playlist: 'Night test', name: 'Night test 2' }] };
  const [d2, w2] = apply(cs2, 'playlists'); res.push(['apply2-dry', d2], ['apply2', w2]);
  execFileSync(ADB, ['pull', `${R}/root/iPod_Control/iTunes/iTunesDB`, `db2-${name}`], { stdio: 'ignore' });
  res.push(['library-2a', call({ op: 'library', root: `${R}/root` }, 'library after playlists')]);
  const [d3, w3] = apply({ version: 1, ops: [{ op: 'deletePlaylist', playlist: 'Night test 2' }] }, 'delete playlist'); res.push(['apply3-dry', d3], ['apply3', w3]);
  res.push(['library-2', call({ op: 'library', root: `${R}/root` }, 'library after edit')]);
  res.push(['health-2', call({ op: 'health', root: `${R}/root`, firewire: FW, backupRoot: `${R}/bk`, free: 1e9, total: 2e9 }, 'health after')]);
  res.push(['backups', call({ op: 'backups', backupRoot: `${R}/bk` }, 'backups')]);
  out[name] = res;
}
fs.writeFileSync('results.json', JSON.stringify(out, null, 1));
// the same, once this run's own paths, times and one-time values are set aside
const norm = (j) => JSON.parse(JSON.stringify(j).replaceAll('/slim/', '/X/').replaceAll('/full/', '/X/')
  .replace(/"(confirmToken|createdMs|backupDir|token|confirm|elapsedMs|ms|at|when|created|createdAt|time|stamp|date|dateAdded|dateModified|lastModified|backup|backupPath|path|dbid|persistentId)":("[^"]*"|-?\d+(\.\d+)?)/gi, '"$1":0')
  .replace(/\d{8}[-T]\d{6}/g, 'T'));
let same = 0, diff = 0;
for (let i = 0; i < out.slim.length; i++) {
  const [tag, a] = out.slim[i], b = out.full[i][1]; const A = JSON.stringify(norm(a)), B = JSON.stringify(norm(b));
  const ok = A === B; ok ? same++ : diff++;
  console.log(`${ok ? 'SAME' : 'DIFF'} ${tag}  slim ${a.status} / full ${b.status}${ok ? '' : '\n   slim: ' + A.slice(0, 600) + '\n   full: ' + B.slice(0, 600)}`);
}
console.log(`engine: ${same} same, ${diff} different`);
