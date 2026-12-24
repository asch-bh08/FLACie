// 4h1: the Tools room starts only what is on its list, for the signed-in owner, one at a time and with a time limit; it releases nothing. 24 Dec.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { MIN, PUBLIC, TAIL, squad, tmp, web } from './helpers.mjs';
import { TOOLS, Tools } from '../lib/tools.mjs';
import { TOOLS as PC } from '../../board/tools.mjs';

globalThis.document ??= { querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, createElement: () => ({}) }; globalThis.addEventListener ??= () => {};
const { choice } = await import('../public/tools.js');
const BOX = { specs: ['1a-home', '1z-lists'], walks: ['radio-android.mjs'], fit: ['home'], web: ['/', '/songs'], phone: ['home'], sizes: ['phone', 'desktop'] };
const JPG = Buffer.concat([Buffer.from([255, 216, 255, 224]), Buffer.alloc(50)]);
function make({ can } = {}) {
  const dir = tmp(), w = squad({ dir }).add('a1', 'idle', null, 'pc1', can); w.sync(); const flow = { d: { runs: [], red: {} } }, t = new Tools({ squad: w.s, flow, dataDir: dir, now: () => w.clock.t }); t.setBox(BOX);
  // The PC: takes the orders and answers with what the test says.
  const pc = (state, more = {}) => { const got = w.s.sync('pc1', { host: 'pc1', can: can ?? ['claude', 'phone', 'board'], accounts: [], results: [], events: [] }).commands.filter((c) => c.op === 'tool'); if (got.length) w.s.sync('pc1', { host: 'pc1', can: can ?? ['claude', 'phone', 'board'], accounts: [], results: got.map((c) => ({ id: c.id, ok: more.ok !== false, out: JSON.stringify({ ok: more.ok !== false, state, ...more }) })), events: [] }); return got.map((c) => c.edit); };
  return { w, t, flow, pc, dir, run: (id) => t.view().runs.find((r) => r.tool === id) };
}

test('the Hub and the PC have the same list, with the same choices and time limits', () => {
  assert.deepEqual(TOOLS.map((t) => t.id).sort(), Object.keys(PC).sort()); for (const t of TOOLS) { assert.equal(t.minutes, PC[t.id].minutes); assert.deepEqual(Object.fromEntries(t.args.map((a) => [a.key, a.from])), PC[t.id].args); }
});

test('a tool that is not on the list and a choice that is not on its list are refused, and nothing is sent', () => {
  const { t, w } = make(), n = w.s.d.commands.length;
  for (const tool of ['deploy', 'beta', 'release', '', null, 5, '__proto__', 'constructor', ['page-test']]) assert.throws(() => t.start({ tool, args: {} }), /not on the list/, String(tool));
  for (const args of [undefined, null, [], {}, { spec: 'nope' }, { spec: '1a-home; rm -rf /' }, { spec: '../1a-home' }, { spec: ['1a-home'] }, { spec: '1a-home', cmd: 'x' }, { cmd: '1a-home' }]) assert.throws(() => t.start({ tool: 'page-test', args }), /Choose|not on the list/, JSON.stringify(args));
  assert.throws(() => t.stop({ run: '../x' }), /not here/); assert.equal(w.s.d.commands.length, n); assert.deepEqual(t.view().runs, []);
});

test('a run from start to result: one at a time, progress, the text and the picture', () => {
  const { t, w, pc, run } = make(); t.start({ tool: 'web-picture', args: { page: '/songs', size: 'phone' } }); assert.equal(run('web-picture').state, 'waiting'); assert.throws(() => t.start({ tool: 'web-picture', args: { page: '/', size: 'phone' } }), /One at a time/); t.start({ tool: 'page-test', args: { spec: '1a-home' } }); // another tool may
  const got = pc('running'); assert.deepEqual(got.map((e) => [e.do, e.tool]), [['start', 'web-picture'], ['start', 'page-test']]); assert.deepEqual(got[0].args, { page: '/songs', size: 'phone' }); assert.equal(run('web-picture').state, 'running');
  t.tick(); assert.equal(pc('running').length, 0); w.clock.t += 21_000; t.tick(); assert.deepEqual(pc('running', { line: '3 of 9' }).map((e) => e.do), ['look', 'look']); assert.equal(run('page-test').line, '3 of 9');
  w.clock.t += 21_000; t.tick(); pc('done', { line: 'Saved' }); const r = run('web-picture'); assert.equal(r.state, 'done'); assert.equal(r.pic, null);
  t.results('pc2', [{ run: r.run, state: 'done', text: 'x', jpg: JPG.toString('base64') }]); assert.equal(run('web-picture').text, null); // another PC has no say in it
  t.results('pc1', [{ run: r.run, state: 'done', text: 'All good', jpg: JPG.toString('base64') }, { run: 'x' }, null]); assert.equal(run('web-picture').text, 'All good'); assert.equal(t.pic(r.run).img.length, JPG.length); assert.equal(t.pic('../tools.json'), null);
  const p = run('page-test').run; t.results('pc1', [{ run: p, state: 'done', text: 'ok', jpg: Buffer.from('<svg onload=x>').toString('base64') }]); assert.equal(t.pic(p), null);
  t.start({ tool: 'web-picture', args: { page: '/', size: 'desktop' } }); assert.equal(t.pic(r.run), null); // only the last one is kept
});

test('stopping: before the PC has it, and while it runs', () => {
  const { t, pc, run } = make(); const a = t.start({ tool: 'size-check', args: { page: 'home' } }); t.stop(a); assert.equal(run('size-check').state, 'stopped'); assert.equal(pc('running').length, 0);
  const b = t.start({ tool: 'size-check', args: { page: 'home' } }); pc('running'); t.stop(b); assert.equal(run('size-check').stopping, true); assert.deepEqual(pc('stopped').map((e) => e.do), ['stop']); assert.equal(run('size-check').state, 'stopped'); assert.throws(() => t.stop(b), /ended already/);
});

