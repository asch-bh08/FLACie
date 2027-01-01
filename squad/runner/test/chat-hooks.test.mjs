// node --test squad/runner/test/chat-hooks.test.mjs     The two hooks for a chat of the owner, run as Claude Code runs them, on a throwaway repo and folder.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { claims, part } from '../../../.claude/hooks/team-part.mjs';

const hook = (n) => fileURLToPath(new URL(`../../../.claude/hooks/${n}.mjs`, import.meta.url));
const top = fs.mkdtempSync(path.join(os.tmpdir(), 'chat-hooks-')); after(() => fs.rmSync(top, { recursive: true, force: true, maxRetries: 5 }));
const at = (...p) => path.join(top, ...p), git = (d, ...a) => execFileSync('git', ['-C', d, '-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'core.autocrlf=false', ...a], { encoding: 'utf8', stdio: 'pipe' });
const TEAM = (w) => `# Team\n\n## Every account, every new chat\n${w}\n\n## The one place everything is written\nnot this\n`;
/** Runs a hook as Claude Code does. `stdin` null: it is never closed. */
function run(name, stdin, env = {}) {
  const e = { ...process.env, SQUAD_HANDOFF: at('hand'), TEAM_PART_MS: '20000', ...env }; for (const k of ['SQUAD_ACCOUNT', 'SAID_FILE', 'CLAUDE_PROJECT_DIR', 'CLAUDE_CONFIG_DIR']) if (!(k in env)) delete e[k];
  return new Promise((ok) => {
    const t = Date.now(), c = spawn(process.execPath, [hook(name)], { env: e, cwd: top, windowsHide: true }); let out = '';
    for (const s of [c.stdout, c.stderr]) s.on('data', (d) => { out += d; });
    c.stdin.on('error', () => {}); if (stdin !== null) c.stdin.end(typeof stdin === 'string' ? stdin : JSON.stringify(stdin));
    c.on('close', (code) => ok({ code, out, ms: Date.now() - t }));
  });
}
// it must not hang; a busy PC takes over five seconds only to start four programs at once (31 Dec), so the measure is "an end", not "quick"
const SLOW = 25_000;
const UNREAD = /^The team part .* could not be read .*\n$/;
const failed = (r) => { assert.equal(r.code, 0); assert.match(r.out, UNREAD); assert.ok(r.ms < SLOW, `${r.ms} ms`); };
const quiet = (r) => { assert.equal(r.code, 0); assert.equal(r.out, ''); assert.ok(r.ms < SLOW, `${r.ms} ms`); };

fs.mkdirSync(at('hand')); fs.mkdirSync(at('else'));
git(top, 'init', '-q', '--bare', 'hub.git'); git(top, 'init', '-q', '-b', 'ui/living-sleeve', 'one');
fs.mkdirSync(at('one', 'docs', 'waves'), { recursive: true });
const NOW = '# Who\n# one line per account: who | item\n\nOPEN since x: live.\na1 | 1a1 | the web | since y\n';
const write = (w) => { fs.writeFileSync(at('one', 'docs', 'waves', 'TEAM.md'), TEAM(w)); fs.writeFileSync(at('one', 'docs', 'waves', 'NOW.md'), NOW); git(at('one'), 'add', '.'); git(at('one'), 'commit', '-qm', w); git(at('one'), 'push', '-q', at('hub.git'), 'HEAD:ui/living-sleeve'); };
write('first rule'); git(top, 'clone', '-q', '-b', 'ui/living-sleeve', at('hub.git'), 'two');
const start = { hook_event_name: 'SessionStart', source: 'startup', session_id: 'x', cwd: at('two') };

test('team part: only that part, and the newest one although the checkout is behind', async () => {
  assert.equal(part(TEAM('a\r\nb')), '## Every account, every new chat\na\nb'); assert.equal(part('## The one place\n## Every account'), ''); assert.equal(part(''), '');
  assert.equal(part(TEAM('x\n'.repeat(90))).split('\n').length, 27);
  assert.equal(claims(''), 'Claimed now (docs/waves/NOW.md):\nnothing'); assert.match(claims('a | b | c | d\n'.repeat(30)), /and 22 more/);
  write('second rule'); const r = await run('team-part', start);
  assert.equal(r.code, 0); assert.match(r.out, /second rule/); assert.doesNotMatch(r.out, /first rule|not this|one place|one line per account/); assert.match(r.out, /OPEN since x: live\.\na1 \| 1a1 \| the web/); assert.ok(r.out.split('\n').length < 40); assert.ok(r.ms < SLOW);
});
test('team part: silent for the runner\'s chats and outside the project', async () => {
  quiet(await run('team-part', start, { SQUAD_ACCOUNT: 'a1' })); quiet(await run('team-part', { ...start, cwd: at('else') })); quiet(await run('team-part', '{broken')); quiet(await run('team-part', ''));
});
test('team part: one line when offline, and when the server never answers', async () => {
  git(at('two'), 'remote', 'set-url', 'origin', at('gone.git')); failed(await run('team-part', start));
  const held = [], s = net.createServer((c) => { held.push(c); c.on('error', () => {}); }); await new Promise((ok) => s.listen(0, '127.0.0.1', ok));
  git(at('two'), 'remote', 'set-url', 'origin', `git://127.0.0.1:${s.address().port}/x`); const r = await run('team-part', start, { TEAM_PART_MS: '' });
  assert.ok(held.length, 'it was asked'); for (const c of held) c.destroy(); s.close(); failed(r); quiet(await run('team-part', null));
});

const file = at('hand', 'squad', 'state', 'app', 'said.jsonl'), kept = () => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : []);
const said = (prompt, more) => ({ hook_event_name: 'UserPromptSubmit', session_id: '12345678-9', cwd: at('two', 'docs'), prompt, ...more });
test('keep said: word for word, one line each, nothing printed', async () => {
  quiet(await run('keep-said', said('  Make it "blue"\nand é 🎵  '))); quiet(await run('keep-said', said('second')));
  const l = kept(); assert.deepEqual(l.map((x) => x.text), ['Make it "blue"\nand é 🎵', 'second']); assert.equal(l[0].chat, '12345678'); assert.ok(Date.parse(l[0].at));
  quiet(await run('keep-said', said(`the key gh${'p_'}${'a'.repeat(36)} is old`))); assert.equal(kept()[2].text, 'the key (hidden: looks like a secret) is old');
});
test('keep said: the account by name or config folder; two chats at once lose nothing; quotes and newlines stay', async () => {
  const other = (who) => at('hand', 'squad', 'state', who, 'said.jsonl'), env = { CLAUDE_CONFIG_DIR: at('accounts', 'a7') };
  const texts = Array.from({ length: 8 }, (_, i) => `n${i} "q" 'r' \\ $HOME\n${'long '.repeat(600)}`);
  for (const r of await Promise.all(texts.map((t, i) => run('keep-said', said(t, { session_id: `chat-${i % 2}` }), env)))) quiet(r);
  const l = fs.readFileSync(other('a7'), 'utf8').trim().split('\n').map((x) => JSON.parse(x));
  assert.deepEqual(l.map((x) => x.text).sort(), texts.map((t) => t.trim())); assert.ok(l.every((x) => x.account === 'a7'));
});
test('keep said: not the runner\'s messages, Claude Code\'s own, another project, an empty or broken one', async () => {
  const n = kept().length;
  quiet(await run('keep-said', said('You have done nothing for 5 minutes.'), { SQUAD_ACCOUNT: 'a1' })); quiet(await run('keep-said', said('<task-notification>done</task-notification>')));
  quiet(await run('keep-said', said('hello', { cwd: at('else') }))); for (const p of ['', '  \n', null, undefined, 5]) quiet(await run('keep-said', said(p)));
  for (const s of ['', '{broken', 'null', '[]', '"x"']) quiet(await run('keep-said', s)); quiet(await run('keep-said', null)); assert.equal(kept().length, n);
});
test('keep said: never into a checkout, and no folder or no right to write is no fault', async () => {
  const inside = at('two', 'docs', 'private', 'said.jsonl'); quiet(await run('keep-said', said('x'), { SAID_FILE: inside })); assert.ok(!fs.existsSync(inside));
  quiet(await run('keep-said', said('x'), { SQUAD_HANDOFF: at('no-such') })); assert.ok(!fs.existsSync(at('no-such')));
  fs.mkdirSync(at('is-a-folder')); quiet(await run('keep-said', said('x'), { SAID_FILE: at('is-a-folder') }));
});
