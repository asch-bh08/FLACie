// Marks a test the model wrote (the job is in NIGHT_JOB). Exit 0 = good, 1 = not good and why, 2 = the job itself is wrong.
//   1. it reaches for nothing but node:test, node:assert and the file it tests;  2. it is green;  3. every break in the job turns it red.
// The test runs with Node's permissions on: it can read this throw-away copy, and cannot write, start programs or load add-ons.
import { spawnSync } from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path';

const root = fs.realpathSync(process.cwd()), job = JSON.parse(fs.readFileSync(process.env.NIGHT_JOB, 'utf8')), end = (code, why) => { console.log(why); process.exit(code); };
const test = path.join(root, job.file), source = path.join(root, job.tests ?? ''), code = fs.readFileSync(test, 'utf8');
if (!job.breaks?.length || !fs.statSync(source, { throwIfNoEntry: false })?.isFile()) end(2, 'The job names no source file or no breaks.');

let rel = path.relative(path.dirname(test), source).replaceAll('\\', '/'); if (!rel.startsWith('.')) rel = `./${rel}`;
const from = [...code.matchAll(/\bfrom\s*(['"])(.*?)\1|\bimport\s*(['"])(.*?)\3/g)].map((m) => m[2] ?? m[4]), may = ['node:test', 'node:assert', 'node:assert/strict', rel], other = from.find((f) => !may.includes(f));
if (other !== undefined) end(1, `The test may import only ${may.join(', ')}, not ${other}.`);
if (!from.includes(rel)) end(1, `The test must import the real functions from ${rel}, not copy them.`);
const bad = /\b(process|globalThis|global|require|eval|Function|constructor|fetch|WebSocket|EventSource|Worker)\b|\bimport\s*[(.]|\\u/.exec(code); if (bad) end(1, `The test may not use ${bad[0]}, not even in a name.`);

const run = () => {
  const r = spawnSync(process.execPath, ['--permission', `--allow-fs-read=${root}${path.sep}*`, '--max-old-space-size=512', '--test-reporter=tap', test], { cwd: root, env: { PATH: '', SystemRoot: process.env.SystemRoot ?? '' }, encoding: 'utf8', timeout: 20000, killSignal: 'SIGKILL', maxBuffer: 4 << 20 });
  const n = (k) => Number(new RegExp(`^# ${k} (\\d+)$`, 'm').exec(r.stdout ?? '')?.[1] ?? 0); return { ok: r.status === 0, status: r.status, pass: n('pass'), left: n('skipped') + n('todo'), out: `${r.stdout ?? ''}\n${r.stderr ?? ''}` };
};
const short = (s) => s.replaceAll(root, '').split('\n').filter((l) => l.trim() && !/^\s*(at |duration_ms|type:|\.\.\.|---|# (tests|suites|cancelled|duration))/.test(l)).join('\n').slice(0, 2500);
const real = run(); if (real.status === 9) end(2, `Node here is too old for the check (22.13 or newer): ${process.version}`);
if (!real.ok) end(1, `The test is red on the code as it is, and the code is right:\n${short(real.out)}`);
if (!real.pass || real.left) end(1, 'The test must hold at least one test, and none that is skipped or left for later.');

const was = fs.readFileSync(source, 'utf8');
for (const [a, b] of job.breaks) if (was.split(a).length !== 2 || a === b) end(2, `This break does not fit the code any more: ${a}`);
let wrong = null; const missed = []; try { for (const [a, b] of job.breaks) { fs.writeFileSync(source, was.replace(a, () => b)); const r = run(); if (/SyntaxError|ReferenceError/.test(r.out)) wrong = a; if (r.ok) missed.push(`  ${a}\n  changed into\n  ${b}`); } } finally { fs.writeFileSync(source, was); }
if (wrong) end(2, `This break is no working code: ${wrong}`);
if (missed.length) end(1, `The test stays green when the code is broken like this, so it does not test that part:\n${missed.join('\n\n')}`);
console.log(`green, and red for each of ${job.breaks.length} breaks`);
