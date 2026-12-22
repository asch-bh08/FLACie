// What this PC is doing (CPU, memory, GPU, storage, the busiest programs, each account's share), for the Hub. Names only, never command lines or paths.
import { execFile, spawn } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import readline from 'node:readline'; import { fileURLToPath } from 'node:url';
const WIN = process.platform === 'win32', HERE = path.dirname(fileURLToPath(import.meta.url)), CORES = os.cpus().length;

/** procs: [[pid, ppid, name, cpu seconds so far, MB]]; before: the same, `secs` earlier; roots: account id -> pid of its Claude. CPU is % of the whole PC. */
export function summary(procs, before, secs, roots) {
  const was = new Map((before ?? []).map(p => [`${p[0]}${p[2]}`, p[3]])), kids = new Map(), by = new Map(procs.map(p => [p[0], p]));
  for (const p of procs) if (p[0] !== p[1]) kids.set(p[1], [...(kids.get(p[1]) ?? []), p[0]]);
  const cpu = p => before && was.has(`${p[0]}${p[2]}`) ? Math.max(0, (p[3] - was.get(`${p[0]}${p[2]}`)) / secs / CORES * 100) : 0, owner = new Map(), accounts = [];
  for (const [id, root] of roots) {
    const all = [], go = [root]; while (go.length) { const x = go.pop(); if (!by.has(x) || owner.has(x)) continue; owner.set(x, id); all.push(by.get(x)); go.push(...(kids.get(x) ?? [])); }
    accounts.push({ id, cpu: Math.round(all.reduce((n, p) => n + cpu(p), 0)), memMb: Math.round(all.reduce((n, p) => n + p[4], 0)), procs: all.length });
  }
  const group = new Map(); for (const p of procs) { if (!p[0] || /^(System Idle Process|Memory Compression)$/.test(p[2])) continue; const a = owner.get(p[0]) ?? null, k = `${p[2]}|${a}`, g = group.get(k) ?? { name: String(p[2]).slice(0, 40), cpu: 0, memMb: 0, account: a }; g.cpu += cpu(p); g.memMb += p[4]; group.set(k, g); }
  const top = [...group.values()].sort((a, b) => (b.cpu * 40 + b.memMb) - (a.cpu * 40 + a.memMb)).slice(0, 10).map(g => ({ ...g, cpu: Math.round(g.cpu), memMb: Math.round(g.memMb) }));
  return { top, accounts };
}
const times = () => os.cpus().reduce((n, c) => { const t = Object.values(c.times).reduce((x, y) => x + y, 0); return [n[0] + t, n[1] + c.times.idle]; }, [0, 0]);

export class Machine {
  constructor(name, roots) { this.name = name; this.roots = roots; this.now = null; this.cpu = times(); }
  take(procs, gpu) {
    const at = Date.now(), t = times(), d = t[0] - this.cpu[0]; const pct = d > 0 ? Math.round(100 * (1 - (t[1] - this.cpu[1]) / d)) : 0; this.cpu = t;
    let free = os.freemem(); if (!WIN) { try { free = Number(/MemAvailable:\s+(\d+)/.exec(fs.readFileSync('/proc/meminfo', 'utf8'))[1]) * 1024; } catch { /* the plain number then */ } }
    const disk = p => { try { const s = fs.statfsSync(p), gb = n => Math.round(n * s.bsize / 1e9); return { name: p.slice(0, 2), usedGb: gb(s.blocks - s.bfree), totalGb: gb(s.blocks) }; } catch { return null; } };
    this.now = { name: this.name, cpu: { pct, cores: CORES, model: os.cpus()[0]?.model.trim().slice(0, 60) }, mem: { usedMb: Math.round((os.totalmem() - free) / 1048576), totalMb: Math.round(os.totalmem() / 1048576) }, gpu: gpu?.model ? { pct: Math.min(100, Math.round(gpu.pct ?? 0)), memMb: gpu.memMb ?? null, model: String(gpu.model).slice(0, 60) } : null,
      disks: (WIN ? ['C:\\', 'D:\\', 'E:\\'] : ['/']).map(disk).filter(x => x?.totalGb), ...summary(procs, this.procs, (at - (this.at ?? at)) / 1000 || 1, this.roots()), at: new Date(at).toISOString() };
    this.procs = procs; this.at = at;
  }
  start() {
    if (WIN) {
      const c = this.child = spawn('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(HERE, 'machine.ps1')], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
      readline.createInterface({ input: c.stdout }).on('line', l => { try { const j = JSON.parse(l); this.take(j.procs, j.gpu); } catch { /* the next one */ } }); c.on('error', () => {}); c.on('close', () => { if (!this.over) setTimeout(() => this.start(), 60000).unref(); });
    } else {
      const go = () => execFile('ps', ['-eo', 'pid=,ppid=,cputimes=,rss=,comm='], { maxBuffer: 8 << 20 }, (e, out) => { if (!e) this.take(out.split('\n').map(l => /^\s*(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s+(.+)$/.exec(l)).filter(Boolean).map(m => [+m[1], +m[2], m[5], +m[3], Math.round(m[4] / 1024)]), null); });
      go(); this.timer = setInterval(go, 15000);
    }
  }
  stop() { this.over = true; this.child?.kill(); clearInterval(this.timer); }
}
