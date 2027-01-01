// Tells the owner's phone when the home server, the music server or the web app is down, or a disk freezes, turns read-only or fills up (4i9, 24 Dec).
// Runs on ANOTHER machine than the one it watches, and can send without it: `send` is a list, tried in order until one takes the message, and what nobody took is kept and tried again.
// Plain Node, no packages. Addresses, topics and tokens live in the config file outside the repo, never here: see README.md.
//   node watch.mjs <config.json>          watch until stopped
//   node watch.mjs <config.json> --once   one look, printed, nothing sent
//   node watch.mjs <config.json> --say    one quiet test message through EVERY sender, to see that each one reaches the phone
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import { Resolver } from 'node:dns';
import { pathToFileURL } from 'node:url';

const MIN = 60_000;

/** The first `max` characters of an answer and no more: a broken server that never stops talking must not fill this machine's memory. */
async function start(r, max) {
  if (!r.body) return '';
  const from = r.body.getReader(), words = new TextDecoder(); let out = '';
  try { while (out.length < max) { const { done, value } = await from.read(); if (done) break; out += words.decode(value, { stream: true }); } } finally { from.cancel().catch(() => {}); }
  return out.slice(0, max);
}
const LIFE = { gone: 'it is gone: the system no longer sees it', 'read-only': 'it turned read-only: nothing can be saved', stuck: 'it is frozen: a small read never finished', failing: 'the system reports errors on it', slow: 'it is very slow' };

/** The answer of disks.mjs on the server: three separate matters per disk, so that a full disk does not hide a dying one. What it cannot tell is left as it was. */
export function parts(answer) {
  return answer.disks.flatMap(d => [
    { key: `${d.name}: life`, label: d.name, bad: 'is in trouble', good: 'is quiet again', afterMin: 2, ok: d.life === 'ok', skip: d.life !== 'ok' && !LIFE[d.life], why: (LIFE[d.life] ?? '') + (d.life === 'failing' && d.errors ? ` (${d.errors} in the last hour)` : '') },
    { key: `${d.name}: space`, label: d.name, bad: 'is almost full', good: 'has room again', afterMin: 5, ok: d.space === 'ok', skip: d.space !== 'ok' && d.space !== 'full', why: `${d.freeGB} GB left` },
    { key: `${d.name}: health`, label: d.name, bad: 'is wearing out', good: 'has a good health score again', afterMin: 0, ok: d.health?.state === 'ok', skip: d.health?.state !== 'ok' && d.health?.state !== 'failing', why: d.health?.why || 'its own health score is bad' },
  ]);
}

/** One check: { ok, why }. `http`: any answer below 500 with the expected word; `disk`: the web app's own small write (/healthz/disk); `heard`: stations and playlists there (/healthz/heard); `disks`: the look at every disk by disks.mjs there; `tcp`: something listens at host:port. */
export async function look(c, fetchIt = fetch) {
  const own = c.disk || c.heard;
  const ms = c.timeoutMs ?? 12_000;
  if (c.tcp) {
    const at = c.tcp.lastIndexOf(':');
    return new Promise(done => {
      const s = net.connect({ host: c.tcp.slice(0, at), port: +c.tcp.slice(at + 1) }), end = (ok, why) => { s.destroy(); done({ ok, why }); };
      s.setTimeout(ms, () => end(false, 'no answer')); s.once('connect', () => end(true, '')); s.once('error', e => end(false, e.code === 'ECONNREFUSED' ? 'refused' : 'no answer'));
    });
  }
  try {
    const r = await fetchIt(c.url, { signal: AbortSignal.timeout(ms), redirect: 'manual', headers: { 'user-agent': 'watch', ...(c.token ? { authorization: `Bearer ${c.token}` } : {}) } }), body = await start(r, c.disks ? 200_000 : 2000);
    if (c.disks) {
      if (r.status !== 200) return { ok: false, why: `it answers with error ${r.status}` };
      try { const a = JSON.parse(body); return a.age > (c.staleSeconds ?? 300) ? { ok: false, why: 'it answers, but has stopped looking' } : { ok: true, why: '', parts: parts(a) }; } catch { return { ok: false, why: 'it answers, but not as it should' }; }
    }
    if (own) {
      let a; try { a = JSON.parse(body); } catch { return { skip: true, why: `no answer of its own (${r.status})` }; }   // the web app itself is down or older: its own check says so
      if (typeof a?.state !== 'string') return { skip: true, why: 'no answer of its own' };
      return { ok: a.state === 'ok', why: { slow: `a small write took ${Math.round(a.ms / 1000)} s`, stuck: 'it is frozen: a small write never finished', 'read-only': 'it turned read-only: nothing can be saved', full: 'it is full', failing: 'it gives errors when something is saved', radio: 'radio stations go silent again and again', playlists: 'playlists are gone that nobody deleted' }[a.state] ?? '' };
    }
    if (r.status >= 500 || (c.status && r.status !== c.status)) return { ok: false, why: `it answers with error ${r.status}` };
    if (c.word && !body.includes(c.word)) return { ok: false, why: 'it answers, but not as it should' };
    return { ok: true, why: '' };
  } catch (e) { return own ? { skip: true, why: 'no answer' } : { ok: false, why: e.name === 'TimeoutError' ? 'no answer in time' : 'no answer' }; }
}

