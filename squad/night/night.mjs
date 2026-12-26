// Small jobs for a model on this PC, at night, while nobody uses it (4l5). README.md beside this file says how.
//   node squad/night/night.mjs run | report | read <job> | keep <job> | drop <job>   [--config <settings.json>]
import { spawn, execFile, execFileSync } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { allowed, put, read } from './guard.mjs'; import { ask, local, unload } from './model.mjs'; import { Person } from './person.mjs';

const HERE = import.meta.dirname, WIN = process.platform === 'win32', MIN = 60000, tokens = (s) => Math.ceil(String(s).length / 4), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const NEW = 'new', ONCE = 'tried once', PASSED = 'passed', CLAUDE = 'to Claude';

export function settings(file = process.env.SQUAD_NIGHT_CONFIG, env = process.env) {
  const c = { from: '01:00', to: '07:00', quietMinutes: 20, tryMinutes: 30, checkMinutes: 5, maxCpu: 40, maxGpu: 15, repo: path.join(HERE, '..', '..'), jobs: path.join(HERE, 'jobs'), stateDir: path.join(os.homedir(), '.squad-night'), ...(file ? JSON.parse(fs.readFileSync(file, 'utf8')) : {}) };
  if (env.SQUAD_NIGHT_URL) c.url = env.SQUAD_NIGHT_URL; if (env.SQUAD_NIGHT_MODEL) c.model = env.SQUAD_NIGHT_MODEL;
  for (const t of [c.from, c.to]) if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(t)) throw new Error(`Not a time: ${t}`);
  return c;
}
/** The night a moment belongs to, named after the evening it began; null by day. */
export function night(cfg, at) {
  const d = new Date(at), m = d.getHours() * 60 + d.getMinutes(), [a, b] = [cfg.from, cfg.to].map((t) => t.split(':').reduce((h, x) => h * 60 + Number(x), 0));
  if (!(a < b ? m >= a && m < b : m >= a || m < b)) return null;
  const e = new Date(d); if (m < 720) e.setDate(e.getDate() - 1); return `${e.getFullYear()}-${String(e.getMonth() + 1).padStart(2, '0')}-${String(e.getDate()).padStart(2, '0')}`;
}

// ---------- the jobs: written in jobs/<name>.json, and once met a folder of their own in the state folder, with state, numbers and answers ----------
const home = (cfg, id) => path.join(cfg.stateDir, 'jobs', id), save = (cfg, j) => { const f = path.join(home(cfg, j.id), 'job.json'); fs.mkdirSync(home(cfg, j.id), { recursive: true }); fs.writeFileSync(`${f}.new`, JSON.stringify(j, null, 1)); fs.renameSync(`${f}.new`, f); };
export function jobs(cfg) {
  const had = (id) => { try { return JSON.parse(fs.readFileSync(path.join(home(cfg, id), 'job.json'), 'utf8')); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } }, all = new Map();
  for (const f of fs.readdirSync(cfg.jobs).filter((x) => /^[\w-]+\.json$/.test(x)).sort()) {
    const id = f.slice(0, -5), old = had(id); if (old?.tries.length) { all.set(id, old); continue; }   // begun: it stays as it was; a changed job gets a new name
    const text = fs.readFileSync(path.join(cfg.jobs, f), 'utf8'), { prompt, file, check, read, tests, breaks } = JSON.parse(text);
    const j = { id, prompt, file, check, read: read ?? [], tests, breaks, state: old?.state === CLAUDE ? CLAUDE : NEW, why: old?.why, tries: [], stops: old?.stops ?? 0, written: tokens(text) }; all.set(id, j); if (JSON.stringify(j) !== JSON.stringify(old)) save(cfg, j);
  }
  try { for (const id of fs.readdirSync(path.join(cfg.stateDir, 'jobs')).sort()) if (!all.has(id)) { const j = had(id); if (j?.tries.length) all.set(id, j); } } catch { /* the first time */ }
  return [...all.values()];
}

