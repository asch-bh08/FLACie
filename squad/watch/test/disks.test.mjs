import { test } from 'node:test';
import assert from 'node:assert/strict';
import { asker, lookAt, parseDf, parseKernel, parseMounts, parseSmart, readAnswer, serve, verdict, wholeDisk } from '../disks.mjs';
import { look, order, parts, round, sayTest } from '../watch.mjs';

const MIN = 60_000, GB = 1e9;
const MOUNTS = [
  '22 1 8:2 / / rw,relatime shared:1 - ext4 /dev/sda2 rw,errors=remount-ro',
  '40 22 8:17 / /srv/music rw,relatime shared:2 - ext4 /dev/sdb1 rw',
  '41 22 8:33 / /srv/my\\040films rw,relatime shared:3 - ext4 /dev/sdc1 ro,errors=remount-ro',
  '42 22 8:49 / /srv/new rw,relatime - ext4 /dev/sdd1 rw,emergency_ro',
  '43 22 8:65 / /srv/fenced ro,relatime - ext4 /dev/sde1 rw',
].join('\n');
const DF = (free, filesFree = 900, at = '/srv/music') => `     1B-blocks         Avail Inodes IFree Mounted on\n ${1000 * GB} ${free} 1000 ${filesFree} ${at}\n`;
const KERNEL = `[  100.000001] I/O error, dev sdb, sector 1 op 0x0:(READ) flags 0x0 phys_seg 1 prio class 2
[ 9000.100000] blk_update_request: I/O error, dev sdb, sector 123456 op 0x0:(READ) flags 0x80700 phys_seg 4 prio class 0
[ 9000.200000] Buffer I/O error on dev sdb1, logical block 15, async page read
[ 9000.300000] critical medium error, dev sdb, sector 99 op 0x0:(READ) flags 0x0 phys_seg 1 prio class 2
[ 9001.000000] critical target error, dev sda, sector 5 op 0x3:(DISCARD) flags 0x800 phys_seg 1 prio class 2
[ 9002.000000] I/O error, dev sr0, sector 0 op 0x0:(READ) flags 0x0 phys_seg 1 prio class 2
[ 9003.000000] INFO: task jbd2/sdc1-8:345 blocked for more than 120 seconds.
[ 9004.000000] EXT4-fs (sdc1): Remounting filesystem read-only
[ 9005.000000] Aborting journal on device dm-0-8.
[ 9006.000000] nvme nvme0: I/O 12 QID 3 timeout, aborting
[ 9007.000000] EXT4-fs (sda2): mounted filesystem with ordered data mode. Quota mode: none.
[ 9008.000000] BTRFS info (device sda2): bdev /dev/sda2 errs: wr 0, rd 4, flush 0, corrupt 0, gen 0
`;
const ATA = (o = {}) => JSON.stringify({ smart_status: { passed: true }, ata_smart_attributes: { table: [{ id: 5, raw: { value: 8 }, when_failed: '' }, { id: 197, raw: { value: 0 }, when_failed: '' }] }, ...o });
const NVME = w => JSON.stringify({ smart_status: { passed: w === 0 }, nvme_smart_health_information_log: { critical_warning: w } });

