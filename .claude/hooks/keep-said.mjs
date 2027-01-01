// UserPromptSubmit: each message the owner writes in a chat of this project is kept word for word in a private file outside the repo (4z8), one JSON line each, with time, account and chat.
// Not in the squad's own unattended chats (SQUAD_ACCOUNT): what reaches those comes through the runner, reminders of the Hub among it, and the Hub keeps the owner's own.
// Never prints (it would land in the chat), never stops a message, always exit 0. Off until settings.json names it.
// The account: --account <name> in the settings line, else the name of the account's config folder (CLAUDE_CONFIG_DIR), else "app".
// The file: SAID_FILE, else squad/state/<account>/said.jsonl in the handoff folder (SQUAD_HANDOFF, else C:/FLACie-handoff). No such folder on this PC, or a place inside a git checkout: nothing is kept.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const LIMIT = 4000;
const SECRET = /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)|sk-ant-[A-Za-z0-9_-]{10,}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}/g;   // (as in runner.mjs)
/** What a hook is given on stdin, {} when it is not an object. */
export async function input() {
  let s = ''; for await (const d of process.stdin.setEncoding('utf8')) s += d;
  try { const j = JSON.parse(s.replace(/^\uFEFF/, '')); return j && typeof j === 'object' ? j : {}; } catch { return {}; }
}
const up = (dir, has) => { for (let d = path.resolve(dir); ; d = path.dirname(d)) { if (fs.existsSync(path.join(d, has))) return d; if (path.dirname(d) === d) return null; } };
/** The checkout of this project a chat stands in, or null. */
export const project = (cwd) => up(typeof cwd === 'string' && cwd ? cwd : process.env.CLAUDE_PROJECT_DIR || process.cwd(), 'docs/waves/TEAM.md');
/** The owner's own words, or '' for what Claude Code itself puts in a chat. */
export function words(prompt) {
  const t = typeof prompt === 'string' ? prompt.trim() : '';
  return /^<(task-notification|system-reminder|side-sessions-event|ci-monitor-event|teammate-message|agent-message|scheduled-task|local-command-stdout|local-command-caveat)\b/.test(t) ? '' : t.replace(SECRET, '(hidden: looks like a secret)');
}
const NAME = /^[a-z0-9][a-z0-9_-]{0,30}$/i;
/** Whose chat this is: the name in the settings line, else of the account's own config folder, else "app" (the usual ~/.claude). */
export function account(argv = process.argv, env = process.env) {
  const i = argv.indexOf('--account'), n = i < 0 ? path.basename(env.CLAUDE_CONFIG_DIR ?? '') : argv[i + 1] ?? '';
  return NAME.test(n) ? n : 'app';
}
export const handoff = (env = process.env) => env.SQUAD_HANDOFF || 'C:/FLACie-handoff';
/** The private file, or null when there is no safe place. */
export function place(env = process.env, who = account()) {
  const hand = handoff(env); if (!env.SAID_FILE && !fs.existsSync(hand)) return null;
  const f = path.resolve(env.SAID_FILE || path.join(hand, 'squad', 'state', who, 'said.jsonl')); return up(path.dirname(f), '.git') ? null : f;
}

if (process.argv[1] === fileURLToPath(import.meta.url) && !process.env.SQUAD_ACCOUNT) {
  setTimeout(() => process.exit(0), LIMIT);
  try {
    const j = await input(), text = words(j.prompt), who = account(), f = text && project(j.cwd) && place(process.env, who);
    if (f) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.appendFileSync(f, JSON.stringify({ at: new Date().toISOString(), account: who, chat: String(j.session_id ?? '').slice(0, 8), text }) + '\n', { mode: 0o600 }); }
  } catch { /* never in the way of a chat */ }
  process.exit(0);
}