const git = (cwd, ...a) => execFileSync('git', a, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 32 << 20 });
/** "path" = the whole file, "path#name" = that one exported function with the comment above it. From the commit, so never a file outside the repo. */
export function source(repo, what) {
  const [file, name] = what.split('#'), text = git(repo, 'show', `HEAD:${file}`); if (!name) return text;
  const l = text.split(/\r?\n/), i = l.findIndex((x) => new RegExp(`^export (async )?(function|const) ${name}\\b`).test(x)); if (i < 0) throw new Error(`${name} is not in ${file}`);
  let a = i; while (a > 0 && /^(\/\*\*|\/\/| \*)/.test(l[a - 1])) a--; let b = i; if (/\{$/.test(l[i])) while (b < l.length - 1 && !/^\}/.test(l[b])) b++; return l.slice(a, b + 1).join('\n');
}
const ask1 = (j, code) => `${j.prompt}\n\nWrite the file ${j.file}. Answer with exactly this and nothing else: the line\nFILE: ${j.file}\nand then one block of code (\`\`\`) with the whole file.${j.tests ? `
Rules: plain JavaScript for Node 22, "import test from 'node:test'" and "import assert from 'node:assert/strict'", and the functions from ${j.tests} by a relative path. Import nothing else, copy no code from it, start and read nothing. The code is right as it is: work out by hand what it gives. A checker breaks the code in several places (limits, signs, order, rounding, what is left out), and the test must turn red each time. Short names in plain English.` : ''}\n\n${code}`;

/** Runs the job's own check in the throw-away copy, without anything secret in its surroundings. */
function check(cfg, j, dir, signal) {
  return new Promise((done) => {
    const [cmd, ...args] = j.check, keep = ['PATH', 'Path', 'SystemRoot', 'TEMP', 'TMP', 'TMPDIR', 'LANG'], env = Object.fromEntries(keep.filter((k) => process.env[k]).map((k) => [k, process.env[k]]));
    const c = spawn(cmd === 'node' ? process.execPath : cmd, args, { cwd: dir, env: { ...env, NIGHT_JOB: path.join(home(cfg, j.id), 'job.json') }, windowsHide: true, detached: !WIN, stdio: ['ignore', 'pipe', 'pipe'] }); let out = '', late = false;
    const kill = () => { if (!c.pid) return; if (WIN) execFile('taskkill', ['/T', '/F', '/PID', String(c.pid)], () => {}); else try { process.kill(-c.pid, 'SIGKILL'); } catch { /* gone already */ } };
    const t = setTimeout(() => { late = true; kill(); }, cfg.checkMinutes * MIN), end = (code, more = '') => { clearTimeout(t); signal.removeEventListener('abort', kill); done({ code, out: late ? 'The check took too long.' : (out + more).trim().slice(-3000) }); };
    for (const s of [c.stdout, c.stderr]) s.on('data', (d) => { out = (out + d).slice(-20000); }); signal.addEventListener('abort', kill); if (signal.aborted) kill();
    c.on('error', (e) => end(2, e.message)); c.on('close', (code) => end(late ? 1 : code ?? 1));
  });
}
const clean = (cfg) => { const w = path.join(cfg.stateDir, 'work'); try { git(cfg.repo, 'worktree', 'remove', '--force', w); } catch { /* there was none */ } fs.rmSync(w, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); git(cfg.repo, 'worktree', 'prune'); return w; };

/** One try. {ok, error} counts; {stopped} (somebody came back) does not; {wrong} = the job itself is no good. A server that is not there throws. */
async function once(cfg, j, signal, now) {
  const t0 = now(), t = { at: new Date(t0).toISOString(), night: night(cfg, t0), seconds: 0, in: 0, out: 0, answer: 0, ok: false, error: null }, over = AbortSignal.timeout(cfg.tryMinutes * MIN);
  let a = null, code = null; const done = (o) => { t.seconds = Math.round((now() - t0) / 1000); return { t, a, code, ...o }; }, failed = (e) => { t.error = String(e).slice(0, 3000); return done({}); };
  let msgs; try { allowed(j.file); if (!Array.isArray(j.check) || !j.check.length || !j.prompt) throw new Error('a job needs a prompt, a file and a check'); const texts = j.read.map((r) => `--- ${r.split('#')[0]}\n${source(cfg.repo, r)}`).join('\n\n'); j.context = tokens(texts); msgs = [{ role: 'user', content: ask1(j, texts) }]; } catch (e) { return { wrong: e.message.split('\n')[0] }; }
  if (j.tries.length) msgs.push({ role: 'assistant', content: fs.readFileSync(path.join(home(cfg, j.id), 'answer-1.txt'), 'utf8') || '(no answer)' }, { role: 'user', content: `That did not pass:\n${j.tries[0].error}\n\nAnswer again in the same form, with the whole file put right.` });
  try { a = await ask(cfg, msgs, AbortSignal.any([signal, over])); } catch (e) { if (signal.aborted) return { stopped: true }; if (over.aborted) return failed('It took too long to answer. Think shorter.'); throw e; }
  Object.assign(t, { in: a.in, out: a.out }); if (a.cut) return failed('The answer was cut off: it was too long.');
  try { code = read(a.text, j.file); } catch (e) { return failed(e.message); }
  t.answer = tokens(code); const dir = clean(cfg);
  try {
    fs.mkdirSync(cfg.stateDir, { recursive: true }); git(cfg.repo, 'worktree', 'add', '-q', '--detach', dir, 'HEAD');
    try { put(dir, j.file, code); } catch (e) { return { wrong: e.message }; }
    const r = await check(cfg, j, dir, signal); if (signal.aborted) return { stopped: true }; if (r.code === 2) return { wrong: r.out };
    const more = git(dir, 'status', '--porcelain', '-uall', '--ignored').split('\n').filter((l) => l && l.slice(3) !== j.file);
    if (more.length) return failed(`Refused: more than ${j.file} was changed.`);
    if (r.code !== 0) return failed(r.out || 'The check said no.'); t.ok = true; return done({});
  } finally { clean(cfg); }
}

