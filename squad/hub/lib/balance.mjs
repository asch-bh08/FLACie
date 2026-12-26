// Moves the accounts between the PCs they may use (not `rest`) by how busy each PC is (24 Dec, 4k1). An account is asked to save first and
// moves only once its turn is over, never with a build, test or emulator of its own running; one move at a time, then it stays put for an hour.
const MIN = 60_000, OFFLINE = 60_000, ACTIVE = ['working', 'idle', 'error'], PHONE = /qemu|emulator|gradle|java|adb/i, HEAVY = /qemu|emulator|gradle|java|chrom|playwright|dotnet|testhost|msbuild/i;
export const RULES = { span: 5 * MIN, cpu: 85, mem: 88, roomCpu: 50, roomMem: 75, diskGb: 1.5, stay: 60 * MIN, wait: 30 * MIN, again: 30 * MIN, empty: 10 * MIN, spent: 97 };

export class Balance {
  constructor({ squad, machines, now = Date.now, rules = {} }) { Object.assign(this, { squad, machines, now, r: { ...RULES, ...rules } }); this.heavy = new Map(); this.phone = new Map(); this.dry = new Map(); }
  name(h) { return this.squad.sizes?.(h)?.name ?? h; }
  /** The mean of the last five minutes; null until there are five minutes to look at. */
  load(h) {
    const m = this.machines.all.get(h), now = this.now(); if (!m || now - m.v.at > 2 * MIN) return null;
    const p = m.past.filter((x) => now - x[0] <= this.r.span); if (p.length < 5 || now - p[0][0] < this.r.span * 0.7) return null;
    const mean = (i) => { const v = p.map((x) => x[i]).filter((x) => typeof x === 'number'); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0; };
    const d = m.v.disks[0]; return { cpu: Math.round(mean(1)), mem: Math.round(mean(2)), free: d ? d.totalGb - d.usedGb : Infinity, gb: (m.v.mem?.totalMb ?? 0) / 1024 };
  }
  full(h) {
    const l = this.load(h); if (!l) return null;
    return l.mem >= this.r.mem ? `its memory is ${l.mem}% full` : l.cpu >= this.r.cpu ? `its processor is ${l.cpu}% busy` : l.free < this.r.diskGb ? 'its disk is full' : null;
  }
  may(h) { const x = this.squad.d.hosts[h]; return !!x && !x.rest && x.can.includes('claude') && this.now() - x.seen < OFFLINE; }
  on(h) { return this.squad.list.filter((a) => a.host === h && ACTIVE.includes(a.state) && !a.stopWanted); }
  room(h) { const l = this.may(h) && this.load(h); return !!l && l.cpu < this.r.roomCpu && l.mem < this.r.roomMem && l.free >= this.r.diskGb && this.on(h).length < (l.gb < 12 ? 2 : 3); }
  #look(now) { // whose builds, tests and emulators are running
    for (const { v } of this.machines.all.values()) if (now - v.at < 2 * MIN) for (const p of v.top) if (p.account) { if (HEAVY.test(p.name)) this.heavy.set(p.account, v.at); if (PHONE.test(p.name)) this.phone.set(p.account, v.at); }
  }
  busy(a, span) { return this.now() - (this.heavy.get(a.id) ?? -Infinity) < span; }
  /** Its task is about the phone app, or it used the emulator or a phone build in the last half hour: it only goes where a phone is. */
  phoneWork(a) {
    if (this.now() - (this.phone.get(a.id) ?? -Infinity) < 30 * MIN) return true; const id = this.squad.itemOf(a); if (!id) return false;
    for (const g of this.squad.d.board?.groups ?? []) for (const i of g.items) if (i.id === id) return /\b(phone|android|emulator|apk|beta)\b/i.test(i.name) && !/\bweb\b/i.test(i.name);
    return false;
  }
  /** A PC that can release and test phones, with nobody left on it who has any limit: the account with most of its week left comes from a PC that cannot (25 Dec). */
  #fill(now) {
    const s = this.squad;
    for (const h of Object.keys(s.d.hosts)) {
      if (!this.may(h) || !s.d.hosts[h].can.includes('phone') || this.on(h).some((a) => (a.usage?.weekly ?? 0) < this.r.spent)) { this.dry.delete(h); continue; }
      if (!this.dry.has(h)) this.dry.set(h, now); if (now - this.dry.get(h) < this.r.empty || !this.room(h)) continue;
      const a = s.list.filter((x) => x.host !== h && ACTIVE.includes(x.state) && !x.stopWanted && !s.d.hosts[x.host]?.can.includes('phone') && (x.usage?.weekly ?? 0) < this.r.spent && !x.pinned && !x.benched && now - x.since.at > this.r.stay
        && now - (x.asked ?? -Infinity) > this.r.again && !s.pending(x, 'prompt', 'takeover', 'start', 'stop') && s.homes(x).slice(1).some((k) => k.pc === h && k.on && k.state !== 'signed-out')).sort((x, y) => (x.usage?.weekly ?? 0) - (y.usage?.weekly ?? 0))[0];
      if (!a) continue;
      a.leave = { to: h, why: 'the accounts there are at their limit, and only that PC can release', at: now, fill: true };
      s.prompt(a, `The accounts on ${this.name(h)} are at their limit, and only that PC can release and test phones, so you go there in a moment. Finish the step you are on, start no new build or test, commit and push everything to your branch, new files too, write down where you are, and then end your turn. There: finish a release that waits first (NOW.md and docs/PLAN-WEEK.md say which), then go on with your own work.`);
      s.changed(); return true;
    }
    return false;
  }
  pin(id, on) { const a = this.squad.acct(id); a.pinned = on === true; if (a.pinned) a.leave = null; this.squad.changed(); return { notes: [] }; }
  tick() {
    const s = this.squad, now = this.now(); this.#look(now);
    for (const a of s.list) if (a.since?.host !== a.host) a.since = { host: a.host, at: a.since ? now : 0 }; // also after a move by hand
    if (!s.d.on || s.d.mode !== 'together') return;
    const going = s.list.find((a) => a.leave);
    if (going) {
      const { to, why, at, fill } = going.leave;
      if (going.pinned || going.moving || going.stopWanted || !ACTIVE.includes(going.state) || going.host === to || !this.may(to) || now - at > this.r.wait) { going.leave = null; going.asked = now; return s.changed(); }
      if (going.state !== 'idle' || now - at < 10_000 || this.busy(going, MIN) || s.pending(going, 'prompt', 'takeover', 'start')) return;
      going.leave = null; s.move(going.id, to, 'pc'); s.say('pc', fill ? `goes to ${this.name(to)}: ${why}.` : `goes to ${this.name(to)}: ${this.name(going.host)} is full, ${why}.`, going.id); return;
    }
    if (s.list.some((a) => a.moving) || this.#fill(now)) return;
    for (const from of Object.keys(s.d.hosts)) {
      const why = this.may(from) && this.full(from); if (!why) continue;
      const here = this.on(from); if (s.d.hosts[from].can.includes('phone') && here.length < 2) continue; // someone stays where the emulator is
      const homes = (a) => s.homes(a).slice(1).filter((h) => h.on && h.state !== 'signed-out' && this.room(h.pc) && (s.d.hosts[h.pc].can.includes('phone') || !this.phoneWork(a))).map((h) => h.pc);
      // a busy processor only makes it slower: that move waits until a task is done, or the task goes on without what its chat knew (25 Dec)
      const cpuOnly = /^its processor/.test(why), a = here.filter((x) => !(cpuOnly && s.itemOf(x)) && !x.pinned && !x.benched && now - x.since.at > this.r.stay && now - (x.asked ?? -Infinity) > this.r.again && !s.pending(x, 'prompt', 'takeover', 'start', 'stop'))
        .map((x) => ({ x, to: homes(x).sort((p, q) => this.on(p).length - this.on(q).length)[0] })).find((c) => c.to);
      if (!a) continue;
      a.x.leave = { to: a.to, why, at: now };
      s.prompt(a.x, `${this.name(from)} is full (${why}), so you go to ${this.name(a.to)} in a moment. Finish the step you are on, start no new build or test, commit and push everything to your branch, new files too, and then end your turn.${s.d.hosts[a.to].can.includes('phone') ? '' : ` ${this.name(a.to)} has no emulator: write code there and leave what needs the phone for later.`} If you are in the middle of a release or a deploy, finish that first.`);
      return s.changed();
    }
  }
}
