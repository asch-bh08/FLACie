// Looks at the disks of the machine it runs on and answers with a word about each, for the watcher on ANOTHER machine (watch.mjs, a check with `disks: true`) (4i9).
// It sends no alert and changes nothing: it reads the mounts, the free space, the kernel's messages, one small piece of each disk, and the disk's own health score.
// Plain Node 18 or newer, no packages. Names, paths and the address are in a config file outside the repo: see README.md.
//   node disks.mjs <config.json>          answer at `listen` until stopped
//   node disks.mjs <config.json> --once   one look, printed
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const GB = 1e9, MIN = 60_000;
export const SLOW_MS = 5000;

// ---- what the system says, as text, turned into facts (pure) ----

/** /proc/self/mountinfo: { mount: { source, readOnly } }. Only the file system's own options count: a mount made read-only on purpose, or by this service's own fence, is no fault. A later mount on the same place hides the one before. */
export function parseMounts(text) {
  const out = {}, plain = s => s.replace(/\\([0-7]{3})/g, (_, o) => String.fromCharCode(parseInt(o, 8)));
  for (const line of text.split('\n')) {
    const [a, b] = line.split(' - '); if (!b) continue;
    const [, source, options = ''] = b.trim().split(' ');
    out[plain(a.split(' ')[4])] = { source: plain(source), readOnly: options.split(',').some(o => o === 'ro' || o === 'emergency_ro' || o === 'shutdown') };
  }
  return out;
}

/** `df -B1 --output=size,avail,itotal,iavail,target <mount>`: bytes and files left, or null when the answer is about another place (the disk is not mounted) or unreadable. */
export function parseDf(text, mount) {
  const m = /^\s*(\d+)\s+(\d+)\s+(\d+|-)\s+(\d+|-)\s+(.+?)\s*$/.exec(text.trim().split('\n')[1] ?? '');
  return m && m[5] === mount ? { size: +m[1], free: +m[2], files: +m[3] || 0, filesFree: +m[4] || 0 } : null;
}

