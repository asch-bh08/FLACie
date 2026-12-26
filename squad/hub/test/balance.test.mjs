import test from 'node:test';
import assert from 'node:assert/strict';
import { squad, MIN } from './helpers.mjs';
import { Machines } from '../lib/machines.mjs';
import { Balance } from '../lib/balance.mjs';

const GB = 1024;
// pc1 has the emulator and 16 GB, pc2 only writes code and has 8 GB. a1 and a2 work on pc1 and can also run on pc2.
function make({ item = '3a1', name = 'The web Home page' } = {}) {
  const w = squad().add('a1', 'working', item).add('a2', 'working', '3a2'); w.add('a3', 'working', '3a3', 'pc2', ['claude']); w.sync();
  const m = new Machines(w.s, () => w.clock.t), b = new Balance({ squad: w.s, machines: m, now: () => w.clock.t }), d = w.s.d; d.on = true;
  w.add('a1', 'stopped', null, 'pc2', ['claude']).add('a2', 'stopped', null, 'pc2', ['claude']).add('a3', 'stopped', null, 'pc1'); w.sync();
  w.s.setBoard('pc1', { groups: [{ name: 'G', items: [{ id: item, name }, { id: '3a2', name: 'The phone app: the player' }, { id: '3a3', name: 'Tests' }] }] });
  // every 15 seconds each PC says how busy it is
  const go = (mins, one, two, top = {}) => { for (let i = 0; i < mins * 4; i++) { w.clock.t += 15_000; w.sync();
    for (const [h, [cpu, mem, free = 50]] of [['pc1', one], ['pc2', two]]) m.put(h, { cpu: { pct: cpu, cores: 4 }, mem: { usedMb: (h === 'pc1' ? 16 : 8) * GB * mem / 100, totalMb: (h === 'pc1' ? 16 : 8) * GB }, disks: [{ name: 'C:', usedGb: 200 - free, totalGb: 200 }], top: top[h] ?? [], n: w.clock.t });
    b.tick(); w.s.tick(); } return w; };
  const turnOver = (id) => { const h = w.s.d.accounts[id].host; w.add(id, 'idle', item, h, w.s.d.hosts[h].can); w.sync(); }; // where it runs now
  return { w, s: w.s, d: w.s.d, m, b, go, turnOver };
}
test('a full PC: the account with web work is asked to save, and goes only once its turn is over', () => {
  const x = make(); x.go(7, [60, 95], [10, 30]); const a = x.d.accounts.a1;
  assert.equal(a.leave?.to, 'pc2'); assert.equal(a.host, 'pc1'); assert.match(x.w.got('a1', 'prompt').at(-1).text, /commit and push everything/); assert.equal(x.w.got('a1', 'stop').length, 0);
  x.turnOver('a1'); x.go(2, [60, 95], [10, 30]); assert.equal(a.host, 'pc2'); assert.equal(a.state, 'working'); assert.match(x.w.got('a1', 'prompt').at(-1).text, /Your item is 3a1/);
  assert.equal(x.d.accounts.a2.host, 'pc1');
});
test('a busy processor moves only an account that is between two tasks: one in the middle would lose what its chat knows (25 Dec)', () => {
  let x = make(); x.go(12, [95, 60], [10, 30]); assert.equal(x.w.s.d.accounts.a1.leave ?? null, null); assert.equal(x.w.s.d.accounts.a1.host, 'pc1');
  x = make({ item: null }); x.go(12, [95, 60], [10, 30]); assert.ok(x.w.s.d.accounts.a1.leave || x.w.s.d.accounts.a1.host === 'pc2');
});
test('a short peak, or both PCs full, moves nobody', () => {
  const x = make(); x.go(6, [40, 40], [10, 30]); x.go(1, [100, 95], [10, 30]); assert.ok(!x.d.accounts.a1.leave); const y = make(); y.go(20, [95, 95], [95, 95]); for (const a of y.s.list) assert.ok(!a.leave && !a.moving);
});
test('phone work stays where the emulator is, and one account always stays there', () => {
  const x = make({ name: 'The phone app: Home' }); x.go(20, [60, 95], [10, 30]); assert.ok(!x.d.accounts.a1.leave && !x.d.accounts.a2.leave);
  const y = make(); y.go(20, [60, 95], [10, 30], { pc1: [{ name: 'qemu-system-x86_64.exe', cpu: 80, memMb: 4000, account: 'a1' }] }); assert.ok(!y.d.accounts.a1.leave);
  const z = make(); z.w.set('a2', 'limit'); z.go(20, [60, 95], [10, 30]); assert.ok(!z.d.accounts.a1.leave);
});
test('never in the middle of its own build: it waits for that to end', () => {
  const x = make(), top = { pc1: [{ name: 'dotnet.exe', cpu: 60, memMb: 900, account: 'a1' }] }; x.go(7, [60, 95], [10, 30], top); assert.equal(x.d.accounts.a1.leave?.to, 'pc2');
  x.turnOver('a1'); x.go(3, [60, 95], [10, 30], top); assert.equal(x.d.accounts.a1.host, 'pc1'); x.go(3, [60, 95], [10, 30]); assert.equal(x.d.accounts.a1.host, 'pc2');
});
test('no going back and forth: an hour after a move at the earliest, then the other way when that PC is full', () => {
  const x = make(); x.go(7, [60, 95], [10, 30]); x.turnOver('a1'); x.go(2, [60, 95], [10, 30]); const a = x.d.accounts.a1; assert.equal(a.host, 'pc2');
  x.d.accounts.a3.pinned = true; x.go(30, [10, 30], [60, 95]); assert.ok(!a.leave); assert.equal(a.host, 'pc2');
  x.go(35, [10, 30], [60, 95]); x.turnOver('a1'); x.go(3, [10, 30], [60, 95]); assert.equal(a.host, 'pc1');
});
test('a PC the owner uses, one that is off and a small PC with two accounts are never chosen', () => {
  const x = make(); x.d.hosts.pc2.rest = true; x.go(10, [60, 95], [10, 30]); assert.ok(!x.d.accounts.a1.leave && x.d.accounts.a1.host === 'pc1');
  const y = make(); y.s.d.accounts.a4 = { ...y.d.accounts.a3, id: 'a4' }; y.go(10, [60, 95], [10, 30]); assert.ok(!y.d.accounts.a1.leave);
});
test('the owner takes the PC while an account is on its way: it does not go', () => {
  const x = make(); x.go(7, [60, 95], [10, 30]); assert.ok(x.d.accounts.a1.leave); x.d.hosts.pc2.rest = true; x.turnOver('a1'); x.go(1, [60, 95], [10, 30]); assert.ok(!x.d.accounts.a1.leave); assert.equal(x.d.accounts.a1.host, 'pc1');
});
test('an account that is kept here stays, until it is let go', () => {
  const x = make(); x.b.pin('a1', true); x.go(10, [60, 95], [10, 30]); assert.ok(!x.d.accounts.a1.leave); x.b.pin('a1', false); x.go(1, [60, 95], [10, 30]); assert.equal(x.d.accounts.a1.leave?.to, 'pc2');
});
test('a full disk and full memory count too', () => {
  const x = make(); x.go(7, [20, 95], [10, 30]); assert.match(x.d.accounts.a1.leave.why, /memory/); const y = make(); y.go(7, [20, 40, 1], [10, 30]); assert.match(y.d.accounts.a1.leave.why, /disk/);
});
test('everyone on the PC that can release is at their limit: the account with most of its week left comes, after a while and once its turn is over (25 Dec)', () => {
  const x = make(); x.w.set('a1', 'limit').set('a2', 'limit'); x.go(5, [10, 40], [10, 30]); assert.equal(x.d.accounts.a3.leave ?? null, null, 'not at once');
  x.go(9, [10, 40], [10, 30]); assert.equal(x.d.accounts.a3.leave?.to, 'pc1'); assert.match(x.w.got('a3', 'prompt').at(-1).text, /at their limit/); assert.equal(x.d.accounts.a3.host, 'pc2', 'it finishes its step first');
  x.turnOver('a3'); x.go(2, [10, 40], [10, 30]); assert.equal(x.d.accounts.a3.host, 'pc1');
});
test('nobody comes while one there still works, while the owner uses that PC, or when the account is kept where it is', () => {
  let x = make(); x.w.set('a1', 'limit'); x.go(15, [10, 40], [10, 30]); assert.equal(x.d.accounts.a3.leave ?? null, null);
  x = make(); x.w.set('a1', 'limit').set('a2', 'limit'); x.d.hosts.pc1.rest = true; x.go(15, [10, 40], [10, 30]); assert.equal(x.d.accounts.a3.leave ?? null, null);
  x = make(); x.w.set('a1', 'limit').set('a2', 'limit'); x.b.pin('a3', true); x.go(15, [10, 40], [10, 30]); assert.equal(x.d.accounts.a3.leave ?? null, null);
});