test('mounts: the file system itself read-only counts, a fence around it does not', () => {
  const m = parseMounts(MOUNTS);
  assert.deepEqual(Object.entries(m).map(([k, v]) => [k, v.readOnly]), [['/', false], ['/srv/music', false], ['/srv/my films', true], ['/srv/new', true], ['/srv/fenced', false]]);
  assert.equal(m['/srv/music'].source, '/dev/sdb1');
});
test('df: another place, or nothing readable, is no answer', () => {
  assert.equal(parseDf(DF(5 * GB), '/srv/music').free, 5 * GB); assert.equal(parseDf(DF(5, 1, '/'), '/srv/music'), null); assert.equal(parseDf('df: no', '/'), null);
  assert.equal(parseDf(`h\n 100 50 - - /a b\n`, '/a b').files, 0);
});
test('disk names', () => assert.deepEqual(['sda1', 'nvme0n1p2', 'nvme0n1', 'dm-0', '/dev/vdb3', 'md0', 'mmcblk0p1'].map(wholeDisk), ['sda', 'nvme0n1', 'nvme0n1', 'dm-0', 'vdb', 'md0', 'mmcblk0']));
test('kernel: only the last hour, only real troubles, each at its own disk', () => assert.deepEqual(parseKernel(KERNEL, 9010), { sdb: 3, sr0: 1, sdc: 2, 'dm-0': 1, nvme0: 1 }));
test('smart: failing is told; warm, asleep, a few moved places and nonsense are not', () => {
  assert.equal(parseSmart(ATA()).state, 'ok'); assert.equal(parseSmart(ATA({ smart_status: { passed: false } })).state, 'failing');
  assert.match(parseSmart(ATA({ ata_smart_attributes: { table: [{ id: 197, raw: { value: 24 } }] } })).why, /24 places/);
  assert.equal(parseSmart(ATA({ ata_smart_attributes: { table: [{ id: 1, when_failed: 'now', flags: { prefailure: true } }] } })).state, 'failing');
  assert.deepEqual([0, 1, 2, 4, 8].map(w => parseSmart(NVME(w)).state), ['ok', 'failing', 'ok', 'failing', 'failing']);
  for (const s of ['', 'nonsense', '{}', JSON.stringify({ smartctl: { exit_status: 2 } })]) assert.equal(parseSmart(s).state, 'unknown');
});
test('what the small read said', () => assert.deepEqual([{ stuck: true }, { code: 0, ms: 7 }, { code: 1, out: "dd: error reading '/dev/sdb': Input/output error" }, { code: 1, out: "dd: failed to open: No such file or directory" }, { code: 1, out: 'Permission denied' }, { missing: true }].map(readAnswer), [{ stuck: true }, { ms: 7 }, { failed: true }, { gone: true }, { ms: null }, { ms: null }]));

const D = { name: 'The music disk', mount: '/srv/music', minFreeGB: 50 };
const good = () => ({ mounts: parseMounts(MOUNTS), df: parseDf(DF(300 * GB), '/srv/music'), kernel: {}, names: ['sdb'], read: { ms: 9 }, smart: { state: 'ok', why: '' } });
test('the verdict on one disk', () => {
  const life = (o, d = D) => verdict(d, { ...good(), ...o }).life;
  assert.equal(life({}), 'ok'); assert.equal(life({ read: { stuck: true } }), 'stuck'); assert.equal(life({ df: { stuck: true } }), 'stuck'); assert.equal(life({ read: { failed: true } }), 'failing');
  assert.equal(life({ kernel: { sdb: 2 } }), 'failing'); assert.equal(life({ kernel: { sdz: 2 } }), 'ok'); assert.equal(life({ kernel: { nvme0: 1 }, names: ['nvme0n1'] }), 'failing'); assert.equal(life({ kernel: { nvme0: 1 }, names: ['nvme1n1'] }), 'ok');
  assert.equal(life({ read: { ms: 7000 } }), 'slow'); assert.equal(life({}, { ...D, mount: '/srv/away' }), 'gone'); assert.equal(life({}, { ...D, mount: '/srv/my films' }), 'read-only');
  assert.equal(life({ kernel: null }), 'unknown'); assert.equal(life({ mounts: null }), 'unknown'); assert.equal(life({ read: null }), 'ok');
});
test('full has a margin, counts files too, and a small disk is not full from the start', () => {
  const at = (free, was, files) => verdict(D, { ...good(), df: parseDf(DF(free, files), '/srv/music') }, was).space;
  assert.equal(at(49 * GB), 'full'); assert.equal(at(55 * GB), 'ok'); assert.equal(at(55 * GB, { space: 'full' }), 'full'); assert.equal(at(61 * GB, { space: 'full' }), 'ok'); assert.equal(at(300 * GB, null, 10), 'full');
  assert.equal(verdict(D, { ...good(), df: { size: 20 * GB, free: 10 * GB, files: 0, filesFree: 0 } }).space, 'ok');
});
test('asleep: the last health score still counts', () => assert.equal(verdict(D, { ...good(), smart: { state: 'unknown' } }, { health: { state: 'failing', why: 'x' } }).health.state, 'failing'));

