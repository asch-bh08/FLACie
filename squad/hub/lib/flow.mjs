// Keeps the work moving (22 Dec, 4b3, 4b4): notices a chat that sits still, a job that takes long without saving anything, and
// tests that failed on GitHub. It asks the right chat about it at once, and Home shows whatever is not solved yet. No model calls.
import { line } from './squad.mjs';
import { JsonFile, dict } from './store.mjs';

const MIN = 60_000, HOUR = 60 * MIN;
export const IDLE = 5 * MIN, QUIET = 20 * MIN, UNSAVED = 45 * MIN, LONG = 3 * HOUR, RED = 90 * MIN;
const BAD = ['failure', 'timed_out', 'startup_failure'], DONE = ['success', ...BAD];
const n = (v, most = 1e4) => (Number.isInteger(v) && v >= 0 && v <= most ? v : null);
const mins = (ms) => { const m = Math.round(ms / MIN); return m < 90 ? `${m} minutes` : `${Math.round(m / 6) / 10} hours`; };
/** Whose run it is. The shared branch is everyone's: null. A commit id at the end does not make it another branch. */
export const ownerOf = (branch) => /^(?:[\w-]+\/)(a\d{1,2})(?=$|[/-])/.exec(branch)?.[1] ?? null;
const keyOf = (r) => `${r.name}|${r.branch.replace(/\/[0-9a-f]{7,40}$/, '')}`;

