// A pretend service (the finder, the upload it finds, a catalogue that knows songs the library lacks) and a pretend line, for the way from a tap to the sound of a song that
// comes from a service (4r7): service-starts-web.mjs and service-starts-android.mjs. Everything here answers on this machine; nothing outside it is asked.
import fs from 'node:fs'; import http from 'node:http'; import net from 'node:net'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const sl = (ms) => new Promise((r) => setTimeout(r, ms));
export const ARTIST = 'Lab Service';

/** [find]: how long the finder looks for a song it does not know, [known]: one it has found before; [first]: the upload's first byte; all in ms, the finder's spread evenly between its two.
 *  asks: { title, at, done } of every look-up; reads: { title, from, at } of every read of an upload. */
export function serviceLab({ find = [500, 1400], known = [200, 400], first = 120, rows = 8 } = {}) {
  const asks = [], reads = [], seen = new Set(); let turn = 0;
  // the same few seconds of speech round and round: about three and a half minutes
  const piece = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'dj-voice-sample.mp3')), sound = Buffer.concat(Array.from({ length: 60 }, () => piece));
  const body = async (req) => { const p = []; for await (const c of req) p.push(c); return Buffer.concat(p).toString(); };
  const server = http.createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x'), p = u.pathname, json = (o, code = 200) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (p === '/resolve') {
      const b = JSON.parse(await body(req) || '{}'), ask = { title: b.title, at: Date.now(), done: 0 }; asks.push(ask);
      const [a, z] = seen.has(b.title) ? known : find; await sl(a + (z - a) * ((turn++ * 0.37) % 1)); seen.add(b.title); ask.done = Date.now();
      return json({ streamUrl: `http://127.0.0.1:${server.address().port}/upload?title=${encodeURIComponent(b.title)}&expire=${Math.floor(Date.now() / 1000) + 21600}`, source: 'youtube', format: 'MP3', container: 'mp3', bitrate: 96, durationSec: 203, bytes: sound.length });
    }
    if (p === '/upload') {
      const m = /bytes=(\d+)-(\d*)/.exec(req.headers.range ?? ''), a = m ? Number(m[1]) : 0, z = m?.[2] ? Math.min(Number(m[2]), sound.length - 1) : sound.length - 1;
      reads.push({ title: u.searchParams.get('title'), from: a, at: Date.now() }); await sl(first);
      res.writeHead(m ? 206 : 200, { 'content-type': 'audio/mpeg', 'content-length': z - a + 1, 'accept-ranges': 'bytes', ...(m ? { 'content-range': `bytes ${a}-${z}/${sound.length}` } : {}) }); return res.end(sound.subarray(a, z + 1));
    }
    // the catalogue: a search for "tide 12" knows [rows] songs named after it, none of them in the library
    if (p === '/api.deezer.com/search') {
      const q = (u.searchParams.get('q') ?? '').toLowerCase(), n = /tide (\d+)/.exec(q)?.[1]; const words = ['Amber', 'Birch', 'Cedar', 'Delta', 'Ember', 'Fjord', 'Grove', 'Harbour', 'Island', 'Jade'];
      return json({ data: n ? words.slice(0, rows).map((w, i) => ({ id: Number(n) * 100 + i, title: `Tide ${n} ${w}`, duration: 203, artist: { name: ARTIST }, album: { id: 1, title: 'Lab Album', cover_xl: '' } })) : [] });
    }
    if (p.startsWith('/api.deezer.com/')) return json({ data: [] });
    if (p.startsWith('/itunes.apple.com/')) return json({ results: [] });
    if (p === '/ytdl') { await sl(20000); return json({ error: 'not here' }, 404); }   // (the download beside the stream: it never comes, so nothing swaps mid-song)
    json({}, 404);
  });
  return { server, asks, reads, listen: (port = 0, host = '127.0.0.1') => new Promise((ok) => server.listen(port, host, () => ok(server.address().port))) };
}

/** A line to [to]: [delay] ms there and back, [kbps] down, and what a new https connection costs (two more round trips). Its figures can be changed while it runs. */
export function line(to, { delay = 0, kbps = 0 } = {}) {
  const now = { delay, kbps }, stats = { opened: 0, down: 0 };
  const server = net.createServer((c) => {
    stats.opened++; c.setNoDelay(true); const s = net.connect(to, '127.0.0.1'); s.setNoDelay(true);
    const born = Date.now(); let upAt = born + now.delay * 2, downAt = 0;
    // each piece leaves when its time has come, and always in the order it came (timers of different lengths that end together do not keep it)
    const road = () => { const q = []; let going = false; const go = () => { while (q.length && q[0][0] <= Date.now()) q.shift()[1](); going = q.length > 0; if (going) setTimeout(go, Math.max(1, q[0][0] - Date.now())); }; return (at, f) => { q.push([at, f]); if (!going) go(); }; };
    const there = road(), back = road();
    c.on('data', (d) => { upAt = Math.max(upAt, Date.now() + now.delay / 2); there(upAt, () => { if (!s.destroyed) s.write(d); }); });
    s.on('data', (d) => {
      stats.down += d.length; const free = Math.max(downAt, Date.now()); downAt = free + (now.kbps ? d.length * 8 / now.kbps : 0); const at = downAt + now.delay / 2;
      if (at - Date.now() > now.delay / 2 + 100) { s.pause(); setTimeout(() => s.resume(), at - Date.now() - now.delay / 2 - 50); }
      back(at, () => { if (!c.destroyed) c.write(d); });
    });
    const end = (o) => () => setTimeout(() => o.destroy(), now.delay + Math.max(0, downAt - Date.now()));
    c.on('close', end(s)); s.on('close', end(c)); c.on('error', () => { }); s.on('error', () => { });
  });
  return { server, now, stats, listen: (port = 0, host = '127.0.0.1') => new Promise((ok) => server.listen(port, host, () => ok(server.address().port))) };
}
export const mid = (l) => { const s = l.filter(Number.isFinite).sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : null; };

// on its own, for a phone walk (a walk stands still while it reads the phone's screen, and a line in its process stood still with it):
//   node service-lab.mjs --lab 8400 --line 8401 --to 8402      GET /__line?delay=150&kbps=20000 on the lab sets the line
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = (n) => Number(process.argv[process.argv.indexOf('--' + n) + 1]), lab = serviceLab(), road = line(arg('to')), [answer] = lab.server.listeners('request');
  lab.server.removeListener('request', answer);
  lab.server.on('request', (req, res) => {
    const u = new URL(req.url, 'http://x'); if (u.pathname !== '/__line') return answer(req, res);
    for (const [k, v] of u.searchParams) if (k in road.now) road.now[k] = Number(v); res.end(JSON.stringify({ ...road.now, ...road.stats, asks: lab.asks.length }));
  });
  await lab.listen(arg('lab')); await road.listen(arg('line'), '0.0.0.0');
}
