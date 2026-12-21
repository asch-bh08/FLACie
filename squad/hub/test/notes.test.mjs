import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { PUBLIC, TAIL, TOKENS, squad, tmp, web } from './helpers.mjs';
import { inline, parse, render, safeUrl } from '../public/md.js';
import { linksOf, resolver } from '../public/links.js';
import { readNotes } from '../../board/notes-read.mjs';

const note = (p, md = '# T', more = {}) => ({ path: p, title: p, md, at: '2026-12-20T10:00:00Z', ...more });
const get = (w, p, h, c) => w.call('GET', `/hub/api/${p}`, { headers: { ...h, ...(c && { Cookie: c }) } });
async function ready(t) {
  const w = await web(t), sid = await w.signIn();
  await w.agent('pc1', 'sync', { can: ['claude', 'board'], accounts: [{ id: 'a1', state: 'working', usage: {}, feed: [{ at: '2026-12-22T00:00:00Z', kind: 'edit', text: 'SECRET-STEP' }] }] });
  await w.agent('pc2', 'sync', { can: ['claude'], accounts: [] });
  return { ...w, sid };
}

test('live steps and screenshots reach Tailscale only, on every road to the page', async (t) => {
  const w = await ready(t);
  assert.ok((await get(w, 'state', TAIL, w.sid)).txt.includes('SECRET-STEP'));
  for (const h of [PUBLIC, {}, { ...TAIL, ...PUBLIC }]) { const r = await get(w, 'state', h, w.sid); assert.equal(r.status, 200); assert.ok(!r.txt.includes('SECRET-STEP') && !('feed' in r.json.state.accounts[0]) && !('shots' in r.json.state.accounts[0])); }
  let n = 0;
  const live = async (h) => { const r = await fetch(`${w.base}/hub/api/live`, { headers: { ...h, Cookie: w.sid } }), rd = r.body.getReader(); let s = ''; while (!s.includes('"accounts"')) s += new TextDecoder().decode((await rd.read()).value);
    const label = `L${++n}`; await w.agent('pc1', 'sync', { can: ['claude', 'board'], accounts: [{ id: 'a1', label, state: 'working', usage: {}, feed: [{ kind: 'edit', text: 'SECRET-STEP' }] }] });
    while (!s.includes(`"label":"${label}"`)) s += new TextDecoder().decode((await rd.read()).value); await rd.cancel(); return s; };
  assert.ok(!(await live(PUBLIC)).includes('SECRET')); assert.ok((await live(TAIL)).includes('SECRET-STEP'));
});
test('live steps are checked and capped', () => {
  const w = squad().add('a1', 'working'); const set = (feed) => { w.acct('a1').feed = feed; w.sync(); return w.s.view(true).accounts[0].feed; };
  assert.deepEqual(set(undefined), []); assert.deepEqual(set('x'), []); assert.deepEqual(set([null, 5, { kind: 'evil', text: 'x' }, { kind: 'say' }, { kind: 'say', text: {} }]), []);
  const f = set(Array.from({ length: 40 }, (_, i) => ({ at: 'nonsense', kind: 'run', text: `${i} \u202e\n${'y'.repeat(500)}` }))); assert.equal(f.length, 12); assert.ok(f[0].text.startsWith('28 ')); assert.ok(f.every((x) => x.text.length === 200 && x.at === null && !/[\n\u202e]/.test(x.text)));
  assert.equal(w.s.view().accounts[0].feed, undefined);
});
test('notes: who may send and who may read', async (t) => {
  const w = await ready(t), b = { notes: [note('docs/A.md', '# A\nsee B-long-name'), note('docs/B-long-name.md', '# B')] };
  assert.equal((await w.call('POST', '/agent/notes', { body: b })).status, 401); assert.equal((await w.agent('pc2', 'notes', b)).status, 403);
  assert.deepEqual((await w.agent('pc1', 'notes', b)).json, { ok: true, kept: 2 });
  for (const p of ['notes', 'note?path=docs/A.md', 'notes/search?q=a']) { assert.equal((await get(w, p, TAIL)).status, 401, p); assert.equal((await get(w, p, PUBLIC, w.sid)).status, 200, p); }
  const i = (await get(w, 'notes', TAIL, w.sid)).json; assert.deepEqual(i.notes[0].links, ['docs/B-long-name.md']); assert.ok(!('md' in i.notes[0]));
  assert.equal((await get(w, 'note?path=docs/A.md', TAIL, w.sid)).json.md, '# A\nsee B-long-name');
  for (const p of ['../auth.json', 'auth.json', 'docs/none.md', '__proto__', '']) assert.equal((await get(w, `note?path=${encodeURIComponent(p)}`, TAIL, w.sid)).status, 404, p);
  assert.equal((await get(w, 'notes/search?q=b-long', TAIL, w.sid)).json.hits[0].path, 'docs/B-long-name.md'); assert.equal((await get(w, 'notes/search?q=', TAIL, w.sid)).json.hits.length, 0);
  assert.ok(fs.existsSync(path.join(w.dir, 'notes.json'))); w.hub.squad.file.save(); assert.ok(!fs.readFileSync(path.join(w.dir, 'squad.json'), 'utf8').includes('B-long-name'));
  await w.hub.close(); const again = await web(t, { dir: w.dir, clock: w.clock }); assert.equal((await get(again, 'notes', TAIL, w.sid)).json.notes.length, 2);
});
test('notes: bad paths, private notes and sizes', async (t) => {
  const w = await ready(t), send = (b) => w.agent('pc1', 'notes', b);
  const bad = ['docs/private/x.md', 'DOCS/Private/x.md', '../x.md', 'docs/../x.md', '/etc/x.md', 'C:/x.md', 'docs/.git/x.md', 'x.txt', '', null, 'a\\b.md'];
  assert.equal((await send({ notes: [...bad.map((p) => note(p)), note('ok.md'), note('OK.md'), { path: 'n.md', md: 5 }] })).json.kept, 1);
  await send({ notes: [note('big.md', 'x'.repeat(300 * 1024))] }); const b = (await get(w, 'note?path=big.md', TAIL, w.sid)).json; assert.equal(b.md.length, 200 * 1024); assert.equal(b.cut, true);
  assert.equal((await send({ notes: 'x' })).status, 400); assert.equal((await w.call('POST', '/agent/notes', { raw: '{', headers: { Authorization: `Bearer ${TOKENS.pc1}` } })).status, 400);
  assert.equal((await send({ notes: [note('a.md', 'x'.repeat(4.1 * 1024 * 1024))] })).status, 413); assert.equal((await get(w, 'notes', TAIL, w.sid)).json.notes[0].path, 'big.md', 'a bad one changes nothing');
});

