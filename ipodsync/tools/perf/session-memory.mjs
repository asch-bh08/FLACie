// What one open page costs the server in memory, and whether it is given back when the page goes (4i2, 24 Dec). No browser: it speaks the page's own live
// connection. Linux; the local mock server only.
//   node session-memory.mjs --dir <publish dir> [--items 30000] [--open 40] [--rounds 3] [--page /] [--dump <gcdump tool>] [--dump-to x] [--out x.json]
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireMock } from '../loadtest/require-mock.mjs';
const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const DIR = arg('dir'), ITEMS = Number(arg('items', 30000)), OPEN = Number(arg('open', 40)), ROUNDS = Number(arg('rounds', 3)), PAGE = arg('page', '/'), DUMP = arg('dump'), TO = arg('dump-to', '/tmp/flacie'), OUT = arg('out');
const MP = 8386, WP = 5480, MOCK = `http://127.0.0.1:${MP}`, WEB = `http://127.0.0.1:${WP}`, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
if (!DIR || !fs.existsSync(path.join(DIR, 'FLACie.Server.dll'))) { console.error('--dir <publish dir> is needed'); process.exit(2); }

// ---- just enough MessagePack for the live connection ----
const pack = (v) => {
  if (v === null || v === undefined) return Buffer.from([0xc0]);
  if (v === true || v === false) return Buffer.from([v ? 0xc3 : 0xc2]);
  if (typeof v === 'number') { if (v >= 0 && v < 128) return Buffer.from([v]); const b = Buffer.alloc(9); b[0] = 0xd3; b.writeBigInt64BE(BigInt(v), 1); return b; }
  if (typeof v === 'string') { const s = Buffer.from(v), h = Buffer.alloc(5); h[0] = 0xdb; h.writeUInt32BE(s.length, 1); return Buffer.concat([h, s]); }
  if (Array.isArray(v)) { const h = Buffer.alloc(5); h[0] = 0xdd; h.writeUInt32BE(v.length, 1); return Buffer.concat([h, ...v.map(pack)]); }
  return Buffer.from([0x80]);
};
const unpack = (b) => {
  let p = 0; const take = (n) => b.subarray(p, p += n), u = (n) => { const v = b.readUIntBE(p, n); p += n; return v; };
  const list = (n) => Array.from({ length: n }, one), map = (n) => Object.fromEntries(Array.from({ length: n }, () => [one(), one()]));
  function one() {
    const c = b[p++];
    if (c < 0x80) return c; if (c < 0x90) return map(c & 15); if (c < 0xa0) return list(c & 15); if (c < 0xc0) return take(c & 31).toString(); if (c >= 0xe0) return c - 256;
    switch (c) {
      case 0xc0: return null; case 0xc2: return false; case 0xc3: return true; case 0xc4: return take(u(1)); case 0xc5: return take(u(2)); case 0xc6: return take(u(4));
      case 0xca: return take(4).readFloatBE(); case 0xcb: return take(8).readDoubleBE(); case 0xcc: return u(1); case 0xcd: return u(2); case 0xce: return u(4); case 0xcf: return Number(take(8).readBigUInt64BE());
      case 0xd0: return take(1).readInt8(); case 0xd1: return take(2).readInt16BE(); case 0xd2: return take(4).readInt32BE(); case 0xd3: return Number(take(8).readBigInt64BE());
      case 0xd9: return take(u(1)).toString(); case 0xda: return take(u(2)).toString(); case 0xdb: return take(u(4)).toString(); case 0xdc: return list(u(2)); case 0xdd: return list(u(4)); case 0xde: return map(u(2)); case 0xdf: return map(u(4));
    }
    throw new Error('byte ' + c);
  }
  return one();
};
const frame = (v) => { const body = pack(v), h = []; let n = body.length; do { h.push((n & 127) | (n > 127 ? 128 : 0)); n >>= 7; } while (n); return Buffer.concat([Buffer.from(h), body]); };
const frames = (b) => { const out = []; for (let p = 0; p < b.length;) { let n = 0, s = 0, c; do { c = b[p++]; n |= (c & 127) << s; s += 7; } while (c & 128); out.push(b.subarray(p, p += n)); } return out; };

