#!/usr/bin/env node
// Web tests on the fastest PC that is free, instead of on this one (27 Dec, 4r1): 24 threads there, 4 here. The newest commit of this worktree, pushed or not.
//   node squad/test/far-web.mjs 4i4-tuner 1z-radio.spec            browser specs (6 lanes; FAR_LANES says otherwise); pictures come back in far-results/
//   node squad/test/far-web.mjs --fit --pages np --no-shots         the size check (tools/fit/fit.mjs) with these words; --at <commit>: that commit's app, today's check. What --fix wrote comes back as far-results/fix.patch
//   node squad/test/far-web.mjs --unit "RadioFind|LiveSound"       server tests with a filter; --unit alone: all of them
// The PC is named in C:/FLACie-handoff/test-pc.txt (user@name), never here. Exit 3: none, or not on; test here then. Several worktrees run side by side, and FAR_SLOT=2 gives one worktree a second folder.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { spawn, spawnSync } from 'node:child_process'; import { fileURLToPath } from 'node:url';

const NAMED = process.env.TEST_PC_FILE ?? 'C:/FLACie-handoff/test-pc.txt', HERE = path.dirname(fileURLToPath(import.meta.url)), SSH = ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=5', '-o', 'LogLevel=ERROR'];
const run = (c, a, o = {}) => { const r = spawnSync(c, a, { encoding: 'utf8', windowsHide: true, maxBuffer: 64e6, ...o }); return { ok: r.status === 0, out: `${r.stdout ?? ''}${r.stderr ?? ''}`.trim() }; };
/** The job as it is sent: a file, so no word of it is ever read by a shell on the way. */
export const job = (sha, slot, words, repo, bundle, lanes = 6) => { const unit = words[0] === '--unit', fit = words[0] === '--fit', w = unit || fit ? words.slice(1) : words; if (w.some((x) => !/^[\w .:*/=~|&!(),-]+$/.test(x))) throw new Error('odd words');
  return { sha, slot: slot.replace(/[^\w-]/g, '-').slice(0, 40), kind: unit ? 'unit' : fit ? 'fit' : 'web', words: unit ? w.map((x) => (/[=~]/.test(x) ? x : x.split('|').map((y) => `FullyQualifiedName~${y}`).join('|'))) : w, repo, bundle, lanes }; };

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const stop = (code, why) => { console.log(why); process.exit(code); }, words = process.argv.slice(2); if (!words.length) stop(2, 'name the specs, or --unit');
  let to = ''; try { to = fs.readFileSync(NAMED, 'utf8').trim(); } catch { /* none named */ } if (!/^[\w.-]+@[\w.-]+$/.test(to)) stop(3, 'no test PC is named');
  if (!run('ssh', [...SSH, to, 'if not exist C:\\temp mkdir C:\\temp']).ok) stop(3, 'the test PC is not on');
  const git = (...a) => run('git', a).out, top = git('rev-parse', '--show-toplevel'), sha = git('rev-parse', 'HEAD'), slot = path.basename(top) + (process.env.FAR_SLOT ? `-${process.env.FAR_SLOT}` : ''), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'far-web-')), send = [path.join(HERE, 'far-web.ps1')];
  if (git('status', '--porcelain', '--untracked-files=no')) console.log('note: only what is committed is tested');
  let bundle = ''; if (git('rev-list', '--count', 'HEAD', '--not', '--remotes=origin') !== '0') { bundle = `web-${sha.slice(0, 9)}-${slot}.bundle`; const b = run('git', ['bundle', 'create', path.join(tmp, bundle), 'HEAD', ...(process.env.FAR_REFS ?? '').split(' ').filter(Boolean), '--not', '--remotes=origin']); if (!b.ok) stop(3, b.out); send.push(path.join(tmp, bundle)); }
  const j = job(sha, slot, words, git('remote', 'get-url', 'origin'), bundle, Number(process.env.FAR_LANES || 6)), file = path.join(tmp, `web-${j.slot}.json`); fs.writeFileSync(file, JSON.stringify(j)); send.push(file);
  const sent = run('scp', ['-q', ...SSH, ...send, `${to}:C:/temp/`]); if (!sent.ok) stop(3, sent.out);
  const t0 = Date.now(), p = spawn('ssh', [...SSH, to, `powershell -NoProfile -ExecutionPolicy Bypass -File C:\\temp\\far-web.ps1 -Job C:\\temp\\web-${j.slot}.json`], { windowsHide: true }); p.stdout.pipe(process.stdout); p.stderr.pipe(process.stderr);
  p.on('close', (code) => { if (j.kind !== 'unit') { const back = path.join(top, 'far-results'), zip = path.join(tmp, 'out.zip'); if (run('scp', ['-q', ...SSH, `${to}:C:/temp/${j.slot}-out.zip`, zip]).ok) { fs.mkdirSync(back, { recursive: true }); run('powershell', ['-NoProfile', '-Command', `Expand-Archive -Force '${zip}' '${back}'`]); } }
    fs.rmSync(tmp, { recursive: true, force: true }); console.log(`${code ? 'FAILED' : 'passed'} on the test PC, ${Math.round((Date.now() - t0) / 1000)} s`); process.exit(code === 255 ? 3 : code ?? 1); });
}
