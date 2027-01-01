// The whole finish of a batch in one command (4r1): commit, newest shared branch, the tests that belong to what changed, push, asks closed.
//   node squad/board/land.mjs "<message>" <file> [<file> ...] [--spec "a.spec.ts b.spec.ts"] [--unit "<dotnet filter>"] [--look "<what was seen, at which sizes>"] [--close "4x1 4x2"] [--phone-run <run id>] [--dry]
//   --phone-run: on a PC without the Android tools, GitHub's phone unit tests count, when they were green on exactly this android/ folder.
//   no files: what is committed already and not on the shared branch yet.   --dry: says what it would test, changes nothing.
// Tests by themselves: a changed .mjs its own test, a changed phone file the unit test of its name. Changed web code wants --spec or --unit; words, colours and spacing only --look.
// Playback, sign-in, saved data and security are never landed on a look alone. Red = nothing is pushed. Phone walks start by themselves after the push.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BRANCH, ID, Refused, cli, gitIn } from './lib.mjs';

const CODE = /^(ipodsync\/src|android\/app\/src\/main)\//, STRICT = /(playback|player(service|core|engine)|queue(store|state)|auth|login|signin|session|token|secur|migrat|backup|database|\bdb\b|sync(service|er)?\.)/i;
const PRIVATE = /(^|\/)(docs\/private\/|\.env($|\.)|.*\.keystore$|id_(rsa|ed25519)|jellyfin-test\.txt)/;
export const SECRET = /(ghp_[A-Za-z0-9]{30,}|github_pat_\w{20,}|sk-ant-[\w-]{20,}|-----BEGIN [A-Z ]*PRIVATE KEY-----|tskey-[\w-]{10,})/;