// what the page's own scripts would answer: a number or a yes/no must be one (null ends the page), so the kind each question asks for is read from the source
const src = path.join(here, '../../src'), kinds = new Map();
for (const app of ['FLACie.App', 'FLACie.Retro', 'FLACie.Server']) for (const f of fs.readdirSync(path.join(src, app), { recursive: true })) {
  if (!/\.(razor|cs)$/.test(f) || /(^|\/)(obj|bin)\//.test(f)) continue;
  for (const m of fs.readFileSync(path.join(src, app, f), 'utf8').matchAll(/InvokeAsync<([^(>]+)>\("([^"]+)"/g)) kinds.set(m[2], m[1]);
}
const says = (name, kind) => kind === 1 ? '{"__jsObjectId":1}' : name === 'flacie.ready' ? 'true' : { bool: 'false', int: '0', long: '0', double: '0' }[kinds.get(name)] ?? 'null';

/** One page opened as a browser does: its HTML, then its live connection. */
async function open(cookie, page) {
  const r = await fetch(WEB + page, { headers: { cookie }, redirect: 'manual' }); const html = await r.text(); if (r.status !== 200) throw new Error(page + ' ' + r.status);
  const markers = [...html.matchAll(/<!--Blazor:(\{.*?\})-->/g)].map((m) => JSON.parse(m[1])).filter((m) => m.type === 'server' && m.descriptor), state = /<!--Blazor-Server-Component-State:(.*?)-->/.exec(html)?.[1] ?? '';
  const token = (await (await fetch(WEB + '/_blazor/negotiate?negotiateVersion=1', { method: 'POST', headers: { cookie } })).json()).connectionToken;
  const ws = new WebSocket(`${WEB.replace('http', 'ws')}/_blazor?id=${token}`, { headers: { cookie } }); ws.binaryType = 'arraybuffer';
  const page1 = { ws, batches: 0, errors: [], closed: false, send: (target, ...args) => ws.readyState === 1 && ws.send(frame([1, {}, null, target, args])) };
  let shaken = false, started = false;
  ws.onclose = () => { page1.closed = true; };
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = () => no(new Error('no live connection')); });
  ws.onmessage = ({ data }) => {
    let b = Buffer.from(data);
    if (!shaken) { shaken = true; b = b.subarray(b.indexOf(0x1e) + 1); ws.send(frame([1, {}, '0', 'StartCircuit', [WEB + '/', WEB + page, '[]', '']])); }
    for (const f of frames(b)) {
      const m = unpack(f);
      if (m[0] === 6) { ws.send(frame([6])); continue; }
      if (m[0] === 3 && !started) { started = true; page1.send('UpdateRootComponents', JSON.stringify({ batchId: 1, operations: markers.map((k, i) => ({ type: 'add', ssrComponentId: i + 1, marker: k })) }), state); continue; }
      if (m[0] !== 1) continue;
      const [, , , target, a] = m;
      if (target === 'JS.RenderBatch') { page1.batches++; page1.send('OnRenderCompleted', a[0], null); }
      else if (target === 'JS.BeginInvokeJS') { if (a[0]) page1.send('EndInvokeJSFromDotNet', a[0], true, `[${a[0]},true,${says(a[1], a[3])}]`); }
      else if (target === 'JS.Error') page1.errors.push(String(a[0]).slice(0, 200));
    }
  };
  ws.send('{"protocol":"blazorpack","version":1}\x1e');
  return page1;
}

const data = fs.mkdtempSync('/tmp/flacie-session-'), got = {}, put = (k, v) => { got[k] = Math.round(v * 100) / 100; console.log(`${k}: ${got[k]}`); };
const up = async (u) => { for (let i = 0; i < 1200; i++) { try { if ((await fetch(u)).ok) return; } catch { } await sleep(50); } throw new Error('not up ' + u); };
const mock = spawn('node', [path.join(here, '../loadtest/mock.mjs'), '--port', MP, '--host', '127.0.0.1', '--items', ITEMS, '--latency', '15', '--played', '400'].map(String), { stdio: 'ignore' });
await up(`${MOCK}/System/Info/Public`); await requireMock(MOCK);
const said = path.join(data, 'said.txt'), web = spawn('dotnet', ['FLACie.Server.dll'], { cwd: DIR, stdio: ['ignore', fs.openSync(said, 'w'), 'ignore'], env: { ...process.env, ASPNETCORE_URLS: WEB, ASPNETCORE_ENVIRONMENT: 'Production', FLACIE_JELLYFIN_URL: MOCK, FLACIE_JELLYFIN_INTERNAL_URL: MOCK, FLACIE_DATA: data, FLACIE_WEB_PLAYLISTS: 'off',
  FLACIE_RADIO_DIRECTORY: MOCK + '/__radio', FLACIE_CATALOG_REDIRECT: 'http://127.0.0.1:8397', FLACIE_WHISPER_URL: 'http://127.0.0.1:8398', FLACIE_DOWNLOADS: 'off', FLACIE_RATE_SCALE: '500', FLACIE_HUM_URL: 'off', FLACIE_CACHE_MIN_FREE_MB: '1', FLACIE_CACHE_MIN_FREE_PERCENT: '0' } });
const rss = () => Number(/VmRSS:\s+(\d+)/.exec(fs.readFileSync(`/proc/${web.pid}/status`, 'utf8'))[1]) / 1024;
// a heap dump makes the server collect everything first, and says how much is really in use
const inUse = (name) => { const f = `${TO}-${name}.gcdump`; const r = spawnSync(DUMP, ['collect', '-p', String(web.pid), '-o', f, '-t', '120'], { encoding: 'utf8' }); const s = spawnSync(DUMP, ['report', f], { encoding: 'utf8', maxBuffer: 1 << 28 }).stdout ?? ''; const n = /([\d,.]+)\s+GC Heap bytes/.exec(s); if (!n) throw new Error('no dump: ' + r.stdout + r.stderr); fs.writeFileSync(f + '.txt', s.split('\n').slice(0, 70).join('\n')); return Number(n[1].replace(/[,.]/g, '')) / 1048576; };
const read = (name, tag) => { if (DUMP) put(`${name}: in use (MB)`, inUse(tag)); put(`${name}: taken from the machine (MB)`, rss()); };
try {
  await up(`${WEB}/healthz`);
  const r = await fetch(WEB + '/auth/jellyfin', { method: 'POST', redirect: 'manual', body: new URLSearchParams({ server: MOCK, user: 'tester', password: 'pw' }) }); const cookie = r.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
  for (let i = 0; ; i++) { const m = /([\d,]+)\s+songs/.exec(await (await fetch(WEB + '/songs', { headers: { cookie } })).text()); if (m && Number(m[1].replace(/,/g, '')) >= ITEMS) break; if (i > 600) throw new Error('the library never came'); await sleep(200); }
  await sleep(10000); read('Library in, no page open', 'start');
  // the first page makes what every page shares; it goes before counting starts
  const visit = async (n) => { const all = []; for (let i = 0; i < n; i++) { all.push(await open(cookie, PAGE)); await sleep(150); } await sleep(5000); return all; };
  // (gone for good, as a closed tab says it: without that the server keeps the page 30 minutes for a phone that slept)
  const leave = async (all) => { for (const p of all) { p.ws.send(frame([7])); p.ws.close(); } await sleep(3000); };
  const goodbye = async (all) => { for (const p of all) p.ws.close(); await sleep(3000); };
  const first = await visit(1); console.log(`one page: ${first[0].batches} draws, errors ${JSON.stringify(first[0].errors)}, closed ${first[0].closed}`); if (!first[0].batches || first[0].closed || first[0].errors.length) throw new Error('the page did not come alive\n' + (/(^fail:[^]*?)(?=\n\w+: )/m.exec(fs.readFileSync(said, 'utf8'))?.[1] ?? '').slice(0, 2500)); await leave(first);
  read('One page opened and closed', 'one');
  for (let k = 1; k <= ROUNDS; k++) {
    const all = await visit(OPEN); put(`Round ${k}: pages alive`, all.filter((p) => !p.closed && p.batches && !p.errors.length).length); read(`Round ${k}: ${OPEN} pages open`, `open${k}`);
    await (process.argv.includes('--drop') ? goodbye : leave)(all); read(`Round ${k}: all closed`, `closed${k}`);
  }
} finally { web.kill(); mock.kill(); await sleep(500); fs.rmSync(data, { recursive: true, force: true }); if (OUT) fs.writeFileSync(OUT, JSON.stringify(got, null, 1)); }
