// A line as mobile data is, between a player and its test server (4q2): everything that goes through this port is held back, shaped and counted.
//   node ipodsync/tools/loadtest/slow-line.mjs --to 5290 --port 5400 --line 4g       then open http://127.0.0.1:5400 instead of :5290
//   the switches are one port above:  GET :5401/__line?name=weak   another line from now on     ?new=1  another network: the connections open now go silent, new ones work     ?cut=1  they are closed
//   ?gone=1 | ?gone=0       no signal at all, and back   ?reset=1  counters to zero     (every answer: the counters)
// Bytes, not packets: a lost packet is a wait of a round trip or more for what comes after it on that connection, as TCP shows it to a program. All numbers are a
// model's: they guard, they say nothing about a real phone. Only ever listens on, and connects to, this machine.
import net from 'node:net';
import http from 'node:http';

/** rtt, swing: ms there and back and how far it moves; down, up: kbit/s for all connections together; loss: chance per 16 KB of one more wait;
 *  rest: ms the first bytes wait after 5 s of silence (the radio had gone to sleep); gap: every [gap[0]] ms nothing moves for [gap[1]] ms. */
export const LINES = {
  none: { rtt: 0, swing: 0, down: 0, up: 0, loss: 0, rest: 0, gap: null },
  wifi: { rtt: 12, swing: 6, down: 100_000, up: 40_000, loss: 0, rest: 0, gap: null },
  '5g': { rtt: 30, swing: 15, down: 80_000, up: 15_000, loss: 0.002, rest: 60, gap: null },
  '4g': { rtt: 70, swing: 40, down: 12_000, up: 4_000, loss: 0.01, rest: 150, gap: null },
  weak: { rtt: 250, swing: 200, down: 900, up: 250, loss: 0.05, rest: 500, gap: [15_000, 2_000] },
};
const REST = 5_000, PIECE = 16_384;

export async function slowLine(to, { name = '4g', port = 0 } = {}) {
  let line = LINES[name], gone = false, last = 0; const began = Date.now(), pairs = new Set(), free = { down: 0, up: 0 };
  const count = { down: 0, up: 0, connections: 0 }; let paths = [];
  const kick = () => { for (const p of pairs) for (const w of p.ways) w.pump(); };
  /** One direction of one connection: the pieces leave in order, each when the line has carried it. */
  const way = (pair, from, dest, dir) => {
    const queue = []; let timer = null, due = 0, held = 0, ended = false;
    const pump = () => {
      if (timer || pair.dead || gone) return;
      const it = queue[0]; if (!it) { if (ended) dest.end(); return; }
      timer = setTimeout(() => {
        timer = null; if (pair.dead || gone) return;
        queue.shift(); held -= it.b.length; count[dir] += it.b.length; dest.write(it.b); if (from.isPaused() && held < 128 * 1024) from.resume(); pump();
      }, Math.max(0, it.at - Date.now()));
    };
    from.on('data', (data) => {
      if (pair.dead) return;
      if (dir === 'up') for (const m of data.toString('latin1').matchAll(/(?:^|\n)(GET|POST|PUT|DELETE) (\S+) HTTP\/1\.1\r/g)) { paths.push(`${m[1]} ${m[2]}`); pair.asked = m[2]; }
      for (let i = 0; i < data.length; i += PIECE) {
        const b = data.subarray(i, i + PIECE), now = Date.now(), kbit = line[dir];
        let start = now; if (now - last > REST) start += line.rest; last = now;
        if (line.gap) { const into = (start - began) % line.gap[0]; if (into < line.gap[1]) start += line.gap[1] - into; }
        free[dir] = Math.max(free[dir], start) + (kbit ? b.length * 8 / kbit : 0);
        const lost = Math.random() < line.loss * b.length / PIECE ? Math.max(200, line.rtt * 1.5) : 0;
        due = Math.max(due, free[dir] + line.rtt / 2 + Math.random() * line.swing / 2 + lost);
        queue.push({ b, at: due }); held += b.length;
      }
      if (held > 256 * 1024) from.pause();
      pump();
    });
    from.on('end', () => { ended = true; if (!queue.length && !pair.dead) dest.end(); });
    return { pump };
  };
  const server = net.createServer({ allowHalfOpen: true }, (a) => {
    count.connections++; a.setNoDelay(true);
    const b = net.connect({ port: to, host: '127.0.0.1', allowHalfOpen: true }); b.setNoDelay(true);
    const pair = { a, b, dead: false, ways: [] }; pairs.add(pair);
    // a new connection's own round trip, which the operating system here answers at once
    a.pause(); setTimeout(() => a.resume(), line.rtt + Math.random() * line.swing);
    pair.ways = [way(pair, a, b, 'up'), way(pair, b, a, 'down')];
    const shut = () => { pairs.delete(pair); a.destroy(); b.destroy(); };
    for (const s of [a, b]) { s.on('error', shut); s.on('close', () => { if (!pair.dead || s === a) shut(); }); }
  });
  await new Promise((ok, no) => { server.once('error', no); server.listen(port, '127.0.0.1', ok); });
  const api = {
    port: server.address().port, base: `http://127.0.0.1:${server.address().port}`,
    use(n) { if (!LINES[n]) throw new Error('no such line: ' + n); line = LINES[n]; free.down = free.up = 0; },
    /** Another network: what was open hears nothing any more and is not told so; what is opened from now on works. */
    move(n) { for (const p of pairs) { p.dead = true; p.b.destroy(); } if (n) api.use(n); },
    /** Only the connections that carry a song (or whatever `what` names) hear nothing any more; all others go on. */
    lose(what = /^\/stream\?/) { let n = 0; for (const p of pairs) if (!p.dead && what.test(p.asked ?? '')) { p.dead = true; p.b.destroy(); n++; } return n; },
    cut() { for (const p of [...pairs]) { pairs.delete(p); p.a.destroy(); p.b.destroy(); } },
    /** No signal: nothing moves, nothing is told; what was on its way goes on when it is back. */
    signal(on) { gone = !on; if (on) kick(); },
    counted: () => ({ ...count, open: [...pairs].filter((p) => !p.dead).length, requests: paths.length, paths: [...paths] }),
    reset() { count.down = count.up = count.connections = 0; paths = []; },
    close() { api.cut(); return new Promise((r) => server.close(r)); },
  };
  return api;
}

// (no import.meta: a browser test takes this file in as an older kind of module)
if (/slow-line\.mjs$/.test(process.argv[1] ?? '')) (async () => {
  const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i < 0 ? d : process.argv[i + 1]; };
  const l = await slowLine(Number(arg('to', 5290)), { name: arg('line', '4g'), port: Number(arg('port', 5400)) });
  // the switches have a port of their own, one above: a command must not wait for the line it changes
  http.createServer((q, r) => {
    const s = new URL(q.url, 'http://x').searchParams; let code = 200, say;
    try {
      if (s.has('name') && !s.has('new')) l.use(s.get('name')); if (s.has('new')) l.move(s.get('name') ?? undefined); if (s.has('cut')) l.cut(); if (s.has('gone')) l.signal(s.get('gone') === '0'); if (s.has('reset')) l.reset(); say = l.counted();
    } catch (e) { code = 400; say = { error: e.message }; }
    r.writeHead(code, { 'content-type': 'application/json' }); r.end(JSON.stringify(say));
  }).listen(l.port + 1, '127.0.0.1');
  console.log(`${l.base} -> ${arg('to', 5290)}, line ${arg('line', '4g')}; switches at http://127.0.0.1:${l.port + 1}/__line`);
})();
