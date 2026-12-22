import test from 'node:test';
import assert from 'node:assert/strict';
import { NUDGE } from '../lib/squad.mjs';
import { MIN, T0, squad } from './helpers.mjs';

// How many running accounts hold each item: must never be more than one.
const holders = (w, item) => w.s.list.filter((a) => ['working', 'idle'].includes(a.state) && a.handed !== item && a.item === item).length;

test('a limit gives the item to a free account in the same sync', () => {
  const w = squad().add('a1', 'working', '3a1').add('a2', 'working', '3a2').add('a3'); w.sync();
  w.set('a1', 'limit'); const c = w.sync().filter((x) => x.type === 'takeover');
  assert.equal(c.length, 1); assert.equal(c[0].account, 'a3');
  assert.deepEqual([c[0].from, c[0].item, c[0].branch], ['a1', '3a1', 'squad/a1']);
  w.run(); assert.equal(w.got('a3', 'takeover').length, 1); assert.equal(w.got('a2').length, 0); assert.equal(holders(w, '3a1'), 1);
});
test('nobody free: it waits, and the first free account gets it', () => {
  const w = squad().add('a1', 'working', '3a1').add('a2', 'working', '3a2'); w.sync(); w.set('a1', 'limit').run();
  assert.equal(w.s.view().grabs.length, 1); assert.equal(w.got('a2').length, 0);
  w.set('a2', 'idle', null); w.sync(); assert.equal(w.got('a2', 'takeover')[0].item, '3a1');
  w.run(); assert.equal(w.s.view().grabs.length, 0);
});
test('a third account that joins later, on another PC, picks it up by itself', () => {
  const w = squad().add('a1', 'working', '3a1').add('a2', 'working', '3a2'); w.sync(); w.set('a1', 'limit').run();
  w.add('a3', 'idle', null, 'pc2', ['claude']); w.sync('pc2'); assert.equal(w.got('a3', 'takeover').length, 1);
});
test('many items, many syncs in any order: each item goes to exactly one account', () => {
  const w = squad(); for (let i = 1; i <= 5; i++) w.add(`a${i}`, 'working', `3a${i}`, `pc${i}`, ['claude']);
  for (let i = 6; i <= 8; i++) w.add(`a${i}`, 'idle', null, `pc${i}`, ['claude']);
  w.sync(); for (let i = 1; i <= 5; i++) w.set(`a${i}`, 'limit');
  for (let n = 0; n < 60; n++) { w.clock.t += 700; w.sync(`pc${1 + ((n * 5) % 8)}`, { ack: n % 3 > 0 }); w.sync(`pc${1 + ((n * 3) % 8)}`); }
  const t = w.sent.filter((c) => c.type === 'takeover'); assert.equal(t.length, 3); assert.equal(new Set(t.map((c) => c.item)).size, 3); assert.equal(new Set(t.map((c) => c.account)).size, 3);
  assert.equal(w.s.view().grabs.length, 2);
  w.set('a6', 'idle', null); w.run(); w.set('a7', 'idle', null); w.run();
  const all = w.sent.filter((c) => c.type === 'takeover').map((c) => c.item); assert.equal(all.length, 5); assert.equal(new Set(all).size, 5);
});
test('after its reset an account does not get its old item back', () => {
  for (const item of [null, '3a1']) { // the runner may or may not still name it
    const w = squad().add('a1', 'working', '3a1').add('a2'); w.sync(); w.set('a1', 'limit').run(); assert.equal(w.got('a2', 'takeover').length, 1);
    w.set('a1', 'idle', item); w.run(8); assert.equal(w.got('a1', 'takeover').length, 0);
    assert.equal(w.got('a1', 'prompt').length, item ? 1 : 0, 'told once, only if it still holds it');
    assert.equal(w.s.view().grabs.length, 0);
  }
});
test('after its reset it takes another waiting item before its own', () => {
  const w = squad().add('a1', 'working', '3a1').add('a2', 'working', '3a2'); w.sync(); w.set('a1', 'limit').run(); w.set('a2', 'limit').run();
  w.set('a1', 'idle', null).sync(); assert.equal(w.got('a1', 'takeover')[0].item, '3a2');
});
test('the only account takes its own waiting item again, so nothing is stranded', () => {
  const w = squad().add('a1', 'working', '3a1'); w.sync(); w.set('a1', 'limit').run(); w.set('a1', 'idle', null).run(); assert.equal(w.got('a1', 'takeover')[0].item, '3a1');
});
test('an item can move on again when its new account hits its limit, even before it started on it', () => {
  const w = squad().add('a1', 'working', '3a1').add('a2').add('a3', 'working', '3a3'); w.sync(); w.set('a1', 'limit'); w.sync();
  w.set('a2', 'limit', null); w.run(2); assert.deepEqual(w.s.view().grabs.map((g) => [g.item, g.from]), [['3a1', 'a2']]);
  w.set('a3', 'idle', null).run(); assert.equal(w.got('a3', 'takeover')[0].item, '3a1');
});
test('an offer to a PC that went away unseen goes to someone else; one that was sent stays put', () => {
  const w = squad().add('a1', 'working', '3a1').add('a2', 'idle', null, 'pc2', ['claude']); w.sync(); w.set('a1', 'limit'); w.sync('pc1');
  assert.equal(w.s.view().grabs[0].to, 'a2'); w.clock.t += 61_000; w.add('a3'); w.sync('pc1'); assert.equal(w.got('a3', 'takeover').length, 1);
  w.sync('pc2'); assert.equal(w.got('a2', 'takeover').length, 0);
  const v = squad().add('a1', 'working', '3a1').add('a2', 'idle', null, 'pc2', ['claude']); v.sync(); v.set('a1', 'limit'); v.sync('pc1'); v.sync('pc2');
  v.clock.t += 61_000; v.add('a3'); v.sync('pc1'); v.sync('pc1'); assert.equal(v.got('a3', 'takeover').length, 0, 'a2 may already have started');
});
test('a refused takeover goes to the next account, not the same one again', () => {
  const w = squad().add('a1', 'working', '3a1').add('a2').add('a3'); w.sync(); w.set('a1', 'limit');
  for (let i = 0; i < 5; i++) w.sync(undefined, { fail: (c) => c.account === 'a2' }); assert.equal(w.got('a2', 'takeover').length, 1); assert.equal(w.got('a3', 'takeover').length, 1);
});
test('Stop hands the item on once the account has really stopped; stopping by itself does not', () => {
  const w = squad().add('a1', 'working', '3a1').add('a2'); w.sync(); w.s.stop(['a1']); assert.equal(w.s.view().grabs.length, 0);
  w.run(); assert.equal(w.got('a2', 'takeover').length, 1);
  const v = squad().add('a1', 'working', '3a1').add('a2'); v.sync(); v.set('a1', 'stopped').run(); assert.equal(v.got('a2').length, 0);
});
test('Stop all, then Start all: everyone goes on with their own work', () => {
  const w = squad().add('a1', 'working', '3a1').add('a2', 'working', '3a2'); w.sync(); w.s.stop('all'); w.run();
  assert.equal(w.s.view().grabs.length, 2); assert.equal(w.sent.filter((c) => c.type === 'takeover').length, 0);
  w.s.start('all'); w.run(); assert.equal(w.s.view().grabs.length, 0); assert.equal(w.sent.filter((c) => c.type === 'takeover').length, 0); assert.equal(w.sent.filter((c) => c.type === 'start').length, 2);
});
test('Start after someone took its item: told to leave it before anything else', () => {
  const w = squad().add('a1', 'working', '3a1').add('a2'); w.sync(); w.s.stop(['a1']); w.run(); w.s.start(['a1']);
  const first = w.sync().filter((c) => c.account === 'a1'); assert.deepEqual(first.map((c) => c.type), ['prompt']); assert.match(first[0].text, /3a1 is with a2/);
  w.sync(); assert.equal(w.got('a1', 'start').length, 1);
});
test('Hand over: works, refuses twice, refuses with the PC away or nothing to give', () => {
  const w = squad().add('a1', 'working', '3a1').add('a2').add('a3', 'idle', null, 'pc2'); w.sync();
  assert.throws(() => w.s.handOver('a2'), /no task/); w.s.handOver('a1'); w.run(); assert.equal(w.got('a2', 'takeover').length, 1); assert.throws(() => w.s.handOver('a1'), /already/);
  w.clock.t += 61_000; assert.throws(() => w.s.handOver('a2'), /offline/); assert.throws(() => w.s.handOver('zz'), /not known/);
});
test('one at a time: the next account gets the item first, then the start', () => {
  const w = squad().add('a1', 'working', '3a1').add('a2', 'stopped').add('a3', 'signed-out').add('a4', 'stopped'); w.sync(); w.s.setMode('one-at-a-time'); w.run(); assert.equal(w.got('a2').length, 0);
  w.set('a1', 'limit'); w.sync(); assert.equal(w.s.view().active, 'a2'); w.run(); assert.deepEqual(w.got('a2').map((c) => c.type), ['takeover', 'start']); assert.equal(w.got('a4').length, 0);
  w.set('a2', 'limit').run(); assert.equal(w.s.view().active, 'a4'); assert.equal(w.got('a4', 'takeover')[0].item, '3a1'); assert.equal(w.got('a3').length, 0);
  w.set('a4', 'limit').run(); assert.equal(w.s.view().grabs.length, 1);
  w.set('a1', 'idle', null).run(); assert.equal(w.s.view().active, 'a1'); assert.deepEqual(w.got('a1').map((c) => c.type), ['takeover', 'start']);
});
test('one at a time: a reset account that is free does not start by itself while another works', () => {
  const w = squad().add('a1', 'working', '3a1').add('a2', 'stopped'); w.sync(); w.s.setMode('one-at-a-time'); w.set('a1', 'limit').run(); w.set('a1', 'idle', null).run(20);
  assert.equal(w.got('a1').length, 0); w.clock.t += 31 * MIN; w.sync(); w.s.tick(); w.sync(); assert.equal(w.got('a1').length, 0);
  w.set('a2', 'limit').run(); assert.deepEqual(w.got('a1').map((c) => c.type), ['takeover', 'start']);
});
test('one at a time with one account, and no item: it starts again after its reset', () => {
  const w = squad().add('a1', 'working'); w.sync(); w.s.setMode('one-at-a-time'); w.set('a1', 'limit').run(); w.set('a1', 'idle').run(); assert.deepEqual(w.got('a1').map((c) => c.type), ['start']);
});
test('one at a time: switching stops the others, Start switches, Stop all stays stopped', () => {
  const w = squad().add('a1', 'working', '3a1').add('a2', 'working', '3a2'); w.sync(); w.clock.t += 1000; w.set('a2', 'working'); w.sync(); w.s.setMode('one-at-a-time'); w.run();
  assert.equal(w.s.view().active, 'a2'); assert.equal(w.got('a1', 'stop').length, 1); assert.equal(w.acct('a1').state, 'stopped'); assert.throws(() => w.s.ask(['a1'], 'hi'), /One at a time/);
  w.s.start(['a1']); w.run(); assert.equal(w.s.view().active, 'a1'); assert.equal(w.acct('a2').state, 'stopped'); assert.equal(w.acct('a1').state, 'working');
  w.s.stop('all'); w.run(20); assert.ok(['a1', 'a2'].every((i) => w.acct(i).state === 'stopped')); const n = w.sent.length; w.run(20); assert.equal(w.sent.length, n);
});
test('one at a time: Hand over moves the turn on', () => {
  const w = squad().add('a1', 'working', '3a1').add('a2', 'stopped'); w.sync(); w.s.setMode('one-at-a-time'); w.s.handOver('a1'); w.run(); assert.equal(w.s.view().active, 'a2'); assert.equal(w.got('a2', 'takeover').length, 1);
});
test('the mode switches once on its date, and the owner can switch back', () => {
  const w = squad({ clock: { t: Date.parse('2027-01-04T23:59:00Z') } }).add('a1', 'working'); w.sync(); w.s.tick(); assert.equal(w.s.d.mode, 'together');
  w.clock.t += 2 * MIN; w.sync(); w.s.tick(); assert.equal(w.s.d.mode, 'one-at-a-time'); w.s.setMode('together'); w.run(); assert.equal(w.s.d.mode, 'together');
  assert.equal(squad({ dir: w.dir, clock: w.clock }).s.d.mode, 'together');
});
test('a command is sent again until answered, only to its own PC, and an answer counts once', () => {
  const w = squad().add('a1', 'working').add('b1', 'working', null, 'pc2'); w.sync(); w.s.ask(['a1'], 'hello');
  const s = (h, results = []) => w.s.sync(h, { accounts: [], results }).commands; const c = s('pc1')[0]; assert.equal(c.text, 'hello'); assert.equal(s('pc1')[0].id, c.id); assert.equal(s('pc2').length, 0);
  s('pc2', [{ id: c.id, ok: true }]); assert.equal(s('pc1').length, 1, 'another PC cannot answer it'); assert.equal(s('pc1', [{ id: c.id, ok: true, out: '' }]).length, 0); s('pc1', [{ id: c.id, ok: false }]);
});
test('the reminder: once per quiet spell, not at a limit, stopped or offline', () => {
  const w = squad().add('a1', 'working', '3a1').add('a2').add('a3', 'limit').add('a4', 'stopped').add('a5', 'working', null, 'pc2'); w.sync();
  const quiet = (min) => { for (let i = 0; i < min; i++) { w.clock.t += MIN; w.s.sync('pc1', { can: ['claude'], accounts: ['a1', 'a2', 'a3', 'a4'].map((i2) => w.acct(i2)), results: w.s.d.commands.filter((p) => p.sent).map((p) => ({ id: p.c.id, ok: true })) }).commands.forEach((c) => w.sent.push(c)); w.s.tick(); } };
  quiet(125); assert.equal(w.got('a1', 'nudge').length, 1); assert.equal(w.got('a1', 'nudge')[0].text, NUDGE); assert.equal(w.got('a2', 'nudge').length, 1); for (const i of ['a3', 'a4', 'a5']) assert.equal(w.got(i).length, 0, i);
  w.acct('a1').lastActivity = new Date(w.clock.t).toISOString(); quiet(70); assert.equal(w.got('a1', 'nudge').length, 2);
});
test('everything survives a restart in the middle of a handover', () => {
  const w = squad().add('a1', 'working', '3a1').add('a2', 'working', '3a2'); w.sync(); w.set('a1', 'limit').sync(); w.s.file.flush();
  const v = squad({ dir: w.dir, clock: w.clock }).add('a1', 'limit', '3a1').add('a2', 'idle'); assert.equal(v.s.view().grabs.length, 1); v.sync(); v.s.file.flush();
  const x = squad({ dir: w.dir, clock: w.clock }).add('a1', 'limit', '3a1').add('a2', 'idle').add('a3', 'idle'); const c = x.sync(); // unanswered, so sent again under the same id
  assert.deepEqual(c.filter((y) => y.type === 'takeover').map((y) => y.id), v.got('a2', 'takeover').map((y) => y.id)); assert.ok(x.s.d.room.length > 2);
});
test('old commands for a PC that is off are dropped, not sprung on it later', () => {
  const w = squad().add('a1', 'stopped'); w.sync(); w.clock.t += 2 * MIN; assert.match(w.s.start(['a1']).notes.join(), /offline/); w.clock.t += 61 * MIN; w.s.tick(); w.sync(); assert.equal(w.sent.length, 0);
});
test('the list: each change goes to the PC that keeps it, with the item id inside, and shows how it went', () => {
  const w = squad().add('b1', 'working', null, 'pc2', ['claude']).add('a1', 'working'); w.sync();
  w.s.setBoard('pc1', { groups: [{ name: 'G', items: [{ id: '3a1', name: 'One' }, { id: '3a2', name: 'Two' }] }, { name: 'H', items: [{ id: '3b1', name: 'x' }] }], open: 3, done: 1 });
  assert.throws(() => w.s.edit({ op: 'edit', id: '9z9', text: 'x' })); assert.throws(() => w.s.edit({ op: 'reorder', id: '3a1', before: '3b1' })); assert.throws(() => w.s.edit({ op: 'add', text: ' \n ' })); assert.throws(() => w.s.edit({ op: 'rm' }));
  w.s.edit({ op: 'edit', id: '3a1', text: 'New\nwords' }); w.s.edit({ op: 'reorder', id: '3a1', before: null }); w.s.edit({ op: 'drop', id: '3a2' }); w.s.edit({ op: 'add', text: 'More' });
  assert.equal(w.sync('pc2').length, 0); const c = w.sync('pc1', { fail: (x) => x.op === 'drop' });
  assert.deepEqual(c.map((x) => x.edit), [{ op: 'edit', id: '3a1', text: 'New words' }, { op: 'reorder', id: '3a1', before: null }, { op: 'drop', id: '3a2' }, { op: 'add', text: 'More' }]);
  assert.ok(c.every((x) => x.type === 'board' && x.id !== x.edit.id)); assert.ok(w.s.boardView().edits.every((e) => e.status === 'pending')); w.sync('pc1');
  assert.deepEqual(w.s.boardView().edits.map((e) => e.status), ['done', 'done', 'failed', 'done']); assert.equal(w.s.boardView().edits[2].out, 'refused');
});
test('an item that left the list is no longer up for grabs', () => {
  const w = squad().add('a1', 'working', '3a1'); w.sync(); const b = (ids) => w.s.setBoard('pc1', { groups: [{ name: 'G', items: ids.map((id) => ({ id, name: id })) }] }); b(['3a1', '3a2']); w.set('a1', 'limit').sync(); assert.equal(w.s.view().grabs.length, 1); b(['3a2']); assert.equal(w.s.view().grabs.length, 0);
});
test('phone screenshots only where there is a phone', () => {
  const w = squad().add('a1', 'working', null, 'pc1', ['claude']); w.sync(); assert.throws(() => w.s.shot('a1', 'phone', 'home'), /phone/); assert.throws(() => w.s.shot('a1', 'web', '/; rm'), /page/); w.s.shot('a1', 'web', '/'); assert.equal(w.sync()[0].page, '/'); assert.ok(T0 > 0);
});

