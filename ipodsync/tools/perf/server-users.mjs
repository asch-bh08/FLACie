// How many people FLACie's own server carries at once, and what gives way first (4m8, second half). No browser. The local mock server only: no tool here holds
// the live website's address or a sign-in for it. Windows and Linux. About 4 minutes.
//   node server-users.mjs --dir <publish dir> [--items 13000] [--steps 1,5,10,20,40] [--seconds 25] [--nonstop 10,40] [--out file.json]
// One person: signs in, then opens a page or asks what the app asks, and its covers, then waits 1 to 3 s. --nonstop: the same without waiting, to find the edge.
// Stops by itself when the slowest tenth is over 3 s or anything is refused. Never more than 40. The processor beside each step is the whole PC's (the people and
// the mock music server run on it too) and the FLACie server's own, in cores.
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs'; import net from 'node:net'; import os from 'node:os'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { requireMock } from '../loadtest/require-mock.mjs';
const here = path.dirname(fileURLToPath(import.meta.url)), arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const DIR = arg('dir'), ITEMS = Number(arg('items', 13000)), SECONDS = Number(arg('seconds', 25)), nums = (t) => String(t).split(',').map(Number).filter((n) => n > 0 && n <= 40);
if (!DIR || !fs.existsSync(path.join(DIR, 'FLACie.Server.dll'))) { console.error('--dir <publish dir> is needed: dotnet publish ipodsync/src/FLACie.Server -c Release -o <dir>'); process.exit(2); }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), pick = (a) => a[Math.floor(Math.random() * a.length)];
const pct = (a, p) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return Math.round(s[Math.min(s.length - 1, Math.floor(s.length * p))]); };
const port = () => new Promise((ok) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); });
const up = async (u) => { for (let i = 0; i < 600; i++) { try { if ((await fetch(u)).ok) return; } catch { } await sleep(100); } throw new Error('not up ' + u); };
const MP = await port(), WP = await port(), MOCK = `http://127.0.0.1:${MP}`, WEB = `http://127.0.0.1:${WP}`, data = fs.mkdtempSync(path.join(os.tmpdir(), 'flacie-users-'));
const kids = []; process.on('exit', () => { for (const k of kids) try { k.kill('SIGKILL'); } catch { } }); process.on('SIGINT', () => process.exit(1));
const start = (cmd, args, cwd, env) => { const k = spawn(cmd, args, { cwd, env: { ...process.env, ...env }, stdio: 'ignore', windowsHide: true }); kids.push(k); return k; };
const mock = start(process.execPath, [path.join(here, '../loadtest/mock.mjs'), '--port', String(MP), '--host', '127.0.0.1', '--items', String(ITEMS), '--latency', '15', '--played', '400']);
await up(`${MOCK}/System/Info/Public`); await requireMock(MOCK);
const web = start('dotnet', ['FLACie.Server.dll'], DIR, { ASPNETCORE_URLS: WEB, ASPNETCORE_ENVIRONMENT: 'Production', FLACIE_JELLYFIN_URL: MOCK, FLACIE_JELLYFIN_INTERNAL_URL: MOCK, FLACIE_DATA: data,
  FLACIE_WEB_PLAYLISTS: 'off', FLACIE_RADIO_DIRECTORY: MOCK + '/__radio', FLACIE_CATALOG_REDIRECT: 'http://127.0.0.1:9', FLACIE_WHISPER_URL: 'http://127.0.0.1:9', FLACIE_DOWNLOADS: 'off', FLACIE_RATE_SCALE: '500',
  FLACIE_HUM_URL: 'off', FLACIE_CACHE_MIN_FREE_MB: '1', FLACIE_CACHE_MIN_FREE_PERCENT: '0' });
await up(`${WEB}/healthz`);
const used = (pid) => { try { if (process.platform === 'win32') return execFileSync('powershell', ['-NoProfile', '-Command', `$p = Get-Process -Id ${pid}; "$($p.TotalProcessorTime.TotalSeconds.ToString([cultureinfo]::InvariantCulture)) $($p.WorkingSet64)"`], { encoding: 'utf8', timeout: 20000 }).trim().split(' ').map(Number);
  const t = fs.readFileSync(`/proc/${pid}/stat`, 'utf8').replace(/^.*\) /, '').split(' '); return [(Number(t[11]) + Number(t[12])) / 100, Number(t[21]) * 4096]; } catch { return [NaN, NaN]; } };
const whole = () => os.cpus().reduce((a, c) => { const t = Object.values(c.times).reduce((x, y) => x + y, 0); return [a[0] + t - c.times.idle, a[1] + t]; }, [0, 0]);
const signIn = async () => { const r = await fetch(WEB + '/auth/jellyfin', { method: 'POST', redirect: 'manual', body: new URLSearchParams({ server: MOCK, user: 'tester', password: 'pw' }), signal: AbortSignal.timeout(20000) });
  const c = r.headers.getSetCookie().map((x) => x.split(';')[0]).join('; '); if (r.status >= 400 || !c) throw new Error('sign-in refused: ' + r.status); return c; };
