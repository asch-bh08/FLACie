// The Hub: one small web service. Rules live in lib/squad.mjs, sign-in in lib/auth.mjs; this file is routes and permissions.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Auth, clientOf, hostOf, isTailnet, jellyfinCheck, sha256 } from './lib/auth.mjs';
import { Refused, Squad } from './lib/squad.mjs';
import { Notes, okPath } from './lib/notes.mjs';
import { writeAtomic } from './lib/store.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const KB = 1024, STATIC = { '/': 'index.html', ...Object.fromEntries(['app.js', 'ui.js', 'brain.js', 'graph.js', 'md.js', 'links.js', 'app.css', 'logo.png', 'fonts/archivo.woff2', 'fonts/dmmono.woff2', 'fonts/serif.woff2', 'fonts/serif-italic.woff2'].map((f) => [`/${f}`, f])) };
const MIME = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', png: 'image/png', woff2: 'font/woff2' };
const HEADERS = {
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer', 'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin', 'Permissions-Policy': 'camera=(), microphone=(), geolocation=()', 'Cache-Control': 'no-store',
};
const SID = '__Secure-hub', TICKET = '__Secure-hub-step';

class Http extends Error { constructor(status, message) { super(message); this.status = status; } }

export function createHub(cfg, { now = Date.now, padMs = 700, log = (m) => console.log(`${new Date().toISOString()} ${m}`), checkPassword } = {}) {
  for (const k of ['port', 'dataDir', 'publicUrl', 'jellyfinUrl']) if (cfg[k] === undefined) throw new Error(`config is missing ${k}`);
  if (!Array.isArray(cfg.allowedUsers) || !cfg.allowedUsers.length) throw new Error('config needs allowedUsers');
  const hashes = cfg.hostTokenHashes ?? {};
  for (const [h, v] of Object.entries(hashes)) if (!/^[0-9a-f]{64}$/i.test(v)) throw new Error(`the token hash of ${h} is not a sha256`);
  const origin = new URL(cfg.publicUrl).origin;
  const auth = new Auth({ dataDir: cfg.dataDir, allowedUsers: cfg.allowedUsers, checkPassword: checkPassword ?? jellyfinCheck(cfg.jellyfinUrl, log), now, padMs, log });
  const squad = new Squad({ dataDir: cfg.dataDir, singleFrom: cfg.singleFrom, now });
  const notes = new Notes(cfg.dataDir, now);
  const shots = path.join(cfg.dataDir, 'shots');
  fs.mkdirSync(shots, { recursive: true, mode: 0o700 });
  const files = Object.fromEntries(Object.entries(STATIC).map(([url, f]) => {
    const body = fs.readFileSync(path.join(HERE, 'public', f));
    return [url, { body, type: MIME[f.split('.').pop()], tag: `"${sha256(body).slice(0, 16)}"` }];
  }));

  // ---------- live updates: each open page gets only the parts that changed for it
  const live = new Set();
  let timer = null;
  const part = (c) => {
    const out = {}, state = JSON.stringify({ ...squad.view(c.tailnet), notesAt: notes.at }), board = JSON.stringify(squad.boardView());
    if (state !== c.state) { c.state = state; out.state = JSON.parse(state); }
    if (board !== c.board) { c.board = board; out.board = JSON.parse(board); }
    const room = squad.d.room.filter((e) => e.seq > c.seq);
    if (room.length) { c.seq = room.at(-1).seq; out.room = room; }
    return out;
  };
  const push = (c) => {
    if (!auth.session(c.sid, false)) { live.delete(c); return c.res.end('event: bye\ndata: {}\n\n'); }
    if (c.res.writableLength > 512 * KB) { live.delete(c); return c.res.destroy(); } // a stuck phone must not eat memory; it reconnects
    const p = part(c);
    if (Object.keys(p).length) c.res.write(`data: ${JSON.stringify(p)}\n\n`);
  };
  squad.onChange = () => { if (live.size) timer ??= setTimeout(() => { timer = null; for (const c of live) push(c); }, 250); };

  // ---------- requests
  const send = (res, status, body, extra = {}) => {
    const buf = Buffer.isBuffer(body) ? body : Buffer.from(JSON.stringify(body));
    res.writeHead(status, { ...HEADERS, 'Content-Type': 'application/json', ...extra, 'Content-Length': buf.length });
    res.end(buf);
  };
  const read = async (req, max) => {
    if (Number(req.headers['content-length'] ?? 0) > max) throw new Http(413, 'Too big.');
    const chunks = []; let n = 0;
    for await (const c of req) { n += c.length; if (n > max) throw new Http(413, 'Too big.'); chunks.push(c); }
    return Buffer.concat(chunks);
  };
  const json = async (req, max) => {
    if (!/^application\/json\b/i.test(req.headers['content-type'] ?? '')) throw new Http(415, 'JSON only.');
    let v; try { v = JSON.parse((await read(req, max)).toString('utf8')); } catch (e) { throw e instanceof Http ? e : new Http(400, 'Not JSON.'); }
    if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Http(400, 'Not JSON.');
    return v;
  };
  const cookies = (req) => Object.fromEntries(String(req.headers.cookie ?? '').split(';').map((c) => c.trim().split('=')).filter((p) => p.length === 2 && /^[\w-]{1,100}$/.test(p[1])));
  const cookie = (name, value, age) => `${name}=${value}; Path=/hub; Max-Age=${age}; HttpOnly; Secure; SameSite=Strict`;
  const which = (b) => (b.all === true ? 'all' : b.accounts);

  // Every one of these needs Tailscale AND a full sign-in; checked once, in handle(), before any of them runs.
  const CONTROLS = {
    '/api/start': (b) => squad.start(which(b)),
    '/api/stop': (b) => squad.stop(which(b)),
    '/api/handover': (b) => squad.handOver(b.account),
    '/api/prompt': (b) => squad.ask(which(b), b.text),
    '/api/mode': (b) => squad.setMode(b.mode),
    '/api/board': (b) => squad.edit(b),
    '/api/shot': (b) => squad.shot(b.account, b.kind, b.page),
  };

  async function agent(req, res, url, p) {
    const host = hostOf(req.headers.authorization, hashes);
    if (!host) throw new Http(401, 'Unknown PC.');
    if (p === '/agent/sync' && req.method === 'POST') {
      const b = await json(req, 512 * KB);
      if (b.host !== undefined && b.host !== host) throw new Http(403, 'That token belongs to another PC.');
      const out = squad.sync(host, b);
      squad.file.flush(); // saved before the PC hears about it, so a crash cannot offer the same item again
      return send(res, 200, out);
    }
    if (p === '/agent/board' && req.method === 'POST') {
      let b; try { b = JSON.parse((await read(req, 1024 * KB)).toString('utf8')); } catch (e) { throw e instanceof Http ? e : new Http(400, 'Not JSON.'); }
      squad.setBoard(host, b); squad.file.flush();
      return send(res, 200, { ok: true });
    }
    if (p === '/agent/notes' && req.method === 'POST') {
      if (!squad.d.hosts[host]?.can.includes('board')) throw new Http(403, 'This PC does not keep the notes.');
      let b; try { b = JSON.parse((await read(req, 4096 * KB)).toString('utf8')); } catch (e) { throw e instanceof Http ? e : new Http(400, 'Not JSON.'); }
      const kept = notes.set(b);
      if (kept === null) throw new Http(400, 'Not a list of notes.');
      squad.onChange();
      return send(res, 200, { ok: true, kept });
    }
    if (p === '/agent/shot' && req.method === 'PUT') {
      const id = url.searchParams.get('account'), kind = url.searchParams.get('kind'), a = squad.d.accounts[id];
      if (!a || a.host !== host || !['web', 'phone'].includes(kind)) throw new Http(403, 'Not an account of this PC.');
      const img = await read(req, 1024 * KB);
      const type = img.subarray(0, 3).equals(Buffer.from([255, 216, 255])) ? 'image/jpeg' : img.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ? 'image/png' : null;
      if (!type) throw new Http(415, 'JPEG or PNG only.');
      writeAtomic(path.join(shots, `${id}-${kind}`), img);
      a.shots[kind] = { at: now(), type };
      squad.changed(); squad.file.flush();
      return send(res, 200, { ok: true });
    }
    throw new Http(404, 'Not found.');
  }

  async function handle(req, res) {
    let url; try { url = new URL(req.url, 'http://hub'); } catch { throw new Http(400, 'Bad address.'); }
    const p = url.pathname.replace(/^\/hub(?=\/|$)/, '') || '/';
    if (p.startsWith('/agent/')) return agent(req, res, url, p);

    const get = req.method === 'GET' || req.method === 'HEAD';
    if (get && Object.hasOwn(files, p)) {
      const f = files[p], h = { 'Content-Type': f.type, ETag: f.tag, 'Cache-Control': 'no-cache' };
      if (req.headers['if-none-match'] === f.tag) { res.writeHead(304, { ...HEADERS, ...h }); return res.end(); }
      return send(res, 200, f.body, h);
    }
    if (!p.startsWith('/api/')) throw new Http(404, 'Not found.');

    const tailnet = isTailnet(req.headers), client = clientOf(req), jar = cookies(req), session = auth.session(jar[SID]);
    const renew = session ? { 'Set-Cookie': cookie(SID, jar[SID], 12 * 3600) } : {};

    if (req.method === 'GET') {
      if (p === '/api/me') return send(res, 200, session ? { signedIn: true, control: tailnet, user: session.name, repo: cfg.repoUrl ?? null } : { signedIn: false, control: false, ...auth.step(jar[TICKET], tailnet) }, renew);
      if (!session) throw new Http(401, 'Sign in first.');
      if (p === '/api/state') return send(res, 200, part({ tailnet, seq: Number(url.searchParams.get('since')) || 0 }), renew);
      if (p === '/api/live') {
        if (live.size >= 30) throw new Http(503, 'Too many pages are open.');
        res.writeHead(200, { ...HEADERS, 'Content-Type': 'text/event-stream', 'X-Accel-Buffering': 'no', ...renew });
        const c = { res, tailnet, sid: jar[SID], seq: Number(url.searchParams.get('since')) || 0 };
        res.write('retry: 3000\n\n');
        live.add(c); res.on('close', () => live.delete(c));
        return push(c);
      }
      if (p === '/api/notes') return send(res, 200, notes.index, renew);
      if (p === '/api/notes/search') return send(res, 200, { hits: notes.search(url.searchParams.get('q') ?? '') }, renew);
      if (p === '/api/note') {
        const want = url.searchParams.get('path'), n = okPath(want) && notes.get(want);
        if (!n) throw new Http(404, 'That note is not here any more.');
        return send(res, 200, n, renew);
      }
      const m = /^\/api\/shot\/([\w-]{1,20})\/(web|phone)$/.exec(p);
      if (m) {
        if (!tailnet) throw new Http(403, 'Screenshots show with Tailscale on.');
        const s = squad.d.accounts[m[1]]?.shots[m[2]];
        if (!s) throw new Http(404, 'No screenshot yet.');
        return send(res, 200, await fs.promises.readFile(path.join(shots, `${m[1]}-${m[2]}`)), { 'Content-Type': s.type });
      }
      throw new Http(404, 'Not found.');
    }
    if (req.method !== 'POST') throw new Http(405, 'Not allowed.');

    // Another site cannot set this header or fake its Origin.
    const from = req.headers['sec-fetch-site'];
    if (req.headers.origin !== origin || req.headers['x-hub'] !== '1' || (from && from !== 'same-origin')) throw new Http(403, 'That came from somewhere else.');

    if (p === '/api/login') {
      const b = await json(req, 4 * KB);
      const r = await auth.login({ user: b.user, password: b.password, tailnet, client });
      if (r.error) return send(res, 401, { error: r.error });
      return send(res, 200, auth.step(r.ticket, tailnet), { 'Set-Cookie': cookie(TICKET, r.ticket, 300) });
    }
    if (p === '/api/code') {
      const b = await json(req, 4 * KB);
      const r = auth.code({ ticket: jar[TICKET], code: b.code, tailnet, client });
      if (r.error) return send(res, 401, r);
      return send(res, 200, { ok: true }, { 'Set-Cookie': [cookie(SID, r.session, 12 * 3600), cookie(TICKET, '', 0)] });
    }
    if (!session) throw new Http(401, 'Sign in first.');
    if (p === '/api/logout') {
      auth.logout(jar[SID]);
      for (const c of live) if (c.sid === jar[SID]) push(c);
      return send(res, 200, { ok: true }, { 'Set-Cookie': cookie(SID, '', 0) });
    }
    if (!Object.hasOwn(CONTROLS, p)) throw new Http(404, 'Not found.');
    if (!tailnet) throw new Http(403, 'Turn on Tailscale to control things.');
    const out = CONTROLS[p](await json(req, 16 * KB));
    squad.file.flush();
    return send(res, 200, { ok: true, ...out }, renew);
  }

  const server = http.createServer({ headersTimeout: 10_000, requestTimeout: 30_000, keepAliveTimeout: 20_000, maxHeaderSize: 16 * KB }, (req, res) => {
    handle(req, res).catch((e) => {
      const status = e instanceof Http ? e.status : e instanceof Refused ? 409 : 500;
      if (status === 500) log(`error: ${e.stack}`); // never the request: it may hold a password
      if (res.headersSent) return res.destroy();
      send(res, status, { error: status === 500 ? 'Something went wrong here.' : e.message }, status === 413 ? { Connection: 'close' } : {});
    });
  });
  server.maxConnections = 300;
  const tick = () => { try { auth.tick(); squad.tick(); } catch (e) { log(`tick: ${e.stack}`); } };
  const beat = [setInterval(tick, 5000), setInterval(() => { for (const c of live) { c.res.write(': hi\n\n'); push(c); } }, 25_000)];
  return {
    server, auth, squad, tick,
    listen: () => new Promise((ok, bad) => server.once('error', bad).listen(cfg.port, '127.0.0.1', () => ok(server.address().port))),
    close: () => new Promise((ok) => { beat.forEach(clearInterval); clearTimeout(timer); auth.file.flush(); squad.file.flush(); server.close(ok); server.closeAllConnections(); }),
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const hub = createHub(JSON.parse(fs.readFileSync(process.env.SQUAD_HUB_CONFIG ?? 'config.json', 'utf8')));
  console.log(`Hub is up on 127.0.0.1:${await hub.listen()}`);
  for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => hub.close().then(() => process.exit(0)));
}
