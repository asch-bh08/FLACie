// The Hub: one small web service. Rules live in lib/squad.mjs, sign-in in lib/auth.mjs; this file is routes and permissions.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Auth, clientOf, hostOf, isTailnet, jellyfinCheck, sha256 } from './lib/auth.mjs';
import { Refused, Squad } from './lib/squad.mjs';
import { Notes, okPath } from './lib/notes.mjs';
import { Jarvis } from './lib/jarvis.mjs';
import { Picks } from './lib/picks.mjs';
import { Chats } from './lib/chats.mjs';
import { Machines } from './lib/machines.mjs'; import { Balance } from './lib/balance.mjs';
import { pcName } from './public/people.js';
import { Report } from './lib/report.mjs';
import { Review } from './lib/review.mjs';
import { Said } from './lib/said.mjs';
import { Flow } from './lib/flow.mjs';
import { KINDS, Screens } from './lib/screens.mjs';
import { Mockups, SANDBOX } from './lib/mockups.mjs';
import { Progress } from './lib/progress.mjs';
import { Sitrep, isSitrep } from './lib/sitrep.mjs';
import { Tools } from './lib/tools.mjs';
import { writeAtomic } from './lib/store.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const KB = 1024, STATIC = { '/': 'index.html', ...Object.fromEntries(['app.js', 'ui.js', 'brain.js', 'graph.js', 'md.js', 'links.js', 'write.js', 'jarvis.js', 'picks.js', 'people.js', 'chat.js', 'code.js', 'report.js', 'review.js', 'machines.js', 'tasks.js', 'progress.js', 'sitrep.js', 'tools.js', 'views.js', 'clip.html', 'clip.js', 'clip-find.js', 'clip.css', 'app.css', 'chat.css', 'logo.png', 'fonts/archivo.woff2', 'fonts/dmmono.woff2', 'fonts/serif.woff2', 'fonts/serif-italic.woff2'].map((f) => [`/${f}`, f])) };
const MIME = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', png: 'image/png', woff2: 'font/woff2', bin: 'application/octet-stream' };
const HEADERS = {
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; font-src 'self'; connect-src 'self'; media-src 'self' blob:; frame-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer', 'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin', 'Permissions-Policy': 'camera=(), microphone=(self), geolocation=()', 'Cache-Control': 'no-store',
};
// A mockup is a page of its own: no origin, no network, and only the Hub may show it.
const MOCKUP = { ...Object.fromEntries(Object.entries(HEADERS).filter(([k]) => !k.startsWith('Cross-Origin-Opener'))), 'Content-Security-Policy': `${SANDBOX}; frame-ancestors 'self'`, 'X-Frame-Options': 'SAMEORIGIN', 'Permissions-Policy': 'camera=(), microphone=(), geolocation=()' };
const SID = '__Secure-hub', TICKET = '__Secure-hub-step';