/** Takes the jobs in turn until none is left or the night is over. `person` has away() and load(since). */
export async function run(cfg, { person, now = Date.now, say = console.log, wait = sleep, poll = 1000, signal = new AbortController().signal } = {}) {
  local(cfg.url); if (!cfg.model) throw new Error('No model named: set "model" in the settings or SQUAD_NIGHT_MODEL.');
  const rel = path.relative(fs.realpathSync(cfg.repo), path.resolve(cfg.stateDir)); if (!rel.startsWith('..') && !path.isAbsolute(rel)) throw new Error('The state folder must lie outside the repo.');
  const free = () => { const s = person.away(); return !!night(cfg, now()) && s !== null && s >= cfg.quietMinutes * 60; }; let used = 0, warm = false, began = null, told = '';
  const tell = (s) => { if (s !== told) say(told = s); }, cool = async () => { if (warm) { warm = false; await unload(cfg); } };
  try {
    while (!signal.aborted) {
      const all = jobs(cfg), j = all.find((x) => x.state === ONCE) ?? all.find((x) => x.state === NEW); if (!j) { say('No job is left.'); break; }
      const tonight = night(cfg, now()); if (began && tonight !== began) { say('The night is over.'); break; }
      if (!free()) { await cool(); tell(!tonight ? `Waiting for ${cfg.from}.` : person.away() === null ? 'It cannot be told whether somebody uses this PC, so nothing runs.' : 'Somebody uses this PC: waiting.'); await wait(poll * 10); continue; }
      const l = person.load(used); if (!l || l.cpu > cfg.maxCpu || l.gpu > cfg.maxGpu) { if (l) { await cool(); tell('This PC is busy with something else: waiting.'); } await wait(poll * 3); continue; }
      began = tonight; const stop = new AbortController(), t = setInterval(() => { if (signal.aborted || !free()) stop.abort(); }, poll); tell(`${j.id}: try ${j.tries.length + 1}`); warm = true;
      let r; try { r = await once(cfg, j, stop.signal, now); } finally { clearInterval(t); used = now(); }
      if (r.stopped) { j.stops++; save(cfg, j); await cool(); say(`${j.id}: stopped, the PC is wanted.`); continue; }
      if (r.wrong) { j.state = CLAUDE; j.why = `the job itself: ${r.wrong}`; save(cfg, j); say(`${j.id}: ${j.why}`); continue; }
      fs.writeFileSync(path.join(home(cfg, j.id), `answer-${j.tries.length + 1}.txt`), r.a?.text ?? ''); if (r.t.ok) fs.writeFileSync(path.join(home(cfg, j.id), 'passed.txt'), r.code);
      j.tries.push(r.t); j.state = r.t.ok ? PASSED : j.tries.length < 2 ? ONCE : CLAUDE; if (j.state === CLAUDE) j.why = 'two tries did not pass'; save(cfg, j); say(`${j.id}: ${j.state} (${r.t.seconds} s)`);
    }
  } finally { await cool(); }
}

