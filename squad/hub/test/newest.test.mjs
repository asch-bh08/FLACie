// 4h0: Review, Picks and Mockups only ever show the newest version. 24 Dec.
import test from 'node:test';
import assert from 'node:assert/strict';
import { T0, MIN, TAIL, squad, tmp, web } from './helpers.mjs';
import { Report, stampOf } from '../lib/report.mjs';
import { Review, samePage } from '../lib/review.mjs';
import { inLine, lookedAt, taken } from '../public/review.js';
import { newestFiles, newestPicks, openPicks } from '../public/links.js';
import { stamped } from '../../shots/change.mjs';

const sof = (w, h) => { const b = Buffer.from([0xff, 0xc0, 0, 11, 8, 0, 0, 0, 0, 1, 1, 0x11, 0]); b.writeUInt16BE(h, 5); b.writeUInt16BE(w, 7); return b; };
const jpg = (w = 390, h = 844) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 1, 1]), sof(w, h), Buffer.from([0xff, 0xda, 0, 2]), Buffer.alloc(20)]);
function make() {
  const dir = tmp(), w = squad({ dir }); w.add('a1', 'working', '3a1').add('a2', 'idle'); w.sync();
  const report = new Report({ squad: w.s, dataDir: dir, now: () => w.clock.t }), r = new Review({ squad: w.s, report, dataDir: dir, now: () => w.clock.t });
  const pic = (item, name, { side = 'after', account = 'a1', kind = 'web', img = Buffer.alloc(10) } = {}) => { w.clock.t += 1000; report.put({ account, item, kind, name, side, type: 'image/jpeg', img }); };
  return { w, r, pic, told: () => w.s.d.queue.map((q) => [q.account, q.text]) };
}
const shown = (r) => r.view().flatMap((x) => x.pics.map((p) => `${x.id} ${p.kind} ${p.name}`)).sort();

