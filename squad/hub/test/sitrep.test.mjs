// 4l6: the Sit rep page: facts come packed in a picture, are cleaned, and show only with Tailscale; its pictures never reach Review.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PUBLIC, TAIL, TOKENS, squad, tmp, web } from './helpers.mjs';
import { Sitrep, clean, factsOf } from '../lib/sitrep.mjs';
import { packed } from '../../shots/sitrep.mjs';

globalThis.document ??= { querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, createElement: () => ({}) }; globalThis.addEventListener ??= () => {};
const { places } = await import('../public/sitrep.js');
const JPG = Buffer.concat([Buffer.from([255, 216, 255, 224]), Buffer.alloc(100)]), facts = { title: 'Since beta 100', looks: [{ name: 'Playlist pages', where: ['phone', 'web', 'tv'], state: 'yours', pics: [{ kind: 'web', name: 'playlist' }, { kind: 'web', name: '../x' }] }], numbers: [{ name: 'Phone', rows: [{ what: 'Memory', before: '70 MB', after: '77 MB', says: 'worse' }, { before: '1' }] }], left: [{ name: 'A' }, { text: 'no name' }] };
const send = (w, name, raw, side = 'after', kind = 'web') => w.call('PUT', `/hub/agent/change?account=a1&item=4l6&kind=${kind}&name=${name}&side=${side}`, { raw, headers: { Authorization: `Bearer ${TOKENS.pc1}`, 'Content-Type': 'image/jpeg' } });

test('facts survive the trip and are cleaned', () => {
  const f = factsOf(packed(facts)); assert.deepEqual(f, clean(facts)); assert.deepEqual(f.looks[0].where, ['web', 'phone']); assert.equal(f.looks[0].pics.length, 1); assert.equal(f.numbers[0].rows.length, 1); assert.equal(f.left.length, 1);
  for (const bad of [JPG, Buffer.from([255, 216, 255]), packed({}), Buffer.from([255, 216, 255, 254, 255, 255, 1])]) assert.equal(factsOf(bad), null);
  assert.equal(places(['web', 'phone']), 'Website and phone'); assert.equal(places([]), '');
});
test('a picture shows only when it is there, a before never alone, old ones go', () => {
  const dir = tmp(), w = squad({ dir }), s = new Sitrep({ squad: w.s, dataDir: dir, now: () => w.clock.t }), put = (name, side, img = JPG) => s.put({ kind: 'web', name, side, type: 'image/jpeg', img });
  put('sitrep-facts', 'after', packed(facts)); put('sitrep-playlist', 'before'); assert.equal(s.view().facts.looks[0].pics.length, 0); put('sitrep-playlist', 'after'); assert.ok(s.view().facts.looks[0].pics[0].before); assert.ok(s.pic('web-playlist-after')); assert.equal(s.pic('../auth.json'), null);
  assert.throws(() => put('sitrep-facts', 'after', JPG)); assert.equal(s.view().facts.title, 'Since beta 100'); w.clock.t += 3 * 86400_000; put('sitrep-facts', 'after', packed({ title: 'Next' })); assert.equal(s.pic('web-playlist-after'), null);
  assert.equal(new Sitrep({ squad: w.s, dataDir: dir }).view().facts.title, 'Next');
});
test('over the web: Tailscale only, and nothing of it in Review', async (t) => {
  const w = await web(t), sid = await w.signIn(); await w.agent('pc1', 'sync', { host: 'pc1', accounts: [{ id: 'a1', label: 'a1', state: 'idle', item: null, usage: {} }], results: [], events: [], can: ['claude'] });
  assert.equal((await send(w, 'sitrep-facts', packed(facts))).status, 200); assert.equal((await send(w, 'sitrep-playlist', JPG)).status, 200); assert.equal((await send(w, 'sitrep-facts', JPG)).status, 409);
  const g = (p, h, c = sid) => w.call('GET', p, { headers: { ...h, Cookie: c } }), a = (await g('/hub/api/state', TAIL)).json, b = (await g('/hub/api/state', PUBLIC)).json;
  assert.equal(a.sitrep.facts.looks[0].pics.length, 1); assert.equal(a.review.length, 0); assert.equal(b.sitrep, undefined);
  assert.equal((await g('/hub/api/sitrep-pic/web-playlist-after', TAIL)).status, 200); assert.equal((await g('/hub/api/sitrep-pic/web-playlist-after', PUBLIC)).status, 403); assert.equal((await g('/hub/api/sitrep-pic/web-playlist-after', TAIL, '')).status, 401); assert.equal((await g('/hub/api/sitrep-pic/..%2fauth.json', TAIL)).status, 404);
});
