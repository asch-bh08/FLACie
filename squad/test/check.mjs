// The one test command. Prints a few lines, whatever happens inside.
//   node squad/test/check.mjs            what this branch changes: on GitHub's machines (nothing runs here), waits for the answer
//   node squad/test/check.mjs --full --release     every test there (web, unit, phone unit): once, before a phone beta. Not for a website update: what it changes is tested without --full
//   node squad/test/check.mjs --round    the round before a release (4u2): every page, button and an hour of radio beside the live website; start it with --full, it needs about an hour
//   node squad/test/check.mjs --here [spec ...]   on this PC, for quick rounds while writing (at most 6 specs; the web app is rebuilt only when its code changed)
//     --only="part of a test's name"   just those tests of the specs, while repairing one: the whole spec still has to pass before it lands
//     --say   also what the tests printed: their measured numbers
//   node squad/test/check.mjs --walk "smoke-android.mjs" "moves-android.mjs --only 1A"   phone walks on GitHub's machines: up to 6 at once, an emulator each
//   node squad/test/check.mjs --why <run id> [...]   what a run says so far, any account's, tests or walks: how far it is, each red test with its reason (instead of gh run view and its log)
//   node squad/test/check.mjs --runs [branch or commit ...]   the newest runs in a line each, a finished one with its red lines; reads GitHub's public pages, so it also works when the questions of the hour are used up
//   --replace   kill your run that is still going and start this one: only when its commit is known to be broken
//   --no-wait   start it and come back later: the same command again picks the running one up
// A pass is remembered by the code itself: the same code is never tested twice. Exit 0 = passed, 1 = failed, 2 = could not run.
import { createHash } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Refused, cli, gitIn, sleep, takeTurn, withLock } from '../board/lib.mjs';
import { listed, parts, printed, said } from './run-pages.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, '..', '..'), git = gitIn(root), smoke = path.join(root, 'ipodsync/tests/web-smoke');
const args = process.argv.slice(2), flag = (n) => args.includes('--' + n), only = args.find((a) => a.startsWith('--only='))?.slice(7), names = args.filter((a) => !a.startsWith('--')).map((a) => a.trim());
const account = (process.env.SQUAD_ACCOUNT || 'me').replace(/[^a-z0-9_-]/gi, '').slice(0, 20) || 'me', run = path.join(here, '.run', account);
const SLUG = 'asch-bh08/FLACie', AREAS = ['ipodsync', 'android', '.github/workflows'];
const text = (s) => String(s ?? '').replace(/\u001b\[[0-9;]*m/g, '').replace(/\s+/g, ' ').trim();

/** GitHub's public answers; signed in when gh is (more questions an hour), else as anyone. */
async function api(p) {
  const g = spawnSync('gh', ['api', p], { encoding: 'utf8', windowsHide: true, maxBuffer: 32 << 20 }); if (g.status === 0) return JSON.parse(g.stdout);
  const list = /\/actions\/workflows\/([^/]+)\/runs\?branch=([^&]+)/.exec(p);
  const r = await fetch(`https://api.github.com/${p}`, { headers: { accept: 'application/vnd.github+json', 'user-agent': 'check' }, signal: AbortSignal.timeout(20000) }); if (r.status === 403 && list) return { workflow_runs: await listed(SLUG, { file: list[1], branch: decodeURIComponent(list[2]) }) };   // (a run is started and found again without them)
  if (!r.ok) throw new Refused(r.status === 403 && r.headers.get('x-ratelimit-remaining') === '0' ? `GitHub answers no more questions until ${new Date(Number(r.headers.get('x-ratelimit-reset')) * 1000).toTimeString().slice(0, 5)} (60 an hour without gh): build on, look again then` : `GitHub says ${r.status}`, 2); return r.json();
}
async function failures(id, suite = null) {
  const all = parts(suite), jobs = all?.jobs ?? (await api(`repos/${SLUG}/actions/runs/${id}/jobs?per_page=50`)).jobs, out = [], flaky = []; let tests = 0;
  const words = all?.words ?? await Promise.all(jobs.map((j) => api(`repos/${SLUG}/check-runs/${j.id}/annotations?per_page=50`).catch(() => [])));   // (one after another they were 20 s of a chat's waiting, 27 Dec)
  for (const [i, j] of jobs.entries()) {
    const an = words[i];
    for (const a of an) {
      const t = text(a.title), m = text(a.message);
      const n = /(\d+) passed/.exec(m); if (n) tests += Number(n[1]);
      const fl = /(\d+) flaky/.exec(m); if (fl) flaky.push(m.replace(/^.*?flaky/, '').replace(/\d+ passed.*/, '').trim().slice(0, 200));
      // every failed test of this part with its reason (all-failures-reporter.ts): GitHub drops the errors after the tenth
      if (t === 'all failures') { for (const l of String(a.message).split('\n')) { const [k, w = ''] = l.split(' ¦ '); if (k.trim()) out.push({ key: k.trim(), line: `${k.trim()}: ${w}`.slice(0, 260) }); } continue; }
      if (a.annotation_level === 'failure' && !/exit code|Process completed/.test(m)) out.push({ key: !t || t === 'phone walk' ? m.slice(0, 160) : t, line: `${t}: ${m}`.slice(0, 260) });
    }
    if (j.conclusion === 'failure' && !an.some((a) => a.annotation_level === 'failure' && !/exit code|Process completed/.test(a.message))) out.push({ key: `${j.name}`, line: `${j.name}: stopped at "${j.steps.find((s) => s.conclusion === 'failure')?.name}" (no test named)` });
  }
  const seen = new Set(); return { list: out.filter((x) => !seen.has(x.key) && seen.add(x.key)), flaky, tests, all: jobs };
}
const find = async (branch, sha, file = 'test-branch.yml') => (await api(`repos/${SLUG}/actions/workflows/${file}/runs?branch=${encodeURIComponent(branch)}&per_page=10`)).workflow_runs.find((r) => !sha || r.head_sha === sha);

export const busy = (on, kind, now = Date.now()) => `NOT STARTED: your ${kind} run of commit ${on.head_sha.slice(0, 9)} is still going (${Math.round((now - Date.parse(on.run_started_at ?? on.created_at)) / 60000)} min, most take 25 to 50) and starting again would kill it. Read its answer first, keep committing meanwhile, then test everything new in ONE run. Only if that commit is known to be broken: --replace.  ${on.html_url}`;

async function onGitHub() {
  if (git(['status', '--porcelain', '--untracked-files=no', '--', ...AREAS]).out.trim()) throw new Refused('commit your changes first: GitHub tests commits', 2);
  if (flag('full') && !flag('release') && !flag('round')) throw new Refused('every test takes about an hour of GitHub\'s machines: leave --full out and only what this branch changes is tested. Before a phone beta: --full --release');
  const sha = git(['rev-parse', 'HEAD']).out.trim(), kind = flag('full') ? 'full' : 'touched', branch = `test/${account}/${kind}`;
  const code = createHash('sha256').update(kind + AREAS.map((a) => git(['rev-parse', `HEAD:${a}`], { must: false }).out).join()).digest('hex').slice(0, 24), pass = path.join(run, 'passed.json');
  const passed = fs.existsSync(pass) ? JSON.parse(fs.readFileSync(pass, 'utf8')) : {}; if (passed[code]) { console.log(`PASSED before on this very code (${passed[code]})`); return 0; }
  git(['fetch', '-q', 'origin', 'ui/living-sleeve']);
  if (kind === 'touched' && !git(['diff', '--name-only', 'origin/ui/living-sleeve...HEAD', '--', ...AREAS]).out.trim()) { console.log('nothing in the app changed: nothing to test'); return 0; }
  // a run asked to replace the one before starts by the push alone: a PC without gh has 60 questions an hour, and with none left nothing could be started (23 Dec)
  if (flag('replace') && flag('no-wait')) {
    const there = git(['ls-remote', 'origin', `refs/heads/${branch}`]).out.split(/\s/)[0];
    if (there !== sha) git(['push', '-q', '--force', 'origin', `HEAD:refs/heads/${branch}`]);
    console.log(`${there === sha ? 'already started' : 'started'}: https://github.com/${SLUG}/actions?query=branch%3A${encodeURIComponent(branch)}`); return 0;
  }
  let r = await find(branch, sha);
  if (!r && !flag('replace')) { // starting again kills the run before: 116 of 187 runs died like that on 22 Dec, about a day of machine time
    const on = await find(branch); if (on && on.status !== 'completed') throw new Refused(busy(on, kind), 2);
  }
  if (!r) {
    git(['push', '-q', '--force', 'origin', `HEAD:refs/heads/${branch}`]);   // this account's own test branch, nobody works on it
    for (let i = 0; i < 20 && !r; i++) { await sleep(4000); r = await find(branch, sha); }
    if (!r) throw new Refused('GitHub did not start the tests (does the push change ipodsync/ or android/?)', 2);
  }
  if (flag('no-wait')) { console.log(`running: https://github.com/${SLUG}/actions/runs/${r.id}`); if (kind === 'full') console.log('a release? the round beside the live website too: check.mjs --round'); return 0; }
  for (const end = Date.now() + 50 * 60000; r.status !== 'completed'; ) { if (Date.now() > end) throw new Refused(`still running after 50 min: ${r.html_url}`, 2); await sleep(30000); r = await api(`repos/${SLUG}/actions/runs/${r.id}`); }
  const f = await failures(r.id, r.check_suite_node_id), min = Math.round((Date.parse(r.updated_at) - Date.parse(r.run_started_at)) / 60000);
  if (f.flaky.length) console.log(`flaky (passed the second time): ${f.flaky.join(' | ').slice(0, 400)}`);
  if (r.conclusion === 'success') { passed[code] = `${new Date().toISOString().slice(0, 16)}, ${f.tests} browser tests`; fs.mkdirSync(run, { recursive: true }); fs.writeFileSync(pass, JSON.stringify(passed)); console.log(`PASSED ${kind}: ${f.tests} browser tests + unit tests, ${min} min`); return 0; }
  if (r.conclusion !== 'failure') throw new Refused(`the run was ${r.conclusion}: ${r.html_url}`, 2);
  // what already fails on the shared branch is said apart, never hidden
  const main = (await api(`repos/${SLUG}/actions/workflows/web-smoke.yml/runs?branch=ui%2Fliving-sleeve&status=completed&per_page=10`)).workflow_runs.find((x) => ['success', 'failure'].includes(x.conclusion)), old = new Set(main && main.id !== r.id ? (await failures(main.id, main.check_suite_node_id)).list.map((x) => x.key) : []);
  const mine = f.list.filter((x) => !old.has(x.key)), known = f.list.length - mine.length;
  console.log(`FAILED ${kind}: ${mine.length} new, ${known} that already fail on ui/living-sleeve, ${f.tests} passed, ${min} min  ${r.html_url}`);
  for (const x of mine.slice(0, 12)) console.log(`- ${x.line}`); if (mine.length > 12) console.log(`(+${mine.length - 12} more)`);
  return mine.length ? 1 : 0;
}

/** The round before a release, beside what is live now (look.yml). The ship script on the main PC writes the live commit down; elsewhere it is named: --round <commit>. */
async function theRound() {
  const last = path.join(process.env.FLACIE_HANDOFF || 'C:/FLACie-handoff', 'ship-web.last'), live = (names[0] ?? (fs.existsSync(last) ? fs.readFileSync(last, 'utf8') : '')).trim();
  git(['fetch', '-q', 'origin']);
  if (!/^[0-9a-f]{7,40}$/.test(live) || git(['cat-file', '-e', `${live}^{commit}`], { must: false }).ok === false) throw new Refused('name the commit that is live: check.mjs --round <commit>', 2);
  const branch = `look/${account}/${live.slice(0, 9)}`, sha = git(['rev-parse', 'HEAD']).out.trim(), there = git(['ls-remote', 'origin', `refs/heads/${branch}`]).out.split(/\s/)[0];
  if (there !== sha) git(['push', '-q', '--force', 'origin', `HEAD:refs/heads/${branch}`]);   // this account's own test branch
  console.log(`${there === sha ? 'already started' : 'started'}, beside ${live.slice(0, 9)}: https://github.com/${SLUG}/actions?query=branch%3A${encodeURIComponent(branch)}`); return 0;
}

/** Walks of the phone app, each on its own emulator at GitHub. The walks travel in the message of a commit that exists only on walk/<account>. */
async function onEmulators() {
  if (git(['status', '--porcelain', '--untracked-files=no', '--', ...AREAS]).out.trim()) throw new Refused('commit your changes first: GitHub tests commits', 2);
  // (two walks in one pair of quotes ran the first only, the other was taken for its option and the run was green, 26 Dec: each is a walk of its own)
  names.splice(0, names.length, ...names.flatMap((n) => n.trim().split(/(?<!--run)\s+(?=[a-z0-9-]+-android\.mjs)/)));
  if (!names.length || names.length > 6 || names.some((n) => !/^[a-z0-9-]+-android\.mjs( [A-Za-z0-9 ,._=-]*)?$/.test(n) || !fs.existsSync(path.join(root, 'ipodsync/tools/loadtest', n.split(' ')[0])))) throw new Refused('name 1 to 6 walks from ipodsync/tools/loadtest, for example "smoke-android.mjs --only core"', 2);
  const tree = git(['rev-parse', 'HEAD^{tree}']).out.trim(), f = path.join(run, 'walks.json'), id = createHash('sha256').update([tree, ...names].join('\n')).digest('hex').slice(0, 24);
  const old = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : {}; let sha = old[id], r = null;   // the same walks on the same code are never started twice, --replace or not: change something, or read that run
  if (!sha) {
    sha = git(['commit-tree', tree, '-p', 'HEAD', '-m', ['WALK', ...names].join('\n')]).out.trim();
    git(['push', '-q', '--force', 'origin', `${sha}:refs/heads/walk/${account}`]);   // earlier walks go on: nothing cancels them
    fs.mkdirSync(run, { recursive: true }); fs.writeFileSync(f, JSON.stringify({ ...old, [id]: sha }));
    // the push starts it; looking it up first cost a question, and with none left it said "no more questions" as if nothing had started, so it was started twice (23 Dec)
    if (flag('no-wait')) { console.log(`walking: commit ${sha.slice(0, 9)}, https://github.com/${SLUG}/actions/workflows/phone-walk.yml`); return 0; }
  }
  for (let i = 0; i < 20 && !r; i++) { r = await find(`walk/${account}`, sha, 'phone-walk.yml').catch((e) => { if (/404/.test(e.message)) return null; throw e; }); if (!r) await sleep(4000); }
  if (!r) throw new Refused('GitHub did not start the walk', 2);
  if (flag('no-wait') && r.status !== 'completed') { console.log(`walking: ${r.html_url}`); return 0; }
  for (const end = Date.now() + 80 * 60000; r.status !== 'completed'; ) { if (Date.now() > end) throw new Refused(`still walking: ${r.html_url}`, 2); await sleep(30000); r = await api(`repos/${SLUG}/actions/runs/${r.id}`); }
  const bad = (await failures(r.id, r.check_suite_node_id)).list, min = Math.round((Date.parse(r.updated_at) - Date.parse(r.run_started_at)) / 60000);
  console.log(`${r.conclusion === 'success' ? 'PASSED' : 'FAILED'} ${names.length} walk${names.length > 1 ? 's' : ''}, ${min} min  ${r.html_url}`); for (const x of bad.slice(0, 15)) console.log(`- ${x.line}`);
  console.log(`pictures: gh run download ${r.id} -R ${SLUG} -n shots-0 -D <empty folder>`);
  return r.conclusion === 'success' ? 0 : 1;
}

/** The newest runs from the public page: whose, how far, and what a finished one said. */
async function runs() {
  const all = (await listed(SLUG)).filter((r) => !names.length || names.some((n) => r.head_sha.startsWith(n) || r.head_branch.includes(n))).slice(0, names.length ? 8 : 25);
  const words = await Promise.all(all.map((r) => names.length && r.status === 'completed' ? said(SLUG, r.id).catch((e) => [String(e.message)]) : []));
  all.forEach((r, i) => { console.log(`${r.id} ${(r.conclusion ?? r.status).toUpperCase()} ${r.head_sha.slice(0, 7)} ${r.head_branch}, ${r.conclusion ? r.took : `${Math.round((Date.now() - Date.parse(r.created_at)) / 60000)} min`}`); for (const l of words[i].slice(0, 25)) console.log(`   ${l}`); });
  if (!all.length) console.log('no such run among the newest 25'); return 0;
}

/** Any run in a few lines, one still going too: what is red already can be repaired while the rest goes on. */
async function why() {
  // a finished run says the same for ever: kept on this PC (113 runs were asked about 513 times in a day, 27 Dec). Run again there, it has another attempt
  const kept = path.join(run, 'why.json'), had = (() => { try { return JSON.parse(fs.readFileSync(kept, 'utf8')); } catch { return {}; } })();
  if (!names.length || names.some((n) => !/^\d+$/.test(n))) throw new Refused('--why <run id>: the number at the end of the run\'s address', 2);
  let red = 0;
  for (const id of names) {
    let got; try {
      const r = await api(`repos/${SLUG}/actions/runs/${id}`), k = had[id];
      if (k && r.status === 'completed' && k.attempt === r.run_attempt) { for (const l of k.said) console.log(l); red += k.red; continue; }
      got = [r, await failures(id, r.check_suite_node_id)];
    } catch (e) {
      if (!/no more questions/.test(e.message)) throw e;   // the page says less (not which parts are still going), but it always answers
      const l = await said(SLUG, id), bad = l.filter((x) => !/passed, exit 0|^\d+ passed/.test(x)); console.log(`${id}, from its public page (${/until \S+/.exec(e.message)?.[0] ?? ''} no more questions): ${l.length ? '' : 'nothing said yet'}`); for (const x of l.slice(0, 25)) console.log(`- ${x}`); red += bad.length; continue;
    }
    const [r, f] = got, done = f.all.filter((j) => j.status === 'completed'), min = Math.round((Date.parse(r.status === 'completed' ? r.updated_at : new Date().toISOString()) - Date.parse(r.run_started_at)) / 60000);
    const told = [], say = (l) => { told.push(l); console.log(l); };
    say(`${(r.conclusion ?? r.status).toUpperCase()} ${r.head_sha.slice(0, 9)} on ${r.head_branch}, ${min} min, ${done.length} of ${f.all.length} parts done, ${f.tests} passed`);
    const going = f.all.filter((j) => j.status !== 'completed').map((j) => j.name.replace(/^run \/ /, '')); if (going.length) say(`still going: ${going.join(', ').slice(0, 300)}`);
    if (f.flaky.length) say(`flaky (passed the second time): ${f.flaky.join(' | ').slice(0, 400)}`);
    for (const x of f.list.slice(0, 25)) say(`- ${x.line}`); red += f.list.length;
    if (r.status === 'completed' && !going.length) { had[id] = { attempt: r.run_attempt, red: f.list.length, said: told }; fs.mkdirSync(run, { recursive: true }); fs.writeFileSync(kept, JSON.stringify(Object.fromEntries(Object.entries(had).slice(-300)))); }
  }
  return red ? 1 : 0;
}

/** The name of the test when this line of Playwright's list says one failed (✘, or x on Windows), else null. */
const failedLine = (l) => /^\s*(?:✘|x)\s+\d+\s+(.*)/.exec(l.replace(/\u001b\[[0-9;]*[A-Za-z]/g, ''))?.[1] ?? null;
const port = () => new Promise((ok, no) => { const s = net.createServer(); s.on('error', no); s.listen(0, '127.0.0.1', () => { const { port: p } = s.address(); s.close(() => ok(p)); }); });
/** The web app's code as it is on disk now, committed or not. */
function codeHash() {
  const h = createHash('sha256').update(git(['rev-parse', 'HEAD:ipodsync/src']).out), dirty = git(['status', '--porcelain', '--', 'ipodsync/src']).out; h.update(dirty);
  for (const l of dirty.split('\n').filter(Boolean)) { const f = path.join(root, l.slice(3).replace(/^"|"$/g, '')); if (fs.existsSync(f) && fs.statSync(f).isFile()) h.update(fs.readFileSync(f)); }
  return h.digest('hex');
}
async function onThisPC() {
  let specs = names.map((n) => n.endsWith('.spec.ts') ? n : `${n}.spec.ts`);
  if (!specs.length) specs = spawnSync(process.execPath, [path.join(root, 'ipodsync/tools/fit/affected-specs.mjs')], { cwd: root, encoding: 'utf8' }).stdout.trim().split(' ').filter(Boolean);
  if (!specs.length) { console.log('no web page touched: nothing to test here'); return 0; }
  if (specs.length > 6) throw new Refused(`${specs.length} specs: too many for this PC. Commit and run check.mjs without --here`, 2);
  for (const s of specs) if (!/^[\w.-]+$/.test(s) || !fs.existsSync(path.join(smoke, s))) throw new Refused(`no such spec: ${s}`, 2);
  return withLock(path.join(git(['rev-parse', '--absolute-git-dir']).out.trim(), 'squad-check.lock'), () => takeTurn(async () => {
    // a server left behind by an older run keeps its files open, and nothing could be built over them (23 Dec): then the second folder is used
    const held = (d) => { try { fs.closeSync(fs.openSync(path.join(smoke, d, 'FLACie.Server.dll'), 'r+')); return false; } catch (e) { return e.code !== 'ENOENT'; } };
    const pub = ['.pub-smoke', '.pub-smoke-2'].find((d) => !held(d)); if (!pub) throw new Refused('both build folders are held by a server that still runs', 2);
    const stamp = path.join(smoke, pub, '.code-hash'), code = codeHash(), t0 = Date.now();
    // a new worktree or another PC (accounts move, 4k1) has no Playwright yet: it was only noticed after the whole build (24 Dec). Put there first, the locked versions
    const lock = createHash('sha256').update(fs.readFileSync(path.join(smoke, 'package-lock.json'))).digest('hex'), had = path.join(smoke, 'node_modules/.lock-hash');
    if (!fs.existsSync(path.join(smoke, 'node_modules/@playwright/test/cli.js')) || (fs.existsSync(had) && fs.readFileSync(had, 'utf8') !== lock)) {
      const npm = (c) => spawnSync(c, { cwd: smoke, encoding: 'utf8', windowsHide: true, shell: true }), r = npm('npm ci --no-audit --no-fund'); if (r.status !== 0) throw new Refused(`npm ci failed: ${text(r.stderr || r.stdout).slice(-300)}`, 2);
      const b = npm('npx playwright install chromium'); if (b.status !== 0) throw new Refused(`the browser could not be put there: ${text(b.stderr || b.stdout).slice(-300)}`, 2);
      fs.writeFileSync(had, lock);
    }
    if (!fs.existsSync(stamp) || fs.readFileSync(stamp, 'utf8') !== code) {
      fs.rmSync(stamp, { force: true }); const b = spawnSync('dotnet', ['publish', '../../src/FLACie.Server', '-c', 'Release', '-o', pub, '--nologo', '-v', 'q'], { cwd: smoke, encoding: 'utf8', windowsHide: true });
      if (b.status !== 0) { console.log('FAILED to build:'); for (const l of [...new Set(b.stdout.split('\n').filter((l) => /error/.test(l)).map((l) => text(l).replace(/ \[.*$/, '')))].slice(0, 8)) console.log(`- ${l.slice(0, 260)}`); return 1; }
      fs.writeFileSync(stamp, code);
    }
    const answer = path.join(os.tmpdir(), `check-here-${process.pid}.json`), built = Date.now() - t0, env = { ...process.env, SMOKE_PREBUILT: '1', SMOKE_PUB: pub, MOCK_PORT: String(await port()), WEB_PORT: String(await port()), PLAYWRIGHT_JSON_OUTPUT_NAME: answer, FORCE_COLOR: '0' };
    const p = spawn(process.execPath, [path.join(smoke, 'node_modules/@playwright/test/cli.js'), 'test', ...specs, ...(only ? ['--grep', only] : []), '--reporter=list,json', '--retries=0'], { cwd: smoke, env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', err = '', rest = ''; const said = Date.now();
    // a failed test is said at once, with how far the run is (25 Dec: one spec of real listening takes ten minutes, and a red test in its sixth was only known at the end)
    p.stdout.setEncoding('utf8').on('data', (d) => { out += d; const l = (rest + d).split('\n'); rest = l.pop(); for (const x of l) { const m = failedLine(x); if (m) console.log(`FAILED already, after ${Math.round((Date.now() - said) / 1000)} s (the rest goes on): ${text(m).slice(0, 200)}`); } }); p.stderr.setEncoding('utf8').on('data', (d) => err += d); await new Promise((ok) => p.on('close', ok));
    let j; try { j = JSON.parse(fs.readFileSync(answer, 'utf8')); fs.rmSync(answer, { force: true }); } catch { throw new Refused(`the tests did not start: ${text(err || out).slice(-400)}`, 2); }
    const bad = []; const walk = (s, f) => { for (const q of s.specs ?? []) if (!q.ok) bad.push(`${q.file}:${q.line} ${q.title}: ${text(q.tests[0]?.results.at(-1)?.error?.message).slice(0, 1200)}`); for (const c of s.suites ?? []) walk(c, f); }; for (const s of j.suites ?? []) walk(s);
    for (const e of j.errors ?? []) bad.push(text(e.message).slice(0, 300));
    console.log(`${bad.length ? 'FAILED' : 'PASSED'} here: ${j.stats.expected} passed, ${j.stats.unexpected} failed, ${j.stats.skipped} skipped (${specs.length} specs, ${Math.round((Date.now() - t0) / 1000)} s${built > 2000 ? `, ${Math.round(built / 1000)} s of it building` : ''})`);
    if (flag('say')) for (const l of printed(j).slice(0, 25)) console.log(`  ${l}`);
    for (const b of bad.slice(0, 10)) console.log(`- ${b}`); return bad.length ? 1 : 0;
  }), 60 * 60000);
}
if (flag('help')) { console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(0, 13).filter((l) => l.startsWith('//')).map((l) => l.slice(3)).join('\n')); process.exit(0); }   // (it started a whole run, 24 Dec)
await cli(() => flag('runs') ? runs() : flag('why') ? why() : flag('here') ? onThisPC() : flag('walk') ? onEmulators() : flag('round') ? theRound() : onGitHub());
