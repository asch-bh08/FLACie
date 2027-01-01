// disks.mjs and watch.mjs against a real Linux kernel: a throwaway disk (a file with ext4 on it) is filled, frozen and broken for real, and a pretend phone must hear each trouble once and its end once (4i9).
// Only for GitHub's machines (.github/workflows/disk-alerts.yml): it needs root and makes a disk. It refuses to run anywhere else. The health score is the one thing that is made up: a stand-in smartctl.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import { fileURLToPath } from 'node:url';

if (process.env.GITHUB_ACTIONS !== 'true' || process.platform !== 'linux' || process.getuid() !== 0) { console.error("only as root on GitHub's machines"); process.exit(2); }
const sh = c => execFileSync('bash', ['-c', c], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim(), wait = s => new Promise(r => setTimeout(r, s * 1000)), at = f => fileURLToPath(new URL(f, import.meta.url));
const dir = fs.mkdtempSync('/tmp/disk-'), mnt = `${dir}/mnt`, got = [], kids = [];
fs.mkdirSync(mnt); fs.mkdirSync(`${dir}/bin`);
const score = passed => fs.writeFileSync(`${dir}/score`, JSON.stringify({ smart_status: { passed } })); score(true);
fs.writeFileSync(`${dir}/bin/smartctl`, `#!/bin/sh\ncat ${dir}/score\n`, { mode: 0o755 });
const loop = sh(`truncate -s 300M ${dir}/img && losetup -f --show ${dir}/img`), size = sh(`blockdev --getsz ${loop}`), good = `0 ${size} linear ${loop} 0`, bad = `0 ${size} error`;
sh(`echo '${good}' | dmsetup create throwaway && mkfs.ext4 -q /dev/mapper/throwaway && mount -o errors=remount-ro /dev/mapper/throwaway ${mnt}`);

const phone = http.createServer((q, r) => { let b = ''; q.on('data', d => b += d).on('end', () => { const m = JSON.parse(b); got.push(m); console.log(`  phone: ${m.title}. ${m.message}`); r.end('{}'); }); });
await new Promise(r => phone.listen(8701, '127.0.0.1', r));
const run = (prog, cfg) => { const f = `${dir}/${prog}.json`; fs.writeFileSync(f, JSON.stringify(cfg)); kids.push(spawn(process.execPath, [at(`../${prog}.mjs`), f], { stdio: 'inherit', env: { ...process.env, PATH: `${dir}/bin:${process.env.PATH}` } })); };
run('disks', { listen: '127.0.0.1:8702', token: 'made-up', everySeconds: 1, errorMinutes: 0.25, healthMinutes: 0.02, disks: [{ name: 'The disk', mount: mnt, minFreeGB: 1, smart: '/dev/null' }] });
await wait(3);
run('watch', { everySeconds: 1, state: `${dir}/state`, checks: [{ name: 'The look at the disks', url: 'http://127.0.0.1:8702/', disks: true, token: 'made-up', calmMin: 0.05 }], send: [{ name: 'phone', url: 'http://127.0.0.1:8701/', topic: 't' }] });

/** Breaks something, waits for the message about it, repairs it, waits for the end. The 2 or 5 minutes before a message are real here. */
async function trouble(what, word, over, breakIt, repair) {
  const from = got.length, t = Date.now(); console.log(what); await breakIt();
  for (let i = 0; i < 420 && got.length === from; i++) await wait(1);
  assert.match(`${got[from]?.title}. ${got[from]?.message}`, word); console.log(`  told after ${Math.round((Date.now() - t) / 1000)} s`); await repair();
  for (let i = 0; i < 120 && got.length === from + 1; i++) await wait(1);
  await wait(8); assert.deepEqual(got.slice(from + 1).map(m => m.title), [over]);
}
const table = t => sh(`dmsetup suspend --nolockfs --noflush throwaway; echo '${t}' | dmsetup load throwaway; dmsetup resume throwaway`);
try {
  await wait(10); assert.deepEqual(got, []); console.log('a healthy disk: nothing said');
  await trouble('health score', /wearing out.*own health score/, 'The disk has a good health score again', () => score(false), () => score(true));
  await trouble('frozen', /in trouble.*frozen/, 'The disk is quiet again', () => sh('dmsetup suspend --nolockfs --noflush throwaway'), () => sh('dmsetup resume throwaway'));
  await trouble('read errors', /in trouble.*errors/, 'The disk is quiet again', () => table(bad), () => table(good));
  await trouble('almost full', /almost full/, 'The disk has room again', () => sh(`fallocate -l 250M ${mnt}/big; sync`), () => sh(`rm ${mnt}/big; sync`));
  await trouble('read-only after a failed write', /in trouble.*read-only/, 'The disk is quiet again', async () => {
    table(bad); sh(`(echo x > ${mnt}/x; sync) 2>/dev/null || true`); await wait(7); sh(`(echo y > ${mnt}/y; sync) 2>/dev/null || true`); table(good); console.log(`  ${sh('grep throwaway /proc/self/mountinfo')}`);
  }, () => sh(`umount ${mnt}; e2fsck -fy /dev/mapper/throwaway >/dev/null; mount /dev/mapper/throwaway ${mnt}`));
  console.log('PASSED');
} catch (e) { console.log(sh('dmesg | tail -25; grep throwaway /proc/self/mountinfo || true')); throw e; } finally { for (const k of kids) k.kill('SIGKILL'); phone.closeAllConnections(); phone.close(); }
