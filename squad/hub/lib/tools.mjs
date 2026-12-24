// The Tools room (4h1): buttons that start what already exists as a script. The list is here and once more on the PC (../board/tools.mjs), which checks everything again.
// The Hub runs nothing itself: an order goes to the PC that keeps the list, the way a change to the list does, and that PC is asked how it stands until the result is here.
// Website and beta are only judged. Nothing here can release one.
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { OFFLINE, Refused, line, para } from './squad.mjs';
import { JsonFile, dict, writeAtomic } from './store.mjs';

const MIN = 60_000, LOOK = 20_000, HOUR = 60 * MIN, UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/, WORD = /^[\w.\/-]{1,90}$/;
const LISTS = ['specs', 'walks', 'fit', 'web', 'phone', 'sizes'], SHARED = 'ui/living-sleeve', GOOD = ['success'], BAD = ['failure', 'timed_out', 'startup_failure'];
const no = (m) => { throw new Refused(m); };
/** from: the list a choice comes from, as the PC sent it. minutes: the time limit, the same as on the PC. */
export const TOOLS = [
  { id: 'page-test', name: 'Test one page', what: 'Runs one of the website\'s tests on the PC, on the code that PC has now.', args: [{ key: 'spec', label: 'Which test', from: 'specs' }], minutes: 30 },
  { id: 'size-check', name: 'Size check', what: 'Opens a page of the website in 11 window sizes and looks for anything cut off, covered or too small to tap.', args: [{ key: 'page', label: 'Which page', from: 'fit' }], minutes: 45 },
  { id: 'web-picture', name: 'Picture of a web page', what: 'The page as it is in the code that PC has now, with a test library.', args: [{ key: 'page', label: 'Which page', from: 'web' }, { key: 'size', label: 'Which size', from: 'sizes' }], minutes: 20 },
  { id: 'phone-picture', name: 'Picture of a phone page', what: 'The phone app on the emulator, with a test library.', args: [{ key: 'page', label: 'Which page', from: 'phone' }], minutes: 20, phone: true },
  { id: 'phone-walk', name: 'Phone walk', what: 'Goes through a part of the phone app by itself, on GitHub\'s machine.', args: [{ key: 'walk', label: 'Which walk', from: 'walks' }], minutes: 95 },
  { id: 'versions', name: 'Measure two versions', what: 'The website before the speed work against the newest code, in turns on one machine at GitHub.', args: [], minutes: 110 },
];
const live = (r) => ['waiting', 'running'].includes(r.state);
export class Tools {
  constructor({ squad, flow, dataDir, now = Date.now }) {
    Object.assign(this, { squad, flow, now, dir: path.join(dataDir, 'tool-pics') }); fs.mkdirSync(this.dir, { recursive: true, mode: 0o700 });
    this.file = new JsonFile(dataDir, 'tools.json', () => ({ box: {}, runs: {} })); this.d = this.file.data; this.d.runs = dict(this.d.runs);
    squad.onTool = (cmd, ok, out) => this.#answered(cmd, ok, out);
  }
  #changed() { this.file.touch(); this.squad.onChange(); }
  // What may be chosen, from the PC with the scripts. Left out: nothing changes.
  setBox(b) {
    if (!b || typeof b !== 'object' || Array.isArray(b)) return; const box = Object.fromEntries(LISTS.map((k) => [k, [...new Set((Array.isArray(b[k]) ? b[k] : []).filter((v) => typeof v === 'string' && WORD.test(v) && !v.includes('..')))].slice(0, 800)]));
    if (JSON.stringify(box) !== JSON.stringify(this.d.box)) { this.d.box = box; this.#changed(); }
  }
  #pc() { const s = this.squad, h = s.boardHost(); return { h, on: this.now() - (s.d.hosts[h]?.seen ?? 0) < OFFLINE, rest: !!s.d.hosts[h]?.rest, phone: !!s.d.hosts[h]?.can.includes('phone') }; }
  #order(r, what, more = {}) { r.cmd = this.squad.send(r.host, null, 'board', { op: 'tool', edit: { op: 'tool', do: what, run: r.run, ...more } }); r.looked = this.now(); }
  start({ tool, args }) {
    const t = (typeof tool === 'string' && TOOLS.find((x) => x.id === tool)) || no('That tool is not on the list.');
    if (!args || typeof args !== 'object' || Array.isArray(args) || Object.keys(args).length !== t.args.length) no('Choose what it should look at first.');
    for (const a of t.args) if (!Object.hasOwn(args, a.key) || typeof args[a.key] !== 'string' || !(this.d.box[a.from] ?? []).includes(args[a.key])) no('That choice is not on the list.');
    const old = this.d.runs[t.id]; if (old && live(old)) no('It is running already. One at a time.');
    const pc = this.#pc(); if (!pc.on) no('The PC that runs this is off.'); if (pc.rest) no('You are using that PC yourself right now.'); if (t.phone && !pc.phone) no('That PC has no phone emulator.');
    if (old) fs.rmSync(path.join(this.dir, old.run), { force: true });
    const r = this.d.runs[t.id] = { run: randomUUID(), tool: t.id, args: Object.fromEntries(t.args.map((a) => [a.key, args[a.key]])), host: pc.h, at: this.now(), state: 'waiting', line: null, text: null, pic: null, end: null, cmd: null, looks: 0 };
    this.#order(r, 'start', { tool: t.id, args: r.args }); this.squad.say('you', `You started: ${t.name}${t.args.length ? ` (${Object.values(r.args).join(', ')})` : ''}.`); this.#changed(); return { run: r.run };
  }
  #run(id) { return (typeof id === 'string' && UUID.test(id) && Object.values(this.d.runs).find((r) => r.run === id)) || no('That run is not here any more.'); }
  stop({ run }) {
    const r = this.#run(run); if (!live(r)) no('It has ended already.');
    if (r.state === 'waiting' && r.cmd && this.squad.unsend(r.cmd)) { Object.assign(r, { state: 'stopped', end: this.now(), cmd: null, full: true }); this.#changed(); return {}; } // the PC never had it
    this.#order(r, 'stop'); r.stopping = true; this.#changed(); return {};
  }
  #answered(cmd, ok, out) {
    const r = Object.values(this.d.runs).find((x) => x.cmd === cmd); if (!r) return; r.cmd = null; let j = {}; try { j = JSON.parse(out); } catch { /* cut off or not an answer */ }
    if (!live(r)) return this.#changed(); // only asked so that the whole result comes
    if (!ok || j.ok !== true) { this.#end(r, 'failed', line(j.error, 300) || 'The PC did not take it.'); r.full = true; return this.#changed(); }
    if (typeof j.line === 'string' && j.line) r.line = line(j.line, 200); if (['done', 'failed', 'stopped'].includes(j.state)) this.#end(r, j.state); else r.state = 'running'; this.#changed();
  }
  #end(r, state, text) { Object.assign(r, { state, end: this.now(), looks: 0, stopping: false }); if (text) r.line = text; const t = TOOLS.find((x) => x.id === r.tool); this.squad.say(state === 'failed' ? 'problem' : 'event', `${t.name}: ${{ done: 'finished', failed: 'did not pass', stopped: 'stopped' }[state]}.`); }
  /** The whole result, from the same PC that ran it. */
  results(host, l) {
    for (const x of Array.isArray(l) ? l.slice(0, 10) : []) {
      const r = Object.values(this.d.runs).find((y) => y.run === x?.run && y.host === host); if (!r || r.full || !['done', 'failed', 'stopped'].includes(x.state)) continue;
      if (live(r)) this.#end(r, x.state); r.text = para(x.text, 4000) || null; r.full = true;
      const b = typeof x.jpg === 'string' && x.jpg.length < 1.4e6 ? Buffer.from(x.jpg, 'base64') : null; if (b && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) { writeAtomic(path.join(this.dir, r.run), b); r.pic = this.now(); } this.#changed();
    }
  }
  pic(id) { const r = UUID.test(id) && Object.values(this.d.runs).find((x) => x.run === id && x.pic); try { return r ? { type: 'image/jpeg', img: fs.readFileSync(path.join(this.dir, r.run)) } : null; } catch { return null; } }
  tick() {
    const now = this.now();
    for (const r of Object.values(this.d.runs)) {
      const t = TOOLS.find((x) => x.id === r.tool); if (!t) { delete this.d.runs[r.tool]; this.#changed(); continue; }
      if (live(r) && now - r.at > (t.minutes + 15) * MIN) { this.#end(r, 'failed', 'No answer from the PC within the time limit.'); r.full = true; this.#changed(); continue; }
      if (r.cmd || now - r.looked < LOOK || r.state === 'waiting' || r.full) continue;
      if (!live(r) && ++r.looks > 8) { r.full = true; this.#changed(); continue; } this.#order(r, 'look'); this.file.touch();
    }
    this.file.flush();
  }
  /** Ready or not, and what stands in the way. Only what the Hub knows from the test runs; not knowing is not ready. */
  ready() {
    const s = this.squad, now = this.now(), runs = this.flow.d.runs ?? [], both = [], red = Object.values(this.flow.d.red ?? {}), board = Object.values(s.d.hosts).filter((h) => h.can.includes('board'));
    if (!board.some((h) => now - h.seen < 10 * MIN)) both.push('The PC that reads the test results is off, so nobody knows.');
    for (const r of red) both.push(`${r.name}${r.branch === SHARED ? ' of the shared code' : `, ${r.branch}`}: ${r.failed?.length ? `${r.failed.length}${r.failed.length === 12 ? ' or more' : ''} failed` : 'failed'}.`);
    const mine = runs.filter((r) => r.branch === SHARED && /test/i.test(r.name) && now - r.at < 24 * HOUR), last = mine.find((r) => [...GOOD, ...BAD].includes(r.state)); // newest first
    if (!last) both.push('No finished test of the shared code in the last 24 hours.'); if (mine[0] && ![...GOOD, ...BAD, 'cancelled'].includes(mine[0].state)) both.push('The newest shared code is still being tested.');
    return { web: both, beta: both }; // the same rule for both: nothing goes out over an open failure
  }
  view() {
    const pc = (() => { try { return this.#pc(); } catch { return null; } })();
    return { on: !!pc?.on, phone: !!pc?.phone, ready: this.ready(), list: TOOLS.map(({ id, name, what, args, minutes, phone }) => ({ id, name, what, args, minutes, phone: !!phone })), runs: Object.values(this.d.runs).map(({ run, tool, args, at, state, line: l, text, pic, end, stopping }) => ({ run, tool, args, at, state, line: l, text, pic, end, stopping: !!stopping })) };
  }
}
