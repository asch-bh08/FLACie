// Sign-in: Jellyfin password, then an authenticator code. Lockouts, sessions and the "is this Tailscale" test live here.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { JsonFile, dict } from './store.mjs';
import { newSecret, verify } from './totp.mjs';
import { qr } from './qr.mjs';

export const sha256 = (s) => createHash('sha256').update(s).digest('hex');
const MIN = 60_000;
export const LOCK = 15 * MIN, TRIES = 5, SESSION = 12 * 60 * MIN, TICKET = 5 * MIN;
export const WRONG = 'That did not work. After 5 wrong tries, wait 15 minutes before trying again.';

// tailscale serve adds Tailscale-User-Login for tailnet visitors and drops any copy a visitor sends.
// Public (Funnel) requests carry Tailscale-Funnel-Request. Anything unclear counts as public.
export const isTailnet = (h) => !!h['tailscale-user-login'] && h['tailscale-funnel-request'] === undefined;

// The proxy adds the real address last. An IPv6 visitor owns a whole /64, so count that as one client.
export function clientOf(req) {
  const ip = String(req.headers['x-forwarded-for'] ?? '').split(',').pop().trim() || req.socket?.remoteAddress || 'unknown';
  if (!ip.includes(':') || ip.startsWith('::ffff:')) return ip.slice(0, 64);
  const [head, tail] = ip.toLowerCase().split('::');
  const a = head.split(':').filter(Boolean), b = (tail ?? '').split(':').filter(Boolean);
  const full = tail === undefined ? a : [...a, ...new Array(Math.max(0, 8 - a.length - b.length)).fill('0'), ...b];
  return full.slice(0, 4).join(':').slice(0, 64);
}

export function jellyfinCheck(base, log = () => {}) {
  const head = (token) => 'MediaBrowser Client="Hub", Device="Hub", DeviceId="squad-hub", Version="1.0"' + (token ? `, Token="${token}"` : '');
  // Resolves to the user's name, null for a wrong password; throws when Jellyfin cannot be reached.
  return async (Username, Pw) => {
    const url = base.replace(/\/+$/, '');
    const r = await fetch(`${url}/Users/AuthenticateByName`, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(8000),
      headers: { 'Content-Type': 'application/json', Authorization: head() }, body: JSON.stringify({ Username, Pw }),
    });
    if (r.status >= 500) throw new Error(`Jellyfin answered ${r.status}`);
    if (!r.ok) return null;
    const { User, AccessToken } = await r.json();
    if (/^[\w-]+$/.test(AccessToken ?? '')) {
      fetch(`${url}/Sessions/Logout`, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(8000), headers: { Authorization: head(AccessToken) } })
        .then((x) => x.body?.cancel()).catch(() => log('Could not end the Jellyfin session used to check a password.'));
    }
    return User?.Name ?? null;
  };
}

export class Auth {
  constructor({ dataDir, allowedUsers, checkPassword, now = Date.now, padMs = 700, log = () => {} }) {
    Object.assign(this, { checkPassword, now, padMs, log });
    this.allowed = new Set(allowedUsers.map((u) => u.toLowerCase()));
    this.file = new JsonFile(dataDir, 'auth.json', () => ({ users: {}, locks: {}, sessions: {}, tickets: {} }));
    for (const k of ['users', 'locks', 'sessions', 'tickets']) this.file.data[k] = dict(this.file.data[k]);
    this.busy = 0;
  }
  get d() { return this.file.data; }

  // ---- lockouts. A try is counted BEFORE it is checked, so many at once cannot slip through.
  keys(zone, user, client) { return [`${zone}|user|${user}`, `${zone}|client|${client}`]; }
  reserve(keys) {
    const now = this.now(), locks = this.d.locks;
    for (const k of Object.keys(locks)) if (locks[k].until <= now) delete locks[k];
    if (keys.some((k) => locks[k]?.n >= TRIES)) return false;
    for (const k of keys) {
      const l = locks[k] ??= { n: 0, until: 0 };
      l.n++; l.until = now + LOCK;
    }
    const all = Object.keys(locks);
    if (all.length > 5000) { // never drop a real user's count, only strangers'
      for (const k of all.slice(0, all.length - 5000)) if (!this.allowed.has(k.split('|user|')[1])) delete locks[k];
    }
    this.file.save();
    return true;
  }
  refund(keys) { for (const k of keys) if (this.d.locks[k] && --this.d.locks[k].n <= 0) delete this.d.locks[k]; this.file.save(); }
  clear(keys) { for (const k of keys) delete this.d.locks[k]; this.file.save(); }

