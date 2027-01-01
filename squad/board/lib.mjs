// Shared by the board tools: git without a shell, a lock file, and the checks on ids and text.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const HERE = path.dirname(fileURLToPath(import.meta.url));
export const BRANCH = process.env.SQUAD_BRANCH || 'ui/living-sleeve';
export const ID = /^[0-9][a-z][0-9][a-z]?$/;
export const REPO = path.resolve(process.env.SQUAD_REPO || path.join(HERE, '..', '..'));
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export class Refused extends Error { constructor(m, code = 1) { super(m); this.code = code; } }

/** Runs a program with an argument array (never a shell). ok:false in opts = don't throw. */
export function run(cmd, args, { cwd, env, input, must = true } = {}) {
  const r = spawnSync(cmd, args, { cwd, input, encoding: 'utf8', windowsHide: true, maxBuffer: 64 << 20, timeout: 180_000,
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0', PYTHONIOENCODING: 'utf-8', ...env } });
  const out = { ok: r.status === 0, out: r.stdout || '', err: (r.stderr || '') + (r.error ? String(r.error.message) : '') };
  if (must && !out.ok) throw new Refused(`${path.basename(cmd)} ${args[0]} failed: ${(out.err || out.out).trim().slice(-300)}`);
  return out;
}
export const gitIn = (cwd) => (args, opts = {}) => run('git', args, { cwd, ...opts });

/** Text from a web page: one line, no control or direction characters, at most `max` characters. */
export function clean(text, max = 500) {
  if (typeof text !== 'string') throw new Refused('text must be a string');
  const t = text.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]+/g, ' ').replace(/ {2,}/g, ' ').trim();
  if (!t) throw new Refused('text is empty');
  if (t.length > max) throw new Refused(`text is longer than ${max} characters`);
  return t;
}

/** One holder at a time. A lock whose process has gone is taken over. */
export async function withLock(file, fn, waitMs = 120_000) {
  const end = Date.now() + waitMs, me = `${process.pid}`;
  for (;;) {
    try { fs.writeFileSync(file, me, { flag: 'wx' }); break; } catch (e) { if (e.code !== 'EEXIST' && e.code !== 'EPERM' && e.code !== 'EBUSY') throw e; }
    try {
      const pid = Number(fs.readFileSync(file, 'utf8')), age = Date.now() - fs.statSync(file).mtimeMs;
      let alive = true;
      if (pid) { try { process.kill(pid, 0); } catch (e) { alive = e.code === 'EPERM'; } } else alive = age < 5000;
      if (!alive) {   // renamed away first: of two waiters only one can do that; put back if it turned out to be a new holder's
        const old = `${file}.${me}`; fs.renameSync(file, old);
        if (Number(fs.readFileSync(old, 'utf8')) !== pid) { try { fs.linkSync(old, file); } catch { } }
        fs.rmSync(old, { force: true }); continue;
      }
    } catch (e) { if (!['ENOENT', 'EPERM', 'EBUSY'].includes(e.code)) throw e; }
    if (Date.now() > end) throw new Refused('busy: another edit is running, try again');
    await sleep(100 + Math.random() * 150);
  }
  try { return await fn(); } finally { try { if (fs.readFileSync(file, 'utf8') === me) fs.rmSync(file, { force: true }); } catch { } }
}

/**
 * One heavy check at a time on a small PC, from whichever worktree (31 Dec, 4b9): three browser checks side by side on 4 cores each took three times as long and went red on time
 * limits alone, while one after the other they need no longer in all. From 8 cores on nobody waits. [say] is told once when there is someone before it.
 */
export async function takeTurn(fn, { cores = os.cpus().length, file = path.join(os.tmpdir(), 'flacie-check-here.lock'), say = console.log, waitMs = 40 * 60_000 } = {}) {
  if (cores >= 8) return fn();
  const told = setTimeout(() => say('another check runs on this PC: this one starts after it (or stop this and use --no-wait: GitHub tests it now)'), 1500);
  try { return await withLock(file, () => { clearTimeout(told); return fn(); }, waitMs); } finally { clearTimeout(told); }
}

export async function stdin() { let s = ''; for await (const c of process.stdin) { s += c; if (s.length > 20_000) throw new Refused('input too long'); } return s; }

/** Runs main and turns a Refused into one line + its exit code. */
export async function cli(main) {
  try { process.exitCode = (await main()) || 0; }
  catch (e) { console.error(e instanceof Refused ? e.message : `error: ${e.message}`); process.exitCode = e.code && Number.isInteger(e.code) ? e.code : 1; }
}