test('the time limit, a PC that refuses, one that is off, in use or has no emulator', () => {
  const { t, w, pc, run } = make(); t.start({ tool: 'page-test', args: { spec: '1a-home' } }); pc('running'); w.clock.t += 46 * MIN; t.tick(); assert.equal(run('page-test').state, 'failed'); assert.match(run('page-test').line, /time limit/);
  assert.throws(() => t.start({ tool: 'page-test', args: { spec: '1a-home' } }), /is off/); assert.equal(t.view().on, false); w.sync();
  t.start({ tool: 'page-test', args: { spec: '1a-home' } }); pc('', { ok: false, error: 'it is running already' }); assert.equal(run('page-test').state, 'failed'); assert.match(run('page-test').line, /running already/);
  w.s.d.hosts.pc1.rest = true; assert.throws(() => t.start({ tool: 'page-test', args: { spec: '1a-home' } }), /using that PC/);
  const x = make({ can: ['claude', 'board'] }); assert.throws(() => x.t.start({ tool: 'phone-picture', args: { page: 'home' } }), /emulator/);
});

test('website and beta are only judged: a red run, no finished test, a test still going and a silent PC all say not ready', () => {
  const { t, w, flow } = make(), good = (more) => ({ id: 1, name: 'Account tests', branch: 'ui/living-sleeve', state: 'success', at: w.clock.t - MIN, failed: [], ...more });
  assert.match(t.ready().web.join(), /No finished test/); flow.d.runs = [good()]; assert.deepEqual(t.ready(), { web: [], beta: [] });
  flow.d.red = { x: { name: 'Phone walk', branch: 'walk/a2', failed: ['a', 'b'] } }; assert.match(t.ready().web.join(), /Phone walk, walk\/a2: 2 failed/); assert.equal(t.ready().beta.length, 1); flow.d.red = {};
  flow.d.runs = [good({ id: 2, state: 'in_progress' }), good()]; assert.match(t.ready().web.join(), /still being tested/); flow.d.runs = [good({ at: w.clock.t - 25 * 60 * MIN })]; assert.match(t.ready().web.join(), /No finished test/);
  flow.d.runs = [good()]; w.clock.t += 11 * MIN; assert.match(t.ready().web.join(), /is off/);
  const src = fs.readFileSync(new URL('../public/tools.js', import.meta.url), 'utf8'); assert.deepEqual([...src.matchAll(/act\('([\w-]+)'/g)].map((m) => m[1]), ['tool', 'tool-stop']); // no button that releases
});

test('choices in plain words', () => { assert.equal(choice('web', '/'), 'Home'); assert.equal(choice('sizes', 'phone'), 'Phone, 390 wide'); assert.equal(choice('walks', 'radio-drops-android.mjs'), 'Radio drops'); assert.equal(choice('fit', 'np'), 'Now Playing'); });

test('through the server: a signed-out caller, the public side and another site start nothing and see nothing', async (t) => {
  const w = await web(t), sid = await w.signIn(), sync = (more = {}) => w.agent('pc1', 'sync', { host: 'pc1', accounts: [], results: [], events: [], can: ['claude', 'board'], ...more }); await sync();
  assert.equal((await w.agent('pc1', 'board', { groups: [], open: 0, done: 0, tools: BOX })).status, 200); const body = { tool: 'page-test', args: { spec: '1a-home' } }, n = () => w.hub.squad.d.commands.length, was = n();
  for (const [why, h, c] of [['signed out', TAIL, ''], ['public side', PUBLIC, sid], ['no proxy', {}, sid], ['another site', { ...TAIL, Origin: 'https://evil.example' }, sid], ['no own header', { ...TAIL, 'X-Hub': '' }, sid], ['made-up session', TAIL, '__Secure-hub=abc']]) for (const p of ['tool', 'tool-stop']) assert.ok([401, 403].includes((await w.post(p, body, h, c)).status), `${why}, ${p}`);
  assert.ok((await w.post('tool', { tool: 'deploy', args: {} }, TAIL, sid)).status >= 400); assert.ok((await w.post('tool', { ...body, args: { spec: 'x' } }, TAIL, sid)).status >= 400); assert.equal(n(), was);
  const r = await w.post('tool', body, TAIL, sid); assert.equal(r.status, 200); const [c] = (await sync()).json.commands; assert.equal(c.type, 'board'); assert.deepEqual(c.edit, { op: 'tool', do: 'start', run: r.json.run, ...body });
  await sync({ results: [{ id: c.id, ok: true, out: '{"ok":true,"state":"done","line":"1 passed"}' }] }); await w.agent('pc1', 'board', { groups: [], open: 0, done: 0, toolResults: [{ run: r.json.run, state: 'done', text: '1 passed', jpg: JPG.toString('base64') }] });
  const get = (h, k = sid) => w.call('GET', `/hub/api/tool-pic/${r.json.run}`, { headers: { ...h, Cookie: k } }); assert.equal((await get(TAIL)).status, 200); assert.equal((await get(PUBLIC)).status, 403); assert.equal((await get(TAIL, '')).status, 401);
  const see = async (h) => (await w.call('GET', '/hub/api/state', { headers: { ...h, Cookie: sid } })).json; assert.equal((await see(TAIL)).tools.runs[0].text, '1 passed'); assert.equal((await see(PUBLIC)).tools, undefined); assert.equal((await see(PUBLIC)).toolbox, undefined);
});