// ---------- what it was worth ----------
// Counted in tokens Claude reads; a token it writes counts as five, as in its price. A step of a chat (a command and its answer) counts as 1,000.
// Doing a job itself = reading the same code, writing the same file, three steps. Its thinking and its own mistakes are left out, so the saving is rather too low.
const WRITE = 5, STEP = 1000;
export function worth(all) {
  const ended = all.filter((j) => j.state === PASSED || j.state === CLAUDE), passed = ended.filter((j) => j.state === PASSED), kept = passed.filter((j) => j.verdict === 'kept'), last = (j) => j.tries.at(-1).answer, sum = (l, f) => l.reduce((n, j) => n + f(j), 0), tries = all.flatMap((j) => j.tries);
  const seen = passed.filter((j) => j.verdict), saved = sum(kept, (j) => (j.context ?? 0) + WRITE * last(j) + 3 * STEP), wrote = sum(ended, (j) => WRITE * j.written), reading = sum(seen, (j) => last(j) + 2 * STEP), nights = new Set(tries.map((t) => t.night)).size, waiting = passed.length - seen.length;
  const verdict = nights < 3 ? `too early: ${nights} of 3 nights` : waiting ? `not yet: ${waiting} passed ${waiting === 1 ? 'answer waits' : 'answers wait'} to be read` : saved > wrote + reading ? 'keep' : 'drop';
  return { nights, passed: passed.length, first: passed.filter((j) => j.tries.length === 1).length, claude: ended.length - passed.length, open: all.length - ended.length, kept: kept.length, dropped: seen.length - kept.length, waiting, stops: sum(all, (j) => j.stops), minutes: Math.round(sum(tries, (t) => t.seconds) / 60) || 0, in: sum(tries, (t) => t.in), out: sum(tries, (t) => t.out), saved, wrote, reading, verdict };
}
export function report(all) {
  const w = worth(all), by = new Map(), k = (n) => n.toLocaleString('en-US'); for (const j of all) for (const [i, t] of j.tries.entries()) { const n = by.get(t.night) ?? { passed: 0, claude: 0, tries: 0 }; n.tries++; if (t.ok) n.passed++; else if (i === 1) n.claude++; by.set(t.night, n); }
  return [...[...by].sort().map(([d, n]) => `Night of ${d}: ${n.passed} passed, ${n.claude} to Claude, ${n.tries} tries`),
    `Jobs: ${w.passed} passed (${w.first} the first time), ${w.claude} to Claude, ${w.open} open; stopped ${w.stops} times for somebody at the PC`, `The model: ${w.minutes} minutes, ${k(w.in)} tokens in, ${k(w.out)} out (free)`, `Read by Claude: ${w.kept} kept, ${w.dropped} dropped, ${w.waiting} waiting`,
    `Claude tokens, an estimate: ${k(w.saved)} saved; ${k(w.wrote + w.reading)} spent (${k(w.wrote)} writing the jobs, ${k(w.reading)} reading the answers)`, `Verdict: ${w.verdict}`,
    ...all.filter((j) => j.state === PASSED && !j.verdict).map((j) => `  read: ${j.id}`), ...all.filter((j) => j.state === CLAUDE).map((j) => `  to Claude: ${j.id} (${String(j.why).split('\n')[0].slice(0, 160)})`)].join('\n');
}
/** Claude's side: only an answer that passed can be read; keep puts it in this working copy (not committed), drop gives the job back. */
export function claude(cfg, what, id) {
  const j = jobs(cfg).find((x) => x.id === id); if (!j) throw new Error('That job is not known here.'); if (j.state !== PASSED) throw new Error(`${id}: ${j.state}, there is no passed answer to read.`);
  const code = fs.readFileSync(path.join(home(cfg, id), 'passed.txt'), 'utf8'); if (what === 'read') return `${j.file}\n${code}`;
  if (what === 'keep') put(cfg.repo, j.file, code); j.verdict = what === 'keep' ? 'kept' : 'dropped'; save(cfg, j); return what === 'keep' ? `${j.file} is written here, not committed.` : `${id} is Claude's now.`;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const a = process.argv.slice(2), i = a.indexOf('--config'), file = i >= 0 ? a.splice(i, 2)[1] : undefined, [cmd, id] = a;
  try {
    const cfg = settings(file);
    if (cmd === 'report') console.log(report(jobs(cfg))); else if (['read', 'keep', 'drop'].includes(cmd)) console.log(claude(cfg, cmd, id));
    else if (cmd === 'run') {
      const lock = path.join(cfg.stateDir, 'running'), alive = (p) => { try { process.kill(p, 0); return true; } catch (e) { return e.code === 'EPERM'; } }; fs.mkdirSync(cfg.stateDir, { recursive: true });
      const p = fs.existsSync(lock) ? Number(fs.readFileSync(lock, 'utf8')) : 0; if (p && alive(p)) throw new Error('It runs here already.'); fs.rmSync(lock, { force: true }); fs.writeFileSync(lock, String(process.pid), { flag: 'wx' });
      const bye = new AbortController(), person = new Person(); for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => bye.abort());
      try { await run(cfg, { person, signal: bye.signal, say: (s) => console.log(`${new Date().toTimeString().slice(0, 5)} ${s}`) }); } finally { person.stop(); fs.rmSync(lock, { force: true }); }
    } else { console.log('night.mjs run | report | read <job> | keep <job> | drop <job>   [--config <settings.json>]'); process.exitCode = 2; }
  } catch (e) { console.error(e.cause?.code ? `${e.message} (${e.cause.code}): is the model's server on?` : e.message); process.exitCode = 1; }
}