const picture = (img) => (img.subarray(0, 3).equals(Buffer.from([255, 216, 255])) ? 'image/jpeg' : img.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ? 'image/png' : null);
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
  squad.onNote = (cmd, ok, out) => notes.answered(cmd, ok, out);
  const jarvis = new Jarvis({ squad, dataDir: cfg.dataDir, whisperUrl: cfg.whisperUrl, kokoroUrl: cfg.kokoroUrl, voice: cfg.jarvisVoice, now, log });
  const screens = new Screens(now), mockups = new Mockups(cfg.dataDir, now);
  const picks = new Picks({ squad, dataDir: cfg.dataDir, mockups, now });
  const progress = new Progress({ squad, dataDir: cfg.dataDir }), sitrep = new Sitrep({ squad, dataDir: cfg.dataDir, now });
  const chats = new Chats(squad, now), said = new Said({ squad, dataDir: cfg.dataDir, now });
  // Whatever the owner writes in one of the Hub's boxes is for every account to know, not only the one it went to.
  const heard = (where, to, text, does, item) => { const r = does(); if (typeof text === 'string' && text.trim()) said.add({ where, to, text, item }); return r; };
  const machines = new Machines(squad, now), report = new Report({ squad, dataDir: cfg.dataDir, now }), review = new Review({ squad, report, dataDir: cfg.dataDir, now }), flow = new Flow({ squad, dataDir: cfg.dataDir, now });
  const balance = new Balance({ squad, machines, now });
  const tools = new Tools({ squad, flow, dataDir: cfg.dataDir, now });
  jarvis.away = () => report.words(); jarvis.finished = () => report.finished(); jarvis.outs = (from) => report.outs(from); jarvis.picks = () => picks.view();
  jarvis.newest = (id) => chats.open.get(id)?.items.findLast((x) => x.who === 'claude' && !x.sub)?.text;
  squad.sizes = (h) => { const v = machines.all.get(h)?.v; return { name: pcName(h), cores: v?.cpu.cores, gb: v?.mem && Math.round(v.mem.totalMb / 1024) }; };
  // every PC the accounts can work on, also one that is off
  const places = () => Object.entries(squad.d.hosts).filter(([, h]) => h.can.includes('claude')).map(([host, h]) => ({ host, off: now() - h.seen >= 60_000, rest: !!h.rest })).sort((a, b) => (a.host < b.host ? -1 : 1));
  jarvis.busy = () => machines.view().filter((m) => !m.off).flatMap((m) => m.warn.map((w) => `${m.name}: ${w}`));
  const sharers = () => Object.entries(squad.d.hosts).filter(([, h]) => h.can.includes('screens') && now() - h.seen < 60_000).map(([k]) => k);
  const pcs = () => Object.entries(squad.d.hosts).map(([host, h]) => ({ host, name: pcName(host), on: now() - h.seen < 60_000, share: h.can.includes('screens'), phone: h.can.includes('phone') }));
  const shots = path.join(cfg.dataDir, 'shots');
  fs.mkdirSync(shots, { recursive: true, mode: 0o700 });
  const has = (f) => fs.existsSync(path.join(HERE, 'public', f)), extra = ['brain3d.js', 'brain3d.css', ...(has('vendor') ? fs.readdirSync(path.join(HERE, 'public', 'vendor')).filter((f) => /^[\w.-]+\.(js|bin)$/.test(f)).map((f) => `vendor/${f}`) : [])].filter(has); // the 3D brain and its library: the page does without when they are missing
  const files = Object.fromEntries([...Object.entries(STATIC), ...extra.map((f) => [`/${f}`, f])].map(([url, f]) => {
    const body = fs.readFileSync(path.join(HERE, 'public', f));
    return [url, { body, type: MIME[f.split('.').pop()], tag: `"${sha256(body).slice(0, 16)}"` }];
  }));
  // which version of the page this is: an open tab that hears another one loads it by itself (4o3)
  const page = sha256(Object.entries(files).map(([url, f]) => url + f.tag).join()).slice(0, 12);
  // the demo of FLACie and the list of its features (squad/demo) is a page of its own: a change in it does not reload the open Hub pages
  const DEMO = path.join(HERE, '..', 'demo'), shown = ['index.html', 'demo.css', 'demo.js', 'features.js', 'logo.png', ...['archivo', 'dmmono', 'serif', 'serif-italic'].map((f) => `fonts/${f}.woff2`)];
  if (fs.existsSync(DEMO)) for (const f of shown) { const body = fs.readFileSync(path.join(DEMO, f)); files[f === 'index.html' ? '/demo/' : `/demo/${f}`] = { body, type: MIME[f.split('.').pop()], tag: `"${sha256(body).slice(0, 16)}"` }; }

  // ---------- live updates: each open page gets only the parts that changed for it
  const live = new Set();
  let timer = null;
  const part = (c) => {
    const out = {}, state = JSON.stringify({ ...squad.view(c.tailnet), notesAt: notes.stamp }), board = JSON.stringify(squad.boardView());
    if (state !== c.state) { c.state = state; out.state = JSON.parse(state); }
    if (board !== c.board) { c.board = board; out.board = JSON.parse(board); }
    if (c.page !== page) out.page = c.page = page;
    const measured = JSON.stringify(progress.view()); if (measured !== c.progress) { c.progress = measured; out.progress = JSON.parse(measured); }
    if (c.tailnet) for (const [k, v] of [['jarvis', jarvis.view()], ['picks', picks.view()], ['review', review.view()], ['said', said.view()], ['flow', flow.view()], ['tools', tools.view()], ['screens', screens.view(pcs())], ['chats', chats.view()], ['machines', machines.view()], ['places', places()], ['report', report.d.n], ['sitrep', sitrep.view()], ['mockups', picks.shown().at]]) { const j = JSON.stringify(v); if (j !== c[k]) { c[k] = j; out[k] = v; } }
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
  squad.onChange = screens.onChange = () => { if (live.size) timer ??= setTimeout(() => { timer = null; for (const c of live) push(c); }, 250); };

  // ---------- requests
  const send = (res, status, body, extra = {}) => {
    const buf = Buffer.isBuffer(body) ? body : Buffer.from(JSON.stringify(body));
    res.writeHead(status, { ...HEADERS, 'Content-Type': 'application/json', ...extra, 'Content-Length': buf.length });
    res.end(buf);
  };
  const read = async (req, max) => {
    if (Number(req.headers['content-length'] ?? 0) > max) { // let it finish sending (thrown away, 3 s at most), or it sees a broken line instead of this answer
      await new Promise((ok) => { const t = setTimeout(ok, 3000); for (const n of ['end', 'close', 'error']) req.once(n, () => { clearTimeout(t); ok(); }); req.resume(); });
      throw new Http(413, 'Too big.');
    }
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
    '/api/move': (b) => squad.move(b.account, b.pc),
    '/api/pin': (b) => balance.pin(b.account, b.on === true),
    '/api/work-on': (b) => squad.workOn({ pcs: b.pcs, count: b.count }),
    '/api/rest': (b) => squad.rest(b.pc, b.on === true),
    '/api/prompt': (b) => heard('the Hub', b.all === true ? 'everyone' : [b.accounts].flat().join(', '), b.text, () => squad.ask(which(b), b.text)),
    '/api/mode': (b) => squad.setMode(b.mode),
    '/api/board': (b) => squad.edit(b),
    '/api/tool': (b) => tools.start(b),
    '/api/shot': (b) => squad.shot(b.account, b.kind, b.page),
    '/api/note-save': (b) => notes.save(b, (edit) => squad.saveNote(edit)),
    '/api/note-forget': (b) => notes.forget(b.path),
    '/api/seen': (b) => report.seen(b),
    '/api/chat': (b, sid) => chats.look(sid, b),
    '/api/review': (b) => heard('the Review page', b.to ?? review.view().find((x) => x.id === b.id)?.by ?? null, b.note, () => review.answer(b), b.id),
    '/api/review-pic': (b) => { const img = Buffer.from(typeof b.data === 'string' ? b.data : '', 'base64'), type = picture(img); if (!type) throw new Http(415, 'JPEG or PNG only.'); if (img.length > 1400 * KB) throw new Http(413, 'That picture is too big.'); return review.add(img, type); },
    '/api/pick': (b) => picks.answer(b),
    '/api/pick-draft': (b) => picks.draft(b),
    '/api/tell': (b) => heard('a chat on the Hub', b.account, b.text, () => squad.tell(b.account, b.text)),
    '/api/untell': (b) => squad.untell(b.id),
    '/api/tap': (b) => jarvis.tap(b),
    '/api/unwatch': (b) => jarvis.unwatch(b),
    '/api/heard': (b) => jarvis.gotIt(b),
    '/api/ask': (b) => jarvis.ask(b.text),
    '/api/order': (b) => jarvis.sendOrder(b.id, b.n),
    '/api/forget': () => jarvis.clear(),
    '/api/watch': (b, sid) => { screens.watch(sid, b.on === true, typeof b.host === 'string' && Object.hasOwn(squad.d.hosts, b.host) ? b.host : null); return { screens: screens.view(pcs()) }; },
    '/api/say': async (b) => ({ raw: await jarvis.say(b.id, b.part === 0 || b.part === 1 ? b.part : undefined), type: 'audio/mpeg' }),
    '/api/hear': (b) => jarvis.hear(b.audio, b.type),
  };
  const BODY = { '/api/review': 64 * KB, '/api/review-pic': 2048 * KB, '/api/note-save': 1300 * KB, '/api/pick': 64 * KB, '/api/pick-draft': 64 * KB }; // 200 KB of text can be longer once it is written as JSON
  const AUDIO = /^audio\/(webm|ogg|mp4|mpeg|wav|aac|x-m4a)\b/;

  async function agent(req, res, url, p) {
    const host = hostOf(req.headers.authorization, hashes);
    if (!host) throw new Http(401, 'Unknown PC.');
    if (p === '/agent/sync' && req.method === 'POST') {
      const b = await json(req, 512 * KB);
      if (b.host !== undefined && b.host !== host) throw new Http(403, 'That token belongs to another PC.');
      const out = squad.sync(host, b);
      machines.put(host, b.machine); flow.work(host, b.accounts); if (b.runs !== undefined && squad.d.hosts[host]?.can.includes('board')) flow.setRuns(b.runs);
      tools.setReady(host, b.ready); tools.look(); squad.file.flush(); // saved before the PC hears about it, so a crash cannot offer the same item again
      const watch = screens.asks(host, sharers()), talks = chats.asks(host), chosen = picks.answers();
      if (chosen.length) squad.onChange(); // "on its way" can turn into "sent" now
      return send(res, 200, { ...out, picks: chosen, said: said.out(), ...(watch.length && { watch }), ...(talks.length && { chats: talks }) });
    }
    if (p === '/agent/said' && req.method === 'POST') { // the owner said it in a chat on that PC
      const b = await json(req, 64 * KB), a = Object.hasOwn(squad.d.accounts, b.account ?? '') && squad.d.accounts[b.account].host === host ? b.account : null;
      if (Array.isArray(b.pages)) review.hold(b.pages.map(String));
      return send(res, 200, said.add({ where: a ? `chat ${a}` : 'the managing chat', to: a, item: b.item, text: b.text, means: b.means }));
    }
    if (p === '/agent/board' && req.method === 'POST') {
      let b; try { b = JSON.parse((await read(req, 1024 * KB)).toString('utf8')); } catch (e) { throw e instanceof Http ? e : new Http(400, 'Not JSON.'); }
      squad.setBoard(host, b); picks.set(b.picks); review.setPages(b.pages); review.setNames(b.names); progress.set(b.progress); progress.file.flush(); squad.file.flush(); picks.file.flush();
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
    if (p === '/agent/chat' && req.method === 'POST') {
      const id = url.searchParams.get('account');
      if (!Object.hasOwn(squad.d.accounts, id ?? '') || squad.d.accounts[id].host !== host) throw new Http(403, 'Not an account of this PC.');
      let b; try { b = JSON.parse((await read(req, 6144 * KB)).toString('utf8')); } catch (e) { throw e instanceof Http ? e : new Http(400, 'Not JSON.'); }
      const kept = chats.put(id, b);
      if (kept === null) throw new Http(400, 'Not a chat.');
      return send(res, 200, { ok: true, kept });
    }
    if (p === '/agent/mockups' && req.method === 'POST') {
      if (!squad.d.hosts[host]?.can.includes('board')) throw new Http(403, 'This PC does not keep the mockups.');
      let b; try { b = JSON.parse((await read(req, 26 * 1024 * KB)).toString('utf8')); } catch (e) { throw e instanceof Http ? e : new Http(400, 'Not JSON.'); }
      const kept = mockups.set(b);
      if (kept === null) throw new Http(400, 'Not a list of mockups.');
      squad.onChange();
      return send(res, 200, { ok: true, kept });
    }
    if (p === '/agent/screen' && req.method === 'PUT') {
      const kind = url.searchParams.get('kind');
      if (!KINDS.includes(kind) || !screens.asks(host, sharers()).includes(kind)) throw new Http(409, 'Nobody is watching.');
      const img = await read(req, 1024 * KB);
      if (!img.subarray(0, 3).equals(Buffer.from([255, 216, 255]))) throw new Http(415, 'JPEG only.');
      if (!screens.put(host, sharers(), kind, img)) throw new Http(409, 'Nobody is watching.');
      return send(res, 200, { ok: true });
    }
    if (p === '/agent/change' && req.method === 'PUT') { // a before or after picture for the report
      const q = Object.fromEntries(['account', 'item', 'kind', 'name', 'side'].map((k) => [k, url.searchParams.get(k)]));
      if (!Object.hasOwn(squad.d.accounts, q.account ?? '') || squad.d.accounts[q.account].host !== host) throw new Http(403, 'Not an account of this PC.');
      const img = await read(req, 1024 * KB), type = picture(img);
      if (!type) throw new Http(415, 'JPEG or PNG only.');
      if (isSitrep(q.name)) { sitrep.put({ ...q, type, img }); return send(res, 200, { ok: true }); } // the Sit rep page's own, never in Review
      report.put({ ...q, type, img }); report.file.flush();
      return send(res, 200, { ok: true });
    }
    if (p === '/agent/tool-pic' && req.method === 'PUT') { // a picture the owner asked for in Tools
      const img = await read(req, 2048 * KB); if (picture(img) !== 'image/jpeg') throw new Http(415, 'JPEG only.');
      if (!tools.put(host, url.searchParams.get('id'), img)) throw new Http(409, 'Nobody asked for that picture.'); return send(res, 200, { ok: true });
    }
    if (p === '/agent/owner-pic' && req.method === 'GET') { // a screenshot of the owner's, for the chat it was sent to
      const x = review.picFor(host, url.searchParams.get('id')); if (!x) throw new Http(404, 'Not for this PC.');
      return send(res, 200, x.img, { 'Content-Type': x.type });
    }
    if (p === '/agent/shot' && req.method === 'GET') { // a picture another PC took for this one's account
      const id = url.searchParams.get('account'), kind = url.searchParams.get('kind'), a = squad.d.accounts[id];
      if (!a || a.host !== host || !['web', 'phone'].includes(kind)) throw new Http(403, 'Not an account of this PC.');
      const s = a.shots[kind];
      if (!s || s.at <= (Number(url.searchParams.get('since')) || 0)) throw new Http(404, 'Not yet.');
      return send(res, 200, await fs.promises.readFile(path.join(shots, `${id}-${kind}`)), { 'Content-Type': s.type });
    }
    if (p === '/agent/shot' && req.method === 'PUT') {
      const id = url.searchParams.get('account'), kind = url.searchParams.get('kind'), a = squad.d.accounts[id];
      if (!squad.mayShoot(host, id, kind)) throw new Http(403, 'Not an account of this PC.');
      const img = await read(req, 1024 * KB);
      const type = picture(img);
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
      const f = files[p], h = { 'Content-Type': f.type, ETag: f.tag, 'Cache-Control': p.startsWith('/vendor/') ? 'private, max-age=604800' : 'no-cache' };
      if (req.headers['if-none-match'] === f.tag) { res.writeHead(304, { ...HEADERS, ...h }); return res.end(); }
      return send(res, 200, f.body, h);
    }
    if (!p.startsWith('/api/')) throw new Http(404, 'Not found.');

    const tailnet = isTailnet(req.headers), client = clientOf(req), jar = cookies(req), session = auth.session(jar[SID]);
    const renew = session ? { 'Set-Cookie': cookie(SID, jar[SID], 12 * 3600) } : {};

    if (req.method === 'GET') {
      if (p === '/api/me') return send(res, 200, session ? { signedIn: true, control: tailnet, user: session.name, repo: cfg.repoUrl ?? null, branch: cfg.repoBranch ?? null } : { signedIn: false, control: false, ...auth.step(jar[TICKET], tailnet) }, renew);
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
      if (p === '/api/notes') return send(res, 200, notes.side(tailnet).index, renew);
      if (p === '/api/notes/search') return send(res, 200, { hits: notes.search(url.searchParams.get('q') ?? '', tailnet) }, renew);
      if (p === '/api/note') {
        const want = url.searchParams.get('path'), n = okPath(want) && notes.get(want, tailnet);
        if (!n) throw new Http(404, 'That note is not here any more.');
        return send(res, 200, n, renew);
      }
      if (p === '/api/mockups' || p.startsWith('/api/mockup/') || p.startsWith('/api/screen/')) {
        if (!tailnet) throw new Http(403, 'This shows with Tailscale on.');
        if (p === '/api/mockups') return send(res, 200, picks.shown(), renew);
        const at = p.lastIndexOf('/') + 1, what = p.slice(at), screen = p.startsWith('/api/screen/');
        const body = screen ? KINDS.includes(what) && screens.get(p.slice('/api/screen/'.length, at - 1), what)?.img : mockups.read(what);
        if (!body) throw new Http(404, 'Nothing here right now.');
        if (screen) return send(res, 200, body, { 'Content-Type': 'image/jpeg' });
        res.writeHead(200, { ...MOCKUP, 'Content-Type': 'text/html; charset=utf-8', 'Content-Length': body.length });
        return res.end(body);
      }
      if (p.startsWith('/api/tool-pic/')) { if (!tailnet) throw new Http(403, 'This shows with Tailscale on.'); const img = tools.pic(p.slice(14)); if (!img) throw new Http(404, 'Nothing here any more.'); return send(res, 200, img, { 'Content-Type': 'image/jpeg' }); }
      if (p.startsWith('/api/sitrep-pic/')) { if (!tailnet) throw new Http(403, 'This shows with Tailscale on.'); const x = sitrep.pic(p.slice(16)); if (!x) throw new Http(404, 'Nothing here any more.'); return send(res, 200, x.img, { 'Content-Type': x.type }); }
      if (p === '/api/changes') { if (!tailnet) throw new Http(403, 'This shows with Tailscale on.'); return send(res, 200, report.pairs(url.searchParams.get('account'), url.searchParams.get('item')), renew); }
      if (p === '/api/report' || p.startsWith('/api/change/') || p.startsWith('/api/review-pic/')) {
        if (!tailnet) throw new Http(403, 'This shows with Tailscale on.');
        const out = p === '/api/report' ? report.view(Number(url.searchParams.get('back')) || 0) : p.startsWith('/api/review-pic/') ? review.pic(p.slice(16)) : report.pic(p.slice(12));
        if (!out) throw new Http(404, 'Nothing here any more.');
        return out.img ? send(res, 200, out.img, { 'Content-Type': out.type }) : send(res, 200, out, renew);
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
      auth.logout(jar[SID]); chats.leave(jar[SID]); screens.watch(jar[SID], false);
      for (const c of live) if (c.sid === jar[SID]) push(c);
      return send(res, 200, { ok: true }, { 'Set-Cookie': cookie(SID, '', 0) });
    }
    if (!Object.hasOwn(CONTROLS, p)) throw new Http(404, 'Not found.');
    if (!tailnet) throw new Http(403, 'Turn on Tailscale to control things.');
    let b;
    if (p === '/api/hear') {
      const type = (req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase();
      if (!AUDIO.test(type)) throw new Http(415, 'Sound only.');
      b = { type, audio: await read(req, 2048 * KB) };
    } else b = await json(req, BODY[p] ?? 16 * KB);
    const out = await CONTROLS[p](b, jar[SID]);
    squad.file.flush(); jarvis.file.flush(); picks.file.flush(); report.file.flush(); review.file.flush();
    if (out?.raw) return send(res, 200, out.raw, { 'Content-Type': out.type, ...renew });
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
  const tick = () => { try { auth.tick(); balance.tick(); squad.tick(); jarvis.tick(); picks.tick(); chats.tick(); machines.tick(); report.tick(); review.tick(); said.tick(); flow.tick(); screens.tick(); } catch (e) { log(`tick: ${e.stack}`); } };
  const beat = [setInterval(tick, 5000), setInterval(() => { for (const c of live) { c.res.write(': hi\n\n'); push(c); } }, 25_000)];
  return {
    server, auth, squad, notes, jarvis, screens, picks, chats, machines, report, flow, tick,
    listen: () => new Promise((ok, bad) => server.once('error', bad).listen(cfg.port, '127.0.0.1', () => ok(server.address().port))),
    close: () => new Promise((ok) => { beat.forEach(clearInterval); clearTimeout(timer); auth.file.flush(); squad.file.flush(); jarvis.file.flush(); picks.file.flush(); report.file.flush(); review.file.flush(); flow.file.flush(); server.close(ok); server.closeAllConnections(); }),
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const hub = createHub(JSON.parse(fs.readFileSync(process.env.SQUAD_HUB_CONFIG ?? 'config.json', 'utf8')));
  console.log(`Hub is up on 127.0.0.1:${await hub.listen()}`);
  for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => hub.close().then(() => process.exit(0)));
}
