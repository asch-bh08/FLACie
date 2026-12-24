// What the Hub's Tools room may start on this PC (4h1). A fixed list: each tool is one script of this repo with arguments from a list this PC makes itself, never words from outside.
// board-op.mjs passes the Hub's order on: {op:'tool', do:'start'|'look'|'stop', run:<uuid>, tool, args}. The answer is one short line of JSON (the runner keeps 500 characters).
//   start: a program of its own does the work, so the runner is not held up. One at a time per tool, with a time limit.
//   look:  how it stands. While somebody asks, board-read.mjs hands the whole result over (results()), the picture too.
// There is no tool that releases anything.
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { PAGES } from '../../ipodsync/tools/fit/pages.mjs';
import { REPO, Refused, gitIn, sleep } from './lib.mjs';

const MIN = 60_000, UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/, WIN = process.platform === 'win32', SELF = fileURLToPath(import.meta.url);
const WEB = ['/', '/search', '/library', '/songs', '/albums', '/artists', '/playlist', '/playlists', '/favorites', '/radio', '/charts', '/recent', '/devices', '/settings'];
const PHONE = ['home', 'songs', 'albums', 'album', 'artists', 'artist', 'shelves', 'playlist', 'liked', 'library', 'search', 'devices', 'settings', 'menu', 'playing', 'albumplaying', 'audiotest', 'visuals', 'signin'];
/** args: which list each argument comes from. run: the script and its arguments, one by one, never a line for a shell. */
export const TOOLS = {
  'page-test': { minutes: 30, args: { spec: 'specs' }, run: (a) => ['squad/test/check.mjs', '--here', a.spec] },
  'size-check': { minutes: 45, args: { page: 'fit' }, run: (a, dir) => ['ipodsync/tools/fit/fit.mjs', '--web-only', '--no-shots', '--pages', a.page, '--out', path.join(dir, 'fit')] },
  'web-picture': { minutes: 20, args: { page: 'web', size: 'sizes' }, run: (a, dir) => ['squad/shots/web-shot.mjs', '--page', a.page, '--size', a.size, '--out', path.join(dir, 'pic.jpg')] },
  'phone-picture': { minutes: 20, args: { page: 'phone' }, run: (a, dir) => ['squad/shots/phone-shot.mjs', '--page', a.page, '--out', path.join(dir, 'pic.jpg')] },
  'phone-walk': { minutes: 95, args: { walk: 'walks' }, run: (a) => ['squad/test/check.mjs', '--walk', a.walk] },
  versions: { minutes: 110, args: {}, run: () => ['squad/board/tools.mjs', 'versions'] },
};
const files = (dir, re) => { try { return fs.readdirSync(dir).map((f) => re.exec(f)?.[1]).filter(Boolean).sort(); } catch { return []; } };
/** Everything that may be chosen, as it is on this PC now. */
export const choices = (repo = REPO) => ({
  specs: files(path.join(repo, 'ipodsync/tests/web-smoke'), /^([\w.-]{1,80})\.spec\.ts$/), walks: files(path.join(repo, 'ipodsync/tools/loadtest'), /^([a-z0-9-]{1,60}-android\.mjs)$/).filter((f) => f !== 'run-android.mjs'),
  fit: PAGES.map((p) => p.id), web: WEB, phone: PHONE, sizes: ['phone', 'desktop'],
});
/** The checked order, or Refused. */
export function checked(tool, args, repo = REPO) {
  if (typeof tool !== 'string' || !Object.hasOwn(TOOLS, tool)) throw new Refused('that tool is not on the list'); const t = TOOLS[tool], keys = Object.keys(t.args), all = choices(repo);
  if (!args || typeof args !== 'object' || Array.isArray(args) || Object.keys(args).length !== keys.length) throw new Refused('those choices do not fit this tool');
  for (const k of keys) if (!Object.hasOwn(args, k) || typeof args[k] !== 'string' || !all[t.args[k]].includes(args[k])) throw new Refused('that choice is not on the list');
  return t;
}
const base = (repo) => path.join(repo, 'squad/test/.run/hub-tools'), dirOf = (tool, repo) => path.join(base(repo), tool), stateFile = (tool, repo) => path.join(dirOf(tool, repo), 'run.json');
// The run and whoever asks after it touch the same file at once; Windows refuses the later one for a moment, so it tries again.
const again = (fn) => { for (let i = 0; ; i++) try { return fn(); } catch (e) { if (i >= 80 || !['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) throw e; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25); } };
const load = (tool, repo) => { try { return JSON.parse(again(() => fs.readFileSync(stateFile(tool, repo), 'utf8'))); } catch { return null; } };
const save = (s, repo) => { const f = stateFile(s.tool, repo); fs.writeFileSync(`${f}.${process.pid}`, JSON.stringify(s)); again(() => fs.renameSync(`${f}.${process.pid}`, f)); };
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
const going = (s) => s?.state === 'running' && (s.pid ? alive(s.pid) : Date.now() - s.at < 60_000) && Date.now() - s.at < (TOOLS[s.tool].minutes + 5) * MIN;
/** The programs a run started, and theirs. Only ever the number this file wrote down itself, while that run is going. */
function end(pid) { if (!pid) return; if (WIN) spawnSync('taskkill', ['/T', '/F', '/PID', String(pid)], { windowsHide: true }); else try { process.kill(-pid, 'SIGKILL'); } catch { /* gone */ } }
const said = (s, repo) => { try { return fs.readFileSync(path.join(dirOf(s.tool, repo), 'out.txt'), 'utf8').replace(/\u001b\[[0-9;]*m/g, '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean); } catch { return []; } };
// No full paths of this PC in what is shown.
const tidy = (l, repo) => l.replaceAll('\\', '/').replaceAll(repo.replaceAll('\\', '/'), '').replace(/\b[A-Za-z]:\/[^\s"')]*\/([^\s/"')]+)/g, '$1');

export function toolOp(o, repo = REPO) {
  if (!UUID.test(o?.run ?? '')) throw new Refused('bad run');
  if (o.do === 'start') {
    checked(o.tool, o.args, repo); const old = load(o.tool, repo); if (old?.run === o.run) return { ok: true, run: o.run, state: old.state }; if (going(old)) throw new Refused('it is running already');
    const d = dirOf(o.tool, repo); fs.rmSync(d, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 }); fs.mkdirSync(d, { recursive: true }); const s = { run: o.run, tool: o.tool, args: o.args, at: Date.now(), state: 'running' }; save(s, repo);
    const c = spawn(process.execPath, [SELF, 'work', o.tool], { cwd: repo, detached: true, stdio: 'ignore', windowsHide: true, env: cleanEnv(repo) }); c.on('error', () => {}); c.unref(); return { ok: true, run: o.run, state: 'running' };
  }
  const s = Object.keys(TOOLS).map((t) => load(t, repo)).find((x) => x?.run === o.run); if (!s) throw new Refused('that run is not on this PC any more');
  if (o.do === 'stop') { if (going(s)) { end(s.child); end(s.pid); save({ ...s, state: 'stopped', end: Date.now() }, repo); } }
  else if (o.do !== 'look') throw new Refused('start, look or stop'); else if (s.state === 'running' && !going(s)) { const last = load(s.tool, repo); if (last?.run === s.run && last.state === 'running' && !going(last)) save({ ...last, state: 'failed', end: Date.now(), why: 'It ended without an answer.' }, repo); } // read once more: it may have finished just now
  const n = load(s.tool, repo) ?? s; if (n.state !== 'running') { n.asked = Date.now(); save(n, repo); }
  return { ok: true, run: n.run, state: n.state, secs: Math.round(((n.end ?? Date.now()) - n.at) / 1000), line: (n.why ?? tidy(said(n, repo).at(-1) ?? '', repo)).slice(0, 200) };
}
/** Neither this PC's key to the Hub nor anybody's sign-in goes along. */
export function cleanEnv(repo, env = process.env) { const e = { ...env, SQUAD_ACCOUNT: 'hub', SQUAD_REPO: repo, FORCE_COLOR: '0' }; for (const k of Object.keys(e)) if (/^(CLAUDE|ANTHROPIC)/i.test(k) || ['SQUAD_RUNNER_CONFIG', 'SQUAD_SHOT_DIR', 'SQUAD_MAIN'].includes(k)) delete e[k]; return e; }
/** What finished and was asked about in the last two minutes: the Hub keeps asking until it has it. */
export function results(repo = REPO) {
  return Object.keys(TOOLS).map((t) => load(t, repo)).filter((s) => s && s.state !== 'running' && Date.now() - (s.asked ?? 0) < 2 * MIN).map((s) => {
    let jpg = null; try { const b = fs.readFileSync(path.join(dirOf(s.tool, repo), 'pic.jpg')); if (s.state === 'done' && b.length < 1e6) jpg = b.toString('base64'); } catch { /* no picture */ }
    return { run: s.run, state: s.state, text: [...(s.why ? [s.why] : []), ...said(s, repo).slice(-40).map((l) => tidy(l, repo).slice(0, 300))].join('\n').slice(-4000), ...(jpg && { jpg }) };
  });
}

async function work(tool, repo = REPO) {
  const s = load(tool, repo), t = checked(tool, s.args, repo), dir = dirOf(tool, repo); s.pid = process.pid; save(s, repo);
  const fd = fs.openSync(path.join(dir, 'out.txt'), 'w'), c = spawn(process.execPath, t.run(s.args, dir), { cwd: repo, stdio: ['ignore', fd, fd], windowsHide: true, detached: !WIN, env: cleanEnv(repo) }); let late = false; s.child = c.pid; save(s, repo);
  const timer = setTimeout(() => { late = true; end(c.pid); }, t.minutes * MIN), code = await new Promise((ok) => { c.on('error', () => ok(2)); c.on('close', ok); }); clearTimeout(timer); fs.closeSync(fd); fs.rmSync(path.join(dir, 'fit'), { recursive: true, force: true, maxRetries: 3, retryDelay: 200 }); // a build of a few hundred MB
  if (load(tool, repo)?.run === s.run && load(tool, repo).state === 'running') save({ ...s, state: code === 0 ? 'done' : 'failed', end: Date.now(), ...(late && { why: `Stopped after ${t.minutes} minutes, its time limit.` }) }, repo);
}
/** The two versions named in .github/workflows/before-after.yml, measured in turns on GitHub's machine: the benchmark of docs/BENCHMARKS.md, started again on the newest code. */
async function versions(repo = REPO) {
  const git = gitIn(repo), from = 'refs/remotes/origin/ui/living-sleeve'; git(['fetch', '-q', 'origin', `+refs/heads/ui/living-sleeve:${from}`]); const sha = git(['rev-parse', from]).out.trim(), gh = (...a) => spawnSync('gh', a, { cwd: repo, encoding: 'utf8', windowsHide: true, maxBuffer: 32 << 20 });
  git(['push', '-q', '--force', 'origin', `${sha}:refs/heads/bench/hub`]); console.log('Started on GitHub: about 45 minutes'); let r = null; // a branch of its own, nobody works on it; only a commit that is public already
  for (let i = 0; i < 105; i++) { const l = gh('run', 'list', '--branch', 'bench/hub', '--commit', sha, '--workflow', 'before-after.yml', '-L', '1', '--json', 'databaseId,status,conclusion,url'); r = l.status === 0 ? JSON.parse(l.stdout)[0] : r; if (r?.status === 'completed') break; if (!r && i > 5) throw new Refused('GitHub did not start it'); await sleep(MIN); }
  if (r?.status !== 'completed') throw new Refused('GitHub is still measuring'); console.log(`${r.conclusion === 'success' ? 'Measured' : 'Ended'}: ${r.url}`);
  const to = path.join(dirOf('versions', repo), 'numbers'), d = gh('run', 'download', String(r.databaseId), '-n', 'web', '-D', to); if (d.status !== 0) throw new Refused('there are no numbers in it');
  const j = JSON.parse(fs.readFileSync(path.join(to, 'before-after.json'), 'utf8')); for (const l of compared(j)) console.log(l); return r.conclusion === 'success' ? 0 : 1;
}
const mid = (a) => { const s = [...a].sort((x, y) => x - y); return (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2; }, num = (v) => (v >= 100 ? String(Math.round(v)) : v.toFixed(1));
/** One line per number: before, after, and better or worse only when the two spreads do not touch. */
export const compared = (j) => Object.keys(j.before ?? {}).filter((k) => j.before[k]?.length && j.after?.[k]?.length).map((k) => { const b = j.before[k], a = j.after[k]; return `${k}: ${num(mid(b))} before, ${num(mid(a))} after, ${Math.max(...a) < Math.min(...b) ? 'better' : Math.min(...a) > Math.max(...b) ? 'worse' : 'no clear difference'}`; });

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const [cmd, tool] = process.argv.slice(2);
  try { if (cmd === 'work' && Object.hasOwn(TOOLS, tool ?? '')) await work(tool); else if (cmd === 'versions') process.exitCode = await versions(); else console.log(JSON.stringify(choices())); } catch (e) { console.log(e.message); process.exitCode = 1; }
}
