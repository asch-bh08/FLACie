// The clean install looked at as a person would: node check.mjs alone | extras | off (see .github/workflows/clean-install.yml)
import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
const WEB = 'http://localhost:8080', { LAN, JF_PASSWORD, FLACIE_KEY: KEY, HOME } = process.env, mode = process.argv[2];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
async function check(name, f) {
  try { const v = await f(); console.log(`ok    ${name}${typeof v === 'string' ? ': ' + v : ''}`); }
  catch (e) { failed++; console.log(`::error::${name}: ${String(e.message ?? e).split('\n').slice(0, 4).join(' | ').slice(0, 500)}`); await page.screenshot({ path: `shots/${mode}-${failed}.png` }).catch(() => { }); }
}
const must = (ok, why) => { if (!ok) throw new Error(why); };
async function until(what, f, seconds = 60) {
  let last; const end = Date.now() + seconds * 1000;
  while (Date.now() < end) { try { const v = await f(); if (v) return v; last = v; } catch (e) { last = e.message; } await sleep(1000); }
  throw new Error(`${what}: not within ${seconds} s (last: ${JSON.stringify(last)?.slice(0, 200)})`);
}
mkdirSync('shots', { recursive: true });
await until('FLACie answers', async () => (await fetch(WEB + '/healthz')).ok, 120);

const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, permissions: ['microphone'] });
const page = await ctx.newPage();
// the player's own <audio> is not in the page: kept as it is made
await page.addInitScript(() => { const A = window.Audio; window.Audio = function (...a) { const el = new A(...a); (window.__all ??= []).push(el); return el; }; window.Audio.prototype = A.prototype; });
const bad = []; page.on('response', (r) => { if (r.status() >= 500) bad.push(`${r.status()} ${new URL(r.url()).pathname}`); });
page.on('pageerror', (e) => bad.push('page error: ' + e.message));
const live = async (url) => { const ws = page.waitForEvent('websocket', { predicate: (w) => w.url().includes('_blazor'), timeout: 30_000 }); await page.goto(WEB + url); await ws; await sleep(1500); };
const extras = async () => (await page.request.get(WEB + '/api/extras')).json();
const button = (name) => page.getByRole('button', { name, exact: true });
const songMenu = async () => {
  await live('/songs');
  await page.getByRole('button', { name: /^More for / }).first().click();
  await page.getByRole('menuitem', { name: 'More for this song' }).click();
  await page.getByRole('menu').last().waitFor();
  await sleep(500);
  return page.getByRole('menuitem').allInnerTexts();
};
const listen = async () => { await live('/songs'); await page.getByRole('button', { name: "What's this song?" }).first().click(); await button('Microphone').waitFor(); };
/** Plays a song from the Songs page; answers its path. */
const play = async (title) => {
  await live('/songs');
  await page.getByRole('button', { name: new RegExp('^Play ' + title) }).first().click();
  await until('the song plays', () => page.evaluate(() => (window.__all ?? []).some((a) => !a.paused && a.currentTime > 0.5)), 40);
  return page.locator('.player').getAttribute('data-pip-path');
};

await check('signs in through the page', async () => {
  await page.goto(WEB + '/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('stranger');
  await page.locator('#password').fill(JF_PASSWORD);
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 30_000 });
});
if (failed) process.exit(1);

