import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHub } from '../server.mjs';
import { sha256 } from '../lib/auth.mjs';
import { Squad } from '../lib/squad.mjs';
import { hotp, unbase32, STEP } from '../lib/totp.mjs';

export const T0 = Date.parse('2026-12-22T00:00:00Z'), MIN = 60_000;
export const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'hub-test-'));
export const TOKENS = { pc1: 'token-one-0123456789', pc2: 'token-two-0123456789' };
export const TAIL = { 'Tailscale-User-Login': 'someone@example.com', 'X-Forwarded-For': '100.64.0.9' };
export const PUBLIC = { 'Tailscale-Funnel-Request': '?1', 'X-Forwarded-For': '203.0.113.5' };
export const ORIGIN = 'https://hub.example';
export const codeAt = (secret, t) => hotp(unbase32(secret), Math.floor(t / STEP));

export async function fakeJellyfin() {
  const seen = { logins: 0, logouts: 0, headers: [] };
  const s = http.createServer(async (req, res) => {
    let b = ''; for await (const c of req) b += c;
    seen.headers.push(req.headers.authorization ?? '');
    if (req.url === '/Users/AuthenticateByName') {
      seen.logins++; const { Username, Pw } = JSON.parse(b);
      if (!/^MediaBrowser .*DeviceId="/.test(req.headers.authorization ?? '')) { res.writeHead(400); return res.end(); }
      const ok = (Username.toLowerCase() === 'owner' && Pw === 'right') || (Username === 'guest' && Pw === 'right');
      res.writeHead(ok ? 200 : 401, { 'Content-Type': 'application/json' });
      return res.end(ok ? JSON.stringify({ User: { Name: Username === 'guest' ? 'guest' : 'Owner' }, AccessToken: 'jellytoken' }) : '');
    }
    if (req.url === '/Sessions/Logout') seen.logouts++;
    res.writeHead(204); res.end();
  });
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${s.address().port}`, seen, close: () => new Promise((r) => { s.close(r); s.closeAllConnections(); }) };
}

export async function web(t, { dir = tmp(), clock = { t: T0 }, jelly, more = {} } = {}) {
  jelly ??= await fakeJellyfin();
  const logs = [];
  const hub = createHub({ port: 0, dataDir: dir, publicUrl: `${ORIGIN}/hub`, jellyfinUrl: jelly.url, allowedUsers: ['Owner'], singleFrom: '2027-01-05', ...more,
    hostTokenHashes: Object.fromEntries(Object.entries(TOKENS).map(([k, v]) => [k, sha256(v)])) }, { now: () => clock.t, padMs: 0, log: (m) => logs.push(m) });
  const base = `http://127.0.0.1:${await hub.listen()}`;
  t.after(async () => { await hub.close().catch(() => {}); await jelly.close().catch(() => {}); });
  const call = async (method, p, { body, headers = {}, raw } = {}) => {
    const r = await fetch(base + p, { method, headers, body: raw ?? (body === undefined ? undefined : JSON.stringify(body)) });
    const txt = await r.text(); let json = null; try { json = JSON.parse(txt); } catch { /* not JSON */ }
    return { status: r.status, json, txt, headers: r.headers, cookies: r.headers.getSetCookie() };
  };
  const post = (p, body, headers = {}, cookie = '') => call('POST', `/hub/api/${p}`, { body, headers: { 'Content-Type': 'application/json', Origin: ORIGIN, 'X-Hub': '1', ...(cookie && { Cookie: cookie }), ...headers } });
  const pick = (r, name) => r.cookies.find((c) => c.startsWith(`${name}=`))?.split(';')[0];
  const secret = () => hub.auth.d.users.owner?.secret;
  // Full sign-in; sets the code up the first time.
  const signIn = async (zone = TAIL) => {
    const a = await post('login', { user: 'owner', password: 'right' }, zone);
    if (a.status !== 200) return a;
    clock.t += STEP * 2;
    const b = await post('code', { code: codeAt(a.json.secret ?? secret(), clock.t) }, zone, pick(a, '__Secure-hub-step'));
    return pick(b, '__Secure-hub') ?? b;
  };
  const agent = (host, p, body, method = 'POST') => call(method, `/hub/agent/${p}`, { body, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${TOKENS[host]}` } });
  return { hub, base, call, post, pick, signIn, secret, agent, clock, dir, jelly, logs };
}

// Fake PCs and accounts on the rules alone.
export function squad({ dir = tmp(), clock = { t: T0 }, singleFrom } = {}) {
  const s = new Squad({ dataDir: dir, now: () => clock.t, ...(singleFrom && { singleFrom }) });
  const pcs = {};
  const w = {
    s, clock, dir, sent: [],
    add(id, state = 'idle', item = null, host = 'pc1', can = ['claude', 'phone', 'board']) {
      (pcs[host] ??= { can, accounts: {}, results: [], seen: new Set() }).accounts[id] = { id, label: id.toUpperCase(), state, item, task: null, branch: `squad/${id}`, lastActivity: new Date(clock.t).toISOString(), lastText: null, usage: { fiveHour: 1, weekly: 1, resetsAt: null } };
      return w;
    },
    set(id, state, item) { const a = Object.values(pcs).map((p) => p.accounts[id]).find(Boolean); a.state = state; if (item !== undefined) a.item = item; a.lastActivity = new Date(clock.t).toISOString(); return w; },
    // One sync of every PC (or one). Runs new commands the way the runner does and answers them next time.
    sync(host, { ack = true, fail = () => false } = {}) {
      const out = [];
      for (const [h, p] of Object.entries(pcs)) {
        if (host && h !== host) continue;
        const r = s.sync(h, { host: h, can: p.can, accounts: Object.values(p.accounts), results: ack ? p.results.splice(0) : [], events: [] });
        for (const c of r.commands) {
          out.push(c);
          if (p.seen.has(c.id)) continue;
          p.seen.add(c.id); w.sent.push(c);
          const a = p.accounts[c.account], bad = fail(c);
          if (!bad && a) {
            if (c.type === 'takeover') Object.assign(a, { state: 'working', item: c.item });
            if (c.type === 'stop' && a.state !== 'limit') a.state = 'stopped';
            if (['start', 'prompt', 'nudge'].includes(c.type) && ['stopped', 'idle'].includes(a.state)) a.state = 'working';
          }
          p.results.push({ id: c.id, ok: !bad, out: bad ? 'refused' : '' });
        }
      }
      return out;
    },
    run(n = 4) { for (let i = 0; i < n; i++) { clock.t += 5000; w.sync(); s.tick(); } return w; },
    got: (id, type) => w.sent.filter((c) => c.account === id && (!type || c.type === type)),
    acct: (id) => Object.values(pcs).map((p) => p.accounts[id]).find(Boolean),
  };
  return w;
}