test('an old picture of a page never shows, in whatever order and under whatever name the pictures come', () => {
  const names = { pc: ['home-1440', 'home-pc', 'home-desktop', 'home-top-1920'], phone: ['home-390', 'home-phone', 'home-mobile'] };
  for (let seed = 1; seed <= 40; seed++) {
    const { r, pic } = make(); let s = seed; const rnd = (n) => { s = (s * 48271) % 2147483647; return s % n; }, last = {};
    for (let i = 0; i < 12; i++) {
      const size = rnd(2) ? 'pc' : 'phone', name = names[size][rnd(names[size].length)], item = `3b${rnd(8)}`; pic(item, name, { account: rnd(2) ? 'a1' : 'a2' }); last[size] = `${item} web ${name}`;
      assert.deepEqual(shown(r), Object.values(last).sort(), `seed ${seed}, picture ${i}`);
    }
  }
});
test('a name without a size is the size of its picture; a phone app picture is one page with and without "phone"', () => {
  const { r, pic } = make(); pic('3a1', 'liked', { img: jpg(1440, 900) }); pic('3a2', 'liked-1440'); assert.deepEqual(shown(r), ['3a2 web liked-1440']);
  pic('3a3', 'liked', { img: jpg(780, 1688) }); assert.deepEqual(shown(r), ['3a2 web liked-1440', '3a3 web liked']); pic('3a4', 'liked-phone'); assert.deepEqual(shown(r), ['3a2 web liked-1440', '3a4 web liked-phone']);
  assert.equal(samePage({ kind: 'phone', name: 'home-phone' }), samePage({ kind: 'phone', name: 'home' }));
});
test('an answered change leaves the line; one answered while you look stays until you are gone', () => {
  const l = (w) => ['a', 'b', 'c'].map((id) => ({ id, waiting: w.includes(id) })); assert.deepEqual(inLine(l('ac')), ['a', 'c']); assert.deepEqual(inLine(l('c'), ['a', 'c']), ['c'], 'an answered one leaves at once (4l3)'); assert.deepEqual(inLine(l('c'), ['a', 'c'], 'a'), ['a', 'c'], 'the one on screen stays'); assert.deepEqual(inLine(l('abc'), ['a', 'c']), ['a', 'c', 'b']); assert.deepEqual(inLine(l('')), []);
});
test('a picture says when it was taken and of which version', () => {
  const { r, pic, w } = make(), at = w.clock.t - 60 * MIN; const b = stamped(jpg(), { at, v: 'b149.111 (89383ace3)' }); assert.equal(b[0], 0xff); assert.equal(b.subarray(-20).equals(Buffer.alloc(20)), true);
  assert.deepEqual(stampOf(b, w.clock.t), { taken: at, v: 'b149.111 (89383ace3)', wide: 'phone' }); pic('3a1', 'home', { kind: 'phone', img: b }); const i = r.view()[0].pics[0].info.after; assert.equal(i.taken, at); assert.match(taken(i), /^taken 2\d Dec, \d\d:\d\d, version b149\.111 \(89383ace3\)$/);
  pic('3a2', 'library'); assert.match(taken(r.view().find((x) => x.id === '3a2').pics[0].info.after), /^came in .*version not known$/);
  for (const bad of [{ at: 'x', v: '<b>' }, { at: w.clock.t + 1e9 }, { at: 5, v: 'x'.repeat(99) }]) assert.deepEqual(stampOf(stamped(jpg(), bad), w.clock.t), { wide: 'phone' }); assert.deepEqual(stampOf(Buffer.from([0xff, 0xd8, 0xff]), 1), {}); assert.deepEqual(stampOf(Buffer.concat([Buffer.from([0xff, 0xd8]), Buffer.alloc(30, 0xff)]), 1), {});
});
test('a page changed after its picture says so, and its chat is asked for a new one, once', () => {
  const { r, pic, w, told } = make(); pic('3a1', 'liked-phone'); pic('3a2', 'album-1440', { account: 'a2' }); pic('3a3', 'albums-1440'); const T = w.clock.t, c = (page, at, ids = [], kind = 'web') => ({ kind, page, at, ids }), ch = (id) => r.view().find((x) => x.id === id).pics[0].changed;
  r.setPages([c('favorites', T + MIN, ['3a1']), c('album', T - 9 * MIN, ['3a9']), c('albums', T + 5 * MIN), c('favorites', T + MIN, ['3a9'], 'phone')]); w.clock.t = T + 60 * MIN; assert.deepEqual(['3a1', '3a2', '3a3'].map(ch), [null, null, null], 'its own work, older work, work without an id within half an hour, the other app'); r.tick(); assert.equal(told().length, 0);
  r.setPages([c('favorites', T + 50 * MIN, ['3a9']), c('album', T + 2 * MIN, ['3a9'])]); assert.equal(ch('3a1'), T + 50 * MIN); assert.equal(ch('3a3'), null, 'albums is not the album page'); r.tick(); assert.deepEqual(told().map((x) => x[0]), ['a2'], 'the one still being worked on waits');
  w.clock.t += 30 * MIN; r.tick(); r.tick(); const t = told(); assert.deepEqual(t.map((x) => x[0]), ['a2', 'a1']); assert.match(t[1][1], /- 3a1 web liked-phone$/); assert.ok(r.view().find((x) => x.id === '3a1').pics[0].asked);
  pic('3a1', 'liked-phone'); const p = r.view().find((x) => x.id === '3a1').pics[0]; assert.deepEqual([p.changed, p.asked], [null, false]); r.tick(); assert.equal(told().length, 2);
  r.setPages('x'); r.setPages([null, { kind: 'web', page: '../x', at: 1 }, { kind: 'x', page: 'home', at: 1 }, c('home', 5, ['<b>', '3a1'])]); assert.deepEqual(r.d.pages, [{ kind: 'web', page: 'home', at: 5, ids: ['3a1'] }]);
});
test('an answered change is not asked for again', () => { const { r, pic, w, told } = make(); pic('3a1', 'home-1440'); r.answer({ id: '3a1', what: 'good' }); r.setPages([{ kind: 'web', page: 'home', at: w.clock.t + MIN, ids: ['3a9'] }]); w.clock.t += 60 * MIN; r.tick(); assert.equal(told().length, 0); });