const API = { Authorization: 'MediaBrowser Token="mock-token"', 'X-Emby-Token': 'mock-token' };
const THINGS = [['page', 'Home', '/'], ['page', 'Songs', '/songs'], ['page', 'Albums', '/albums'], ['page', 'Artists', '/artists'], ['page', 'Library', '/library'], ['page', 'Search', () => `/search?q=song%20${Math.floor(Math.random() * 900)}`],
  ['answer', 'recommend/home', '/api/recommend/home'], ['answer', 'playlists/rev', '/api/playlists/rev'], ['answer', 'made', '/api/made']];
const rows = [], covers = new Set(), first = await signIn();
const get = async (u, cookie) => { const r = await fetch(WEB + u, { redirect: 'manual', headers: { cookie, ...(u.startsWith('/api/') ? API : {}) }, signal: AbortSignal.timeout(20000) }); const b = Buffer.from(await r.arrayBuffer()); if (r.status !== 200) throw new Error('http ' + r.status); return b; };
for (let i = 0; i < 1500; i++) { const m = /([\d,]+)\s+songs/.exec(String(await get('/songs', first))); if (m && Number(m[1].replace(/,/g, '')) >= ITEMS) break; await sleep(200); }
for (const u of ['/', '/albums', '/artists']) for (const m of String(await get(u, first)).matchAll(/src="(\/?art\/[^"]+)"/g)) covers.add('/' + m[1].replace(/^\//, '').replaceAll('&amp;', '&'));
console.log(`library in; ${covers.size} covers to ask for; ${os.cpus().length} cores`); await sleep(8000);
const cookies = [first];
const step = async (n, nonstop) => {
  while (cookies.length < n) cookies.push(await signIn());
  const T = { page: [], answer: [], cover: [] }, by = {}, why = {}; let asked = 0, wrong = 0; const c0 = used(web.pid), w0 = whole(), t0 = performance.now(), until = t0 + SECONDS * 1000;
  const timed = async (kind, name, u, cookie) => { asked++; const t = performance.now(); try { await get(u, cookie); const ms = performance.now() - t; T[kind].push(ms); (by[name] ??= []).push(ms); } catch (e) { wrong++; const w = `${name}: ${e.cause?.code || e.message}`; why[w] = (why[w] || 0) + 1; } };
  await Promise.all(Array.from({ length: n }, async (_, i) => {
    if (!nonstop) await sleep(Math.random() * 2000);
    while (performance.now() < until && !wrong) {
      const [kind, name, u] = pick(THINGS); await timed(kind, name, typeof u === 'function' ? u() : u, cookies[i]);
      if (kind === 'page' && covers.size) await Promise.all(Array.from({ length: 6 }, () => timed('cover', 'cover', pick([...covers]), cookies[i])));
      if (!nonstop) await sleep(Math.min(1000 + Math.random() * 2000, Math.max(0, until - performance.now())));
    }
  }));
  const s = (performance.now() - t0) / 1000, c1 = used(web.pid), w1 = whole();
  const slowest = Object.entries(by).map(([k, v]) => [k, pct(v, .9)]).sort((a, b) => b[1] - a[1]).slice(0, 3);
  const r = { users: n, nonstop, page: [pct(T.page, .5), pct(T.page, .9)], answer: [pct(T.answer, .5), pct(T.answer, .9)], cover: [pct(T.cover, .5), pct(T.cover, .9)], slowest, perSecond: +(asked / s).toFixed(1), asked, wrong, why,
    pcCpu: Math.round(100 * (w1[0] - w0[0]) / (w1[1] - w0[1])), serverCores: +((c1[0] - c0[0]) / s).toFixed(2), serverMB: Math.round(c1[1] / 1048576) };
  rows.push(r); console.log(JSON.stringify(r)); return r;
};
try {
  for (const [list, nonstop] of [[nums(arg('steps', '1,5,10,20,40')), false], [nums(arg('nonstop', '10,40')), true]]) for (const n of list) {
    const r = await step(n, nonstop); const gone = r.wrong ? 'refused' : Math.max(r.page[1] ?? 0, r.answer[1] ?? 0, r.cover[1] ?? 0) > 3000 ? 'slowest tenth over 3 s' : '';
    if (gone) { console.log(`stopped at ${n}${nonstop ? ' without waiting' : ''}: ${gone}`); break; }
    await sleep(2000);
  }
} finally { web.kill(); mock.kill(); await sleep(800); try { fs.rmSync(data, { recursive: true, force: true }); } catch { } if (arg('out')) fs.writeFileSync(arg('out'), JSON.stringify(rows, null, 1)); }
process.exit(0);