test('a command that hangs is left behind, and not asked again while it hangs', async () => {
  const ask = asker(), t = performance.now(), hang = () => ask('a', process.execPath, ['-e', 'setInterval(() => {}, 1000)'], 400);
  assert.deepEqual(await hang(), { stuck: true }); assert.ok(performance.now() - t < 5000);
  assert.equal((await ask('b', process.execPath, ['-e', 'console.log(5)'], 20_000)).out.trim(), '5'); assert.deepEqual(await ask('c', 'no-such-command-here', [], 1000), { missing: true });
  // one that even a kill does not end, as in a frozen disk
  let started = 0; const dead = { on() { return this; }, once() { return this; }, kill() {}, unref() {}, destroy() {} }; dead.stdout = dead.stderr = dead;
  const frozen = asker(() => { started++; return dead; }); for (let i = 0; i < 4; i++) assert.deepEqual(await frozen('x', 'dd', [], 20), { stuck: true }); assert.equal(started, 1);
});
test('one look: what is asked, and a sleeping disk is left asleep', async () => {
  const asked = [], sys = { mounts: () => MOUNTS, uptime: () => 9010, device: d => ({ '/dev/sdb1': 'sdb1', '/dev/x': 'sdq' })[d] ?? null, under: n => [wholeDisk(n)], blocks: () => 1000 };
  const ask = async (key, cmd, args) => { asked.push(`${cmd} ${args.at(-1)}`); return cmd === 'dmesg' ? { code: 0, out: KERNEL } : cmd === 'df' ? { code: 0, out: DF(300 * GB) } : cmd === 'smartctl' ? { code: 0, out: ATA() } : { code: 0, ms: 4, out: '' }; };
  const cfg = { disks: [{ ...D, smart: true }, { name: 'Spare', device: '/dev/x', sleeps: true, smart: true }, { name: 'Pulled', device: '/dev/y' }] }, mind = {};
  const a = await lookAt(cfg, mind, { ask, sys, now: 0 });
  assert.deepEqual(a.disks.map(d => [d.name, d.life, d.errors, d.space, d.health.state]), [['The music disk', 'failing', 3, 'ok', 'ok'], ['Spare', 'ok', 0, 'unknown', 'ok'], ['Pulled', 'gone', 0, 'unknown', 'unknown']]);
  assert.equal(asked.filter(x => x.startsWith('dd')).length, 1); assert.equal(asked.filter(x => x.startsWith('smartctl')).length, 2);
  await lookAt(cfg, mind, { ask, sys, now: MIN }); assert.equal(asked.filter(x => x.startsWith('smartctl')).length, 2);
});