export const span = ms => { const m = Math.round(ms / MIN); return m < 1 ? 'less than a minute' : m < 60 ? `${m} minute${m === 1 ? '' : 's'}` : `${Math.floor(m / 60)} h ${m % 60} min`; };

/** What to say after a round. Pure: `state` in, { state, say } out. One message per trouble, one when it is over; what hangs on something that is down itself (`needs`) stays quiet. */
export function judge(checks, seen, state, now) {
  const next = structuredClone(state), say = [];
  next.on ??= {};
  // this machine has no internet itself: it can say nothing about the others, and its clock on them starts again
  const own = checks.filter(c => c.self);
  if (own.length && own.every(c => seen[c.name]?.ok === false)) { for (const s of Object.values(next.on)) { if (!s.told) s.since = null; s.okSince = null; } next.blind = true; return { state: next, say }; }
  next.blind = false;
  for (const c of checks.filter(c => !c.self)) {
    const r = seen[c.name], s = next.on[c.name] ??= { since: null, told: false };
    if (!r || r.skip) { if (!s.told) s.since = null; s.okSince = null; continue; }
    if (r.ok) {
      // something that comes and goes is one trouble, and one lucky answer is not the end of it: it is over when it has stayed away for a while
      s.okSince ??= now;
      if (s.since != null && now - s.okSince < (s.told ? c.calmMin ?? 1 : Math.min(c.calmMin ?? 1, 1)) * MIN) continue;
      if (s.told) say.push({ title: `${c.label ?? c.name} ${c.good ?? (c.disk || c.heard ? 'is fine again' : 'is back')}`, message: `It took ${span(s.okSince - s.since)}.`, priority: 3, tags: ['white_check_mark'] });
      next.on[c.name] = { since: null, told: false };
      continue;
    }
    s.since ??= now; s.why = r.why; s.okSince = null;
    const parent = c.needs && (seen[c.needs]?.ok === false || next.on[c.needs]?.told);   // first that one is back, then this one's turn
    if (parent) continue;
    if (!s.told && now - s.since >= (c.afterMin ?? 2) * MIN) {
      s.told = true; s.last = now;
      const quiet = checks.filter(k => k.needs === c.name && !k.label).map(k => k.name);
      say.push({ title: `${c.label ?? c.name} ${c.bad ?? (c.disk || c.heard ? 'is in trouble' : 'is down')}`, message: `${r.why[0].toUpperCase()}${r.why.slice(1)}, for ${span(now - s.since)}.${quiet.length ? ` With it: ${quiet.join(', ')}.` : ''}`, priority: 5, tags: ['rotating_light'] });
    } else if (s.told && now - s.last >= (c.againHours ?? 6) * 60 * MIN) {
      s.last = now; say.push({ title: `${c.label ?? c.name} ${c.bad?.replace('is ', 'is still ') ?? (c.disk || c.heard ? 'is still in trouble' : 'is still down')}`, message: `For ${span(now - s.since)} now.`, priority: 4, tags: ['rotating_light'] });
    }
  }
  return { state: next, say };
}

