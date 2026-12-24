// 4h1: the Tools room starts only what is on its list, follows it to the end, and shows its pictures to nobody else. 24 Dec.
import test from 'node:test';
import assert from 'node:assert/strict';
import { MIN, PUBLIC, TAIL, TOKENS, web } from './helpers.mjs';

globalThis.document ??= { querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, createElement: () => ({}) }; globalThis.addEventListener ??= () => {};
const { says, took } = await import('../public/tools.js');
const JPG = Buffer.concat([Buffer.from([255, 216, 255, 224]), Buffer.alloc(100)]);
async function ready(t) {
  const w = await web(t), sid = await w.signIn(), sync = (more = {}, host = 'pc1') => w.agent(host, 'sync', { host, accounts: [], results: [], events: [], can: host === 'pc1' ? ['claude', 'board'] : ['claude'], ...more });
  await sync(); const start = (b, zone = TAIL) => w.post('tool', b, zone, sid), view = async () => (await w.call('GET', '/hub/api/state', { headers: { ...TAIL, Cookie: sid } })).json.tools;
  return { ...w, sid, sync, start, view };
}
test('only what is on the list starts, one of a kind at a time, and nothing without Tailscale', async (t) => {
  const w = await ready(t);
  for (const b of [{}, { tool: 'deploy' }, { tool: 'constructor' }, { tool: 'walk' }, { tool: 'walk', walk: 'smoke; rm' }, { tool: 'walk', walk: 'toString' }, { tool: 'picture', page: '/admin', size: 'phone' }, { tool: 'picture', page: '/', size: '1x1' }]) assert.equal((await w.start(b)).status, 409, JSON.stringify(b));
  assert.ok([401, 403].includes((await w.start({ tool: 'tests' }, PUBLIC)).status)); assert.equal((await w.view()).jobs.length, 0);
  assert.equal((await w.start({ tool: 'tests' })).status, 200); assert.equal((await w.start({ tool: 'tests' })).status, 409); assert.equal((await w.start({ tool: 'walk', walk: 'smoke' })).status, 200);
  const l = (await w.sync()).json.commands; assert.deepEqual(l.map((c) => [c.type, c.tool, c.walk]), [['tool', 'tests', undefined], ['tool', 'walk', 'smoke']]);
});
test('a run is followed to its end; an older run on the same branch does not count', async (t) => {
  const w = await ready(t), run = (id, state, at, failed = []) => ({ id, name: 'Account tests', branch: 'test/hub/full', state, at, failed }); await w.start({ tool: 'tests' });
  const [c] = (await w.sync()).json.commands, old = run(1, 'success', w.clock.t - 60 * MIN); await w.sync({ results: [{ id: c.id, ok: true, out: 'started abcdef123 test/hub/full' }], runs: [old] });
  let j = (await w.view()).jobs[0]; assert.equal(j.state, 'going'); assert.equal(j.run, null); assert.equal(says(j), 'Waiting for a free machine'); assert.ok(!('branch' in j) && !('host' in j));
  await w.sync({ runs: [run(2, 'in_progress', w.clock.t), old] }); assert.equal(says((await w.view()).jobs[0]), 'Running');
  w.clock.t += 30 * MIN; await w.sync({ runs: [run(2, 'failure', w.clock.t - 30 * MIN, ['a.spec.ts › opens']), old] }); j = (await w.view()).jobs[0]; assert.equal(says(j), '1 failed'); assert.equal(j.run, 2); assert.equal(took(j), '30 min');
  await w.sync({ runs: [] }); assert.equal((await w.view()).jobs[0].state, 'failed'); assert.equal((await w.start({ tool: 'tests' })).status, 200);
  const [c2] = (await w.sync()).json.commands; await w.sync({ results: [{ id: c2.id, ok: true, out: 'same abcdef123 test/hub/full' }], runs: [run(3, 'success', w.clock.t - 90 * MIN)] }); assert.equal(says((await w.view()).jobs[0]), 'Passed', 'the same code was tested before');
});
test('a run that never starts and a PC that refuses are said', async (t) => {
  const w = await ready(t); await w.start({ tool: 'sizes' }); const [c] = (await w.sync()).json.commands; await w.sync({ results: [{ id: c.id, ok: true, out: 'started abcdef123 fit/hub/7a91c59b4' }] });
  w.clock.t += 31 * MIN; await w.sync(); assert.match((await w.view()).jobs[0].out, /never started/); await w.start({ tool: 'walk', walk: 'radio' });
  const [d] = (await w.sync()).json.commands; await w.sync({ results: [{ id: d.id, ok: false, out: 'That walk is not known.' }] }); const j = (await w.view()).jobs[0]; assert.equal(says(j), 'Did not work'); assert.equal(j.out, 'That walk is not known.');
});
test('a picture: only from the PC that was asked, seen only signed in with Tailscale', async (t) => {
  const w = await ready(t); await w.start({ tool: 'picture', page: '/albums', size: '320x640' }); const [c] = (await w.sync()).json.commands; assert.deepEqual([c.page, c.size], ['/albums', '320x640']);
  const put = (host, id, raw = JPG) => w.call('PUT', `/hub/agent/tool-pic?id=${id}`, { raw, headers: { Authorization: `Bearer ${TOKENS[host]}`, 'Content-Type': 'image/jpeg' } }), get = (zone, cookie) => w.call('GET', `/hub/api/tool-pic/${c.id}`, { headers: { ...zone, Cookie: cookie } });
  assert.equal((await put('pc2', c.id)).status, 409); assert.equal((await put('pc1', '../../x')).status, 409); assert.equal((await put('pc1', c.id, Buffer.from('<svg>'))).status, 415); assert.equal((await put('pc1', c.id)).status, 200);
  await w.sync({ results: [{ id: c.id, ok: true, out: 'picture abcdef123' }] }); const j = (await w.view()).jobs[0]; assert.equal(says(j), 'Taken'); assert.equal(j.name, 'Albums, Smallest phone'); assert.equal((await put('pc1', c.id)).status, 409);
  assert.equal((await get(TAIL, w.sid)).status, 200); assert.equal((await get(PUBLIC, w.sid)).status, 403); assert.equal((await get(TAIL, '')).status, 401);
  w.clock.t += 5 * MIN; assert.equal((await w.start({ tool: 'tests' })).status, 409, 'the PC is off');
});
test('a release: closed until the PC says the tests passed, only with a yes for that code, one at a time (4h9)', async (t) => {
  const w = await ready(t), may = (ok, code = 'abcdef123') => ({ code, web: { ok, why: ok ? null : 'Not every test has passed.', key: `web ${code}` }, beta: { ok, why: null, key: `b149.112 ${code}`, n: 112 } });
  assert.equal((await w.start({ tool: 'web', key: 'web abcdef123' })).status, 409); await w.sync({ ready: may(false) }); const r = await w.start({ tool: 'web', key: 'web abcdef123' }); assert.equal(r.status, 409); assert.match(JSON.stringify(r.json), /Not every test/);
  await w.sync({ ready: may(true) }, 'pc2'); assert.equal((await w.view()).may.web.ok, false, 'only the PC with the list may say so'); await w.sync({ ready: may(true) });
  for (const key of [undefined, 'web 000000000', 'b149.112 abcdef123']) assert.equal((await w.start({ tool: 'web', key })).status, 409); assert.ok([401, 403].includes((await w.start({ tool: 'web', key: 'web abcdef123' }, PUBLIC)).status));
  assert.equal((await w.start({ tool: 'web', key: 'web abcdef123' })).status, 200); assert.equal((await w.start({ tool: 'beta', key: 'b149.112 abcdef123' })).status, 409, 'one at a time');
  const [c] = (await w.sync({ ready: may(true) })).json.commands; assert.deepEqual([c.tool, c.key], ['web', 'web abcdef123']); await w.sync({ results: [{ id: c.id, ok: true, out: 'released abcdef123' }], ready: may(true) }); assert.equal(says((await w.view()).jobs[0]), 'Released');
  w.clock.t += 2 * MIN; await w.sync(); assert.equal((await w.view()).may, null); assert.equal((await w.start({ tool: 'beta', key: 'b149.112 abcdef123' })).status, 409, 'old news is a no');
});