export class Flow {
  constructor({ squad, dataDir, now = Date.now, round = [15, 21] }) { this.round = round;
    Object.assign(this, { squad, now }); this.file = new JsonFile(dataDir, 'flow.json', () => ({ acc: {}, runs: [], red: {} })); this.d = this.file.data;
    this.d.acc = dict(this.d.acc); this.d.red = dict(this.d.red); this.list = [];
  }
  // ---------- what the PCs report
  /** Per account: its last real commit and how many parts of its task are proven. */
  work(host, accounts) {
    for (const s of Array.isArray(accounts) ? accounts : []) {
      const a = Object.hasOwn(this.squad.d.accounts, s?.id ?? '') && this.squad.d.accounts[s.id], w = s?.work; if (!a || a.host !== host || !w) continue;
      const m = this.#acc(a.id), at = n(w.at, 1e14), p = w.item === a.item && n(w.of) ? { of: w.of, web: Math.min(w.of, n(w.web) ?? 0), phone: Math.min(w.of, n(w.phone) ?? 0) } : null, k = JSON.stringify(p);
      if (at && at > (m.saved ?? 0) && at <= this.now() + MIN) { m.saved = at; this.#moved(m, at); }
      if (JSON.stringify(m.parts) !== k) { if (p && m.parts && p.web + p.phone > m.parts.web + m.parts.phone) this.#moved(m, this.now()); m.parts = p; this.#changed(); }
    }
  }
  #moved(m, at) { if (at > (m.moved ?? 0)) { m.moved = at; m.asked = 0; this.#changed(); } }
  #acc(id) { return this.d.acc[id] ??= { state: null, since: this.now(), item: null, itemSince: null, moved: null, asked: 0 }; }
  #changed() { this.file.touch(); this.squad.changed(); }
  /** The newest test runs on GitHub, from the PC that keeps the list. */
  setRuns(runs) {
    const now = this.now(), ok = (Array.isArray(runs) ? runs : []).slice(0, 100).filter((r) => n(r?.id, 1e15) && typeof r.name === 'string' && typeof r.branch === 'string' && n(r.at, 1e14) && now - r.at < 24 * HOUR)
      .map((r) => ({ id: r.id, name: line(r.name, 60), branch: line(r.branch, 80), state: line(r.state, 20), at: r.at, failed: (Array.isArray(r.failed) ? r.failed : []).slice(0, 12).map((f) => line(f, 160)).filter(Boolean) })).sort((x, y) => y.at - x.at);
    if (JSON.stringify(ok) !== JSON.stringify(this.d.runs)) { this.d.runs = ok; this.#changed(); }
    const seen = new Set();
    for (const r of ok) {
      const k = keyOf(r); if (seen.has(k) || !DONE.includes(r.state)) continue; seen.add(k); // only the newest one that finished counts
      const had = this.d.red[k]; if (!BAD.includes(r.state)) { if (had) { delete this.d.red[k]; this.#changed(); } continue; }
      if (had?.id !== r.id) { this.d.red[k] = { id: r.id, name: r.name, branch: r.branch, at: r.at, since: had?.since ?? now, who: had?.who ?? null, failed: r.failed, told: null, again: false }; this.#changed(); }
      else if (r.failed.length && !had.failed.length) { had.failed = r.failed; this.#changed(); }
    }
    for (const k of Object.keys(this.d.red)) if (!seen.has(k)) { delete this.d.red[k]; this.#changed(); }
  }

  // ---------- every few seconds
  tick() {
    const s = this.squad, now = this.now(), out = [], add = (x) => out.push(x);
    if (s.d.mode !== 'together') { this.#show([]); return this.file.flush(); }
    for (const [pc, h] of Object.entries(s.d.hosts)) if (now - h.seen > 3 * MIN && !h.rest && s.list.some((a) => a.host === pc && !a.stopWanted)) add({ id: `pc-${pc}`, you: true, pc, since: h.seen, text: 'This PC is off or not reachable.', did: 'Its chats carry on by themselves when it is back.' });
    for (const a of s.list) this.#look(a, now, add);
    this.#tests(now, add);
    this.#show(out); this.file.flush();
  }
  #look(a, now, add) {
    const s = this.squad, m = this.#acc(a.id);
    if (m.state !== a.state) { m.state = a.state; m.since = now; m.idleAsked = null; this.#changed(); }
    if (m.item !== a.item) { m.item = a.item; m.itemSince = a.item ? now : null; m.asked = 0; m.longAsked = false; m.moved = null; this.#changed(); }
    if (a.stopWanted || a.moving || !s.online(a)) return;
    const base = { who: a.id, item: a.item }, spell = now - m.since;
    if (a.state === 'signed-out') return void add({ ...base, id: `out-${a.id}`, you: true, since: m.since, text: 'Signed out: it needs you to sign in on its PC.', did: null });
    if (a.state === 'error' && spell > IDLE) return void add({ ...base, id: `err-${a.id}`, since: m.since, text: 'Claude keeps stopping there.', did: 'It is started again by itself, every 10 minutes at the latest.' });
    if (a.state === 'idle') {
      if (spell < IDLE) return;
      if (now - (m.idleAsked ?? 0) > 15 * MIN && !s.pending(a, 'takeover', 'start', 'stop', 'prompt', 'nudge')) {
        const next = this.#next(3); m.idleAsked = now; a.nudged = a.lastActivity ?? 'never'; this.#changed();
        s.send(a.host, a.id, 'nudge', { text: `You have done nothing for ${mins(spell)}. ${a.item ? `You still hold ${a.item}: finish it, or release it and say why. ` : ''}Waiting for the owner or for a test is no reason to stop: take your next batch in docs/PLAN-WEEK.md. ${next.length ? `No batch free there? Free on the list: ${next.map((i) => `${i.id} (${line(i.name, 90)})`).join('; ')}. ` : ''}If nothing at all can be done, say exactly why in one line.` });
        s.say('watchdog', `did nothing for ${mins(spell)}, so it was given the next task.`, a.id);
      }
      if (spell > 2 * IDLE) add({ ...base, id: `idle-${a.id}`, since: m.since, text: 'Free, but not taking a new task.', did: 'It was told what to take next.' });
      return;
    }
    if (a.state !== 'working') return;
    const still = now - Math.max(Date.parse(a.lastActivity ?? 0) || 0, m.since); // helpers count: their steps are its activity
    if (still > QUIET) return void add({ ...base, id: `quiet-${a.id}`, since: now - still, text: 'Not a single step: something it runs may be hanging.', did: 'It is started again by itself after an hour like this.' });
    if (!a.item) return;
    const from = Math.max(m.moved ?? 0, m.itemSince), wait = now - from, held = now - m.itemSince, ask = (t) => { if (s.pending(a, 'prompt')) return false; try { s.tell(a.id, t, 'flow'); } catch { return false; } this.#changed(); return true; };
    if (wait > UNSAVED * ((m.asked ?? 0) + 1) && (m.asked ?? 0) < 3 && ask(m.asked ? `Still nothing saved on ${a.item} after ${mins(wait)}. Take the smallest part that already works, test it, land it now. Then give the rest to helpers in pieces, or release the item with what you found.` : `Nothing was saved on ${a.item} for ${mins(wait)}. Commit and push what you have. If something blocks you, name it in one line and go around it; if the piece is too big, split it (task.mjs add) and put a helper on a part. Then carry on.`)) { m.asked = (m.asked ?? 0) + 1; s.say('watchdog', `saved nothing on ${a.item} for ${mins(wait)}, so it was asked to.`, a.id); }
    if (held > LONG && !m.longAsked && ask(`${a.item} has taken ${mins(held)}. Land every part that is finished and tested now, so the owner sees it. Then list what is left as parts in its checklist and finish those one at a time.`)) { m.longAsked = true; s.say('watchdog', `has been on ${a.item} for ${mins(held)}: told to land what is finished.`, a.id); }
    if (wait > UNSAVED) add({ ...base, id: `slow-${a.id}`, since: from, text: 'Working, but nothing saved for a while.', did: m.asked ? `Asked ${m.asked === 1 ? 'once' : `${m.asked} times`} to save what works or say what blocks it.` : null });
    else if (held > LONG) add({ ...base, id: `long-${a.id}`, since: m.itemSince, text: 'This one is taking long, but it is moving.', did: m.longAsked ? 'Told to land what is finished and split the rest.' : null });
  }
  #next(most) {
    const s = this.squad, held = new Set([...s.list.map((a) => a.item), ...s.d.handovers.filter((h) => h.status === 'offered').map((h) => h.item)]);
    return (s.d.board?.groups ?? []).filter((g) => !/waits for you|^hub and the/i.test(g.name)).flatMap((g) => g.items).filter((i) => !held.has(i.id)).slice(0, most);
  }
  #tests(now, add) {
    const s = this.squad, mine = {};
    for (const [k, r] of Object.entries(this.d.red)) {
      const up = (a) => a && !a.stopWanted, own = s.d.accounts[ownerOf(r.branch)];
      // The shared branch is red: one chat gets it, the one with most of its 5 hours left, and it stays with that one.
      if (!r.who || !up(s.d.accounts[r.who])) { r.who = (up(own) ? own : s.list.filter((a) => up(a) && s.online(a) && ['working', 'idle'].includes(a.state)).sort((x, y) => (x.usage?.fiveHour ?? 0) - (y.usage?.fiveHour ?? 0))[0])?.id ?? null; r.told = null; }
      const again = this.d.runs.find((x) => keyOf(x) === k && x.at > r.at && !['success', 'cancelled', ...BAD].includes(x.state));
      // One test round a day (25 Dec): what fails waits for it, so nobody is pulled out of their work for each red run. Only sound, sign-in, saved data or privacy broken in the shared code goes out at once.
      const h = new Date(now).getUTCHours(), due = !this.round || (h >= this.round[0] && h < this.round[1]) || (/^ui\//.test(r.branch) && r.failed.some((x) => /playback|player|sign-?in|login|offline|sync|security|NoReal/i.test(x)));
      if (due && r.who && !again && (!r.told || (!r.again && now - r.told > RED))) (mine[r.who] ??= []).push(r);
      add({ id: `red-${r.id}`, who: r.who, item: null, since: r.since, tests: r.failed, shared: /^ui\//.test(r.branch), text: `${r.name}: ${r.failed.length ? `${r.failed.length}${r.failed.length === 12 ? ' or more' : ''} failed` : 'failed'}${/^ui\//.test(r.branch) ? ', in the shared code' : ''}.`, did: again ? 'Being tested again now.' : !due && !r.told ? 'Waits for the test round of the day, from 15:00.' : r.told ? 'Its chat is told to find the cause.' : null });
    }
    for (const [id, l] of Object.entries(mine)) {
      const a = s.d.accounts[id]; if (!s.online(a) || !['working', 'idle'].includes(a.state) || s.pending(a, 'prompt')) continue; // told when it is back
      const t = `Tests that failed on GitHub and are still red${l.some((r) => r.told) ? ' (not the first time you hear this)' : ''}:\n${l.slice(0, 6).map((r) => `- ${r.name}, branch ${r.branch}, run ${r.id}${r.failed.length ? `: ${r.failed.slice(0, 6).join('; ')}` : ''}`).join('\n')}\n\nFind the cause of each one before you change anything (gh run view <run> --log-failed). A real bug: fix it, with the test that shows it. A wrong or shaky test: repair the test and say why; a rerun that happens to pass does not count. A run that is out of date: run it again on the newest code. If it shows that the feature itself is not good enough, open an item or a pick for it and leave it out of the next beta. A release that is on its way goes out first: only a fault that makes the app worse than the last release holds it, and then that change is taken out.`;
      try { s.tell(id, t, 'flow'); } catch { continue; } s.say('watchdog', `was given ${l.length === 1 ? 'a failed test run' : `${l.length} failed test runs`} to sort out.`, id); for (const r of l) { if (r.told) r.again = true; r.told = now; } this.#changed();
    }
  }
  #show(l) {
    const k = JSON.stringify(l.map(({ since, ...x }) => x)); this.list = l.sort((x, y) => !!y.you - !!x.you || x.since - y.since);
    if (k !== this.key) { this.key = k; this.squad.changed(); }
  }
  view() {
    const acc = {}; for (const [id, m] of Object.entries(this.d.acc)) if (m.item) acc[id] = { since: m.itemSince, saved: m.saved ?? null, parts: m.parts ?? null };
    return { stuck: this.list, acc, running: this.d.runs.filter((r) => !DONE.includes(r.state) && r.state !== 'cancelled').length };
  }
}
