// Squad runner: keeps this PC's Claude accounts working (squad/CONTRACT.md). One Node process per PC, no dependencies, outgoing calls only.
//   SQUAD_RUNNER_CONFIG=<config.json> node squad/runner/runner.mjs
// Works with no hub too: squad/runner/squad.mjs drops commands in <stateDir>/inbox. Never calls a model for status.
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import { spawn, execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const WIN = process.platform === 'win32';
const HERE = path.dirname(fileURLToPath(import.meta.url));
export const LIMIT_RE = /hit your .{0,40}limit|usage limit|limit reached|out of .{0,20}usage/i;
const SECRET_RE = /-----BEGIN [A-Z ]*PRIVATE KEY|sk-ant-[A-Za-z0-9_-]{10}|gh[pousr]_[A-Za-z0-9]{20}|github_pat_[A-Za-z0-9_]{20}/;
const iso = (t = Date.now()) => new Date(t).toISOString();
const oneLine = (s, n = 400) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

export function run(cmd, args, { cwd, input, timeout = 120000, env } = {}) {
  return new Promise(done => {
    const p = execFile(cmd, args, { cwd, timeout, env, windowsHide: true, maxBuffer: 8 << 20 },
      (err, out, errOut) => done({ ok: !err, out: String(out), err: String(errOut || err?.message || '') }));
    p.stdin?.on('error', () => {}); p.stdin?.end(input ?? '');
  });
}

const KIND = { Read: 'read', Grep: 'read', Glob: 'read', Edit: 'edit', Write: 'edit', NotebookEdit: 'edit', WebFetch: 'web', WebSearch: 'web' };
/** One step for the Hub's live view: what it does in words, never file contents or whole commands. */
function step(st, now, kind, text) { const t = oneLine(text, 200); if (t) (st.feed = [...(st.feed ?? []), { at: iso(now), kind, text: SECRET_RE.test(t) ? '(hidden)' : t }].slice(-12)); }

/** Reads one stream-json line into the account's status. Pure, so it is tested without Claude. Returns 'turn-end', 'limit' or null. */
export function readEvent(st, ev, now = Date.now()) {
  st.lastActivity = iso(now);
  if (ev.type === 'system' && ev.subtype === 'init') { st.sessionId = ev.session_id; return null; }
  if (ev.type === 'rate_limit_event') {
    const r = ev.rate_limit_info ?? {};
    const pct = typeof r.utilization === 'number' ? Math.round(r.utilization * (r.utilization <= 1 ? 100 : 1)) : null;
    const key = String(r.rateLimitType ?? '').startsWith('seven_day') ? 'weekly' : 'fiveHour';
    if (pct !== null) st.usage[key] = pct;
    for (const [w, k] of [['five_hour', 'fiveHour'], ['seven_day', 'weekly']]) { const u = r.unifiedWindows?.[w]?.utilization; if (typeof u === 'number') st.usage[k] = Math.round(u * 100); }
    const reset = r.resetsAt ? iso(r.resetsAt * (r.resetsAt < 1e12 ? 1000 : 1)) : null;
    if (r.status === 'rejected') { st.usage[key] = 100; st.usage.resetsAt = reset; return 'limit'; }
    if (reset && key === 'fiveHour') st.usage.resetsAt = reset;
    return null;
  }
  if (ev.type === 'assistant' && !ev.parent_tool_use_id) {
    for (const c of ev.message?.content ?? []) {
      if (c.type === 'text' && c.text?.trim()) { st.lastText = oneLine(c.text); step(st, now, 'say', c.text); }
      if (c.type !== 'tool_use') continue;
      step(st, now, KIND[c.name] ?? 'run', c.input?.description ?? (c.input?.file_path ? path.basename(String(c.input.file_path)) : c.input?.query ?? c.input?.pattern ?? c.name));
      if (c.name === 'TodoWrite') st.task = oneLine(c.input?.todos?.find(t => t.status === 'in_progress')?.content, 160) || st.task;
      else if (c.input?.description) st.task = oneLine(c.input.description, 160);
      // the account claims through claim.mjs; the item counts only once that command succeeded (its result, below)
      const m = /claim\.mjs["']?\s+(claim|release|takeover)\s+(\S+)(?:\s+(\S+))?(?:\s+(\S+))?/.exec(c.input?.command ?? '');
      if (m) (st._claims ??= {})[c.id] = m[1] === 'release' ? null : (m[1] === 'takeover' ? m[4] : m[3])?.replace(/["']/g, '') ?? null;
    }
    if (ev.error === 'rate_limit') return 'limit';
  }
  if (ev.type === 'user') for (const c of Array.isArray(ev.message?.content) ? ev.message.content : []) {
    if (c.type === 'tool_result' && st._claims && c.tool_use_id in st._claims) {
      if (!c.is_error) st.item = st._claims[c.tool_use_id];
      delete st._claims[c.tool_use_id];
    }
  }
  if (ev.type === 'result') {
    if (ev.is_error && LIMIT_RE.test(String(ev.result ?? ''))) return 'limit';
    if (ev.result) st.lastText = oneLine(ev.result);
    step(st, now, 'done', 'Finished a turn');
    return 'turn-end';
  }
  return null;
}

export class Account {
  constructor(cfg, a, opts = {}) {
    this.cfg = cfg; this.a = a; this.dir = path.join(cfg.stateDir, a.id); fs.mkdirSync(this.dir, { recursive: true });
    this.file = path.join(this.dir, 'status.json'); this.events = opts.events ?? []; this.queue = []; this.busy = false; this.child = null; this.short = 0;
    this.now = opts.now ?? Date.now; this.continueAfter = opts.continueAfter ?? 60000; this.oneAtATime = false;
    let old = {}; try { old = JSON.parse(fs.readFileSync(this.file, 'utf8')); } catch { /* first run */ }
    this.st = { id: a.id, label: a.label ?? a.id, state: 'signed-out', task: null, item: null, branch: `squad/${a.id}`, lastActivity: null, lastText: null, sessionId: null, wanted: false, ...old, label: a.label ?? a.id };
    this.st.usage = { fiveHour: null, weekly: null, resetsAt: null, ...old.usage }; delete this.st._claims;
    if (['working', 'idle', 'error'].includes(this.st.state)) this.st.state = 'stopped';   // nothing runs yet; start() resumes the wanted ones
  }
  env() {
    const e = { ...process.env };
    for (const k of Object.keys(e)) if (/^(CLAUDE|ANTHROPIC)/i.test(k)) delete e[k];   // never another session's login or settings
    delete e.SQUAD_RUNNER_CONFIG;                                                      // holds this PC's hub token
    return { ...e, ...this.a.env, CLAUDE_CONFIG_DIR: this.a.configDir, SQUAD_ACCOUNT: this.a.id, ...(this.cfg.mainRepo ? { SQUAD_MAIN: this.cfg.mainRepo } : {}), SQUAD_SHOT_DIR: path.join(this.dir, 'shots') };
  }
  say(text) { const e = { account: this.a.id, at: iso(this.now()), text: oneLine(text, 300) }; this.events.push(e); console.log(`${e.at} ${this.a.id}: ${e.text}`); }
  save() {
    const { _claims, ...s } = this.st; const t = `${this.file}.${process.pid}.tmp`;
    try { fs.writeFileSync(t, JSON.stringify(s, null, 1)); fs.renameSync(t, this.file); } catch { /* a reader has it open: the next save wins */ }
  }
  async checkLogin() {
    const r = await run(this.cfg.claude, ['auth', 'status'], { env: this.env(), timeout: 30000 });
    let on = false; try { on = JSON.parse(r.out).loggedIn === true; } catch { /* not signed in */ }
    if (!on && !this.child) this.st.state = 'signed-out';
    else if (on && this.st.state === 'signed-out') { this.st.state = 'stopped'; this.say('signed in'); }
    this.save(); return on;
  }
  async start(text) {
    this.st.wanted = true; this.short = 0;
    if (this.st.state === 'limit' && !this.resetPassed()) { this.say('at its limit: starts by itself at the reset'); return false; }
    if (!this.child && !await this.checkLogin()) { this.say('not signed in yet'); return false; }
    this.prompt(text ?? this.firstPrompt()); return true;
  }
  firstPrompt() {
    if (this.st.sessionId) return 'Carry on with the board.';
    const f = path.join(this.a.worktree, 'docs', 'PROMPT-flacie-1.5.md');
    return fs.readFileSync(f, 'utf8').split(/^---$/m).slice(1).join('---').trim();
  }
  rules() { return fs.readFileSync(path.join(HERE, 'ACCOUNT-RULES.md'), 'utf8').replaceAll('{id}', this.a.id).replaceAll('{area}', this.a.area ?? 'any').replaceAll('{main}', this.cfg.mainRepo ?? 'none on this PC'); }
  prompt(text) { this.queue.push(String(text)); this.pump(); }
  open() {
    if (this.child) return;
    const args = ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--permission-mode', this.a.permissionMode ?? 'auto', '--append-system-prompt', this.rules()];
    if (this.a.model) args.push('--model', this.a.model);
    if (this.st.sessionId) args.push('--resume', this.st.sessionId);
    fs.mkdirSync(path.join(this.dir, 'shots'), { recursive: true });
    const log = fs.createWriteStream(path.join(this.dir, 'log.jsonl'), { flags: 'a' });
    const c = this.child = spawn(this.cfg.claude, [...(this.cfg.claudeArgs ?? []), ...args], { cwd: this.a.worktree, env: this.env(), windowsHide: true, detached: !WIN });
    let buf = '', errs = '';
    c.stdin.on('error', () => {});
    c.stdout.setEncoding('utf8').on('data', d => { log.write(d); buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1); if (this.child === c) this.line(l); } });
    c.stderr.setEncoding('utf8').on('data', d => { errs = (errs + d).slice(-600); });
    c.on('error', e => { errs = e.message; });
    c.on('close', code => {
      log.end(); if (this.child !== c) return;
      this.child = null; const was = this.busy; this.busy = false;
      if (was && LIMIT_RE.test(errs)) return void this.hitLimit();
      if (/No conversation found/i.test(errs)) { this.st.sessionId = null; this.say('its old chat is gone: starts a new one'); }
      if (this.st.wanted) { this.st.state = 'error'; this.fails = (this.fails ?? 0) + 1; this.retryAt = this.now() + 60000 * Math.min(this.fails, 10); this.say(`Claude stopped (code ${code}) ${oneLine(errs, 160)}: tries again in ${Math.min(this.fails, 10)} min`); }
      else this.st.state = 'stopped';
      this.save();
    });
  }
  pump() {
    if (this.busy || !this.queue.length || this.saving) return;
    this.open(); const text = this.queue.shift(); this.busy = true; this.turnAt = this.now(); this.retryAt = null; this.idleAt = null;
    this.st.state = 'working'; this.st.lastActivity = iso(this.now()); this.save();
    this.child.stdin.write(JSON.stringify({ type: 'user', message: { role: 'user', content: text } }) + '\n');
  }
  line(l) {
    let ev; try { ev = JSON.parse(l); } catch { return; }
    const r = readEvent(this.st, ev, this.now());
    if (r === 'limit') return void this.hitLimit();
    if (r === 'turn-end') {
      this.busy = false; this.fails = 0; this.idleAt = this.now(); this.st.state = 'idle';
      this.short = this.now() - this.turnAt < 45000 ? this.short + 1 : 0;   // three quick turns in a row = nothing to do or waiting for the owner: stop asking
      this.save(); this.pump();
    }
    if (!this.savedAt || this.now() - this.savedAt > 3000) { this.savedAt = this.now(); this.save(); }
  }
  /** Tracked work only (the repo is public: new files are the account's own job to add by name), scanned for secrets, to its own branch. */
  async saveWork(why) {
    const git = (...a) => run('git', a, { cwd: this.a.worktree });
    const branch = (await git('rev-parse', '--abbrev-ref', 'HEAD')).out.trim();
    if (branch !== this.st.branch) { this.say(`on ${branch}, not ${this.st.branch}: its work is not saved by itself`); return false; }
    if ((await git('rev-parse', '-q', '--verify', 'MERGE_HEAD')).ok || fs.existsSync((await git('rev-parse', '--path-format=absolute', '--git-path', 'rebase-merge')).out.trim())) { this.say('in the middle of a merge: its work is not saved by itself'); return false; }
    const diff = await git('diff', 'HEAD');
    if (SECRET_RE.test(diff.out)) { this.say('its changes look like they hold a secret: not pushed'); return false; }
    if (diff.out.trim()) { await git('add', '-u'); const c = await git('commit', '-qm', `WIP ${this.a.id}${this.st.item ? ` ${this.st.item}` : ''}: ${why}`); if (!c.ok) { this.say(`could not save its work: ${oneLine(c.err, 120)}`); return false; } }
    const p = await git('push', '-q', '--force-with-lease', 'origin', `HEAD:refs/heads/${this.st.branch}`);   // only ever its own branch
    const extra = (await git('ls-files', '--others', '--exclude-standard')).out.split('\n').filter(Boolean).length;
    this.say(p.ok ? `work saved on ${this.st.branch}${extra ? ` (${extra} new files only on this PC)` : ''}` : `could not push its work: ${oneLine(p.err, 120)}`);
    return p.ok;
  }
  kill() {
    const c = this.child; this.child = null; this.busy = false; if (!c?.pid) return Promise.resolve();
    return new Promise(done => { c.once('close', done); setTimeout(done, 8000); if (WIN) execFile('taskkill', ['/T', '/F', '/PID', String(c.pid)], () => {}); else try { process.kill(-c.pid, 'SIGTERM'); } catch { c.kill(); } });
  }
  async hitLimit() {
    if (this.saving) return; this.saving = true; this.queue = [];
    this.st.usage.resetsAt ??= iso(this.now() + 3600000);   // unknown: look again in an hour
    if (Date.parse(this.st.usage.resetsAt) <= this.now()) this.st.usage.resetsAt = iso(this.now() + 3600000);
    await this.kill(); this.say(`hit its limit, resets ${this.st.usage.resetsAt.slice(11, 16)} UTC`);
    await this.saveWork('at its limit').catch(e => this.say(e.message));
    this.saving = false; this.st.state = 'limit'; this.save();   // reported only now, so the next account finds the work pushed
  }
  async stop() {
    this.st.wanted = false; this.queue = []; if (this.saving) return;
    const ran = !!this.child; this.saving = true; await this.kill();
    if (ran) await this.saveWork('stopped').catch(e => this.say(e.message));
    this.saving = false; if (!['signed-out', 'limit'].includes(this.st.state)) this.st.state = 'stopped'; this.save();
  }
  /** `pace: {from, until, start}` in the config spreads a week's limit out: true = ahead of that line (5 % slack), so no NEW turn yet. A running turn is never cut. */
  ahead() {
    const p = this.a.pace, w = this.st.usage.weekly, a = Date.parse(p?.from), b = Date.parse(p?.until), n = this.now(); if (typeof w !== 'number' || !(b > a) || n >= b) return false;
    const line = (p.start ?? 0) + (100 - (p.start ?? 0)) * Math.max(0, n - a) / (b - a), on = w > line + 5;
    if (on !== !!this.holding) { this.holding = on; this.say(on ? `ahead of its weekly pace (${w}%, plan ${Math.round(line)}%): waits before the next task` : 'back on pace: carries on'); } return on;
  }
  resetPassed() { return Date.parse(this.st.usage.resetsAt ?? 0) + 60000 < this.now(); }
  async tick() {
    const s = this.st, now = this.now(); if (this.saving) return;
    if (s.state === 'signed-out' && now - (this.loginAt ?? 0) > 20000) { this.loginAt = now; if (await this.checkLogin() && s.wanted) await this.start(); }
    if (s.state === 'limit' && this.resetPassed()) {
      s.usage = { fiveHour: null, weekly: s.usage.weekly === 100 ? null : s.usage.weekly, resetsAt: null }; s.state = s.wanted ? 'idle' : 'stopped'; const had = s.item; s.item = null; this.say('its limit has reset'); this.save();
      if (s.wanted && !this.oneAtATime && this.ahead()) this.idleAt = now;
      else if (s.wanted && !this.oneAtATime) this.prompt(`Your limit has reset. ${had ? `Your item ${had} may have been picked up by another account: run claim.mjs list, and leave it if it is not yours any more. ` : ''}Carry on with the board.`);
    }
    if (s.state === 'error' && s.wanted && this.retryAt && now > this.retryAt) { this.retryAt = null; this.prompt('Carry on with the board.'); }
    if (s.state === 'idle' && s.wanted && !this.busy && this.idleAt && now - this.idleAt > this.continueAfter && this.short < 3 && !this.oneAtATimeHold && !this.ahead()) this.prompt('Carry on with the board. If you wait for the owner on one item, take the next one.');
  }
}

export class Runner {
  constructor(cfg) {
    this.cfg = cfg; this.events = []; this.results = []; this.seenFile = path.join(cfg.stateDir, 'seen.json'); this.shots = {};
    fs.mkdirSync(path.join(cfg.stateDir, 'inbox'), { recursive: true });
    try { this.seen = JSON.parse(fs.readFileSync(this.seenFile, 'utf8')); } catch { this.seen = []; }
    this.screens = {}; this.requests = []; this.waiting = [];
    this.accounts = new Map(cfg.accounts.map(a => [a.id, new Account(cfg, a, { events: this.events })]));
  }
  async command(c) {
    if (c.type === 'board') {
      return this.tool('board/board-op.mjs', c.edit).then(r => { this.boardAt = 0; return r; });
    }
    if (c.type === 'note') return this.tool('board/note-op.mjs', c.edit).then(r => { this.notesAt = 0; return r; });
    if (c.type === 'ask') return this.ask(c);
    if (c.type === 'shot' && c.forAccount) return this.shotFor(c);
    const a = this.accounts.get(c.account); if (!a) return { ok: false, out: 'no such account here' };
    if (c.type === 'start') return { ok: await a.start() };
    if (c.type === 'stop') { await a.stop(); return { ok: true }; }
    if (c.type === 'nudge' && !a.busy && a.st.wanted && a.ahead()) return { ok: true, out: 'pacing its week: carries on by itself' };
    if (c.type === 'prompt' || c.type === 'nudge') { if (!c.text) return { ok: false, out: 'empty' }; return { ok: await a.start(String(c.text)) }; }
    if (c.type === 'takeover') {
      if (!/^[\w-]{1,20}$/.test(c.from) || !/^[\w-]{0,12}$/.test(c.item ?? '') || !/^squad\/[\w-]{1,30}$/.test(c.branch)) return { ok: false, out: 'bad takeover' };
      return { ok: await a.start(`Account ${c.from} hit its limit or was stopped. Take over its item ${c.item} now: run "node squad/board/claim.mjs takeover ${this.accounts.get(c.account).a.id} ${c.from} ${c.item}", save your own work, then "git fetch" and merge origin/${c.branch} into your branch, read its last commits and the queue line for ${c.item}, and finish it.`) };
    }
    if (c.type === 'shot') {
      if (!/^[\w/#?=&.-]{0,120}$/.test(c.page ?? '')) return { ok: false, out: 'bad page' };
      const out = path.join(a.dir, 'shots', `${c.kind === 'phone' ? 'phone' : 'web'}-${Date.now()}.jpg`);
      const tool = c.kind === 'phone' ? 'phone-shot.mjs' : 'web-shot.mjs';
      return run(process.execPath, [path.join(a.a.worktree, 'squad/shots', tool), '--page', c.page || (c.kind === 'phone' ? 'home' : '/'), '--size', 'phone', '--out', out], { cwd: a.a.worktree, env: a.env(), timeout: 900000 });
    }
    return { ok: false, out: 'unknown command' };
  }
  tool(file, input) { return run(process.execPath, [path.join(this.cfg.mainRepo, 'squad', file)], { input: JSON.stringify(input ?? {}), env: { ...process.env, SQUAD_REPO: this.cfg.mainRepo } }); }
  /** Jarvis's answer: one short Sonnet reply with no tools, no settings and no saved chat, never in an account's own chat or folder. */
  async ask(c) {
    const a = this.accounts.get(c.account); if (!a || typeof c.text !== 'string' || !c.text.trim()) return { ok: false, out: 'nobody here can answer' };
    if (a.st.state === 'limit' || a.st.state === 'signed-out') return { ok: false, out: 'that account is at its limit' };
    const dir = path.join(this.cfg.stateDir, 'jarvis'); fs.mkdirSync(dir, { recursive: true });
    const args = [...(this.cfg.claudeArgs ?? []), '-p', '--model', this.cfg.jarvisModel ?? 'claude-sonnet-5-6', '--tools', '', '--strict-mcp-config', '--setting-sources', '', '--no-session-persistence', '--output-format', 'json', '--system-prompt', fs.readFileSync(path.join(HERE, 'JARVIS.md'), 'utf8')];
    const input = JSON.stringify({ state: c.context ?? null, earlier: Array.isArray(c.history) ? c.history.slice(-8) : [], owner_says: c.text.slice(0, 2000) }).slice(0, 60000);
    const r = await run(this.cfg.claude, args, { cwd: dir, env: a.env(), input, timeout: 90000 });
    try {
      const j = JSON.parse(r.out); if (j.is_error) return { ok: false, out: oneLine(j.result, 200) };
      let v; try { v = JSON.parse(/\{[\s\S]*\}/.exec(j.result)[0]); } catch { v = { say: j.result }; }
      const orders = (Array.isArray(v.orders) ? v.orders : []).filter(o => o && typeof o.text === 'string' && /^[\w-]{1,20}$/.test(o.to)).slice(0, 3).map(o => ({ to: o.to, text: o.text.slice(0, 500) }));
      return { ok: true, out: JSON.stringify({ say: String(v.say ?? '').slice(0, 1500), orders }) };
    } catch { return { ok: false, out: oneLine(r.err || 'no answer', 200) }; }
  }
  /** A phone picture for an account on a PC without the emulator. */
  async shotFor(c) {
    if (!/^[\w-]{1,20}$/.test(c.forAccount) || !/^[a-z]{1,20}$/.test(c.page ?? '')) return { ok: false, out: 'bad request' };
    const apks = []; const look = (d, deep) => { try { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory() && deep) look(p, deep - 1); else if (/\.apk$/.test(f.name)) apks.push([fs.statSync(p).mtimeMs, p]); } } catch { /* none there */ } };
    for (const r of [this.cfg.mainRepo, ...this.cfg.accounts.map(a => a.worktree)]) look(path.join(r, 'android/app/build/outputs/apk'), 2);
    if (this.cfg.apkDir) look(this.cfg.apkDir, 1);
    const apk = apks.sort((p, q) => q[0] - p[0])[0]?.[1]; if (!apk) return { ok: false, out: 'no app built here yet' };
    const out = path.join(this.cfg.stateDir, `for-${c.forAccount}.jpg`); fs.rmSync(out, { force: true });
    const r = await run(process.execPath, [path.join(this.cfg.mainRepo, 'squad/shots/phone-shot.mjs'), '--page', c.page, '--out', out, '--apk', apk], { env: { ...process.env, SQUAD_ACCOUNT: `for-${c.forAccount}` }, timeout: 900000 });
    if (!r.ok || !fs.existsSync(out)) return { ok: false, out: oneLine(r.err || r.out, 300) };
    const up = await this.call('PUT', `/agent/shot?account=${c.forAccount}&kind=phone`, fs.readFileSync(out), 'image/jpeg'); return { ok: up.ok, out: up.ok ? 'sent' : `hub says ${up.status}` };
  }
  /** What the accounts here ask of other PCs: files their tools drop in <account>/requests. */
  collect() {
    for (const a of this.accounts.values()) {
      const d = path.join(a.dir, 'requests'); if (!fs.existsSync(d)) continue;
      for (const f of fs.readdirSync(d).filter(f => f.endsWith('.json')).sort()) {
        try { const q = JSON.parse(fs.readFileSync(path.join(d, f), 'utf8')); this.requests.push({ from: path.join(d, f), q: { ...q, file: undefined, account: a.a.id } }); if (q.type === 'shot' && /^phone-[\w-]+\.jpg$/.test(q.file ?? '')) this.waiting.push({ account: a.a.id, file: path.join(a.dir, 'shots', q.file), since: Date.now() }); } catch { fs.rmSync(path.join(d, f), { force: true }); }
      }
    }
    const seen = new Set(); this.requests = this.requests.filter(r => !seen.has(r.from) && seen.add(r.from)); const w = new Set(); this.waiting = this.waiting.filter(x => !w.has(x.file) && w.add(x.file));
    return this.requests.slice(0, 20);
  }
  async fetchWaiting() {
    this.waiting = this.waiting.filter(w => Date.now() - w.since < 1200000);
    for (const w of [...this.waiting]) {
      if (Date.now() - (w.at ?? 0) < 8000) continue; w.at = Date.now();
      const r = await this.call('GET', `/agent/shot?account=${w.account}&kind=phone&since=${w.since}`); if (r.status !== 200) continue;
      const b = Buffer.from(await r.arrayBuffer()); fs.writeFileSync(`${w.file}.part`, b); fs.renameSync(`${w.file}.part`, w.file); this.shots[w.account] = fs.statSync(w.file).mtimeMs; this.waiting = this.waiting.filter(x => x !== w);
    }
  }
  /** Screens run only while the hub says someone watches. */
  watch(kinds) {
    for (const k of ['pc', 'emulator']) {
      const on = WIN && this.cfg.can?.includes('screens') && kinds.includes(k), p = this.screens[k];
      if (!on && p) { delete this.screens[k]; p.kill(); }
      if (!on || p) continue;
      const c = this.screens[k] = spawn('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(HERE, 'screen.ps1'), '-Kind', k, ...(k === 'emulator' ? ['-Adb', this.cfg.adb ?? 'adb'] : [])], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
      let sending = false; readline.createInterface({ input: c.stdout }).on('line', l => { if (l.length < 100 || sending || this.screens[k] !== c) return; sending = true; this.call('PUT', `/agent/screen?kind=${k}`, Buffer.from(l, 'base64'), 'image/jpeg').catch(() => {}).finally(() => { sending = false; }); });
      const gone = () => { if (this.screens[k] === c) delete this.screens[k]; }; c.on('error', gone); c.on('close', gone);
    }
  }
  take(c) {
    if (!c?.id || this.seen.includes(c.id)) return;
    this.seen = [...this.seen, c.id].slice(-500); fs.writeFileSync(this.seenFile, JSON.stringify(this.seen));   // before running: never twice, even after a crash
    this.command(c).catch(e => ({ ok: false, out: e.message })).then(r => this.results.push({ id: c.id, ok: !!r.ok, out: c.type === 'ask' ? String(r.out ?? '').slice(0, 4000) : oneLine(r.out || r.err, 500) }));
  }
  inbox() {
    const d = path.join(this.cfg.stateDir, 'inbox');
    for (const f of fs.readdirSync(d).filter(f => f.endsWith('.json')).sort()) { const p = path.join(d, f); try { const c = JSON.parse(fs.readFileSync(p, 'utf8')); fs.unlinkSync(p); this.take({ id: randomUUID(), ...c }); } catch { /* half written: next time */ } }
  }
  call(method, url, body, type = 'application/json') { return fetch(this.cfg.hub + url, { method, body, redirect: 'error', signal: AbortSignal.timeout(15000), headers: { authorization: `Bearer ${this.cfg.token}`, 'content-type': type } }); }
  async sync() {
    if (!this.cfg.hub || this.syncing) return; this.syncing = true;
    const ev = this.events.splice(0, 50), res = this.results.splice(0, 50), ask = this.collect();
    try {
      const accounts = [...this.accounts.values()].map(({ st: { wanted, _claims, ...s } }) => s);
      const r = await this.call('POST', '/agent/sync', JSON.stringify({ host: this.cfg.host, accounts, results: res, events: ev, can: this.cfg.can ?? ['claude'], ...(ask.length ? { requests: ask.map(r => r.q) } : {}) }));
      if (!r.ok) throw new Error(`hub says ${r.status}`);
      const j = await r.json(); this.hubDown = false; this.watch(Array.isArray(j.watch) ? j.watch : []);
      for (const q of ask) fs.rmSync(q.from, { force: true }); this.requests = this.requests.filter(q => !ask.includes(q));
      for (const a of this.accounts.values()) a.oneAtATime = j.mode === 'one-at-a-time';
      for (const c of j.commands ?? []) this.take(c);
      await this.sendShots(); await this.fetchWaiting(); await this.sendBoard(); await this.sendNotes(); await this.sendMockups();
    } catch (e) { this.events.unshift(...ev); this.results.unshift(...res); if (!this.hubDown) console.log(`${iso()} hub: ${e.message}`); this.hubDown = true; this.watch([]); }
    finally { this.syncing = false; }
  }
  async sendShots() {
    for (const a of this.accounts.values()) {
      const d = path.join(a.dir, 'shots'); if (!fs.existsSync(d)) continue;
      const f = fs.readdirSync(d).filter(x => /\.(jpe?g|png)$/i.test(x)).map(x => ({ x, s: fs.statSync(path.join(d, x)) })).filter(o => o.s.size > 0 && o.s.size < 1e6 && Date.now() - o.s.mtimeMs > 1500).sort((p, q) => q.s.mtimeMs - p.s.mtimeMs)[0];
      if (!f || this.shots[a.a.id] === f.s.mtimeMs) continue;
      const r = await this.call('PUT', `/agent/shot?account=${a.a.id}&kind=${f.x.startsWith('phone') ? 'phone' : 'web'}`, fs.readFileSync(path.join(d, f.x)), /png$/i.test(f.x) ? 'image/png' : 'image/jpeg');
      if (r.ok) this.shots[a.a.id] = f.s.mtimeMs;
    }
  }
  /** The list goes out as soon as one of its files changes, so a finished item ticks off on the Hub within seconds. */
  boardMoved() {
    const at = ['BOARD.md', 'QUEUE-OPEN.md', 'QUEUE-DONE.md'].map(f => { try { return fs.statSync(path.join(this.cfg.mainRepo, 'docs', f)).mtimeMs; } catch { return 0; } }).join();
    if (at === this.boardFiles && Date.now() - (this.boardAt ?? 0) < 60000) return false; this.boardFiles = at; return true;
  }
  /** Other PCs' pushes reach the main checkout by fast-forward only; anything in the way = left alone. */
  async freshen() { if (!this.cfg.mainRepo) return; const g = (...a) => run('git', a, { cwd: this.cfg.mainRepo }); if ((await g('fetch', '-q')).ok) await g('merge', '-q', '--ff-only', '@{u}'); }
  async sendMockups() {
    const tool = path.join(this.cfg.mainRepo ?? '', 'squad/board/mockups-read.mjs');
    if (!this.cfg.can?.includes('board') || Date.now() - (this.mocksAt ?? 0) < 1800000 || !fs.existsSync(tool)) return; this.mocksAt = Date.now();
    const p = await new Promise(done => execFile(process.execPath, [tool], { env: { ...process.env, SQUAD_REPO: this.cfg.mainRepo }, windowsHide: true, timeout: 60000, maxBuffer: 32 << 20 }, (e, out) => done(e ? null : out)));
    if (p && p !== this.mocks && (await this.call('POST', '/agent/mockups', p)).ok) this.mocks = p;
  }
  async sendBoard() {
    if (!this.cfg.can?.includes('board') || !this.boardMoved()) return; this.boardAt = Date.now();
    const r = await run(process.execPath, [path.join(this.cfg.mainRepo, 'squad/board/board-read.mjs')], { env: { ...process.env, SQUAD_REPO: this.cfg.mainRepo } });
    if (r.ok && r.out !== this.board && (await this.call('POST', '/agent/board', r.out)).ok) this.board = r.out;
  }
  async sendNotes() {
    const tool = path.join(this.cfg.mainRepo ?? '', 'squad/board/notes-read.mjs');
    if (!this.cfg.can?.includes('board') || Date.now() - (this.notesAt ?? 0) < 300000 || !fs.existsSync(tool)) return; this.notesAt = Date.now();
    const r = await run(process.execPath, [tool], { env: { ...process.env, SQUAD_REPO: this.cfg.mainRepo } });
    if (r.ok && r.out !== this.notes && (await this.call('POST', '/agent/notes', r.out)).ok) this.notes = r.out;
  }
  async go() {
    // one runner per PC: the port is the lock, so two can never drive the same account
    await new Promise((ok, no) => { this.lock = net.createServer(s => s.destroy()).once('error', () => no(new Error('the runner is already running on this PC'))).listen(this.cfg.lockPort ?? 47615, '127.0.0.1', ok); });
    console.log(`${iso()} runner up: ${[...this.accounts.keys()].join(', ')}`);
    for (const a of this.accounts.values()) { a.checkLogin().then(on => { if (on && a.st.wanted && a.st.state !== 'limit') return a.start('Carry on with the board.'); }); }
    const every = (ms, f) => setInterval(() => Promise.resolve().then(f).catch(e => console.log(`${iso()} ${e.message}`)), ms);
    every(30000, () => this.freshen()); every(1000, () => this.inbox()); every(5000, () => this.sync()); every(5000, () => Promise.all([...this.accounts.values()].map(a => a.tick())));
    const bye = async () => { this.watch([]); await Promise.all([...this.accounts.values()].map(a => a.kill())); process.exit(0); };
    process.on('SIGINT', bye); process.on('SIGTERM', bye);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const cfg = JSON.parse(fs.readFileSync(process.env.SQUAD_RUNNER_CONFIG, 'utf8'));
  new Runner(cfg).go().catch(e => { console.error(e.message); process.exit(1); });
}