if (mode === 'alone') {
  await check('the songs are there', async () => { await live('/songs'); await page.getByRole('button', { name: /^Play Copper Lantern/ }).first().waitFor({ timeout: 90_000 }); });
  await check('a song plays and its position moves', async () => {
    await play('Copper Lantern');
    const at = () => page.evaluate(() => Math.max(0, ...window.__all.filter((a) => !a.paused).map((a) => a.currentTime)));
    const a = await at(); await sleep(4000); const b = await at();
    must(b - a > 2.5, `from ${a} to ${b} in 4 s`);
    return `${a.toFixed(1)} s, then ${b.toFixed(1)} s`;
  });
  await check('every extra says it is off', async () => { const t = Date.now(), e = await extras(); must(Object.values(e).every((v) => v === false), JSON.stringify(e)); must(Date.now() - t < 2000, 'it took too long'); return JSON.stringify(e); });
  await check("What's this song? has no Hum it", async () => { await listen(); must(await button('Hum it').count() === 0, 'Hum it is shown'); await page.screenshot({ path: 'shots/alone-listen.png' }); });
  await check('the song menu has no Make a version and no download', async () => { const m = await songMenu(); must(m.length > 2, 'no menu: ' + m); must(!m.some((x) => /Make a version|Download from|Lossless copy/i.test(x)), m.join(' / ')); return m.join(' / ').replace(/\s+/g, ' ').slice(0, 200); });
  await check('the DJ says it has no voice yet', async () => { await live('/settings'); await page.locator('#dj .dj-note', { hasText: 'The DJ has no voice yet' }).waitFor({ timeout: 15_000 }); });
  await check('the Dashboard: downloads off, own voice not set up', async () => {
    await live('/dashboard');
    must(!await page.locator('#allow-downloads input[role="switch"]').first().isChecked(), 'downloads are on');
    must(await page.locator('#downloads').count() === 0, 'the download settings are shown');
    await page.locator('#dj summary', { hasText: 'Hear each voice' }).click();
    await page.locator('#dj').getByText('Not set up on this server.').waitFor();
    must(await page.locator('.dj-voices-kokoro button').first().isDisabled(), 'its samples can be pressed');
  });
  await check('Search offers no downloads', async () => { await live('/search?q=Copper'); await page.getByText('Copper Lantern').first().waitFor({ timeout: 20_000 }); must(await page.getByRole('button', { name: /download/i }).count() === 0, 'a download button is shown'); });
  await check('lyrics: none, and nothing waited for', async () => { const p = await play('Quiet Harbour'), t = Date.now(), r = await page.request.get(WEB + '/api/lyrics-sync?p=' + encodeURIComponent(p)); must(r.ok(), 'status ' + r.status()); return `${Date.now() - t} ms`; });
}