/**
 * One request to a sender or the beat; true when it was taken. With `dns` the name is looked up there and not by this machine's own settings:
 * those may lead to the very server that is down, and then no message would find its way out. The usual way is still tried after that.
 */
export async function reach(t, { method = 'GET', headers = {}, body } = {}, fetchIt = fetch, ms = 10_000) {
  if (t.dns) {
    const asks = new Resolver({ timeout: 2000, tries: 2 }); asks.setServers([t.dns]);
    const lookup = (name, o, done) => asks.resolve4(name, (e, all) => e ? done(e) : o.all ? done(null, all.map(address => ({ address, family: 4 }))) : done(null, all[0], 4));
    const ok = await new Promise(done => {
      try {
        const q = (t.url.startsWith('https:') ? https : http).request(t.url, { method, lookup, agent: false, signal: AbortSignal.timeout(ms), headers: { ...headers, ...(body ? { 'content-length': Buffer.byteLength(body) } : {}) } }, r => { r.on('error', () => {}).resume(); done(r.statusCode >= 200 && r.statusCode < 300); });
        q.on('error', () => done(false)); q.end(body);
      } catch { done(false); }
    });
    if (ok) return true;
  }
  try { const r = await fetchIt(t.url, { method, headers, body, signal: AbortSignal.timeout(ms) }); r.body?.cancel().catch(() => {}); return r.ok; } catch { return false; }
}

/** To the first sender that takes it (ntfy: a POST with JSON to its base address). Its name, or null. */
export async function send(m, to, fetchIt = fetch) {
  for (const t of to) if (await reach(t, { method: 'POST', headers: { 'content-type': 'application/json', ...(t.token ? { authorization: `Bearer ${t.token}` } : {}) }, body: JSON.stringify({ topic: t.topic, ...m }) }, fetchIt)) return t.name ?? 'sent';
  return null;
}

/** Every disk matter as a check of its own. Remembered, so that a look that does not answer leaves them as they were instead of forgetting or ending them. */
export function spread(checks, seen, state) {
  const known = { ...state.parts }, on = { ...state.on }, all = [...checks], saw = { ...seen };
  for (const c of checks.filter(c => c.disks)) {
    const fresh = seen[c.name]?.parts, was = known[c.name] ?? [];
    if (fresh) { known[c.name] = fresh.map(({ ok, skip, why, ...p }) => p); for (const p of was) if (!fresh.some(f => f.key === p.key)) delete on[p.key]; }
    for (const p of known[c.name] ?? []) { all.push({ ...p, name: p.key, needs: c.needs, calmMin: c.calmMin ?? 10, againHours: c.againHours ?? 24 }); saw[p.key] = fresh?.find(f => f.key === p.key) ?? { skip: true, why: '' }; }
  }
  return { checks: all, seen: saw, state: { ...state, parts: known, on } };
}

/** A sender that lives on a machine in trouble (`on`: that check's name) may take a message and never pass it on, so the ones elsewhere go first then. */
export function order(to, checks, seen) {
  const ill = t => t.on && checks.some(c => (c.name === t.on || c.needs === t.on) && seen[c.name]?.ok === false);
  return [...to.filter(t => !ill(t)), ...to.filter(ill)];
}

// ---- two watchers on two machines: one tells, the other looks along and takes over ----

const MATE = 'The other watcher';
const waits = (box, now) => box?.out?.length && now - box.out[0].at >= 2 * MIN;
/** Can this watcher do its work: it has internet itself and its messages are taken. */
export const able = (state, now) => !state.blind && !waits(state, now) && !waits(state.own, now);

/** What one watcher tells the other. No addresses and no tokens: only what it does, and what was already told. */
export const tells = (state, at, now) => ({ age: Math.round((now - at) / 1000), able: able(state, now), active: !!state.active, sees: !!state.sees, on: state.on ?? {}, parts: state.parts ?? {}, out: state.out ?? [] });

