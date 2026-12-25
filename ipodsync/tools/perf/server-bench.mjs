// What the server itself costs with a big library, no browser (3s4, 3y8): the first sync, a restart, its memory, and how fast its pages and the
// phone's questions are answered. Linux; the local mock server only.
//   node server-bench.mjs --dir <publish dir> [--items 30000] [--out x.json] [--quick] [--only regex]
// --quick: without the long waits (memory a minute later, a restart, idling), for a first look at the pages and the first sync; about a minute.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireMock } from '../loadtest/require-mock.mjs';
const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const ONLY = new RegExp(arg('only', '.'), 'i'), QUICK = process.argv.includes('--quick'), DIR = arg('dir'), ITEMS = Number(arg('items', 30000)), OUT = arg('out'), MP = 8396, WP = 5490, MOCK = `http://127.0.0.1:${MP}`, WEB = `http://127.0.0.1:${WP}`;
if (!DIR || !fs.existsSync(path.join(DIR, 'FLACie.Server.dll'))) { console.error('--dir <publish dir> is needed: dotnet publish ipodsync/src/FLACie.Server -c Release -o <dir>'); process.exit(2); }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), got = {};
const put = (k, v) => { got[k] = Math.round(v * 10) / 10; console.log(`${k}: ${got[k]}`); };
const median = (a) => [...a].sort((x, y) => x - y)[a.length >> 1];
const up = async (u) => { for (let i = 0; i < 1200; i++) { try { if ((await fetch(u)).ok) return; } catch { } await sleep(50); } throw new Error('not up ' + u); };
const cpu = (pid) => { const p = fs.readFileSync(`/proc/${pid}/stat`, 'utf8').replace(/^.*\) /, '').split(' '); return (Number(p[11]) + Number(p[12])) / 100; };
const mem = (pid, what = 'VmRSS') => Number(new RegExp(what + ':\\s+(\\d+)').exec(fs.readFileSync(`/proc/${pid}/status`, 'utf8'))[1]) / 1024;
const data = fs.mkdtempSync('/tmp/flacie-bench-');
const mock = spawn('node', [path.join(here, '../loadtest/mock.mjs'), '--port', MP, '--host', '127.0.0.1', '--items', ITEMS, '--latency', '15', '--played', '400'].map(String), { stdio: 'ignore' });
await up(`${MOCK}/System/Info/Public`); await requireMock(MOCK);
const env = { ...process.env, ASPNETCORE_URLS: WEB, ASPNETCORE_ENVIRONMENT: 'Production', FLACIE_JELLYFIN_URL: MOCK, FLACIE_JELLYFIN_INTERNAL_URL: MOCK, FLACIE_DATA: data, FLACIE_WEB_PLAYLISTS: 'off',
  FLACIE_RADIO_DIRECTORY: MOCK + '/__radio', FLACIE_CATALOG_REDIRECT: 'http://127.0.0.1:8397', FLACIE_WHISPER_URL: 'http://127.0.0.1:8398', FLACIE_DOWNLOADS: 'off', FLACIE_RATE_SCALE: '500', FLACIE_HUM_URL: 'off',
  FLACIE_CACHE_MIN_FREE_MB: '1', FLACIE_CACHE_MIN_FREE_PERCENT: '0' };
const start = async () => { const w = spawn('dotnet', ['FLACie.Server.dll'], { cwd: DIR, env, stdio: 'ignore' }); await up(`${WEB}/healthz`); return w; };
let web = await start(), cookie = '';
const ask = (u, o = {}) => fetch(WEB + u, { redirect: 'manual', ...o, headers: { cookie, ...(o.headers ?? {}) } });
const signIn = async () => { const r = await fetch(WEB + '/auth/jellyfin', { method: 'POST', redirect: 'manual', body: new URLSearchParams({ server: MOCK, user: 'tester', password: 'pw' }) }); cookie = r.headers.getSetCookie().map((c) => c.split(';')[0]).join('; '); if (!cookie.includes('flacie=')) throw new Error('not signed in'); };
const whole = async () => { for (let i = 0; i < 1500; i++) { const m = /([\d,]+)\s+songs/.exec(await (await ask('/songs')).text()); if (m && Number(m[1].replace(/,/g, '')) >= ITEMS) return; await sleep(200); } throw new Error('the library never came'); };
try {
  const t0 = Date.now(), c0 = cpu(web.pid); await signIn(); await whole();
  put('first sync, whole library in (ms)', Date.now() - t0); await sleep(QUICK ? 4000 : 12000); put('first sync, processor (s)', cpu(web.pid) - c0); put('memory at its highest, first sync (MB)', mem(web.pid, 'VmHWM')); put('memory after it (MB)', mem(web.pid));
  const api = { Authorization: 'MediaBrowser Token="mock-token"', 'X-Emby-Token': 'mock-token' };
  const things = { Home: ['/'], Songs: ['/songs'], Albums: ['/albums'], Artists: ['/artists'], Library: ['/library'], Radio: ['/radio'], Playlists: ['/playlists'], Search: ['/search?q=song%205'], 'Search, other words each time': [(i) => `/search?q=${['song', 'artist', 'album'][i % 3]}%20${37 + i * 41}`], 'Search, nothing found, other words each time': [(i) => `/search?q=zzqq${String.fromCharCode(97 + i)}w`], Settings: ['/settings'],
    'api/playlists/rev': ['/api/playlists/rev', { headers: api }], 'api/made': ['/api/made', { headers: api }], 'api/recommend/next': ['/api/recommend/next', { headers: api }], 'api/recommend/home': ['/api/recommend/home', { headers: api }],  'api/recommend/mixes': ['/api/recommend/mixes', { headers: api }], 'api/audiofacts': ['/api/audiofacts', { headers: api }],
    'api/library/fixes': ['/api/library/fixes', { headers: api }], 'api/stations': ['/api/stations', { headers: api }], 'api/people': ['/api/people', { headers: api }], 'api/downloads': ['/api/downloads', { headers: api }] };
  for (const [name, [u, o]] of Object.entries(things).filter(([n]) => ONLY.test(n))) {
    const t = []; let code = 0, size = 0;
    for (let i = 0; i < 13; i++) { const a = performance.now(); const r = await ask(typeof u === 'function' ? u(i) : u, o); size = (await r.arrayBuffer()).byteLength; code = r.status; t.push(performance.now() - a); }
    put(`${name}, first (ms)`, t[0]); put(`${name} (ms) [${code}, ${Math.round(size / 1024)} KB]`, median(t.slice(1)));
  }
  await sleep(4000); put("memory after the pages (MB)", mem(web.pid));
  if (!QUICK) {
  await sleep(76000); put("memory a minute later (MB)", mem(web.pid));
  const c1 = cpu(web.pid); await sleep(10000); put('processor with nobody on it (% of a core)', (cpu(web.pid) - c1) * 10);
  web.kill(); await new Promise((r) => web.once('exit', r)); web = await start(); const t1 = Date.now(); await whole(); put('restart, whole library in (ms)', Date.now() - t1);
  await sleep(15000); put('memory after a restart (MB)', mem(web.pid)); put('processor for a restart (s)', cpu(web.pid));
  }
} finally { web.kill(); mock.kill(); await sleep(500); fs.rmSync(data, { recursive: true, force: true }); if (OUT) fs.writeFileSync(OUT, JSON.stringify(got, null, 1)); }