const P = (id, more = {}) => ({ id, title: id, question: '?', options: ['A', 'B'].map((k) => ({ key: k, name: k, mockup: `docs/mockups/${id}/${k.toLowerCase()}.html` })), ...more });
test('a new round takes the place of the older one, also when the older one was never answered', () => {
  const ids = (l) => newestPicks(l).map((p) => p.id); assert.deepEqual(ids([P('library'), P('library-2'), P('song-menu'), P('library-10')]), ['song-menu', 'library-10']);
  assert.deepEqual(ids([P('library'), P('library-3', { with: 'library-4' }), P('library-4', { with: 'library-3' }), P('library-2')]), ['library-3', 'library-4'], 'two that ask one question together'); assert.deepEqual(openPicks([{ id: 'x', state: 'built' }, { id: 'y', state: 'picked' }]).map((p) => p.id), ['y']);
});
test('mockups: the newest round only; what was turned down never shows', () => {
  const l = (...p) => newestFiles(p.map((path) => ({ path }))).map((f) => f.path); assert.deepEqual(l('docs/m/moves/index.html', 'docs/m/moves2/index.html', 'docs/m/hold-bar/index.html'), ['docs/m/moves2/index.html', 'docs/m/hold-bar/index.html']);
  assert.deepEqual(l('docs/m/np-2026-12-11.html', 'docs/m/np-2026-12-12.html', 'docs/s/rejected/A.html', 'docs/m-1216/a.html'), ['docs/m/np-2026-12-12.html', 'docs/m-1216/a.html']);
});
test('the whole way: Picks and Mockups on the page hold no older round and nothing answered', async (t) => {
  const w = await web(t), sid = await w.signIn(), get = async (p) => (await w.call('GET', `/hub/api/${p}`, { headers: { ...TAIL, Cookie: sid } })).json, mocks = async () => (await get('mockups')).files.map((f) => f.path.replace('docs/mockups/', '')).sort();
  await w.agent('pc1', 'sync', { accounts: [], can: ['claude', 'board'], results: [] }); const board = (picks) => w.agent('pc1', 'board', { groups: [], open: 0, done: 0, picks });
  const F = (d, at) => ['a', 'b'].map((x) => ({ path: `docs/mockups/${d}/${x}.html`, title: x, at, html: x })), all = [...F('library', 1000), ...F('library-2', 2000), ...F('song-menu', 3000), ...F('moves', T0 - 2000), ...F('moves2', T0 - 1000), ...F('from-before', 1)]; // the last one never had a question: gone after three days
  await w.agent('pc1', 'mockups', { files: all.filter((f) => !f.path.includes('library-2')) }); await board([P('library'), P('song-menu')]); assert.deepEqual(await mocks(), ['library/a.html', 'library/b.html', 'moves2/a.html', 'moves2/b.html', 'song-menu/a.html', 'song-menu/b.html']);
  const was = (await get('mockups')).at; await w.agent('pc1', 'mockups', { files: all }); await board([P('library'), P('library-2'), P('song-menu')]); assert.deepEqual((await get('state')).picks.map((p) => p.id), ['library-2', 'song-menu']); assert.ok(!(await mocks()).some((p) => p.startsWith('library/'))); const m = await get('mockups'); assert.notEqual(m.at, was, 'an open page hears about it'); assert.equal((await get('state')).mockups, m.at); const lib = m.files.find((f) => f.path.includes('library-2')); assert.deepEqual([lib.round, lib.made, m.old], [2, 2000, 6]);
  assert.equal((await w.post('pick', { id: 'library', choice: 'A' }, TAIL, sid)).status, 409, 'an old page that is still open'); assert.equal((await w.post('pick', { id: 'song-menu', choice: 'A' }, TAIL, sid)).status, 200); assert.ok(!(await mocks()).some((p) => p.startsWith('song-menu/')));
});

test('Looked at: only answered ones, the last answer first, nothing moves while you look (4l3)', () => {
  const l = [{ id: 'a', waiting: false, answer: { at: 1 } }, { id: 'b', waiting: true }, { id: 'c', waiting: false, answer: { at: 5 } }];
  assert.deepEqual(lookedAt(l), ['c', 'a']); assert.deepEqual(lookedAt(l, ['a', 'c']), ['a', 'c']); assert.deepEqual(lookedAt(l, [], 'b'), ['c', 'a', 'b']);
  assert.deepEqual(lookedAt([{ id: 'n', waiting: true, answer: { at: 1 } }]), [], 'new pictures bring it back to New');
});
test('a change without its own before stands beside the page as last approved, and says what it was about after its ask left the list', () => {
  const { r, pic } = make(), of = (id) => r.view().find((x) => x.id === id), before = (id) => of(id).pics[0].before ?? null;
  pic('3b1', 'home-1440'); const was = of('3b1').pics[0].after; r.answer({ id: '3b1', what: 'good' }); pic('3b2', 'home-pc'); assert.equal(before('3b2'), was);
  pic('3b3', 'home-radio-pc'); assert.equal(before('3b3'), was, 'a new part of Home beside Home, never beside one nobody approved'); pic('3b4', 'album-pc'); assert.equal(before('3b4'), null);
  pic('3b5', 'home-390'); assert.equal(before('3b5'), null, 'another size is no before'); pic('3b2', 'home-pc', { side: 'before' }); assert.notEqual(before('3b2'), was, 'its own before wins');
  r.setNames({ '3b2': 'Random picks: even spacing', '9z9': 'no picture here' }); assert.equal(of('3b2').name, 'Random picks: even spacing'); assert.deepEqual(Object.keys(r.d.names), ['3b2']); r.setNames(null); r.setNames({}); assert.equal(of('3b2').name, 'Random picks: even spacing');
});