/** The other watcher's answer, with `ok` and `why`; null when this one is alone. */
export async function mateOf(pair, fetchIt = fetch) {
  if (!pair) return null;
  try {
    const r = await fetchIt(pair.url, { signal: AbortSignal.timeout(5000), redirect: 'manual', headers: { authorization: `Bearer ${pair.token}` } });
    if (r.status !== 200) return { ok: false, why: `it answers with error ${r.status}` };
    const a = JSON.parse(await start(r, 500_000)); if (typeof a?.age !== 'number') return { ok: false, why: 'it answers, but not as it should' };
    const why = a.age > (pair.staleSeconds ?? 120) ? 'it answers, but has stopped looking' : a.able ? '' : 'it has no internet or cannot send its messages';
    return { ...a, ok: !why, why };
  } catch { return { ok: false, why: 'no answer' }; }
}

/**
 * Who tells this round. Pure: { active, take }; `take`: go on from what the other one has told, so that nothing is told twice and no end is missed.
 * The spare tells only once the other has been found silent (`gone`) and stops as soon as that one is well again. The first one waits while the spare is telling, and takes its list over.
 */
export function turn(spare, mate, was, gone) {
  if (!mate) return { active: true, take: false };
  if (spare) return { active: !mate.ok && gone, take: mate.ok && mate.active };
  if (!mate.ok) return { active: true, take: false };
  if (mate.active) return was && mate.sees ? { active: true, take: false } : { active: false, take: true };
  return { active: true, take: was === false };
}

/** Everything in `box.out`, oldest first, until nobody takes one: that one and the rest wait for the next round. */
async function post(box, to, now, fetchIt, log) {
  while (box.out?.length) {
    const { at, ...m } = box.out[0];
    if (now - at >= 2 * MIN) m.message += ` (Sent late: this was ${span(now - at)} ago.)`;
    const by = await send(m, to, fetchIt);
    if (!by) { log(`not sent yet: ${m.title}`); break; }
    log(`sent by ${by}: ${m.title}`); box.out.shift();
  }
}
const put = (box, say, now, log) => { box.out = [...(box.out ?? []), ...say.map(m => ({ ...m, at: now }))].slice(-20); for (const m of say) log(`${m.title}: ${m.message}`); };

/** One round: look at everything at once, judge, send what waits. */
export async function round(cfg, state, { now = Date.now(), fetchIt = fetch, log = () => {} } = {}) {
  const [mate, ...all] = await Promise.all([mateOf(cfg.pair, fetchIt), ...cfg.checks.map(async c => [c.name, await look(c, fetchIt)])]), first = Object.fromEntries(all), pair = cfg.pair;
  let own = state.own ?? {}, mine = [];
  if (mate) {   // each watcher tells about the other one itself, whoever's turn it is
    const c = { name: MATE, label: pair.name, needs: pair.needs, bad: 'is silent', good: 'is watching again', afterMin: pair.afterMin ?? (pair.spare ? 3 : 10), calmMin: pair.calmMin };
    const j = judge([...cfg.checks.filter(c => c.self), c], { ...first, [MATE]: mate }, own, now); own = j.state; mine = j.say;
    if (pair.spare) for (const m of mine) m.message += mate.ok ? '' : ' This one tells from now on.';
  }
  const t = turn(pair?.spare, mate, state.active, !!own.on?.[MATE]?.told);
  // what nobody took is told by the other one now; this small message goes out as soon as one is taken again, and until then this watcher knows that it cannot send
  if (t.take && waits(state, now) && !own.out?.length) own.out = [{ title: 'This watcher can send again', message: 'Nobody took its messages for a while.', priority: 1, at: state.out[0].at }];
  if (t.take) state = { ...state, on: mate.on, parts: mate.parts, out: mate.out };
  const s = spread(cfg.checks, first, state), seen = s.seen, to = order(cfg.send, s.checks, seen);
  // not this one's turn: it keeps count of what is wrong, so that it knows since when, but what was told stays as it is
  const j = judge(t.active ? s.checks : s.checks.map(c => ({ ...c, afterMin: Infinity })), seen, s.state, now);
  if (!t.active) for (const [k, v] of Object.entries(s.state.on ?? {})) if (v.told) j.state.on[k] = v;
  state = { ...j.state, own, active: t.active, sees: !!mate?.ok };
  put(own, mine, now, log); if (t.active) put(state, j.say, now, log);
  await post(own, to, now, fetchIt, log); if (t.active) await post(state, to, now, fetchIt, log);
  // the sign of life for a service outside the house: it tells when these stop, so also when the power or the internet of the whole house is gone
  if (cfg.beat && able(state, now) && !(now - state.beatAt < (cfg.beat.everyMin ?? 5) * MIN) && await reach(cfg.beat, {}, fetchIt, 5000)) state.beatAt = now;
  return { state, seen, mate };
}

