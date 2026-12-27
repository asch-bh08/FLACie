#!/usr/bin/env node
// Phone walks on emulators of the fast PC, three side by side, instead of waiting for GitHub's machines (27 Dec, 4r1).
//   node squad/test/gp-walk.mjs --apk C:/wt/apk/new.apk "a-android.mjs" "b-android.mjs --flag"    this worktree as it is, also what is not committed
//   --all     to its end (a walk stops at its second FAIL)     --shots <folder>   where the pictures go     --say   every PASS too
//   --lane 4   a lane of its own beside the three     --gpu swangle_indirect   drawn without the graphics card, as at GitHub (Retro ends that emulator there)
//   node squad/test/gp-walk.mjs --down    shuts those emulators: at the end of the work
// The APK: node squad/test/far.mjs ":app:assembleRelease" --apk <path>. Walks that need Python or two builds are only GitHub's (check.mjs --walk).
// Exit 0 all passed, 1 one failed, 3 could not run (that PC is off, or somebody plays on it).
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { spawn, spawnSync } from 'node:child_process'; import { createHash } from 'node:crypto'; import { fileURLToPath } from 'node:url';

/** The PC with the emulators is named in walk-pc.txt (user@name), never here: it is not the one that builds. */
const pc = () => { try { const w = fs.readFileSync(process.env.WALK_PC_FILE ?? 'C:/FLACie-handoff/walk-pc.txt', 'utf8').trim(); return /^[\w.-]+@[\w.-]+$/.test(w) ? w : ''; } catch { return ''; } };

const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.join(HERE, '..', '..'), SSH = ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=5', '-o', 'ServerAliveInterval=20', '-o', 'LogLevel=ERROR'], FAR = 'C:/wt/gp-walks';
const run = (cmd, args, o = {}) => { const r = spawnSync(cmd, args, { encoding: 'utf8', windowsHide: true, maxBuffer: 64e6, ...o }); return { ok: r.status === 0, code: r.status, out: `${r.stdout ?? ''}${r.stderr ?? ''}`.replaceAll('\r', '').trim() }; };
const stop = (w, code = 3) => { console.log(w); process.exit(code); };
/** What cannot run there, and why ('' = it can). */
export const notThere = (walk, read) => /--beside|--old/.test(walk) || /^(motion-frames|cold-start|compare)-/.test(walk) ? 'it compares two builds' : (walk.match(/[a-z0-9-]+-android\.mjs/g) ?? []).some((n) => /python|sweep-pixels/.test(read(n))) ? 'it reads its pictures with Python' : '';
export const farLine = (o) => `powershell -NoProfile -ExecutionPolicy Bypass -File ${FAR.replaceAll('/', '\\')}\\gp-walk.ps1 ${Object.entries(o).filter(([, v]) => v).map(([k, v]) => `-${k} "${v}"`).join(' ')}`;

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const a = process.argv.slice(2), take = (n) => { const i = a.indexOf(n); return i < 0 ? '' : a.splice(i, 2)[1]; }, flag = (n) => { const i = a.indexOf(n); if (i >= 0) a.splice(i, 1); return i >= 0; };
  const apk = take('--apk'), lane = take('--lane'), gpu = take('--gpu'), shots = take('--shots') || path.join(os.tmpdir(), 'gp-walks'), all = flag('--all'), say = flag('--say'), down = flag('--down'), to = pc(); if (!to) stop('no PC is named in walk-pc.txt');
  if (!run('ssh', [...SSH, to, `if not exist ${FAR.replaceAll('/', '\\')}\\in mkdir ${FAR.replaceAll('/', '\\')}\\in`]).ok) stop('that PC is not on');
  if (!run('scp', ['-q', ...SSH, path.join(HERE, 'gp-walk.ps1'), `${to}:${FAR}/`]).ok) stop('nothing could be sent');
  if (down) stop(run('ssh', [...SSH, to, `${farLine({})} -Down`]).out, 0);
  const T = path.join(ROOT, 'ipodsync/tools/loadtest'), walks = a.filter((w) => { if (!/^[a-z0-9-]+-android\.mjs( [A-Za-z0-9 ,._=-]*)?$/.test(w) || !fs.existsSync(path.join(T, w.split(' ')[0]))) stop(`not a walk: ${w}`, 2); const no = notThere(w, (n) => fs.readFileSync(path.join(T, n), 'utf8')); if (no) console.log(`NOT RUN ${w}: ${no}, so only on GitHub's machines`); return !no; });
  if (!walks.length || !apk || !fs.existsSync(apk)) stop('name an --apk that exists and at least one walk', 2);
  // the worktree as it is: a commit nobody sees, sent as a bundle
  const git = (...x) => run('git', x, { cwd: ROOT }), sha = git('stash', 'create').out.match(/^[0-9a-f]{40}$/m)?.[0] ?? git('rev-parse', 'HEAD').out, tag = `${sha.slice(0, 9)}-${process.pid}`, bundle = `${tag}.bundle`, tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gpw-'));
  const app = `${createHash('sha256').update(fs.readFileSync(apk)).digest('hex').slice(0, 16)}.apk`, files = []; let sent = '';
  git('update-ref', 'refs/gpw/head', sha); if (git('bundle', 'create', path.join(tmp, bundle), 'refs/gpw/head', '--not', '--remotes=origin').ok) { files.push(path.join(tmp, bundle)); sent = bundle; }
  if (!run('ssh', [...SSH, to, `if not exist ${FAR.replaceAll('/', '\\')}\\in\\${app} exit 1`]).ok) { fs.copyFileSync(apk, path.join(tmp, app)); files.push(path.join(tmp, app)); }
  if (files.length && !run('scp', ['-q', ...SSH, ...files, `${to}:${FAR}/in/`]).ok) stop('nothing could be sent');
  fs.rmSync(tmp, { recursive: true, force: true }); let bad = 0;
  await Promise.all(walks.map(async (walk, i) => {
    await new Promise((ok) => setTimeout(ok, i * 1500));   // (each takes its lane in the order they were named)
    const id = `${walk.split('-android')[0]}-${tag}-${i}`, p = spawn('ssh', [...SSH, to, farLine({ Sha: sha, Walk: walk + (all ? ' --all' : ''), Id: id, Apk: app, Bundle: sent, Lane: lane, Gpu: gpu })], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = ''; p.stdout.setEncoding('utf8').on('data', (d) => out += d); p.stderr.setEncoding('utf8').on('data', (d) => out += d); const code = await new Promise((ok) => p.on('close', ok));
    const dir = path.join(shots, id); fs.mkdirSync(dir, { recursive: true }); run('scp', ['-q', '-r', ...SSH, `${to}:${FAR}/out/${id}/.`, dir]);
    const l = out.replaceAll('\r', '').split('\n').filter(Boolean), pass = l.filter((x) => /\bPASS\b/.test(x)).length; if (code) bad = Math.max(bad, code === 1 ? 1 : code > 4 ? 1 : 3);
    console.log(`${code ? 'FAILED' : 'PASSED'} ${walk}: ${pass} passed, ${l.find((x) => /^END /.test(x)) ?? `it did not end (${code})`}  ${dir}`);
    for (const x of l.filter((x) => (say || !/\bPASS\b/.test(x)) && !/^END /.test(x)).slice(0, 60)) console.log(`  ${x.slice(0, 700)}`);
  }));
  process.exitCode = bad;
}
