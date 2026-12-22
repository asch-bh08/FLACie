// How busy each PC is: processor, memory, graphics, storage, and what is using them. The last 30 minutes, in memory only.
import { line } from './squad.mjs';

const HALF = 30 * 60_000, STALE = 60_000;
const num = (v, max, dec = 0) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.round(Math.min(max, v) * 10 ** dec) / 10 ** dec : null);
const pct = (v) => num(v, 100), mb = (v) => num(v, 1e8);
const proc = (s) => line(line(s, 400).split(/[\\/]/).pop().split(/\s+(?:--?|\/|")/)[0], 40); // a name only: never a path or what it was started with

export class Machines {
  constructor(squad, now = Date.now) { Object.assign(this, { squad, now }); this.all = new Map(); }
  put(host, m) {
    if (!m || typeof m !== 'object' || Array.isArray(m)) return false;
    const mine = (id) => (typeof id === 'string' && Object.hasOwn(this.squad.d.accounts, id) && this.squad.d.accounts[id].host === host ? id : null), list = (l, n) => (Array.isArray(l) ? l : []).filter((x) => x && typeof x === 'object').slice(0, n);
    const old = this.all.get(host), sent = JSON.stringify(m); if (old?.sent === sent) return false; // the same measurement again
    const mem = { usedMb: mb(m.mem?.usedMb), totalMb: mb(m.mem?.totalMb) }, at = this.now(), v = {
      host, name: line(m.name, 40) || host, at,
      cpu: { pct: pct(m.cpu?.pct), cores: num(m.cpu?.cores, 1024), model: line(m.cpu?.model, 60) || null },
      mem: mem.totalMb && mem.usedMb !== null ? mem : null,
      gpu: m.gpu && typeof m.gpu === 'object' ? { pct: pct(m.gpu.pct), memMb: mb(m.gpu.memMb), model: line(m.gpu.model, 60) || null } : null,
      disks: list(m.disks, 8).map((d) => ({ name: line(d.name, 24) || 'Disk', usedGb: num(d.usedGb, 1e6), totalGb: num(d.totalGb, 1e6) })).filter((d) => d.totalGb && d.usedGb !== null),
      top: list(m.top, 8).map((p) => ({ name: proc(p.name) || 'Something', cpu: num(p.cpu, 100, 1), memMb: mb(p.memMb), account: mine(p.account) })),
      accounts: list(m.accounts, 12).filter((a) => mine(a.id)).map((a) => ({ id: a.id, cpu: num(a.cpu, 100, 1), memMb: mb(a.memMb), procs: num(a.procs, 1e5) })),
    };
    const past = (old?.past ?? []).filter((p) => at - p[0] < HALF); past.push([at, v.cpu.pct, v.mem && Math.round((100 * v.mem.usedMb) / v.mem.totalMb), v.gpu?.pct ?? null]); if (past.length > 200) past.shift();
    this.all.set(host, { v, past, sent }); this.squad.onChange(); return true;
  }
  // In plain words, what is nearly full.
  warn(v) {
    const out = [], left = (t, u) => `${t - u >= 10 ? Math.round(t - u) : Math.round((t - u) * 10) / 10} GB`;
    if (v.mem && v.mem.usedMb / v.mem.totalMb >= 0.9) out.push(`Memory is nearly full: ${left(v.mem.totalMb / 1024, v.mem.usedMb / 1024)} left.`);
    for (const d of v.disks) if (d.usedGb / d.totalGb >= 0.95 || d.totalGb - d.usedGb < 10) out.push(`${d.name} is nearly full: ${left(d.totalGb, d.usedGb)} left.`);
    return out;
  }
  view() { return [...this.all.values()].map(({ v, past }) => ({ ...v, rest: !!this.squad.d.hosts[v.host]?.rest, off: this.now() - v.at > STALE * 2, warn: this.warn(v), past })).sort((a, b) => (a.name < b.name ? -1 : 1)); }
  tick() { for (const [k, m] of this.all) if (this.now() - m.v.at > HALF) { this.all.delete(k); this.squad.onChange(); } }
}