/** Answers the other watcher, with the token only. `last` gives { state, at }, `at` being the end of the last finished round. */
export function answer(token, last) {
  return http.createServer((q, r) => {
    if (!token || q.headers.authorization !== `Bearer ${token}`) return r.writeHead(401).end();
    const a = last(); r.writeHead(a ? 200 : 503, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(a ? JSON.stringify(tells(a.state, a.at, Date.now())) : '{}');
  });
}

/** Through every sender, not only the first: the spare one is otherwise never seen working before it is needed. */
export async function sayTest(to, fetchIt = fetch) {
  const out = [];
  for (const t of to) out.push({ name: t.name, on: t.on, ok: !!await send({ title: 'A test of the alerts', message: `Nothing is wrong. Sent by ${t.name}.`, priority: 2 }, [t], fetchIt) });
  return out;
}

async function main() {
  const [file, flag] = process.argv.slice(2);
  if (!file) { console.error('use: node watch.mjs <config.json> [--once | --say]'); process.exit(2); }
  const cfg = JSON.parse(fs.readFileSync(file, 'utf8')), stateFile = cfg.state ?? `${file}.state`, log = s => console.log(s);
  if (!cfg.send?.some(t => !t.on)) log('Careful: every sender is on a watched machine (`on`); add one elsewhere.');
  if (!cfg.pair && !cfg.beat) log('Careful: nobody notices when this watcher itself stops; add `pair` or `beat`.');
  if (flag === '--say') { for (const t of await sayTest(cfg.send)) log(`${t.name}: ${t.ok ? 'taken' : 'NOT TAKEN'}`); return; }
  if (flag === '--once') { for (const c of cfg.checks) { const r = await look(c); for (const p of r.parts ?? []) log(`  ${p.key}: ${p.ok ? 'fine' : p.skip ? 'cannot tell' : `NOT FINE ${p.why}`}`); log(`${c.name}: ${r.ok ? 'fine' : r.skip ? 'cannot tell' : 'NOT FINE'} ${r.why ?? ''}`); } const m = await mateOf(cfg.pair); if (m) log(`${cfg.pair.name}: ${m.ok ? 'fine' : 'NOT FINE'} ${m.why}`); return; }
  let state = {}; try { state = JSON.parse(fs.readFileSync(stateFile, 'utf8')) ?? {}; } catch { /* the first start */ }
  const save = () => { const t = stateFile + '.tmp'; fs.writeFileSync(t, JSON.stringify(state), { mode: 0o600 }); fs.renameSync(t, stateFile); };
  let at = null;
  if (cfg.listen) {
    if (!cfg.pair?.token) { console.error('`listen` needs `pair` with a token'); process.exit(2); }
    const cut = cfg.listen.lastIndexOf(':');   // an address that is not there yet, or is taken, must not stop the watching
    const srv = answer(cfg.pair.token, () => at && { state, at }), open = () => srv.listen(+cfg.listen.slice(cut + 1), cfg.listen.slice(0, cut));
    srv.on('error', e => { log(`cannot answer the other watcher: ${e.code}`); setTimeout(open, 30_000); }); open();
  }
  for (let was = '';;) {
    try { ({ state } = await round(cfg, state, { log })); at = Date.now(); const s = JSON.stringify(state); if (s !== was) { save(); was = s; } } catch (e) { log(`round failed: ${e.message}`); }
    await new Promise(r => setTimeout(r, (cfg.everySeconds ?? 30) * 1000));
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