// ---- from the disk to the phone, with a pretend server and pretend senders ----
const CFG = { checks: [{ name: 'The home server', url: 'http://s/' }, { name: 'The look at the disks', url: 'http://s/disks', disks: true, needs: 'The home server', afterMin: 5 }], send: [{ name: 'own', url: 'http://own/', topic: 'a', on: 'The home server' }, { name: 'elsewhere', url: 'http://else/', topic: 'b' }] };
/** f: what the disk shows, or 'down' / 'old' / 'silent'. Two rounds a minute. */
function phone() {
  const got = []; let state = {}, now = 0, was;
  return { got, go: async (minutes, f = {}) => {
    for (let i = 0; i < minutes * 2; i++, now += MIN / 2) {
      const fetchIt = async (url, o) => {
        if (o.method === 'POST') { got.push({ by: url.includes('own') ? 'own' : 'elsewhere', min: now / MIN, ...JSON.parse(o.body) }); return new Response('{}'); }
        if (f === 'down' || (f === 'silent' && url.endsWith('disks'))) throw new Error('no');
        if (!url.endsWith('disks')) return new Response('ok');
        was = verdict(D, { ...good(), ...(typeof f === 'object' ? f : {}) }, was); return new Response(JSON.stringify({ age: f === 'old' ? 900 : 3, disks: [was] }));
      };
      ({ state } = await round(CFG, JSON.parse(JSON.stringify(state)), { now, fetchIt }));
    }
  } };
}
const said = p => p.got.map(g => g.title);
test('each trouble: one message within minutes through the sender elsewhere, one when it is over', async () => {
  for (const [f, title, word, over] of [[{ read: { stuck: true } }, 'is in trouble', /frozen/, 'is quiet again'], [{ kernel: { sdb: 4 } }, 'is in trouble', /errors on it \(4 in/, 'is quiet again'], [{ df: { size: 1000 * GB, free: 20 * GB } }, 'is almost full', /20 GB left/, 'has room again'], [{ smart: { state: 'failing', why: 'its own health score says it is failing' } }, 'is wearing out', /health score/, 'has a good health score again']]) {
    const p = phone(); await p.go(3); await p.go(120, f); assert.deepEqual(said(p), [`The music disk ${title}`]); assert.match(p.got[0].message, word); assert.equal(p.got[0].by, 'elsewhere'); assert.ok(p.got[0].min <= 8.5);
    await p.go(30); assert.deepEqual(said(p).slice(1), [`The music disk ${over}`]); assert.match(p.got[1].message, /2 h 0 min/); assert.equal(p.got[1].by, 'own');
  }
});
test('a disk that comes and goes for three hours is one trouble, not forty', async () => { const p = phone(); for (let i = 0; i < 22; i++) { await p.go(4, { read: { stuck: true } }); await p.go(4); } await p.go(15); assert.deepEqual(said(p), ['The music disk is in trouble', 'The music disk is quiet again']); });
test('a full disk does not hide that it is dying; a day later one reminder each', async () => {
  const p = phone(), full = { df: { size: 1000 * GB, free: GB } }; await p.go(20, full); await p.go(20, { ...full, smart: { state: 'failing', why: 'x' } }); assert.deepEqual(said(p), ['The music disk is almost full', 'The music disk is wearing out']);
  await p.go(60 * 24, { ...full, smart: { state: 'failing', why: 'x' } }); assert.deepEqual(said(p).slice(2), ['The music disk is still almost full', 'The music disk is still wearing out']);
});
test('the server goes down while a disk is in trouble: the trouble is neither ended nor told twice', async () => {
  const p = phone(), f = { read: { stuck: true } }; await p.go(5, f); await p.go(10, 'down'); await p.go(5, f); await p.go(15);
  assert.deepEqual(said(p), ['The music disk is in trouble', 'The home server is down', 'The home server is back', 'The music disk is quiet again']); assert.doesNotMatch(p.got[1].message, /life|space|health/);
});
test('the look itself stops or falls silent: that is told too', async () => { for (const [f, w] of [['old', /stopped looking/], ['silent', /No answer/]]) { const p = phone(); await p.go(3); await p.go(10, f); assert.deepEqual(said(p), ['The look at the disks is down']); assert.match(p.got[0].message, w); } });
test('what cannot be told raises nothing', async () => { const p = phone(); await p.go(60, { kernel: null, df: null, smart: null, read: { ms: null } }); assert.deepEqual(said(p), []); });
test('senders: the one on the ill machine goes last but is still tried; a test message goes through each', async () => {
  assert.deepEqual(order(CFG.send, CFG.checks, { 'The home server': { ok: false } }).map(t => t.name), ['elsewhere', 'own']); assert.deepEqual(order(CFG.send, CFG.checks, {}).map(t => t.name), ['own', 'elsewhere']);
  assert.deepEqual((await sayTest(CFG.send, async u => new Response('', { status: u.includes('own') ? 500 : 200 }))).map(t => [t.name, t.ok]), [['own', false], ['elsewhere', true]]);
});
test('the answer over the network needs its token', async () => {
  const srv = serve({ token: 'made-up' }, () => ({ at: Date.now(), disks: [verdict(D, good())] })); await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${srv.address().port}/`;
  try { assert.equal((await look({ url, disks: true })).ok, false); const r = await look({ url, disks: true, token: 'made-up' }); assert.equal(r.ok, true); assert.deepEqual(r.parts, parts({ disks: [verdict(D, good())] })); assert.ok(r.parts.every(p => p.ok)); } finally { srv.closeAllConnections(); srv.close(); }
});
