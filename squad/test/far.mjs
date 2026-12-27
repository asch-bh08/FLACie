#!/usr/bin/env node
// Phone tests and builds on the fastest PC that is on, instead of on this one (27 Dec, 4r1): all phone tests take 4 minutes there; one took 40 here.
//   node squad/test/far.mjs ":app:testDebugUnitTest --tests *TapClockTest"        the newest commit of this worktree, pushed or not
//   node squad/test/far.mjs ":app:assembleRelease" --apk C:/wt/apk/new.apk        brought back and signed here: the key never leaves this PC
// The PC is named in C:/FLACie-handoff/build-pc.txt (user@name), never here. Exit 3: none, or not on; build here then.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { spawnSync } from 'node:child_process'; import { fileURLToPath } from 'node:url';

export const NAMED = process.env.FAR_PC_FILE ?? 'C:/FLACie-handoff/build-pc.txt', HERE = path.dirname(fileURLToPath(import.meta.url)), SSH = ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=5', '-o', 'LogLevel=ERROR'];
export const pc = () => { try { const w = fs.readFileSync(NAMED, 'utf8').trim(); return /^[\w.-]+@[\w.-]+$/.test(w) ? w : ''; } catch { return ''; } };
/** What is typed over there: only a commit, plain gradle words and a file of ours. */
export const line = (sha, tasks, bundle) => { if (!/^[0-9a-f]{40}$/.test(sha) || !/^[\w :.*=-]+$/.test(tasks)) throw new Error('odd words'); return `powershell -NoProfile -ExecutionPolicy Bypass -File C:\\temp\\far.ps1 -Sha ${sha} -Tasks "${tasks}"${bundle ? ` -Bundle C:\\temp\\${bundle}` : ''}`; };
const run = (cmd, args, o = {}) => { const r = spawnSync(cmd, args, { encoding: 'utf8', windowsHide: true, maxBuffer: 64e6, ...o }); return { ok: r.status === 0, code: r.status, out: `${r.stdout ?? ''}${r.stderr ?? ''}`.replaceAll('\r', '') }; };

export function far(tasks, { apk = '', cwd = process.cwd() } = {}) {
  const to = pc(); if (!to) return { code: 3, out: 'no build PC is named' };
  if (!run('ssh', [...SSH, to, 'if not exist C:\\temp mkdir C:\\temp']).ok) return { code: 3, out: 'the build PC is not on' };
  const git = (...a) => run('git', a, { cwd }), sha = git('rev-parse', 'HEAD').out.trim(), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'far-')), name = `far-${sha.slice(0, 9)}.bundle`;
  try {
    const own = git('rev-list', '--count', 'HEAD', '--not', '--remotes=origin').out.trim() !== '0', files = [path.join(HERE, 'far.ps1')];
    if (own) { const b = git('bundle', 'create', path.join(tmp, name), 'HEAD', '--not', '--remotes=origin'); if (!b.ok) return { code: 3, out: b.out }; files.push(path.join(tmp, name)); }
    const sent = run('scp', ['-q', ...SSH, ...files, `${to}:C:/temp/`]); if (!sent.ok) return { code: 3, out: sent.out };
    const r = run('ssh', [...SSH, to, line(sha, tasks, own ? name : '')]); if (r.code === 255) return { code: 3, out: 'the build PC went away' }; if (!r.ok || !apk) return r;
    fs.mkdirSync(path.dirname(path.resolve(apk)), { recursive: true }); const got = run('scp', ['-q', ...SSH, `${to}:C:/wt/build/android/app/build/outputs/apk/release/app-release.apk`, apk]); if (!got.ok) return { code: 1, out: got.out };
    const tools = path.join(process.env.ANDROID_HOME ?? path.join(process.env.LOCALAPPDATA ?? '', 'Android/Sdk'), 'build-tools'), last = fs.readdirSync(tools).sort().at(-1);
    const s = run('cmd', ['/c', path.join(tools, last, 'apksigner.bat'), 'sign', '--ks', path.join(os.homedir(), '.android/debug.keystore'), '--ks-pass', 'pass:android', '--ks-key-alias', 'androiddebugkey', path.resolve(apk)]);
    return s.ok ? { code: 0, out: `${r.out}${apk}, signed here` } : { code: 1, out: s.out };
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) { const a = process.argv.slice(2), i = a.indexOf('--apk'), apk = i < 0 ? '' : a.splice(i, 2)[1]; const r = far(a.join(' '), { apk }); console.log(r.out.trim()); process.exitCode = r.code ?? 1; }