// A page that only knows safe calls: any other way of adding content would throw here.
class Node2 { constructor(tag) { this.tag = tag; this.kids = []; this.on = {}; } append(...k) { this.kids.push(...k); } addEventListener(n, f) { this.on[n] = f; }
  set innerHTML(_) { throw new Error('innerHTML'); } set outerHTML(_) { throw new Error('outerHTML'); } setAttribute(n) { throw new Error(`setAttribute ${n}`); } }
const doc = { createElement: (t) => new Node2(t), createTextNode: (t) => ({ tag: '#text', text: t }) };
const flat = (n) => (typeof n === 'string' ? [] : [n, ...(n.kids ?? []).flatMap(flat)]);
test('markdown: hostile notes stay words', () => {
  const md = ['# <script>alert(1)</script>', '<img src=x onerror=alert(1)>', '[a](javascript:alert(1)) [b](JaVaScRiPt:alert(1)) [c](data:text/html,x) [d](vbscript:x) [e](file:///etc/passwd) [f](//evil.example/x)', '![pic](https://evil.example/track.png)',
    '[g](https://ok.example/a) https://ok.example/b. <https://ok.example/c>', '[[javascript:alert(1)]]', '| a | b |\n|---|---|\n| <svg onload=x> | [x](javascript:1) |', '```html\n<script>x</script>\n```', '- [x] <b>no</b>', '> <iframe>'].join('\n\n');
  const all = render(md, { doc, find: () => null, from: 'a.md', open() {} }).flatMap(flat), tags = new Set(all.map((n) => n.tag));
  for (const t of tags) assert.ok(['#text', 'h2', 'p', 'a', 'div', 'table', 'tr', 'th', 'td', 'pre', 'code', 'ul', 'li', 'span', 'blockquote'].includes(t), t);
  const a = all.filter((n) => n.tag === 'a'); assert.ok(a.length >= 3); assert.ok(a.every((n) => /^https:\/\/(ok|evil)\.example\//.test(n.href) && n.rel === 'noopener noreferrer' && n.target === '_blank'));
  for (const u of ['javascript:1', ' javascript:1', 'java\nscript:1', 'data:,x', 'blob:x', 'about:blank']) assert.equal(safeUrl(u), null, u);
});
test('markdown: the shapes we use, and links to notes', () => {
  const find = resolver(['docs/PLAN-one.md', 'docs/waves/NOW.md', 'squad/hub/README.md', 'squad/board/README.md']), kinds = (s) => inline(s, find, 'docs/x.md').filter((n) => n.t !== 'text').map((n) => n.to ?? n.t);
  assert.deepEqual(kinds('**b** *i* ~~s~~ `c` [l](waves/NOW.md) [[PLAN-one|the plan]] see docs/PLAN-one.md, and PLAN-one.'), ['b', 'i', 's', 'code', 'docs/waves/NOW.md', 'docs/PLAN-one.md', 'docs/PLAN-one.md', 'docs/PLAN-one.md']);
  assert.deepEqual(kinds('README.md squad/hub/README.md 2*3*4 snake_case_name'), ['squad/hub/README.md'], 'a name two notes share means neither');
  assert.deepEqual(parse('# A\ntext\nmore\n\n- one\n  - two\n    rest\n1. n\n---\n> q\n```\n# no\n```').map((b) => b.t), ['h', 'p', 'list', 'hr', 'quote', 'code']);
  assert.deepEqual(linksOf({ path: 'docs/x.md', md: '[a](PLAN-one.md) [[NOW]] x.md nothing.md' }, find).sort(), ['docs/PLAN-one.md', 'docs/waves/NOW.md']);
});
test('markdown: odd long lines stay quick', () => {
  const t = performance.now(); for (const s of ['*', '**', '[', '[[', '`', '![', '~~', '|', '> ', 'a-', '(', '[a](', 'http://', '- ', '--', ' ']) { const l = s.repeat(200 * 1024 / s.length); for (const b of parse(l)) for (const x of [b.text, ...(b.items ?? []).map((i) => i.text)]) if (x) inline(x, () => null); }
  assert.ok(performance.now() - t < 8000, `${Math.round(performance.now() - t)} ms`);
});
test('notes-read: tracked .md files only, never private, newest first, cut and capped', () => {
  const dir = tmp(), g = (...a) => execFileSync('git', a, { cwd: dir, env: { ...process.env, GIT_AUTHOR_DATE: when, GIT_COMMITTER_DATE: when } }), put = (p, s) => { fs.mkdirSync(path.dirname(path.join(dir, p)), { recursive: true }); fs.writeFileSync(path.join(dir, p), s); };
  let when = '2026-01-01T00:00:00Z'; g('init', '-q'); g('config', 'user.email', 't@example.com'); g('config', 'user.name', 't'); g('config', 'core.autocrlf', 'false');
  for (const p of ['CLAUDE.md', 'docs/old.md', 'docs/private/key.md', 'docs/deep/x.md', 'docs/waves/w.md', 'squad/a/b.md', 'other.md', 'docs/x.txt']) put(p, `# ${p}\n`); g('add', '-A'); g('commit', '-qm', '1');
  when = '2026-02-01T00:00:00Z'; put('docs/new.md', `# New *one*\n${'é'.repeat(500)}`); g('add', '-A'); g('commit', '-qm', '2'); put('docs/untracked.md', 'no');
  const r = readNotes(dir, 400); assert.deepEqual(r.notes.map((n) => n.path).sort(), ['CLAUDE.md', 'docs/new.md', 'docs/old.md', 'docs/waves/w.md', 'squad/a/b.md']);
  assert.equal(r.notes[0].path, 'docs/new.md'); assert.equal(r.notes[0].title, 'New one'); assert.equal(r.notes[0].cut, true); assert.ok(!r.notes[0].md.includes('\uFFFD')); assert.equal(r.notes[1].cut, false); assert.equal(r.left, 0);
  assert.equal(readNotes(dir, 400, 300).left, 3);
});
