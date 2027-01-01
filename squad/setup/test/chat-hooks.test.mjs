// node --test squad/setup/test/chat-hooks.test.mjs     The installer, on settings files in a throwaway folder; the installed commands are run through a shell.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const top = fs.mkdtempSync(path.join(os.tmpdir(), 'chat hooks ')); after(() => fs.rmSync(top, { recursive: true, force: true, maxRetries: 5 }));
const at = (...p) => path.join(top, ...p), script = fileURLToPath(new URL('../chat-hooks.mjs', import.meta.url));
const run = (...a) => { const r = spawnSync(process.execPath, [script, ...a], { encoding: 'utf8', windowsHide: true, timeout: 25_000 }); return { code: r.status, out: r.stdout + r.stderr }; };
const read = (f) => JSON.parse(fs.readFileSync(f, 'utf8')), backups = (f) => fs.readdirSync(path.dirname(f)).filter((n) => n.startsWith(`${path.basename(f)}.bak-`));
const commands = (f, event) => (read(f).hooks?.[event] ?? []).flatMap((g) => g.hooks.map((h) => h.command));
const OLD = { model: 'x', env: { A: 'secret-value' }, permissions: { allow: ['Bash(ls)'] }, hooks: {
  PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'guard' }] }],
  SessionStart: [{ hooks: [{ type: 'command', command: 'mine' }, { type: 'command', command: 'node "$CLAUDE_PROJECT_DIR/.claude/hooks/team-part.mjs"' }] }] } };
const fresh = (name, value = OLD) => { const d = at(name); fs.mkdirSync(d); const f = path.join(d, 'settings.json'); fs.writeFileSync(f, typeof value === 'string' ? value : JSON.stringify(value)); return f; };

test('--dry changes nothing and shows only commands', () => {
  const f = fresh('dry'), before = fs.readFileSync(f, 'utf8'), r = run(f, '--dry', '--account', 'a2');
  assert.equal(r.code, 0); assert.match(r.out, /\+ UserPromptSubmit: node ".*keep-said\.mjs" --account a2/); assert.doesNotMatch(r.out, /secret-value|guard/);
  assert.equal(fs.readFileSync(f, 'utf8'), before); assert.deepEqual(backups(f), []);
});
test('install keeps everything else, backs up, replaces an older line of ours; twice changes nothing; remove takes only ours', () => {
  const f = fresh('real'); assert.equal(run(f, '--account', 'a2').code, 0);
  const s = read(f); assert.equal(s.model, 'x'); assert.deepEqual(s.env, OLD.env); assert.deepEqual(s.permissions, OLD.permissions); assert.deepEqual(s.hooks.PreToolUse, OLD.hooks.PreToolUse);
  assert.equal(commands(f, 'SessionStart').length, 2); assert.equal(commands(f, 'SessionStart')[0], 'mine'); assert.equal(commands(f, 'UserPromptSubmit').length, 1);
  assert.equal(backups(f).length, 1); assert.deepEqual(read(path.join(path.dirname(f), backups(f)[0])), OLD);
  const after1 = fs.readFileSync(f, 'utf8'); assert.match(run(f, '--account', 'a2').out, /Nothing to change/); assert.equal(fs.readFileSync(f, 'utf8'), after1); assert.equal(backups(f).length, 1);
  assert.equal(run(f, '--account', 'a3', '--remind').code, 0); assert.equal(commands(f, 'UserPromptSubmit').length, 2); assert.match(commands(f, 'UserPromptSubmit')[0], /--account a3$/);
  assert.equal(run(f, '--remove').code, 0); assert.deepEqual(commands(f, 'SessionStart'), ['mine']); assert.equal(read(f).hooks.UserPromptSubmit, undefined); assert.deepEqual(read(f).hooks.PreToolUse, OLD.hooks.PreToolUse);
  assert.match(run(f, '--remove').out, /Nothing to change/);
});
test('a new file, an empty one, and back to empty', () => {
  const f = at('new', 'settings.json'); assert.equal(run(f, '--remove').code, 0); assert.ok(!fs.existsSync(f));
  assert.equal(run(f).code, 0); assert.equal(commands(f, 'SessionStart').length, 1); assert.equal(run(f, '--remove').code, 0); assert.deepEqual(read(f), {});
  assert.equal(run(fresh('empty', '')).code, 0);
});
test('broken JSON, odd shapes and wrong words are refused and nothing is written', () => {
  for (const [i, text] of ['{broken', '[]', 'null', '{"hooks":[]}', '{"hooks":{"SessionStart":5}}'].entries()) {
    const f = fresh(`bad${i}`, text), r = run(f); assert.equal(r.code, 1, text); assert.equal(fs.readFileSync(f, 'utf8'), text); assert.deepEqual(backups(f), []);
  }
  const f = fresh('words'); for (const a of [[], [f, f], [f, '--account', 'a b'], [f, '--account'], [f, '--frm', 'x'], [f, '--from', at('nowhere')]]) assert.equal(run(...a).code, 1, a.join(' '));
  assert.deepEqual(read(f), OLD);
});
test('the installed command keeps a message when a shell runs it', () => {
  const f = fresh('shell', {}); assert.equal(run(f, '--account', 'zz').code, 0);
  fs.mkdirSync(at('hand')); fs.mkdirSync(at('repo', 'docs', 'waves'), { recursive: true }); fs.writeFileSync(at('repo', 'docs', 'waves', 'TEAM.md'), '#\n');
  const env = { ...process.env, SQUAD_HANDOFF: at('hand') }; delete env.SQUAD_ACCOUNT; delete env.SAID_FILE;
  const r = spawnSync(commands(f, 'UserPromptSubmit')[0], { shell: true, env, encoding: 'utf8', windowsHide: true, timeout: 25_000, input: JSON.stringify({ session_id: 'abc', cwd: at('repo'), prompt: 'hello' }) });
  assert.equal(r.status, 0); assert.equal(r.stdout, '');
  assert.equal(JSON.parse(fs.readFileSync(at('hand', 'squad', 'state', 'zz', 'said.jsonl'), 'utf8')).text, 'hello');
});
