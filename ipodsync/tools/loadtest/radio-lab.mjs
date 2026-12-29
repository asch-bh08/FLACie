// A pretend radio station and a pretend line, both of which can go wrong on purpose (2c9, 1z8, 23 Dec): for 1z-radio-drops.spec.ts and radio-drops-android.mjs.
import { execFileSync } from 'node:child_process'; import http from 'node:http'; import net from 'node:net';

export const PER = 16000;   // bytes a second: MP3 at 128 kbps
export const sl = (ms) => new Promise((r) => setTimeout(r, ms));
export const freePort = () => new Promise((ok) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); });

/** A station on the clock: every listener hears the same sound at the same moment, a new one gets the last ten seconds at once, then a piece every half second. */
export class Station {
  /** What the station names at a second of its sound: "Artist - Song", or null while it has adverts. Not set: it names nothing at all. (4m7) */
  show = null;
  /** The seconds of old sound a new listener is handed at once. Not every station has ten: some hand over one or two. [answerIn]: how long, in ms, a new listener waits for them. (4t6) */
  burst = 10; answerIn = 0;
  /** Every line of this station gives sound for so many seconds and is then silent, still open. (4t6) */
  lives = 0;
  t0 = Date.now() - 20_000; heldUntil = 0; lost = 0; joins = 0; joinedAt = 0; on = new Set(); server = null; port = 0;
  /** [ffmpeg]: the program that makes the sound. [country]: where the station is; Search on the phone names only those of the phone's own country. [names]: more than one station, all with the same sound. [sound]: another station's, made already. */
  constructor(ffmpeg = 'ffmpeg', country = 'GB', names = ['Lab Drops FM'], sound = null) {
    this.country = country; this.names = names;
    this.sound = sound ?? execFileSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'sine=frequency=330:sample_rate=44100:duration=400', '-f', 'lavfi', '-i', 'anoisesrc=amplitude=0.05:sample_rate=44100:duration=400:seed=3',
      '-filter_complex', 'amix=inputs=2', '-ac', '1', '-b:a', '128k', '-write_xing', '0', '-id3v2_version', '0', '-f', 'mp3', 'pipe:1'], { maxBuffer: 64 << 20 });
  }
  now() { return Math.floor(((this.stoppedAt || Date.now()) - this.t0 - this.lost) / 500) * PER / 2; }
  /** Bytes [from] to [to] of a sound that goes round and round. */
  piece(from, to) { const o = []; for (let a = from; a < to;) { const i = a % this.sound.length, n = Math.min(to - a, this.sound.length - i); o.push(this.sound.subarray(i, i + n)); a += n; } return Buffer.concat(o); }
  send(l) {
    if (l.frozen || Date.now() < this.heldUntil) return;
    const to = this.now(); if (to > l.at) { l.res.write(l.named ? this.named(l, to) : this.piece(l.at, to)); l.at = to; }
  }
  /** The same sound with the station's words between it, after every 16000 bytes, as Icecast sends them; adverts marked as Bauer's stations do. */
  named(l, to) {
    const o = [];
    for (let a = l.at; a < to;) {
      const n = Math.min(to - a, PER - l.since); o.push(this.piece(a, a + n)); a += n; l.since += n;
      if (l.since < PER) continue;
      l.since = 0; const now = this.show ? this.show(a / PER) : '', t = Buffer.from(now === null ? "StreamTitle='';adw_ad='true';" : `StreamTitle='${now}';`), k = Math.ceil(t.length / 16), m = Buffer.alloc(1 + k * 16); m[0] = k; t.copy(m, 1); o.push(m);
    }
    return Buffer.concat(o);
  }
  async open() {
    this.port = await freePort();
    this.server = http.createServer(async (req, res) => {
      if (!req.url.startsWith('/live')) {
        res.writeHead(200, { 'content-type': 'application/json' });
        return res.end(req.url.includes('/stations/') ? JSON.stringify(this.names.map((name, i) => ({ stationuuid: `lab-drops${i || ''}`, name, url_resolved: this.real ?? `http://127.0.0.1:${this.port}/live${i || ''}`, favicon: '', tags: 'dance', country: 'The United Kingdom Of Great Britain And Northern Ireland',
          countrycode: this.country, language: 'english', codec: /aac/.test(this.real ?? '') ? 'AAC' : 'MP3', bitrate: 128, votes: 900 - i, lastcheckok: 1 }))) : '[]');
      }
      this.joins++; this.joinedAt = Date.now(); const named = !!this.show && req.headers['icy-metadata'] === '1';
      if (this.answerIn) await sl(this.answerIn);
      res.writeHead(200, { 'content-type': 'audio/mpeg', 'icy-br': '128', ...(named ? { 'icy-metaint': String(PER) } : {}) }); res.flushHeaders();
      const l = { res, at: Math.max(0, this.now() - this.burst * PER), frozen: false, named, since: 0 }; this.on.add(l); req.on('close', () => this.on.delete(l)); if (this.lives) setTimeout(() => { l.frozen = true; }, this.lives * 1000); this.send(l);
    }).listen(this.port, '127.0.0.1');
    const t = setInterval(() => { for (const l of this.on) this.send(l); }, 100); this.server.on('close', () => clearInterval(t));
  }
  hold(secs) { this.heldUntil = Date.now() + secs * 1000; }
  stoppedAt = 0;
  /** The station itself stands still: for [secs] it makes no sound at all, and none of it comes later. */
  still(secs) { this.stoppedAt = Date.now(); setTimeout(() => { this.lost += Date.now() - this.stoppedAt; this.stoppedAt = 0; }, secs * 1000); }
  /** [what] goes wrong again and again, every [secs] seconds; returns what stops it. */
  every(secs, what) { const t = setInterval(what, secs * 1000); this.server.on('close', () => clearInterval(t)); return () => clearInterval(t); }
  freeze() { for (const l of this.on) l.frozen = true; }
  hangUp() { for (const l of this.on) l.res.destroy(); }
  close() { this.hangUp(); this.server.close(); this.server.closeAllConnections(); }
}
/** The line from the browser to FLACie: held (nothing passes, nothing is lost) or cut (every connection ends, new ones are refused). */
export class Line {
  pairs = new Set(); held = false; cut = false; server = null; port = 0;
  async open(to, host = '127.0.0.1') {
    this.port = await freePort();
    this.server = net.createServer((a) => {
      if (this.cut) { a.destroy(); return; }
      const b = net.connect(to(), '127.0.0.1'), p = [a, b]; this.pairs.add(p);
      a.pipe(b); b.pipe(a); if (this.held) { a.unpipe(b); b.unpipe(a); a.pause(); b.pause(); }
      const end = () => { this.pairs.delete(p); a.destroy(); b.destroy(); }; for (const s of p) { s.on('error', end); s.on('close', end); }
    }).listen(this.port, host);
  }
  async hold(secs) { this.held = true; for (const [a, b] of this.pairs) { a.unpipe(b); b.unpipe(a); a.pause(); b.pause(); } await sl(secs * 1000); this.held = false; for (const [a, b] of this.pairs) { a.pipe(b); b.pipe(a); } }
  async lose(secs) { this.cut = true; for (const [a, b] of [...this.pairs]) { a.destroy(); b.destroy(); } await sl(secs * 1000); this.cut = false; }
  /** A line that died without a word, as after a change of network: what is open stays open and carries nothing, a new one works. */
  die() { for (const [a, b] of this.pairs) { a.unpipe(b); b.unpipe(a); a.pause(); b.pause(); } }
  close() { this.cut = true; for (const [a, b] of [...this.pairs]) { a.destroy(); b.destroy(); } this.server.close(); }
}