if (mode === 'extras') {
  await check('the DJ finds its voice by itself', () => until('djVoice', async () => (await extras()).djVoice, 180).then(() => ''));
  await check('the DJ speaks', async () => {
    const r = await page.request.post(WEB + '/api/dj/test', { timeout: 120_000 }), a = await r.json(); must(r.ok(), JSON.stringify(a));
    const c = await page.request.get(new URL(a.clip, WEB).href), b = await c.body(); must(c.ok() && b.length > 5000, `clip ${c.status()}, ${b.length} bytes`);
    await live('/settings'); must(await page.locator('#dj .dj-note', { hasText: 'no voice yet' }).count() === 0, 'the page still says it has no voice');
    return `${b.length} bytes of speech`;
  });
  await check('the file mover: its key is needed, and it moves a file', async () => {
    const fm = (path, body, key = KEY) => fetch(`http://${LAN}:8090${path}`, { method: body ? 'POST' : 'GET', headers: { 'X-Api-Key': key }, body: body && JSON.stringify(body) });
    must((await fm('/health', null, 'wrong')).status === 401 && (await fm('/health', null, '')).status === 401, 'it answers without the key');
    must((await fm('/health')).ok, 'no health');
    execFileSync('sudo', ['sh', '-c', `cp "${HOME}/home/music/The Test Tones/Clean Machine/01 Copper Lantern.flac" ${HOME}/home/flacie/slskd/downloads/new.flac`]);
    const r = await fm('/move', { from: 'downloads/new.flac', to: 'The Test Tones/Moved/01 Moved.flac' }); must(r.ok, await r.text());
    const p = await fm('/probe', { path: 'The Test Tones/Moved/01 Moved.flac' }); const t = await p.text(); must(p.ok && /flac/i.test(t), 'the finder: ' + t.slice(0, 200));
    return t.slice(0, 120);
  });
  await check('slskd answers with the key, and only with it', async () => {
    const at = (key) => fetch(`http://${LAN}:5030/api/v0/application`, { headers: key ? { 'X-API-Key': key } : {} });
    await until('slskd', async () => (await at(KEY)).status === 200, 90); must((await at('')).status === 401, 'open without a key');
    const login = (password) => fetch(`http://${LAN}:5030/api/v0/session`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'slskd', password }) });
    must((await login('slskd')).status === 401, 'its well-known password works');
  });
  await check('downloads switched on in the Dashboard, with the addresses the guide gives', async () => {
    await live('/dashboard');
    await page.locator('#allow-downloads .switch-row').first().click();
    await page.locator('#downloads').waitFor({ timeout: 15_000 });
    for (const [box, v] of [['#sl', `http://${LAN}:5030`], ['#slk', KEY], ['#slp', 'downloads'], ['#fm', `http://${LAN}:8090`], ['#fmk', KEY]]) { await page.locator(box).fill(v); await page.locator(box).dispatchEvent('change'); await sleep(200); }
    await button('Save downloads').click();
    await page.locator('#downloads').getByText('Saved.', { exact: true }).waitFor({ timeout: 15_000 });
  });
  await check('FLACie sees them all', async () => JSON.stringify(await until('all on', async () => { const e = await extras(); return Object.values(e).every(Boolean) && e; }, 120)));
  await check('a hummed tune finds its song', async () => {
    await listen(); await button('Hum it').waitFor({ timeout: 10_000 });
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', '15', '-t', '12', '-i', `${HOME}/home/music/The Test Tones/Clean Machine/03 Paper Kites.flac`, '-filter:a', 'asetrate=46000', '-ar', '48000', '-c:a', 'libopus', 'hum.webm']);
    const data = readFileSync('hum.webm');
    return until('Paper Kites', async () => { const r = await page.request.post(WEB + '/api/hum', { data, headers: { 'Content-Type': 'audio/webm' } }); const t = await r.text(); if (!/^\{"songs":\[\{[^}]*Paper Kites/.test(t)) throw new Error(`${r.status()} ${t}`); return 'Paper Kites'; }, 300);
  });
  await check('Make a version is in the menu, and makes one', async () => {
    const m = await songMenu(); must(m.some((x) => /Make a version/.test(x)), m.join(' / '));
    const r = await page.request.post(WEB + '/api/remix', { data: { path: 'The Test Tones/Clean Machine/02 Quiet Harbour.flac', style: 'bass', preview: true }, timeout: 60_000 }), a = await r.json(); must(r.ok(), JSON.stringify(a));
    await until('the preview', async () => { const s = await (await page.request.get(WEB + '/api/remix/' + a.id)).json(); if (s.failed) throw new Error(JSON.stringify(s)); if (!s.done) throw new Error(JSON.stringify(s)); return true; }, 420);
    const au = await page.request.get(WEB + `/api/remix/${a.id}/preview`), b = await au.body(); must(au.ok() && b.length > 10_000, `${au.status()}, ${b.length} bytes`);
    return `${b.length} bytes`;
  });
  await check('lyrics written down by ear for a song without any', async () => {
    const p = await play('Zebra Crossing');
    const made = await until('the lines', async () => { const a = await (await page.request.get(WEB + '/api/lyrics-sync?p=' + encodeURIComponent(p))).json(); if (!a.made) throw new Error(JSON.stringify(a)); return a; }, 600);
    must(made.lines.some((l) => /train|river|garden|roses/i.test(l.text)), JSON.stringify(made.lines).slice(0, 300));
    return made.lines.slice(0, 2).map((l) => `${l.t} ms ${l.text}`).join(' / ');
  });
}

if (mode === 'off') {
  await check('an extra taken away disappears by itself', async () => {
    await until('hum off', async () => !(await extras()).hum, 180);
    await listen(); must(await button('Hum it').count() === 0, 'Hum it is still shown');
    return JSON.stringify(await extras());
  });
}
await check('no page error and no server error on the way', async () => must(bad.length === 0, [...new Set(bad)].join(', ')));
await browser.close();
process.exit(failed ? 1 : 0);
