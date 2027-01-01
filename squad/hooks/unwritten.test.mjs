// node --test squad/hooks/unwritten.test.mjs     Run as Claude Code runs it, on a throwaway folder; the messages are kept by the real keep-said.mjs.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { inAsks } from './unwritten.mjs';

const top = fs.mkdtempSync(path.join(os.tmpdir(), 'unwritten-')); after(() => fs.rmSync(top, { recursive: true, force: true, maxRetries: 5 }));
const at = (...p) => path.join(top, ...p), here = (p) => fileURLToPath(new URL(p, import.meta.url));
fs.mkdirSync(at('hand')); fs.mkdirSync(at('else')); fs.mkdirSync(at('repo', 'docs', 'waves'), { recursive: true }); fs.mkdirSync(at('repo', 'docs', 'private')); fs.writeFileSync(at('repo', 'docs', 'waves', 'TEAM.md'), '# Team\n');
function run(script, args, stdin = '', more = {}) {
  const env = { ...process.env, SQUAD_HANDOFF: at('hand'), SQUAD_MAIN: at('repo'), ...more }; for (const k of ['SQUAD_ACCOUNT', 'SAID_FILE', 'CLAUDE_CONFIG_DIR']) if (!(k in more)) delete env[k];
  const r = spawnSync(process.execPath, [here(script), ...args], { cwd: at('repo'), env, input: typeof stdin === 'string' ? stdin : JSON.stringify(stdin), encoding: 'utf8', timeout: 25_000, windowsHide: true });
  return { code: r.status, out: r.stdout, err: r.stderr };
}
const msg = (prompt, chat = 'chat-one', more) => ({ hook_event_name: 'UserPromptSubmit', session_id: chat, cwd: at('repo'), prompt, ...more });
const keep = (m) => assert.equal(run('../../.claude/hooks/keep-said.mjs', [], m).code, 0);
const remind = (m, env) => { const r = run('./unwritten.mjs', [], m, env); assert.equal(r.code, 0); assert.equal(r.err, ''); return r.out; };
const START = { hook_event_name: 'SessionStart', source: 'startup', session_id: 'chat-new', cwd: at('repo') };

test('reminds until it is marked: this chat at each message, a new chat of every one', () => {
  assert.equal(remind(START), '');
  keep(msg('make the heart green')); assert.equal(remind(msg('make the heart green')), '', 'not for the message being sent');
  const out = remind(msg('and now?')); assert.match(out, /make the heart green/); assert.equal(remind(msg('hello', 'chat-two')), '', 'not another chat\'s');
  assert.match(remind(START), /make the heart green/);
  const k = /^([0-9a-f]{8})  /m.exec(out)[1]; assert.equal(run('./unwritten.mjs', ['done', 'ffffffff']).code, 1); assert.match(remind(START), /green/);
  assert.match(run('./unwritten.mjs', ['done', k]).out, /1 marked, 0 still open/); assert.equal(remind(START), ''); assert.equal(remind(msg('and now?')), '');
  assert.doesNotMatch(fs.readFileSync(at('hand', 'private', 'said-written.txt'), 'utf8'), /green/);
});
test('what log-ask.py wrote down counts by itself; a short word inside another sentence does not', () => {
  keep(msg('The "stop" button\nis too small')); assert.match(remind(START), /too small/);
  fs.writeFileSync(at('repo', 'docs', 'private', 'ASKS.md'), '- **1a1** (1 Jan): "The "stop" button is too small". So: bigger\r\n'); assert.equal(remind(START), '');
  assert.ok(!inAsks('yes', '- "yes please". So: x')); assert.ok(inAsks('yes', '- "yes". So: x'));
});
test('silent for the squad\'s own chats, Claude Code\'s own messages, another project, broken input', () => {
  for (let i = 0; i < 7; i++) keep(msg(`wish ${i}`));
  const out = remind(msg('next')); assert.match(out, /wish 6/); assert.doesNotMatch(out, /wish 1\b/); assert.match(out, /and 2 older/);
  assert.equal(remind(START, { SQUAD_ACCOUNT: 'a1' }), ''); assert.equal(remind(msg('<task-notification>x</task-notification>')), ''); assert.equal(remind({ ...START, cwd: at('else') }), '');
  for (const s of ['', '{broken', 'null', '[]']) assert.equal(remind(s), '');
  assert.match(run('./unwritten.mjs', ['list']).out, /wish 0/); assert.match(run('./unwritten.mjs', ['done', 'all']).out, /7 marked, 0/); assert.match(run('./unwritten.mjs', ['list']).out, /everything/);
});
