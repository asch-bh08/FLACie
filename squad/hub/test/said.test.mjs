import test from 'node:test';
import assert from 'node:assert/strict';
import { PUBLIC, TAIL, squad, tmp, web } from './helpers.mjs';
import { Said } from '../lib/said.mjs';

const make = () => { const dir = tmp(), w = squad({ dir }); w.add('a1', 'working', '3a1').add('a2', 'idle'); w.sync(); return { w, dir, s: new Said({ squad: w.s, dataDir: dir, now: () => w.clock.t }) }; };

test('what was said is kept for every PC, newest last, and survives a restart', () => {
  const { w, dir, s } = make(); s.add({ where: 'the managing chat', text: 'bigger covers', item: '3a2', means: 'Covers grow' }); w.clock.t += 1000; s.add({ where: 'the Hub', to: 'a2', text: 'and quicker' });
  assert.deepEqual(s.out().map((x) => [x.item, x.text, x.means, x.to]), [['3a2', 'bigger covers', 'Covers grow', null], [null, 'and quicker', '', 'a2']]); assert.equal(s.view()[0].text, 'and quicker');
  assert.equal(new Said({ squad: w.s, dataDir: dir, now: () => w.clock.t }).out().length, 2);
});
test('whoever is on that item hears it at once, the chat it was said to does not hear it twice', () => {
  const { w, s } = make(), told = () => w.s.d.queue.map((q) => [q.account, q.text]); s.add({ where: 'the managing chat', item: '3a1', text: 'no Play button', means: 'Tap the cover' });
  assert.equal(told().length, 1); assert.equal(told()[0][0], 'a1'); assert.match(told()[0][1], /3a1[\s\S]*no Play button[\s\S]*Tap the cover/); s.add({ where: 'chat a1', to: 'a1', item: '3a1', text: 'and no box' }); assert.equal(told().length, 1);
});
test('the same words twice within an hour are one, and get their item later', () => {
  const { w, s } = make(); s.add({ where: 'the Hub', text: 'smaller' }); w.clock.t += 5000; s.add({ where: 'the managing chat', text: 'smaller', item: '3a1', means: 'Smaller title' });
  assert.equal(s.out().length, 1); assert.deepEqual([s.out()[0].item, s.out()[0].means], ['3a1', 'Smaller title']); assert.equal(w.s.d.queue.length, 1); assert.throws(() => s.add({ where: 'x', text: '  ' }));
});
test('from a PC in, from every Hub box in, to every PC out; never without Tailscale', async (t) => {
  const w = await web(t), acc = (id) => ({ id, label: id, state: 'idle', item: null, branch: 'x', lastActivity: null }), sync = async (pc, id) => (await w.agent(pc, 'sync', { host: pc, can: ['claude', 'board'], accounts: [acc(id)], results: [], events: [] })).json;
  await sync('pc1', 'a1'); await sync('pc2', 'b2'); const c = await w.signIn();
  assert.equal((await w.agent('pc1', 'said', { item: '3a1', text: 'calmer', means: 'Less motion', account: 'a1' })).status, 200); assert.equal((await w.post('tell', { account: 'a1', text: 'round corners' }, TAIL, c)).status, 200);
  const { said } = await sync('pc2', 'b2'); assert.deepEqual(said.map((x) => [x.text, x.to, x.where]), [['calmer', 'a1', 'chat a1'], ['round corners', 'a1', 'a chat on the Hub']]);
  assert.equal((await w.call('POST', '/hub/agent/said', { body: { text: 'x' }, headers: { 'Content-Type': 'application/json' } })).status, 401);
  const st = async (h) => (await w.call('GET', '/hub/api/state', { headers: { ...h, Cookie: c } })).json; assert.equal((await st(TAIL)).said.length, 2); assert.equal((await st(PUBLIC))?.said, undefined);
});
