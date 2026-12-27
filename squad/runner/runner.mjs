// Squad runner: keeps this PC's Claude accounts working (squad/CONTRACT.md). One Node process per PC, no dependencies, outgoing calls only.
//   SQUAD_RUNNER_CONFIG=<config.json> node squad/runner/runner.mjs
// Works with no hub too: squad/runner/squad.mjs drops commands in <stateDir>/inbox. Never calls a model for status.
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import { spawn, execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import readline from 'node:readline';
import { ready, release } from './release.mjs';
import { tool } from './tools.mjs';
import { Machine } from './machine.mjs';
import { lead } from './lead.mjs';
import { fileURLToPath } from 'node:url';

const WIN = process.platform === 'win32';
const HERE = path.dirname(fileURLToPath(import.meta.url));
export const LIMIT_RE = /hit your .{0,40}limit|usage limit|limit reached|out of .{0,20}usage/i;
const SHORT_CHAT = 60000, LONG_CHAT = 150000;   // tokens; a new chat starts at about 33,000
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
  if (ev.type === 'system' && ev.subtype === 'background_tasks_changed') { const t = Array.isArray(ev.tasks) ? ev.tasks : []; st.background = { agents: t.filter(x => x.task_type === 'local_agent').length, other: t.filter(x => x.task_type !== 'local_agent').length }; return null; }
  if (ev.type === 'rate_limit_event') {
    const r = ev.rate_limit_info ?? {};
    const pct = typeof r.utilization === 'number' ? Math.round(r.utilization * (r.utilization <= 1 ? 100 : 1)) : null;
    const key = String(r.rateLimitType ?? '').startsWith('seven_day') ? 'weekly' : 'fiveHour';
    if (pct !== null) st.usage[key] = pct;
    for (const [w, k] of [['five_hour', 'fiveHour'], ['seven_day', 'weekly']]) { const u = r.unifiedWindows?.[w]?.utilization; if (typeof u === 'number') st.usage[k] = Math.round(u * 100); }
    const w5 = r.unifiedWindows?.five_hour, r5 = w5?.resetsAt ?? w5?.resets_at ?? w5?.reset; if (typeof r5 === 'number') st.usage.resetsAt = iso(r5 * (r5 < 1e12 ? 1000 : 1));
    const w7 = r.unifiedWindows?.seven_day, r7 = w7?.resetsAt ?? w7?.resets_at ?? w7?.reset ?? (key === 'weekly' ? r.resetsAt : null); if (typeof r7 === 'number') st.usage.weekResetsAt = iso(r7 * (r7 < 1e12 ? 1000 : 1));   // the day the week starts again: resetsAt becomes the runner's next look (4t0)
    const reset = r.resetsAt ? iso(r.resetsAt * (r.resetsAt < 1e12 ? 1000 : 1)) : null;
    if (r.status === 'rejected') { st.usage[key] = 100; st.usage.resetsAt = reset; return 'limit'; }
    if (reset && key === 'fiveHour') st.usage.resetsAt = reset;
    return null;
  }
  if (ev.type === 'assistant' && ev.parent_tool_use_id) { const h = st.helpers?.find(h => h.id === ev.parent_tool_use_id), t = ev.message?.content?.find(c => c.type === 'text' && c.text?.trim())?.text ?? ev.message?.content?.find(c => c.type === 'tool_use')?.input?.description; if (h) { h.at = iso(now); if (t) h.last = SECRET_RE.test(t) ? '(hidden)' : oneLine(t, 160); } }
  if (ev.type === 'assistant' && !ev.parent_tool_use_id) {
    const u = ev.message?.usage; if (u) st.context = (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0);
    for (const c of ev.message?.content ?? []) {
      if (c.type === 'text' && c.text?.trim()) { st.lastText = oneLine(c.text); step(st, now, 'say', c.text); }
      if (c.type !== 'tool_use') continue;
      step(st, now, KIND[c.name] ?? 'run', c.input?.description ?? (c.input?.file_path ? path.basename(String(c.input.file_path)) : c.input?.query ?? c.input?.pattern ?? c.name));
      if (c.name === 'Task' || c.name === 'Agent') st.helpers = [...(st.helpers ?? []), { id: c.id, name: oneLine(c.input?.description ?? 'helper', 60), at: iso(now), last: null, done: false }].slice(-8);
      if (c.name === 'TodoWrite') st.task = oneLine(c.input?.todos?.find(t => t.status === 'in_progress')?.content, 160) || st.task;
      else if (c.input?.description) st.task = oneLine(c.input.description, 160);
      // the account claims through claim.mjs; the item counts only once that command succeeded (its result, below)
      const m = /claim\.mjs["']?\s+(claim|release|takeover)\s+(\S+)(?:\s+(\S+))?(?:\s+(\S+))?/.exec(c.input?.command ?? '');
      if (m) (st._claims ??= {})[c.id] = m[1] === 'release' ? null : (m[1] === 'takeover' ? m[4] : m[3])?.replace(/["']/g, '').replace(/[^\w-].*$/, '') || null;   // "3l3;" when more commands follow
    }
    if (ev.error === 'rate_limit') return 'limit';
  }
  if (ev.type === 'user') for (const c of Array.isArray(ev.message?.content) ? ev.message.content : []) {
    if (c.type === 'tool_result') { const h = st.helpers?.find(h => h.id === c.tool_use_id); if (h) { h.done = true; h.at = iso(now); } }
    if (c.type === 'tool_result' && st._claims && c.tool_use_id in st._claims) {
      if (!c.is_error) { st.item = st._claims[c.tool_use_id]; if (st.item) st.chatItem ??= st.item; }   // chatItem: the task this chat is about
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
    this.st.usage = { fiveHour: null, weekly: null, resetsAt: null, ...old.usage }; delete this.st._claims; if (this.st.sessionId && this.st.item) this.st.chatItem ??= this.st.item;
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
    const r = await run(this.cfg.claude, [...(this.cfg.claudeArgs ?? []), 'auth', 'status'], { env: this.env(), timeout: 30000 });
    let on = false; try { on = JSON.parse(r.out).loggedIn === true; } catch { /* not signed in */ }
    if (!on && !this.child) this.st.state = 'signed-out';
    else if (on && this.st.state === 'signed-out') { this.st.state = 'stopped'; this.say('signed in'); }
    this.save(); return on;
  }
  async start(text) {
    this.st.wanted = true; this.short = 0;
    if (this.st.state === 'limit' && !this.resetPassed()) { if (text && !/^Carry on with the board/.test(text)) { (this.st.later ??= []).push(String(text)); this.st.later = this.st.later.slice(-20); this.save(); this.say('at its limit: the message is kept and comes first after the reset'); return true; } this.say('at its limit: starts by itself at the reset'); return false; }
    if (!this.child && !await this.checkLogin()) { this.say('not signed in yet'); return false; }
    // came from another PC: the chat that lies here is about something older, so it is not opened again
    if (this.a.chatPerTask && !this.child && this.st.sessionId && /^You carry on here from another PC/.test(text ?? '')) { Object.assign(this.st, { sessionId: null, context: 0, chatItem: null }); delete this.st.note; text = `${this.firstPrompt()}\n\n${text}`; }
    this.prompt(`${text ?? this.firstPrompt()}${this.where()}${this.behind()}${this.timeCheck()}`); return true;
  }
  /** Everyone builds on the newest shared code (4b7): said when a chat's branch is well behind it. */
  behind() { return this.work?.behind > 15 ? `\n\nYour branch is ${this.work.behind} commits behind origin/ui/living-sleeve: merge it before you build or test.` : ''; }
  /** Once a day the first chat of each account looks for the tool that would save the most time and usage (4b9). `"daily": true` in the config. */
  timeCheck() {
    if (!this.a.daily || this.now() - (Date.parse(this.st.timeCheckAt ?? '') || 0) < 22 * 36e5) return ''; this.st.timeCheckAt = iso(this.now()); this.save();
    return '\n\nThe daily time check is due: at your next break between two pieces of work, follow .claude/skills/save-time/SKILL.md (45 minutes at most), then carry on.';
  }
  /** Which PCs are on, from the Hub's last answer. */
  where() { return this.live ? `\n\n${this.live} Plan by that: heavy work (Gradle, emulators, Playwright) only on a PC that is on, else GitHub's machines (squad/test/check.mjs).` : '';
  }
  firstPrompt() {
    if (this.st.sessionId) return 'Carry on with the board.';
    const f = path.join(this.a.worktree, 'docs', 'PROMPT-flacie-1.5.md');
    return fs.readFileSync(f, 'utf8').split(/^---$/m).slice(1).join('---').trim();
  }
  rules() { return fs.readFileSync(path.join(HERE, 'ACCOUNT-RULES.md'), 'utf8').replaceAll('{id}', this.a.id).replaceAll('{area}', this.a.area ?? 'any').replaceAll('{main}', this.cfg.mainRepo ?? 'none on this PC'); }
  /** The chat as the Hub shows it, kept beside the account's status. */
  chat(items) {
    if (!this.chatN) this.chatN = this.chatAll().length;
    if (items.length) { fs.appendFileSync(this.chatFile, items.map(x => JSON.stringify({ n: this.chatN++, at: iso(this.now()), ...x }) + '\n').join('')); }
  }
  chatAll() {
    this.chatFile ??= path.join(this.dir, 'chat.jsonl');
    const read = f => { try { return fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).flatMap(l => { try { return [JSON.parse(l)]; } catch { return []; } }); } catch { return []; } };
    if (!fs.existsSync(this.chatFile)) {   // the first time: what the log already holds (its lines carry no time)
      fs.mkdirSync(this.dir, { recursive: true }); fs.writeFileSync(this.chatFile, read(path.join(this.dir, 'log.jsonl')).flatMap(chatItems).map((x, n) => JSON.stringify({ n, at: null, ...x }) + '\n').join(''));
    }
    return read(this.chatFile).map((x, n) => ({ ...x, n }));
  }
  /** `"chatPerTask": true` (25 Dec): every step reads the whole chat again, so each task gets its own. What a chat knows goes into a note first, never into a summary made for it. Outside the repo: it may hold the owner's words. */
  noteFile() { const i = this.st.item ?? this.st.chatItem; return i ? path.join(this.dir, 'notes', `${i.replace(/[^\w-]/g, '')}.md`) : null; }
  noted() { try { return fs.statSync(this.noteFile()).mtimeMs >= (this.st.chatFrom ?? 0) && fs.statSync(this.noteFile()).size > 200; } catch { return false; } }
  noteAsk() {
    fs.mkdirSync(path.join(this.dir, 'notes'), { recursive: true });
    return `write everything the next chat needs into ${this.noteFile()?.replaceAll('\\', '/')} (outside the repo, private; replace what is there): what was asked, with the owner's own words; what was decided and why; what is done, with commit ids and branches; what was tried and did not work, and why; what still runs (GitHub run ids, worktrees); numbers you measured; the exact next step. Then commit and push your work by name and end your turn. A new chat starts by itself with that note, so nothing else is kept.`;
  }
  /** Mid-turn: another task was claimed in this chat, or it got long. Said once, and again every 60,000 tokens. */
  chatCheck() {
    const s = this.st, n = s.context ?? 0; if (!this.a.chatPerTask || !this.busy || !this.child || this.saving || n < (s.askedAt ?? 0)) return;
    const other = s.item && s.chatItem && s.item !== s.chatItem && n > SHORT_CHAT, long = n > (this.a.chatMax ?? LONG_CHAT) && this.noteFile(); if (!other && !long) return;
    s.askedAt = n + 60000; this.save();
    this.send(other ? `You claimed ${s.item}: a new task gets a new chat. Keep the claim, start nothing on it yet, and (with anything still open from ${s.chatItem}) ${this.noteAsk()}` : `This chat is long, and every step reads all of it again. At the next safe point (nothing half changed, your helpers finished, no new ones) ${this.noteAsk()}`);
  }
  /** Between turns: does the next one get a new chat? 'wait' = yes, once its helpers are done. */
  chatOver() {
    const s = this.st, n = s.context ?? 0; if (!s.sessionId || n <= SHORT_CHAT) return false;
    if (s.item && s.item === (s.chatItem ?? s.item) && n <= (this.a.chatMax ?? LONG_CHAT) && !s.askedAt) return false;
    const quiet = this.now() - (this.idleAt ?? this.now()), b = this.child ? s.background : null;
    return (b?.agents && quiet < 45 * 60000) || (b?.other && quiet < 10 * 60000) ? 'wait' : true;
  }
  /** In the middle of a turn Claude reads a new message at its next step (tried for real, 22 Dec), so it goes in at once; else it starts a turn. */
  prompt(text) { if (this.busy && this.child && !this.saving) this.send(String(text)); else { this.queue.push(String(text)); this.pump(); } }
  send(text) {
    this.chat([{ who: 'you', text: SECRET_RE.test(text) ? '(hidden: looks like a secret)' : text.slice(0, 8000) }]);
    this.child.stdin.write(JSON.stringify({ type: 'user', message: { role: 'user', content: text } }) + '\n');
  }
  open() {
    if (this.child) return;
    const args = ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--permission-mode', this.a.permissionMode ?? 'auto', '--append-system-prompt', this.rules()];
    args.push('--effort', this.a.effort ?? 'medium', '--disallowedTools', 'AskUserQuestion');   // nobody is there to answer: a question would only be a stop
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
    let text = this.queue.shift(); const s = this.st;
    if (!s.sessionId && !this.child) { s.chatFrom = this.now(); s.chatItem = s.item; delete s.askedAt; delete s.background; s.context = 0; }
    if (!s.sessionId && s.note) { let t = ''; try { t = fs.readFileSync(s.note, 'utf8').slice(0, 30000); } catch { /* none written */ } if (t) text += `\n\nThe note your last chat left for you (${s.note.replaceAll('\\', '/')}; do not repeat what it says is done):\n\n${t}`; }
    this.open(); this.busy = true; this.turnAt = this.now(); this.retryAt = null; this.idleAt = null;
    this.st.state = 'working'; this.st.lastActivity = iso(this.now()); this.save();
    this.send(text);
  }
  line(l) {
    let ev; try { ev = JSON.parse(l); } catch { return; }
    const r = readEvent(this.st, ev, this.now()); this.chat(chatItems(ev));
    if (r === 'limit' || this.kept()) return void this.hitLimit();
    if (ev.type === 'assistant' && !this.busy && this.child) { this.busy = true; this.turnAt = this.now(); this.idleAt = null; this.st.state = 'working'; }   // a message that came just as the turn ended starts one by itself
    if (ev.type === 'assistant' && !ev.parent_tool_use_id) this.chatCheck();
    if (r === 'turn-end') {
      delete this.st.note;   // read by now
      this.busy = false; this.fails = 0; this.idleAt = this.now(); this.st.state = 'idle';
      this.short = this.now() - this.turnAt < 45000 ? this.short + 1 : 0;   // three quick turns in a row = nothing to do or waiting for the owner: stop asking
      this.save(); this.pump();
    }
    if (!this.savedAt || this.now() - this.savedAt > 3000) { this.savedAt = this.now(); this.save(); }
  }
  /** Tracked work only (the repo is public: new files are the account's own job to add by name), scanned for secrets, to its own branch. */
  async saveWork(why, to = this.st.branch) {
    const git = (...a) => run('git', a, { cwd: this.a.worktree });
    const branch = (await git('rev-parse', '--abbrev-ref', 'HEAD')).out.trim();
    if (branch !== this.st.branch) { this.say(`on ${branch}, not ${this.st.branch}: its work is not saved by itself`); return false; }
    if ((await git('rev-parse', '-q', '--verify', 'MERGE_HEAD')).ok || fs.existsSync((await git('rev-parse', '--path-format=absolute', '--git-path', 'rebase-merge')).out.trim())) { this.say('in the middle of a merge: its work is not saved by itself'); return false; }
    const diff = await git('diff', 'HEAD');
    if (SECRET_RE.test(diff.out)) { this.say('its changes look like they hold a secret: not pushed'); return false; }
    if (diff.out.trim()) { await git('add', '-u'); const c = await git('commit', '-qm', `WIP ${this.a.id}${this.st.item ? ` ${this.st.item}` : ''}: ${why}`); if (!c.ok) { this.say(`could not save its work: ${oneLine(c.err, 120)}`); return false; } }
    const p = await git('push', '-q', '--force-with-lease', 'origin', `HEAD:refs/heads/${to}`);   // only ever its own branch
    const extra = (await git('ls-files', '--others', '--exclude-standard')).out.split('\n').filter(Boolean).length;
    this.say(p.ok ? `work saved on ${to}${extra ? ` (${extra} new files only on this PC)` : ''}` : `could not push its work: ${oneLine(p.err, 120)}`);
    return p.ok;
  }
  kill() {
    const c = this.child; this.child = null; this.busy = false; if (!c?.pid) return Promise.resolve();
    return new Promise(done => { c.once('close', done); setTimeout(done, 8000); if (WIN) execFile('taskkill', ['/T', '/F', '/PID', String(c.pid)], () => {}); else try { process.kill(-c.pid, 'SIGTERM'); } catch { c.kill(); } });
  }
  /** `keepFree: 20` in the config leaves that much of every 5-hour limit to the owner's own chat on the same account: it stops there as at a limit. */
  kept() { const u = this.st.usage, f = this.free(); return !!this.child && !this.saving && (this.weekKept() || (f > 0 && typeof u.fiveHour === 'number' && u.fiveHour >= 100 - f)); }   // an old reset time: hitLimit looks again in an hour
  /** `keepFreeNight: {free: 5, until: "<date>"}`: a 5-hour block that ends before then may be used up to that, the first one after it keeps keepFree again (24 Dec). */
  free() { const n = this.a.keepFreeNight, r = Date.parse(this.st.usage.resetsAt ?? 0); return n && this.now() < Date.parse(n.until) && r > this.now() && r <= Date.parse(n.until) ? n.free : this.a.keepFree ?? 0; }
  /** `keepWeek: {free: 10, until: "<when the week resets>"}`: stops there until the week is new. */
  weekKept() { const k = this.a.keepWeek, w = this.st.usage.weekly; return !!k && this.now() < Date.parse(k.until) && typeof w === 'number' && w >= 100 - k.free; }
  async hitLimit() {
    if (this.saving) return; this.saving = true; this.queue = [];
    this.st.usage.resetsAt ??= iso(this.now() + 3600000);   // unknown: look again in an hour
    if (Date.parse(this.st.usage.resetsAt) <= this.now()) this.st.usage.resetsAt = iso(this.now() + 3600000);
    // the week's limit: the owner can reset it any time, so look again every hour, not only on the day it says (4c3)
    if (Date.parse(this.st.usage.resetsAt) > this.now() + 6 * 3600000) this.st.usage.resetsAt = iso(this.now() + 3600000);
    await this.kill(); this.say(`hit its limit, resets ${this.st.usage.resetsAt.slice(11, 16)} UTC`);
    await this.saveWork('at its limit').catch(e => this.say(e.message));
    this.saving = false; this.st.state = 'limit'; this.save();   // reported only now, so the next account finds the work pushed
  }
  /** standby = this account runs on another PC now: what lies here goes to a branch of its own, never over the newer work. */
  async stop(standby = false) {
    this.st.wanted = false; this.queue = []; if (this.saving) return;
    const ran = !!this.child; this.saving = true; await this.kill();
    if (ran) await this.saveWork(standby ? 'was still running on a second PC' : 'stopped', standby ? `${this.st.branch}-${String(this.cfg.host).replace(/[^\w-]/g, '')}` : this.st.branch).catch(e => this.say(e.message));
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
    if (s.state === 'limit' && this.resetPassed() && !this.weekKept()) {
      s.usage = { fiveHour: null, weekly: s.usage.weekly === 100 ? null : s.usage.weekly, resetsAt: null, weekResetsAt: s.usage.weekResetsAt ?? null }; s.state = s.wanted ? 'idle' : 'stopped'; const had = s.item; s.item = null; const kept = s.later ?? []; delete s.later; this.say('its limit has reset'); this.save();
      if (kept.length) { s.wanted = true; s.state = 'idle'; this.prompt(`Your limit has reset. ${had ? `Your item ${had} may be with another account now: run claim.mjs list. ` : ''}While you were at it, this came in. Do it first, then carry on with the board:\n\n${kept.join('\n\n---\n\n')}${this.where()}`); }
      else if (s.wanted && !this.oneAtATime && this.ahead()) this.idleAt = now;
      else if (s.wanted && !this.oneAtATime) this.prompt(`Your limit has reset. ${had ? `Your item ${had} may have been picked up by another account: run claim.mjs list, and leave it if it is not yours any more. ` : ''}Carry on with the board.${this.where()}`);
    }
    // no sign of life for an hour inside one turn = hung (a long build is under an hour): start that chat again
    if (this.busy && this.child && now - Math.max(this.turnAt, Date.parse(s.lastActivity ?? 0) || 0) > 3600000) { this.say('hung for an hour: restarted'); this.saving = true; await this.kill(); this.saving = false; this.queue = []; s.state = 'idle'; this.save(); this.prompt('You were restarted because nothing happened for an hour: something you ran was hanging. Check git status, do not run that same command the same way again, and carry on.'); return; }
    if (s.state === 'error' && s.wanted && this.retryAt && now > this.retryAt) { this.retryAt = null; this.prompt('Carry on with the board.'); }
    // Every step reads the whole chat again, so between items a long one is closed and the next item gets a new one (the code, the claim and the board hold what matters).
    if (this.a.chatPerTask && s.state === 'idle' && s.wanted && !this.busy && !this.queue.length) {
      const over = this.chatOver(); if (over === 'wait') return;
      if (over) {
        // a task still going on needs its note: asked for once more if there is none, then the board, the commits and the claim must do
        const same = this.noteFile() && (s.item || s.askedAt); if (same && !this.noted() && !this.noteAsked) { this.noteAsked = true; return void this.prompt(`Before anything else, ${this.noteAsk()}`); }
        this.noteAsked = false; const note = same && this.noted() ? this.noteFile() : null; this.saving = true; await this.kill(); this.saving = false;
        Object.assign(s, { state: 'idle', sessionId: null, context: 0, chatItem: null, note }); if (!note) delete s.note; delete s.askedAt; delete s.background; this.fresh = true; this.short = 0; this.idleAt ??= now; this.say(`starts a new chat${s.item ? ` for ${s.item}` : ''}${note ? ', with its note' : ''}`); this.save();
      }
    } else if (s.state === 'idle' && s.wanted && !this.busy && !this.queue.length && s.sessionId && (s.context ?? 0) > (s.item ? 220000 : 90000)) { this.saving = true; await this.kill(); this.saving = false; s.state = 'idle'; s.sessionId = null; s.context = 0; this.say('starts a fresh chat to save usage'); this.fresh = true; this.save(); }
    if (s.state === 'idle' && s.wanted && !this.busy && this.idleAt && now - this.idleAt > this.continueAfter && this.short < 3 && !this.oneAtATimeHold && !this.ahead()) { const text = this.fresh && s.note && s.item ? `You go on with ${s.item} in a new chat; you hold item ${s.item} and your claim, branch and commits are as you left them. Your note below has what matters: start at its next step. Do not read the board, the handoffs or finished work again; look up only what a step needs.` : this.fresh ? `${this.firstPrompt()}\n\nThis is a new chat for the same account: your branch may already hold work${s.item ? `, and you hold item ${s.item}: read its queue line, your last commits and git status, and finish it` : ''}.` : 'Carry on with the board. If you wait for the owner on one item, take the next one.'; this.fresh = false; this.prompt(text); }
  }
}

/** One line of an account's Claude output -> what its chat shows: [{who: claude|tool, text, more?}]. Thinking and tool results are left out, secrets hidden. */
export function chatItems(ev) {
  if (ev.type !== 'assistant' || !Array.isArray(ev.message?.content)) return [];
  const safe = (t, n) => { const s = String(t ?? '').trim().slice(0, n); return SECRET_RE.test(s) ? '(hidden: looks like a secret)' : s; }, sub = ev.parent_tool_use_id ? { sub: ev.parent_tool_use_id } : {};
  return ev.message.content.map(c => {
    if (c.type === 'text' && c.text?.trim()) return { who: 'claude', text: safe(c.text, 8000), ...sub };
    if (c.type !== 'tool_use') return null;
    const i = c.input ?? {}, file = i.file_path ? path.basename(String(i.file_path)) : ''; return { who: 'tool', text: safe(i.description || `${c.name} ${file || i.query || i.pattern || ''}`, 200), more: safe(i.command ?? (file ? `${c.name} ${file}` : ''), 1500), ...sub };
  }).filter(Boolean);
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
    if (c.type === 'tool' && ['web', 'beta'].includes(c.tool)) return this.releasing ? { ok: false, out: 'Another release is going.' } : (this.releasing = release(c, { cfg: this.cfg, run }).finally(() => { this.releasing = null; this.readyAt = 0; }));
    if (c.type === 'tool') return tool(c, { cfg: this.cfg, run, call: (...a) => this.call(...a) });
    if (c.type === 'shot' && c.forAccount) return this.shotFor(c);
    const a = this.accounts.get(c.account); if (!a) return { ok: false, out: 'no such account here' };
    if (c.type === 'start') return { ok: await a.start() };
    if (c.type === 'stop') { await a.stop(c.standby === true); return { ok: true }; }
    if (c.type === 'nudge' && !a.busy && a.st.wanted && a.ahead()) { a.short = 0; return { ok: true, out: 'pacing its week: carries on by itself' }; }
    if (c.type === 'reset') { if (a.st.state === 'limit') { a.st.usage.resetsAt = iso(0); a.st.wanted = true; a.save(); await a.tick(); } return { ok: true }; }   // the owner reset the limit: go on now
    if (c.type === 'prompt' || c.type === 'nudge') { if (!c.text) return { ok: false, out: 'empty' }; return { ok: await a.start(await this.ownerPics(String(c.text), a)) }; }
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
  /** Chats go out only while someone has one open: the newest page first, then what is new, older pages when asked. want = [{account, after?, before?}] */
  async sendChats(want) {
    for (const w of want.slice(0, 5)) {
      const a = this.accounts.get(w.account); if (!a) continue; const all = a.chatAll(), num = v => Number.isInteger(v) && v >= 0;
      const items = num(w.before) ? all.slice(Math.max(0, w.before - 100), w.before) : num(w.after) && w.after < all.length ? all.slice(w.after + 1).slice(0, 200) : num(w.after) ? [] : all.slice(-100);
      const key = `${w.account}:${w.before ?? ''}`; if (!items.length && this.chatTold?.[key] === all.length) continue;
      if ((await this.call('POST', `/agent/chat?account=${w.account}`, JSON.stringify({ total: all.length, items }))).ok) (this.chatTold ??= {})[key] = all.length;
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
      await this.progress(); const accounts = [...this.accounts.values()].map(({ work, st: { wanted, _claims, later, ...s } }) => ({ ...s, ...(s.state === 'limit' && !wanted && { state: 'stopped' }), ...(work && { work }) }));
      const r = await this.call('POST', '/agent/sync', JSON.stringify({ host: this.cfg.host, pics: true, accounts, results: res, events: ev, can: this.cfg.can ?? ['claude'], ...(this.runs ? { runs: this.runs } : {}), ...(this.ready ? { ready: this.ready } : {}), ...(this.lead !== undefined ? { lead: this.lead } : {}), ...(this.machine?.now ? { machine: this.machine.now } : {}), ...(ask.length ? { requests: ask.map(r => r.q) } : {}) }));
      if (!r.ok) throw new Error(`hub says ${r.status}`);
      const j = await r.json(); this.hubDown = false; this.watch(Array.isArray(j.watch) ? j.watch : []); this.chats = Array.isArray(j.chats) ? j.chats : []; this.keepPicks(j.picks); this.keepSaid(j.said);
      for (const q of ask) fs.rmSync(q.from, { force: true }); this.requests = this.requests.filter(q => !ask.includes(q));
      for (const a of this.accounts.values()) { a.oneAtATime = j.mode === 'one-at-a-time'; a.live = typeof j.live === 'string' ? oneLine(j.live, 600) : ''; } this.elsewhere = Array.isArray(j.elsewhere) ? j.elsewhere : [];
      for (const c of j.commands ?? []) this.take(c);
      await this.sendChats(this.chats); await this.sendShots(); await this.sendChanges(); await this.sendSaid(); await this.fetchWaiting(); await this.sendBoard(); await this.sendNotes(); await this.sendMockups();
    } catch (e) { this.events.unshift(...ev); this.results.unshift(...res); if (!this.hubDown) console.log(`${iso()} hub: ${e.message}`); this.hubDown = true; this.watch([]); }
    finally { this.syncing = false; }
  }
  /** How far each account really is: its last own commit (the automatic saves do not count) and the proven parts of its task. */
  async progress() {
    if (Date.now() - (this.progressAt ?? 0) < 30000) return; this.progressAt = Date.now();
    await Promise.all([...this.accounts.values()].map(async a => {
      const g = await run('git', ['log', '-1', '--no-merges', '--first-parent', '--invert-grep', '--grep=^WIP ', '--grep=^NOW', '--grep=^Queue', '--format=%ct'], { cwd: a.a.worktree, timeout: 10000 }), item = a.st.item; let t = null;
      if (/^[\w-]{1,12}$/.test(item ?? '')) try { t = JSON.parse(fs.readFileSync(path.join(a.a.worktree, 'docs/tasks', `${item}.json`), 'utf8')).parts; } catch { /* no checklist yet */ }
      const b = await run('git', ['rev-list', '--count', 'HEAD..origin/ui/living-sleeve'], { cwd: a.a.worktree, timeout: 10000 });
      a.work = { at: Number(g.out.trim()) * 1000 || null, item, ...(Number(b.out.trim()) ? { behind: Number(b.out.trim()) } : {}), ...(Array.isArray(t) ? { of: t.length, web: t.filter(p => p.web).length, phone: t.filter(p => p.phone).length } : {}) };
    }));
  }
  /** Old build folders and releases go by themselves, twice a day (4b7): squad/setup/keep.mjs. */
  async tidy() {
    const f = path.join(this.cfg.mainRepo ?? '', 'squad/setup/keep.mjs'); if (!this.cfg.mainRepo || !fs.existsSync(f)) return;
    const r = await run(process.execPath, [f], { cwd: this.cfg.mainRepo, timeout: 600000 }); console.log(`${iso()} tidy: ${oneLine(r.out.trim().split('\n').at(-1) || r.err, 160)}`);
  }
  /** Every phone walk once a night (4k4): the shared code goes to night/walks, which starts them at GitHub (nightly-walks.yml). Only on the PC that keeps the list; not when the app is the one that walked last. */
  async nightWalks(now = new Date()) {
    const repo = this.cfg.mainRepo, day = now.toDateString(); if (!this.cfg.can?.includes('board') || !repo || now.getHours() < 1 || now.getHours() >= 6 || this.walkedOn === day) return;
    const git = async (...a) => { const r = await run('git', a, { cwd: repo, timeout: 90000 }); if (!r.ok) throw new Error(`night walks: ${oneLine(r.err, 160)}`); return r.out.trim(); };
    await git('fetch', '-q', 'origin', '+refs/heads/ui/living-sleeve:refs/remotes/origin/ui/living-sleeve'); const sha = await git('rev-parse', 'refs/remotes/origin/ui/living-sleeve'), was = (await git('ls-remote', 'origin', 'refs/heads/night/walks')).split(/\s/)[0];
    if (was) await git('fetch', '-q', 'origin', '+refs/heads/night/walks:refs/remotes/origin/night/walks');
    const app = async (s) => (await Promise.all(['android', 'ipodsync'].map(d => git('rev-parse', `${s}:${d}`)))).join();
    if (!was || await app(was) !== await app(sha)) { await git('push', '-q', '--force', 'origin', `${sha}:refs/heads/night/walks`); console.log(`${iso()} night walks: started for ${sha.slice(0, 9)}`); }
    this.walkedOn = day;
  }
  /** May the website or a beta go out from the Hub (4h9)? Every 2 minutes; no answer from GitHub means no. */
  async readReady() {
    if (!this.cfg.can?.includes('board') || !this.cfg.mainRepo || this.readingReady || Date.now() - (this.readyAt ?? 0) < 120000) return; this.readingReady = true; this.readyAt = Date.now();
    try { const r = await ready({ cfg: this.cfg, run }); this.ready = r && { code: r.code, web: r.web, beta: r.beta }; } catch (e) { const why = oneLine(`${e.message}: not known whether the tests passed.`, 160); this.ready = { code: null, web: { ok: false, why }, beta: { ok: false, why } }; } finally { this.readingReady = false; }
  }
  /** The test runs on GitHub, every 2 minutes, with the names of what failed. Only on the PC that keeps the list. */
  async readRuns() {
    if (!this.cfg.can?.includes('board') || !this.cfg.mainRepo || this.readingRuns || Date.now() - (this.runsAt ?? 0) < 120000) return; this.readingRuns = true; this.runsAt = Date.now();
    try {
      const gh = (...a) => run('gh', a, { cwd: this.cfg.mainRepo, timeout: 30000 }), r = await gh('run', 'list', '-L', '80', '--json', 'databaseId,name,status,conclusion,headBranch,createdAt'); if (!r.ok) throw new Error(oneLine(r.err, 160));
      const bad = ['failure', 'timed_out', 'startup_failure'], l = JSON.parse(r.out).map(x => ({ id: x.databaseId, name: x.name, branch: x.headBranch ?? '', state: x.status === 'completed' ? x.conclusion : x.status, at: Date.parse(x.createdAt) })), seen = new Set(), names = (this.failedIn ??= new Map()); let left = 8;
      for (const x of l) {
        const k = `${x.name}|${x.branch}`; if (!bad.includes(x.state) || seen.has(k)) continue; seen.add(k);
        if (!names.has(x.id) && left-- > 0) { const f = await this.failedNames(gh, x.id); if (f) names.set(x.id, f); } x.failed = names.get(x.id) ?? [];
      }
      for (const k of names.keys()) if (!l.some(x => x.id === k)) names.delete(k); this.runs = l; this.runsDown = false;
    } catch (e) { if (!this.runsDown) console.log(`${iso()} GitHub runs: ${e.message}`); this.runsDown = true; }
    finally { this.readingRuns = false; }
  }
  async failedNames(gh, id) {
    const j = await gh('run', 'view', String(id), '--json', 'jobs'); if (!j.ok) return null; const out = new Set();
    for (const x of JSON.parse(j.out).jobs.filter(y => y.conclusion === 'failure').slice(0, 6)) {
      const r = await gh('api', `repos/{owner}/{repo}/check-runs/${x.databaseId}/annotations`), had = out.size; if (!r.ok) return null;
      for (const n of JSON.parse(r.out)) { if (n.annotation_level !== 'failure' || /^Process completed with exit code|^\S*Node\.js v\d|^> Task |^\* What went wrong/.test(n.message)) continue; const t = /\.spec\.ts/.test(n.title ?? '') ? n.title.replace(/:\d+:\d+/, '') : `${n.title && !/^\.github$/.test(n.title) ? `${n.title} ` : ''}${n.message}`.replace(/^phone:: ?/, ''); out.add(oneLine(t, 150)); }
      if (out.size === had) out.add(oneLine(`the job "${x.name}"`, 150));
    }
    return [...out].slice(0, 12);
  }
  /** The owner's screenshots in a message: saved beside this account's own, and the message says where. */
  async ownerPics(text, a) {
    for (const [mark, id] of text.matchAll(/\{owner-pic:([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\}/g)) {
      let at = '(this screenshot could not be fetched: say so in your answer)';
      try { const r = await this.call('GET', `/agent/owner-pic?id=${id}`); if (r.ok) { const d = path.join(a.dir, 'from-owner'); fs.mkdirSync(d, { recursive: true }); const f = path.join(d, `${id}.${/png/.test(r.headers.get('content-type') ?? '') ? 'png' : 'jpg'}`); fs.writeFileSync(f, Buffer.from(await r.arrayBuffer())); at = f.replace(/\\/g, '/'); } } catch { /* said in the message */ }
      text = text.replace(mark, () => at);
    }
    return text;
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
  /** Before/after pictures an account saved with squad/shots/change.mjs: <account>/changes/<item>.<kind>.<name>.<side>.jpg. Sent once, then moved to changes/sent. */
  async sendChanges() {
    for (const a of this.accounts.values()) {
      const d = path.join(a.dir, 'changes'); if (!fs.existsSync(d)) continue;
      for (const f of fs.readdirSync(d).slice(0, 10)) {
        const m = /^([0-9][a-z][0-9][a-z]?)\.(web|phone)\.([a-z0-9-]{1,40})\.(before|after)\.jpg$/.exec(f); if (!m) continue;
        const r = await this.call('PUT', `/agent/change?account=${a.a.id}&item=${m[1]}&kind=${m[2]}&name=${m[3]}&side=${m[4]}`, fs.readFileSync(path.join(d, f)), 'image/jpeg');
        if (r.ok) { fs.mkdirSync(path.join(d, 'sent'), { recursive: true }); fs.renameSync(path.join(d, f), path.join(d, 'sent', f)); }
      }
    }
  }
  /** The list goes out as soon as one of its files changes, so a finished item ticks off on the Hub within seconds. */
  boardMoved() {
    const at = ['BOARD.md', 'QUEUE-OPEN.md', 'QUEUE-DONE.md'].map(f => { try { return fs.statSync(path.join(this.cfg.mainRepo, 'docs', f)).mtimeMs; } catch { return 0; } }).join() + this.picksAt();
    if (at === this.boardFiles && Date.now() - (this.boardAt ?? 0) < 60000) return false; this.boardFiles = at; return true;
  }
  /** The owner's picks, from the Hub to this PC only (the repo is public): pick.mjs list reads this file. */
  keepPicks(p) {
    if (!Array.isArray(p)) return; const s = JSON.stringify(p.filter(x => /^[a-z0-9][a-z0-9-]{1,40}$/.test(x?.id ?? '')).map(x => ({ id: x.id, choice: String(x.choice).slice(0, 8), note: String(x.note ?? '').slice(0, 1000), at: x.at }))); if (s === this.picksText) return;
    const f = path.join(this.cfg.stateDir, 'picks.json'); fs.writeFileSync(`${f}.tmp`, s); fs.renameSync(`${f}.tmp`, f); this.picksText = s;
  }
  /** What the owner said anywhere (4c2): said.mjs list and pick.mjs list read this file. */
  keepSaid(l) {
    if (!Array.isArray(l)) return; const s = JSON.stringify(l.slice(-60)); if (s === this.saidText) return;
    const f = path.join(this.cfg.stateDir, 'said.json'); fs.writeFileSync(`${f}.tmp`, s); fs.renameSync(`${f}.tmp`, f); this.saidText = s;
  }
  /** What the owner told a chat on this PC, passed on by it with said.mjs add. */
  async sendSaid() {
    const d = path.join(this.cfg.stateDir, 'said-out'); if (!fs.existsSync(d)) return;
    for (const f of fs.readdirSync(d).filter(x => x.endsWith('.json')).sort().slice(0, 10)) { const p = path.join(d, f), r = await this.call('POST', '/agent/said', fs.readFileSync(p)); if (r.ok || r.status === 400) fs.unlinkSync(p); }
  }
  picksAt() { const d = path.join(this.cfg.mainRepo, 'docs/picks'); try { return fs.readdirSync(d).map(f => f + fs.statSync(path.join(d, f)).mtimeMs).join(); } catch { return ''; } }
  /** Other PCs' pushes reach the main checkout by fast-forward only; anything in the way = left alone. */
  async freshen() { if (!this.cfg.mainRepo) return; const g = (...a) => run('git', a, { cwd: this.cfg.mainRepo }); if ((await g('fetch', '-q')).ok) await g('merge', '-q', '--ff-only', '@{u}'); }
  async sendMockups() {
    const tool = path.join(this.cfg.mainRepo ?? '', 'squad/board/mockups-read.mjs');
    if (!this.cfg.can?.includes('board') || Date.now() - (this.mocksAt ?? 0) < 300000 || !fs.existsSync(tool)) return; this.mocksAt = Date.now(); // a new pick needs its mockups soon
    const p = await new Promise(done => execFile(process.execPath, [tool], { env: { ...process.env, SQUAD_REPO: this.cfg.mainRepo }, windowsHide: true, timeout: 60000, maxBuffer: 32 << 20 }, (e, out) => done(e ? null : out)));
    if (p && p !== this.mocks && (await this.call('POST', '/agent/mockups', p)).ok) this.mocks = p;
  }
  async sendBoard() {
    if (!this.cfg.can?.includes('board') || !this.boardMoved()) return; this.boardAt = Date.now();
    const r = await run(process.execPath, [path.join(this.cfg.mainRepo, 'squad/board/board-read.mjs')], { env: { ...process.env, SQUAD_REPO: this.cfg.mainRepo } });
    // again every 10 minutes: a Hub that was replaced meanwhile may have read the last one the old way
    if (r.ok && (r.out !== this.board || Date.now() - this.boardSent > 600000) && (await this.call('POST', '/agent/board', r.out)).ok) { this.board = r.out; this.boardSent = Date.now(); }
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
    await this.sync();   // first: does the Hub run one of these on another PC now? (a PC that was switched off comes back)
    for (const a of this.accounts.values()) if (this.elsewhere?.includes(a.a.id)) { a.st.wanted = false; a.save(); }
    for (const a of this.accounts.values()) { a.checkLogin().then(on => { if (on && a.st.wanted && a.st.state !== 'limit') return a.start('Carry on with the board.'); }); }
    this.machine = new Machine(this.cfg.host, () => [...this.accounts.values()].filter(a => a.child?.pid).map(a => [a.a.id, a.child.pid])); this.machine.start();
    const every = (ms, f) => setInterval(() => Promise.resolve().then(f).catch(e => console.log(`${iso()} ${e.message}`)), ms);
    every(30000, () => this.freshen()); every(1000, () => this.inbox()); every(5000, () => this.sync()); every(20000, () => this.readRuns()); every(20000, () => this.readReady()); every(20000, () => { if (this.cfg.mainRepo) this.lead = lead(this.cfg.mainRepo, { secret: (t) => SECRET_RE.test(t) }); }); every(10 * 60000, () => this.nightWalks()); every(12 * 36e5, () => this.tidy()); setTimeout(() => this.tidy().catch(() => {}), 15 * 60000).unref(); every(5000, () => Promise.all([...this.accounts.values()].map(a => a.tick())));
    const bye = async () => { this.watch([]); this.machine.stop(); await Promise.all([...this.accounts.values()].map(a => a.kill())); process.exit(0); };
    process.on('SIGINT', bye); process.on('SIGTERM', bye);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const cfg = JSON.parse(fs.readFileSync(process.env.SQUAD_RUNNER_CONFIG, 'utf8'));
  new Runner(cfg).go().catch(e => { console.error(e.message); process.exit(1); });
}
