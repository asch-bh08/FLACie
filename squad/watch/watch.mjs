// Tells the owner's phone when the home server, the music server or the web app is down, or a disk freezes, turns read-only or fills up (4i9, 24 Dec).
// Runs on ANOTHER machine than the one it watches, and can send without it: `send` is a list, tried in order until one takes the message, and what nobody took is kept and tried again.
// Plain Node, no packages. Addresses, topics and tokens live in the config file outside the repo, never here: see README.md.
//   node watch.mjs <config.json>          watch until stopped
//   node watch.mjs <config.json> --once   one look, printed, nothing sent
import fs from 'node:fs';
import net from 'node:net';
import { pathToFileURL } from 'node:url';

const MIN = 60_000;

/** One check: { ok, why }. `http`: any answer below 500 with the expected word; `disk`: the web app's own small write (/healthz/disk); `heard`: stations and playlists there (/healthz/heard); `tcp`: something listens at host:port. */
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
    const r = await fetchIt(c.url, { signal: AbortSignal.timeout(ms), redirect: 'manual', headers: { 'user-agent': 'watch' } }), body = (await r.text()).slice(0, 2000);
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
  if (own.length && own.every(c => seen[c.name]?.ok === false)) { for (const s of Object.values(next.on)) if (!s.told) s.since = null; next.blind = true; return { state: next, say }; }
  next.blind = false;
  for (const c of checks.filter(c => !c.self)) {
    const r = seen[c.name], s = next.on[c.name] ??= { since: null, told: false };
    if (!r || r.skip) { if (!s.told) s.since = null; continue; }
    if (r.ok) {
      if (s.told) say.push({ title: `${c.name} ${c.disk || c.heard ? 'is fine again' : 'is back'}`, message: `It took ${span(now - s.since)}.`, priority: 3, tags: ['white_check_mark'] });
      next.on[c.name] = { since: null, told: false };
      continue;
    }
    s.since ??= now; s.why = r.why;
    const parent = c.needs && seen[c.needs]?.ok === false;
    if (parent) continue;
    if (!s.told && now - s.since >= (c.afterMin ?? 2) * MIN) {
      s.told = true; s.last = now;
      const quiet = checks.filter(k => k.needs === c.name).map(k => k.name);
      say.push({ title: c.disk || c.heard ? `${c.name} is in trouble` : `${c.name} is down`, message: `${r.why[0].toUpperCase()}${r.why.slice(1)}, for ${span(now - s.since)}.${quiet.length ? ` With it: ${quiet.join(', ')}.` : ''}`, priority: 5, tags: ['rotating_light'] });
    } else if (s.told && now - s.last >= (c.againHours ?? 6) * 60 * MIN) {
      s.last = now; say.push({ title: `${c.name} is still ${c.disk || c.heard ? 'in trouble' : 'down'}`, message: `For ${span(now - s.since)} now.`, priority: 4, tags: ['rotating_light'] });
    }
  }
  return { state: next, say };
}

/** To the first sender that takes it (ntfy: a POST with JSON to its base address). Its name, or null. */
export async function send(m, to, fetchIt = fetch) {
  for (const t of to) {
    try {
      const r = await fetchIt(t.url, { method: 'POST', signal: AbortSignal.timeout(10_000), headers: { 'content-type': 'application/json', ...(t.token ? { authorization: `Bearer ${t.token}` } : {}) }, body: JSON.stringify({ topic: t.topic, ...m }) });
      if (r.ok) return t.name ?? 'sent';
    } catch { /* the next one */ }
  }
  return null;
}

/** One round: look at everything at once, judge, send what waits. */
export async function round(cfg, state, { now = Date.now(), fetchIt = fetch, log = () => {} } = {}) {
  const seen = Object.fromEntries(await Promise.all(cfg.checks.map(async c => [c.name, await look(c, fetchIt)])));
  const j = judge(cfg.checks, seen, state, now); state = j.state;
  state.out = [...(state.out ?? []), ...j.say.map(m => ({ ...m, at: now }))].slice(-20);
  for (const m of j.say) log(`${m.title}: ${m.message}`);
  while (state.out.length) {
    const { at, ...m } = state.out[0];
    if (now - at >= 2 * MIN) m.message += ` (Sent late: this was ${span(now - at)} ago.)`;
    const by = await send(m, cfg.send, fetchIt);
    if (!by) { log(`not sent yet: ${m.title}`); break; }
    log(`sent by ${by}: ${m.title}`); state.out.shift();
  }
  return { state, seen };
}

async function main() {
  const [file, flag] = process.argv.slice(2);
  if (!file) { console.error('use: node watch.mjs <config.json> [--once]'); process.exit(2); }
  const cfg = JSON.parse(fs.readFileSync(file, 'utf8')), stateFile = cfg.state ?? `${file}.state`, log = s => console.log(s);
  if (flag === '--once') { for (const c of cfg.checks) { const r = await look(c); log(`${c.name}: ${r.ok ? 'fine' : r.skip ? 'cannot tell' : 'NOT FINE'} ${r.why ?? ''}`); } return; }
  let state = {}; try { state = JSON.parse(fs.readFileSync(stateFile, 'utf8')); } catch { /* the first start */ }
  const save = () => { const t = stateFile + '.tmp'; fs.writeFileSync(t, JSON.stringify(state), { mode: 0o600 }); fs.renameSync(t, stateFile); };
  for (let was = '';;) {
    try { ({ state } = await round(cfg, state, { log })); const s = JSON.stringify(state); if (s !== was) { save(); was = s; } } catch (e) { log(`round failed: ${e.message}`); }
    await new Promise(r => setTimeout(r, (cfg.everySeconds ?? 30) * 1000));
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