/** sda1 → sda, nvme0n1p2 → nvme0n1; dm-0 and md0 stay. */
export const wholeDisk = n => n.replace(/^\/dev\//, '').replace(/^((?:nvme\d+n|mmcblk|md|loop|nbd)\d+)p\d+$/, '$1').replace(/^((?:sd|vd|xvd|hd)[a-z]+)\d+$/, '$1');

const TROUBLE = [
  /(?:I\/O|critical \w+(?: \w+)?) error, dev ([\w-]+)/, /Buffer I\/O error on dev(?:ice)? ([\w-]+)/, /\[(sd[a-z]+)\].*FAILED Result/,
  /EXT4-fs error \(device ([\w-]+)\)/, /EXT4-fs \(([\w-]+)\): (?:Remounting filesystem read-only|.*I\/O error)/, /(?:JBD2: Error.*|Aborting journal on device) ([\w-]+)-\d+\b/,
  /XFS \(([\w-]+)\): .*(?:I\/O error|shut ?(?:ting )?down|[Cc]orruption)/, /BTRFS:? (?:error|critical) \(device ([\w-]+)/,
  /nvme (nvme\d+): (?:I\/O .*timeout|controller is down|Abort status|Removing after probe failure)/, /task jbd2\/([\w-]+)-\d+:\d+ blocked for more than/, /task xfsaild\/([\w-]+):\d+ blocked for more than/,
];

/** `dmesg` (seconds since the start in front): how many troubles in the last `minutes`, per whole disk. Trim requests a disk does not know are no fault. */
export function parseKernel(text, uptime, minutes = 60) {
  const out = {};
  for (const line of text.split('\n')) {
    const t = /^(?:<\d+>)?\[\s*(\d+\.\d+)\]/.exec(line); if (!t || uptime - t[1] > minutes * 60 || /\((?:DISCARD|WRITE_ZEROES)\)/.test(line)) continue;
    for (const r of TROUBLE) { const m = r.exec(line); if (m) { const d = wholeDisk(m[1]); out[d] = (out[d] ?? 0) + 1; break; } }
  }
  return out;
}

/** `smartctl -n standby -H -A -j`: { state: ok | failing | unknown, why }. Asleep, not understood or not allowed is "unknown", never "ok" and never an alarm. */
export function parseSmart(text, badSectors = 10) {
  let a; try { a = JSON.parse(text); } catch { return { state: 'unknown', why: 'no health score' }; }
  const nvme = a.nvme_smart_health_information_log, rows = a.ata_smart_attributes?.table ?? [], failing = why => ({ state: 'failing', why });
  if (Number.isInteger(nvme?.critical_warning)) {
    const w = nvme.critical_warning;   // 2 is only "warm now"; smartctl calls that failed too
    return w & 8 ? failing('it has locked itself read-only') : w & 4 ? failing('it says it is no longer reliable') : w & 1 ? failing('its spare room is used up') : w & 16 ? failing('its power-loss backup failed') : { state: 'ok', why: '' };
  }
  if (a.smart_status?.passed === false) return failing('its own health score says it is failing');
  if (rows.some(r => r.when_failed === 'now' && r.flags?.prefailure)) return failing('one of its own health values is below the limit');
  const bad = Math.max(0, ...rows.filter(r => r.id === 197 || r.id === 198).map(r => r.raw?.value ?? 0));
  if (bad >= badSectors) return failing(`${bad} places on it can no longer be read`);
  return a.smart_status?.passed === true ? { state: 'ok', why: '' } : { state: 'unknown', why: 'no health score' };
}

// ---- the verdict on one disk (pure) ----

/**
 * d: the disk's config. f: { mounts, df, kernel, names, read, smart }; what could not be found out is null. was: the verdict before.
 * life: gone | read-only | stuck | failing | slow | ok | unknown. space: full | ok | unknown, with a margin so that it does not go to and fro. health: failing | ok | unknown.
 */
export function verdict(d, f, was) {
  const m = d.mount ? f.mounts?.[d.mount] : null, mine = (f.names ?? []).flatMap(n => [n, ...(/^nvme\d+/.exec(n) ?? [])]), errors = f.kernel ? mine.reduce((n, x) => n + (f.kernel[x] ?? 0), 0) : 0, r = f.read;
  const life = (d.mount && f.mounts && !m) || r?.gone ? 'gone' : m?.readOnly ? 'read-only' : r?.stuck || f.df?.stuck ? 'stuck' : errors || r?.failed ? 'failing' : r?.ms >= SLOW_MS ? 'slow'
    : (d.mount && !f.mounts) || (r && r.ms == null) || !f.kernel ? 'unknown' : 'ok';
  let space = 'unknown';
  if (f.df?.size) {
    const need = Math.min((d.minFreeGB ?? 10) * GB, f.df.size * 0.1) * (was?.space === 'full' ? 1.2 : 1), files = was?.space === 'full' ? 0.024 : 0.02;
    space = f.df.free < need || (f.df.files > 0 && f.df.filesFree < f.df.files * files) ? 'full' : 'ok';
  }
  // asleep or silent this time: what it said last still counts
  const health = f.smart && f.smart.state !== 'unknown' ? f.smart : was?.health ?? f.smart ?? { state: 'unknown', why: '' };
  return { name: d.name, life, ms: r?.ms ?? null, errors, space, freeGB: f.df?.size ? Math.round(f.df.free / GB) : null, health };
}

// ---- asking, with a time limit on everything ----

/**
 * Runs one command at most `ms` long. A command that hangs in a frozen disk cannot even be killed, so its end is not awaited, and the same question is not asked again while the old one still hangs.
 * { code, out, ms } or { stuck: true } or { missing: true }.
 */
export function asker(run = spawn) {
  const busy = new Set();
  return (key, cmd, args, ms) => {
    if (busy.has(key)) return Promise.resolve({ stuck: true });
    return new Promise(done => {
      const t = performance.now(); let out = '', p;
      try { p = run(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, LC_ALL: 'C' } }); } catch { return done({ missing: true }); }
      busy.add(key);
      const take = b => { if (out.length < 4e6) out += b; }, limit = setTimeout(() => { p.kill('SIGKILL'); p.unref?.(); p.stdout?.destroy(); p.stderr?.destroy(); done({ stuck: true }); }, ms);
      p.stdout.on('data', take); p.stderr.on('data', take);
      p.on('error', () => { busy.delete(key); clearTimeout(limit); done({ missing: true }); });
      p.once('exit', () => busy.delete(key));
      p.once('close', code => { clearTimeout(limit); done({ code, out, ms: Math.round(performance.now() - t) }); });
    });
  };
}

/** What a small direct read said (dd): { ms } | { stuck } | { failed } | { gone } | { ms: null } when it may not look. */
export const readAnswer = a => a.stuck ? { stuck: true } : a.code === 0 ? { ms: a.ms } : /input\/output error/i.test(a.out ?? '') ? { failed: true } : /no such (file|device)/i.test(a.out ?? '') ? { gone: true } : { ms: null };