/** What has to run for these files. [has] tells whether a file is there. */
export function pick(files, { spec = '', unit = '', look = '' }, has) {
  const node = new Set(), gradle = new Set(), web = files.filter((f) => /^ipodsync\/src\//.test(f));
  for (const f of files) {
    const dir = path.posix.dirname(f), base = path.posix.basename(f);
    if (/\.test\.mjs$/.test(f)) { if (has(f)) node.add(f); }
    else if (/\.mjs$/.test(f)) for (const t of [`${dir}/${base.replace(/\.mjs$/, '.test.mjs')}`, `${dir}/test/${base.replace(/\.mjs$/, '.test.mjs')}`, `${path.posix.dirname(dir)}/test/${base.replace(/\.mjs$/, '.test.mjs')}`]) if (has(t)) node.add(t);
    const k = /^android\/app\/src\/(main|test)\/(?:java|kotlin)\/(.+?)(Test)?\.kt$/.exec(f);
    if (k && has(`android/app/src/test/java/${k[2]}Test.kt`)) gradle.add(`${k[2].replaceAll('/', '.')}Test`);
    if (k && has(`android/app/src/test/kotlin/${k[2]}Test.kt`)) gradle.add(`${k[2].replaceAll('/', '.')}Test`);
  }
  const strict = files.filter((f) => CODE.test(f) && STRICT.test(path.posix.basename(f)));
  let no = '';
  if (strict.length && !spec && !unit && !gradle.size) no = `${strict[0]} is playback, sign-in, saved data or security: it needs a test (--spec or --unit), a look is not enough`;
  else if (web.length && !spec && !unit && !look) no = `${web.length} web file(s) changed: name the test (--spec "x.spec.ts" or --unit "Name"), or --look "<what you saw, at which sizes>" for words, colours and spacing`;
  else if (files.some((f) => /^android\/app\/src\/main\//.test(f)) && !gradle.size && !look && !unit) no = 'phone code changed and no unit test has its name: --look "<what you saw on the emulator>"';
  return { node: [...node], gradle: [...gradle], spec: spec.split(/\s+/).filter(Boolean), unit, no };
}

const { NODE_TEST_CONTEXT: _, ...ENV } = process.env;   // (a test runner started by a test says nothing and passes)
const job = (name, cmd, args, opts = {}) => new Promise((done) => {
  const at = Date.now(), p = spawn(cmd, args, { windowsHide: true, env: ENV, ...opts }); let out = '';
  const end = (code) => done({ name, code, ok: code === 0, s: Math.round((Date.now() - at) / 1000), out }); p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { out += d; }); p.on('error', (e) => { out += e.message; end(1); }); p.on('close', end);
});

/** GitHub's phone unit tests of run `id` in place of this PC's: all of them green, on the very android/ folder that lands. */
export async function phoneRun(id, git, ask = async (p) => { const r = await fetch(`https://api.github.com/repos/asch-bh08/FLACie/actions/runs/${p}`, { headers: { accept: 'application/vnd.github+json', 'user-agent': 'check' }, signal: AbortSignal.timeout(20000) }); if (!r.ok) throw new Error(`GitHub says ${r.status}`); return r.json(); }) {
  const no = (out) => ({ name: 'phone unit at GitHub', code: 1, ok: false, s: 0, out: `Error: ${out}` });
  if (!/^\d+$/.test(id)) return no('--phone-run wants the number of a run');
  try {
    const [r, { jobs }] = await Promise.all([ask(id), ask(`${id}/jobs?per_page=50`)]), j = jobs.find((x) => /phone unit tests/.test(x.name));
    if (j?.conclusion !== 'success') return no(`the phone unit tests of run ${id}: ${j ? j.conclusion ?? 'still going' : 'not in it'}`);
    if (!git(['cat-file', '-e', `${r.head_sha}^{commit}`], { must: false }).ok) git(['fetch', '-q', 'origin', r.head_sha], { must: false });
    const tree = (c) => { const t = git(['rev-parse', `${c}:android`], { must: false }); return t.ok ? t.out.trim() : ''; }, ran = tree(r.head_sha);
    return ran && ran === tree('HEAD') ? { name: 'phone unit at GitHub', code: 0, ok: true, s: 0, out: '' } : no(`run ${id} tested another android/ folder than the one that lands`);
  } catch (e) { return no(e.message); }
}

export async function land(argv, cwd = process.cwd()) {
  const opt = {}, words = []; for (let i = 0; i < argv.length; i++) { const m = /^--(spec|unit|look|close|phone-run)$/.exec(argv[i]); if (m) { opt[m[1]] = argv[++i] ?? ''; } else if (argv[i] === '--dry') opt.dry = true; else if (argv[i].startsWith('--')) throw new Refused(`what is ${argv[i]}?`); else words.push(argv[i]); }
  const [message, ...files] = words, t0 = Date.now(); if (!message) throw new Refused('use: land.mjs "<message>" <file> ... [--spec ..] [--unit ..] [--look ..] [--close ..]');
  const top = gitIn(cwd)(['rev-parse', '--show-toplevel']).out.trim(), git = gitIn(top), up = `origin/${BRANCH}`, ids = (opt.close || '').split(/[\s,]+/).filter(Boolean);
  for (const i of ids) if (!ID.test(i)) throw new Refused(`${i} is not an ask`);
  const names = files.map((f) => path.relative(top, path.resolve(cwd, f)).replaceAll('\\', '/')), bad = names.find((f) => f.startsWith('..') || PRIVATE.test(f)); if (bad) throw new Refused(`${bad} never goes into the public repository`);
  const folder = names.find((f) => fs.existsSync(path.join(top, f)) && fs.statSync(path.join(top, f)).isDirectory()); if (folder) throw new Refused(`${folder} is a folder: name the files`);
  if (git(['diff', '--cached', '--name-only']).out.split('\n').filter(Boolean).some((f) => !names.includes(f))) throw new Refused('something else is staged already: commit or unstage that first');
  git(['fetch', '-q', 'origin', BRANCH]); const ours = () => git(['diff', '--name-only', `${up}...HEAD`]).out.split('\n').filter(Boolean);
  const all = [...new Set([...ours(), ...names])]; if (!all.length) throw new Refused('nothing to land');
  const plan = pick(all, opt, (f) => fs.existsSync(path.join(top, f)));
  console.log(`${all.length} file(s); tests: ${[...plan.node, ...plan.gradle, ...plan.spec, plan.unit && `unit ${plan.unit}`].filter(Boolean).join(', ') || 'none'}${opt.look ? `; looked at: ${opt.look}` : ''}`);
  if (plan.no) throw new Refused(plan.no); if (opt.dry) return 0;
  if (names.length) { git(['add', '--', ...names]); if (git(['diff', '--cached', '--name-only']).out.trim()) { const sign = process.env.SQUAD_SIGN ?? 'Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>';
    if (SECRET.test(git(['diff', '--cached']).out)) { git(['reset', '-q', '--', ...names]); throw new Refused('there is a key or token in it: nothing committed'); } git(['commit', '-q', '-m', message, ...(sign ? ['-m', sign] : [])]); } }
  const rebase = () => {   // (an unfinished file that others changed too would come back full of conflict marks)
    const open = git(['diff', '--name-only']).out.split('\n').filter(Boolean), new_ = git(['diff', '--name-only', `HEAD...${up}`]).out.split('\n'), both = open.find((f) => new_.includes(f)); if (both) throw new Refused(`${both} is unfinished here and was changed on the shared branch: commit it or put it aside first. Nothing pushed.`);
    if (git(['merge-base', '--is-ancestor', up, 'HEAD'], { must: false }).ok) return;   // (nothing new there: work that holds merges would be taken apart for nothing)
    const r = git(['rebase', '-q', '--autostash', up], { must: false }); if (!r.ok) { git(['rebase', '--abort'], { must: false });
      if (git(['merge', '-q', '--no-edit', '--autostash', up], { must: false }).ok) return; git(['merge', '--abort'], { must: false });   // (work that holds merges: replayed commit by commit it meets conflicts settled long ago, joined it fits)
      throw new Refused(`it does not fit the newest shared branch, solve it by hand (git rebase ${up}): ${(r.err || r.out).trim().slice(0, 300)}`); } };
  rebase();
  const jobs = []; if (plan.node.length) jobs.push(job('node', process.execPath, ['--test', '--test-reporter=tap', ...plan.node], { cwd: top }));
  if (plan.spec.length) jobs.push(job('web', process.execPath, ['squad/test/check.mjs', '--here', ...plan.spec], { cwd: top }));
  const heavy = async () => { const r = []; if (plan.unit) r.push(await job('unit', 'dotnet', ['test', 'tests/FLACie.Tests', '--filter', plan.unit, '-v', 'q'], { cwd: path.join(top, 'ipodsync') }));   // (one after the other: both take the whole PC)
    if (plan.gradle.length && opt['phone-run']) r.push(await phoneRun(opt['phone-run'], git));
    else if (plan.gradle.length) { const want = `:app:testDebugUnitTest ${plan.gradle.map((g) => `--tests ${g}`).join(' ')}`, f = await job('phone unit', process.execPath, ['squad/test/far.mjs', want], { cwd: top });   // (on the fastest PC that is on; far.mjs ends with 3 when there is none)
      r.push(f.code !== 3 ? f : await job('phone unit', process.platform === 'win32' ? 'cmd' : './gradlew', [...(process.platform === 'win32' ? ['/c', '.\\gradlew.bat'] : []), '-q', ...want.split(' ')], { cwd: path.join(top, 'android') })); }
    return r; };
  const done = [...await Promise.all(jobs), ...await heavy()], red = done.filter((d) => !d.ok);
  if (red.length) throw new Refused(red.map((d) => `RED ${d.name} (${d.s} s), nothing pushed:\n${(d.out.split('\n').filter((l) => /^\s*not ok|FAILED|error|Error|expected|actual|✘/.test(l)).slice(0, 12).join('\n') || d.out.slice(-800))}`).join('\n'));
  for (let i = 0; ; i++) {
    const p = git(['push', '-q', 'origin', `HEAD:${BRANCH}`], { must: false }); if (p.ok) break; if (i === 4) throw new Refused(`could not push: ${p.err.trim().slice(-300)}`);
    git(['fetch', '-q', 'origin', BRANCH]); const was = git(['merge-base', 'HEAD', up]).out.trim(); if (git(['rev-parse', up]).out.trim() === was)   // (from what this work stands on: another folder of this PC may have fetched already)
      throw new Refused(`could not push: ${p.err.trim().slice(-300)}`);
    const theirs = git(['diff', '--name-only', was, up]).out.split('\n').filter(Boolean), same = theirs.filter((f) => all.includes(f)); rebase(); if (same.length) throw new Refused(`${same[0]} was changed by someone else meanwhile: run it again, so the two are tested together`);
  }
  const sha = git(['rev-parse', '--short', 'HEAD']).out.trim(), not = [];
  for (const id of ids) { const r = spawnSync(process.execPath, [path.join(top, 'squad/board/done.mjs'), id, `${sha}, tested, not released yet`], { cwd: top, encoding: 'utf8', windowsHide: true }); if (r.status !== 0) not.push(`${id} stays open: ${(r.stderr || r.stdout).trim().slice(0, 400)}`); }
  console.log(`LANDED ${sha} in ${Math.round((Date.now() - t0) / 1000)} s${done.length ? ` (${done.map((d) => `${d.name} ${d.s} s`).join(', ')})` : ''}${ids.length ? `, closed ${ids.length - not.length} of ${ids.length}` : ''}`); for (const n of not) console.log(n); return not.length ? 1 : 0;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await cli(() => land(process.argv.slice(2)));