// ---------- one account on two PCs (22 Dec)
const two = () => { const w = squad().add('a1', 'working', '3a1', 'pc1').add('a2', 'idle', null, 'pc1'); w.sync(); w.add('a1', 'stopped', null, 'pc2', ['claude']); w.sync(); return w; };
test('move: stops and saves on the old PC first, then starts on the new one with its item; nobody else grabs it', () => {
  const w = two(); assert.deepEqual(w.s.homes(w.s.acct('a1')).map((h) => h.pc), ['pc1', 'pc2']);
  w.s.move('a1', 'pc2'); assert.equal(w.s.acct('a1').host, 'pc1', 'not before it has stopped');
  w.run(6); const a = w.s.acct('a1'); assert.equal(a.host, 'pc2'); assert.equal(a.moving, null);
  const got = w.got('a1'); assert.deepEqual(got.map((c) => c.type), ['stop', 'prompt']); assert.match(got[1].text, /Your item is 3a1/);
  assert.equal(w.got('a2', 'takeover').length, 0); assert.equal(w.s.view().grabs.length, 0); assert.equal(a.state, 'working');
});
test('an account that runs on the PC where it should only wait is stopped there', () => {
  const w = squad().add('a1', 'working', '3a1', 'pc1'); w.sync(); w.add('a1', 'working', '3a1', 'pc2', ['claude']); w.run(3);
  assert.equal(w.s.acct('a1').host, 'pc1'); assert.equal(w.s.acct('a1').state, 'working'); assert.equal(w.sent.filter((c) => c.type === 'stop').length, 1); assert.equal(w.s.homes(w.s.acct('a1'))[1].state, 'stopped');
});
test('move says no when the PC is unknown, signed out, off or in use', () => {
  const w = two(); assert.throws(() => w.s.move('a2', 'pc2'), /not set up/); assert.throws(() => w.s.move('a1', 'pc1'), /already/);
  w.s.d.hosts.pc2.rest = true; assert.throws(() => w.s.move('a1', 'pc2'), /using that PC/); w.s.d.hosts.pc2.rest = false;
  w.s.acct('a1').homes.pc2.state = 'signed-out'; assert.throws(() => w.s.move('a1', 'pc2'), /signed in/);
  w.clock.t += 30 * MIN; w.sync('pc1'); assert.throws(() => w.s.move('a1', 'pc2'), /is off/);
});
test('the owner takes a PC: accounts move or stop, and come back afterwards', () => {
  const w = two(); w.s.rest('pc1', true); w.run(6);
  assert.equal(w.s.acct('a1').host, 'pc2'); assert.equal(w.s.acct('a1').state, 'working'); assert.equal(w.s.acct('a2').state, 'stopped');
  w.s.rest('pc1', false); w.run(8);
  assert.equal(w.s.acct('a1').host, 'pc1'); assert.equal(w.s.acct('a1').state, 'working'); assert.notEqual(w.s.acct('a2').state, 'stopped');
});
test('a PC switched off without a word: the account carries on elsewhere and comes back later', () => {
  const w = two(); const both = (n) => { for (let i = 0; i < n; i++) { w.clock.t += 20000; w.sync(); w.s.tick(); } }, one = (n) => { for (let i = 0; i < n; i++) { w.clock.t += 20000; w.sync('pc2'); w.s.tick(); } };
  one(5); assert.equal(w.s.acct('a1').host, 'pc1', 'a short break is nothing'); one(8); assert.equal(w.s.acct('a1').host, 'pc2'); assert.match(w.s.live('pc2'), /pc2 \(the one you are on\).*Off or in use by the owner: pc1/);
  both(6); assert.equal(w.s.acct('a1').host, 'pc2', 'not at once'); both(20); assert.equal(w.s.acct('a1').host, 'pc1'); assert.equal(w.s.acct('a1').state, 'working');
});
test('the 5 hours are filled: behind = more helpers, a few more each half hour; ahead or nearly out of week = left alone', () => {
  for (const [five, week, n] of [[10, 20, 3], [95, 20, 0], [10, 98, 0]]) {
    const w = squad().add('a1', 'working', '3a1'); const u = w.acct('a1').usage; Object.assign(u, { fiveHour: five, weekly: week, resetsAt: new Date(w.clock.t + 290 * MIN).toISOString() });
    for (let i = 0; i < 2 * 110; i++) { w.clock.t += 30000; w.set('a1', 'working'); w.sync(); w.s.tick(); }
    const got = w.got('a1', 'prompt'); assert.equal(got.length, n, `${five}/${week}`); if (n) assert.deepEqual(got.map((c) => /Keep (\d+) helpers/.exec(c.text)[1]), ['4', '5', '5']);
  }
});

test('a takeover never lands on a chat that still has its own task, and waits for an owner who is back soon', () => {
  const w = squad().add('a1', 'working', '3a1').add('a2', 'idle', '3a2'); w.sync(); w.set('a1', 'limit').run(); assert.equal(w.got('a2', 'takeover').length, 0); w.set('a2', 'idle', null).run(); assert.equal(w.got('a2', 'takeover')[0].item, '3a1');
  const v = squad().add('a1', 'working', '3a1').add('a2'); v.sync(); v.set('a1', 'limit'); v.acct('a1').usage.resetsAt = new Date(v.clock.t + 20 * 60000).toISOString(); v.run(); assert.equal(v.got('a2', 'takeover').length, 0); v.acct('a1').usage.resetsAt = new Date(v.clock.t + 90 * 60000).toISOString(); v.run(); assert.equal(v.got('a2', 'takeover').length, 1);
});