  // ---- step 1
  async login({ user, password, tailnet, client }) {
    const start = performance.now();
    try { return await this.#login(String(user ?? '').trim().slice(0, 100), String(password ?? '').slice(0, 500), tailnet, client); } finally {
      const left = this.padMs - (performance.now() - start); // same wait for a name that exists and one that does not
      if (left > 0) await new Promise((r) => setTimeout(r, left));
    }
  }
  async #login(user, password, tailnet, client) {
    const name = user.toLowerCase(), zone = tailnet ? 'tailnet' : 'public', keys = this.keys(zone, name, client);
    if (!user || !password || this.busy >= 10 || !this.reserve(keys)) return { error: WRONG };
    let real = null;
    if (this.allowed.has(name)) {
      this.busy++;
      try { real = await this.checkPassword(user, password); } catch {
        this.log('Jellyfin could not be reached to check a sign-in.'); this.refund(keys); return { error: WRONG };
      } finally { this.busy--; }
    }
    if (real?.toLowerCase() !== name) return { error: WRONG };
    this.refund(keys); // only this try: earlier wrong ones still count until the code is right too
    const enrolled = !!this.d.users[name];
    if (!enrolled && !tailnet) return { error: 'Set up your code first: open this page on a device with Tailscale on.' };
    const id = randomBytes(32).toString('base64url');
    this.d.tickets[sha256(id)] = { name, zone, until: this.now() + TICKET, secret: enrolled ? null : newSecret() };
    this.file.save();
    return { ticket: id };
  }

  ticket(id, tailnet) {
    const t = id && this.d.tickets[sha256(id)];
    return t && t.until > this.now() && t.zone === (tailnet ? 'tailnet' : 'public') ? t : null;
  }
  // What the page shows for step 2. The secret only ever goes to a tailnet visitor.
  step(id, tailnet) {
    const t = this.ticket(id, tailnet);
    if (!t) return null;
    if (!t.secret || !tailnet) return { step: 'code' };
    const link = `otpauth://totp/${encodeURIComponent(`Hub:${t.name}`)}?secret=${t.secret}&issuer=Hub`;
    return { step: 'enrol', secret: t.secret, link, qr: qr(link) };
  }

  // ---- step 2
  code({ ticket: id, code, tailnet, client }) {
    const t = this.ticket(id, tailnet);
    if (!t) return { error: 'That took too long. Sign in again.', restart: true };
    const keys = this.keys(t.zone, t.name, client), user = this.d.users[t.name];
    if (t.secret && (user || !tailnet)) { delete this.d.tickets[sha256(id)]; this.file.save(); return { error: 'Sign in again.', restart: true }; }
    if (!this.reserve(keys)) return { error: WRONG };
    const step = verify(t.secret ?? user.secret, String(code ?? '').replace(/\s/g, ''), this.now(), user?.lastStep);
    if (step === null) return { error: WRONG };
    this.d.users[t.name] = { secret: t.secret ?? user.secret, lastStep: step };
    delete this.d.tickets[sha256(id)];
    const sid = randomBytes(32).toString('base64url');
    this.d.sessions[sha256(sid)] = { name: t.name, until: this.now() + SESSION };
    this.clear(keys);
    return { session: sid };
  }

  // ---- sessions
  session(id, slide = true) {
    const s = id && this.d.sessions[sha256(id)];
    if (!s || s.until <= this.now() || !this.allowed.has(s.name)) return null;
    if (slide) {
      const until = this.now() + SESSION;
      if (until - s.until > MIN) { s.until = until; this.file.touch(); }
    }
    return s;
  }
  logout(id) { if (id) { delete this.d.sessions[sha256(id)]; this.file.save(); } }
  tick() {
    const now = this.now();
    for (const m of [this.d.sessions, this.d.tickets, this.d.locks]) for (const k of Object.keys(m)) if (m[k].until <= now) { delete m[k]; this.file.touch(); }
    this.file.flush();
  }
}

// Which PC a bearer token belongs to. Looks at every host so the time taken says nothing.
export function hostOf(header, hashes) {
  const m = /^Bearer ([\x21-\x7e]{16,512})$/.exec(header ?? '');
  const got = Buffer.from(sha256(m ? m[1] : ''), 'hex');
  let host = null;
  for (const [name, hex] of Object.entries(hashes)) {
    const want = Buffer.from(String(hex), 'hex');
    if (want.length === 32 && timingSafeEqual(want, got) && m) host = name;
  }
  return host;
}