/* c8 ignore start: only /proc, /sys and /dev, which live in memory and cannot hang on a disk */
const text = f => { try { return fs.readFileSync(f, 'utf8'); } catch { return null; } };
function under(name) {   // a volume and the whole disks it lies on
  let below = []; try { below = fs.readdirSync(`/sys/class/block/${name}/slaves`); } catch { /* not a volume */ }
  return [...new Set([wholeDisk(name), ...below.flatMap(under)])];
}
/* c8 ignore stop */
const system = {
  mounts: () => text('/proc/self/mountinfo'), uptime: () => parseFloat(text('/proc/uptime') ?? '0'),
  device: d => { try { return path.basename(fs.realpathSync(d)); } catch { return null; } },
  under, blocks: n => Math.floor(+(text(`/sys/class/block/${n}/size`) ?? 0) / 8),
};

/** One look at every disk. `mind` keeps what was seen before; `ask` and `sys` are replaced in the tests. */
export async function lookAt(cfg, mind, { ask, sys = system, now = Date.now() }) {
  const raw = sys.mounts(), mounts = raw ? parseMounts(raw) : null, k = await ask('kernel', 'dmesg', [], 10_000), kernel = k.code === 0 ? parseKernel(k.out, sys.uptime(), cfg.errorMinutes ?? 60) : null;
  mind.was ??= {}; mind.smartAt ??= {};
  const disks = await Promise.all(cfg.disks.map(async d => {
    const source = d.mount && mounts?.[d.mount]?.source, dev = d.device ?? (source?.startsWith('/dev/') ? source : null), base = dev && sys.device(dev), names = base ? sys.under(base) : [];
    // a place on the disk that is not in any memory yet, straight from the disk; not for one that may sleep: this would keep it awake
    const reading = dev && !d.sleeps ? (base ? ask(`read ${d.name}`, 'dd', [`if=${dev}`, 'of=/dev/null', 'bs=4096', 'count=1', 'iflag=direct', `skip=${Math.floor(Math.random() * sys.blocks(base))}`], 20_000).then(readAnswer) : d.device ? { gone: true } : null) : null;
    const room = d.mount && mounts?.[d.mount] ? ask(`df ${d.name}`, 'df', ['-B1', '--output=size,avail,itotal,iavail,target', d.mount], 10_000) : null;
    const due = d.smart && dev && now - (mind.smartAt[d.name] ?? -Infinity) >= (cfg.healthMinutes ?? 30) * MIN;
    const score = due ? ask(`smart ${d.name}`, 'smartctl', ['-n', 'standby', '-H', '-A', '-j', ...(d.smartArgs ?? []), d.smart === true ? dev : d.smart], 30_000) : null;
    if (due) mind.smartAt[d.name] = now;
    const [read, df, smart] = await Promise.all([reading, room, score]);
    return mind.was[d.name] = verdict(d, { mounts, kernel, names, read, df: df && (df.stuck ? df : df.code === 0 ? parseDf(df.out, d.mount) : null), smart: smart?.out != null ? parseSmart(smart.out, d.badSectors) : null }, mind.was[d.name]);
  }));
  return { at: now, disks };
}

/** The answer's server: a GET with the right token gets the last look and its age, which shows when the looking itself has stopped. */
export function serve(cfg, last) {
  return http.createServer((q, r) => {
    if (cfg.token && q.headers.authorization !== `Bearer ${cfg.token}`) return r.writeHead(401).end();
    const a = last(); r.writeHead(a ? 200 : 503, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(a ? { age: Math.round((Date.now() - a.at) / 1000), disks: a.disks } : { starting: true }));
  });
}

async function main() {
  const [file, flag] = process.argv.slice(2);
  if (!file) { console.error('use: node disks.mjs <config.json> [--once]'); process.exit(2); }
  const cfg = JSON.parse(fs.readFileSync(file, 'utf8')), ask = asker(), mind = {};
  if (flag === '--once') { for (const d of (await lookAt(cfg, mind, { ask })).disks) console.log(`${d.name}: ${d.life}${d.ms == null ? '' : ` (${d.ms} ms)`}, ${d.errors} errors, space ${d.space}${d.freeGB == null ? '' : ` (${d.freeGB} GB free)`}, health ${d.health.state} ${d.health.why}`); process.exit(0); }
  let last = null; const at = cfg.listen.lastIndexOf(':');
  serve(cfg, () => last).listen(+cfg.listen.slice(at + 1), cfg.listen.slice(0, at));
  for (;;) {
    try { last = await lookAt(cfg, mind, { ask }); } catch (e) { console.log(`look failed: ${e.message}`); }
    await new Promise(r => setTimeout(r, (cfg.everySeconds ?? 30) * 1000));
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
