import { test, expect, chromium, type Browser, type Page } from '@playwright/test';
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { Station, Line, freePort, sl } from '../../tools/loadtest/radio-lab.mjs';

// Live radio through everything that goes wrong on the way (2c9, 1z8, 23 Dec): the station holds its sound back, freezes one listener, hangs up; the line between
// the browser and FLACie is held back or cut; FLACie is restarted; the tab is in the background. Each case counts the seconds without sound.
// It runs a FLACie of its own (it is killed here) behind a line of its own (it is cut here), on the lane's mock library.
const MOCK = `http://127.0.0.1:${process.env.MOCK_PORT || 8196}`, PUB = path.join(__dirname, '.pub-smoke');
test.use({ trace: 'off', screenshot: 'off' });
// (each lane has a station, a line, a FLACie and a browser of its own, so the cases run side by side: one after another they were a quarter of an hour)
test.describe.configure({ mode: 'parallel' });
let station: any, line: any, browser: Browser, page: Page, web: ChildProcess | null = null, webPort = 0, data = '', said: string[] = [];
const up = async (u: string) => { for (let i = 0; i < 300; i++) { try { if ((await fetch(u)).ok) return; } catch { } await sl(200); } throw new Error('did not start: ' + u); };
async function startWeb() {
  web = spawn('dotnet', ['FLACie.Server.dll'], { cwd: PUB, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'], env: { ...process.env, ASPNETCORE_URLS: `http://127.0.0.1:${webPort}`, ASPNETCORE_ENVIRONMENT: 'Production', FLACIE_JELLYFIN_URL: MOCK, FLACIE_JELLYFIN_INTERNAL_URL: MOCK,
    FLACIE_DATA: data, FLACIE_WEB_PLAYLISTS: 'off', FLACIE_DOWNLOADS: 'off', FLACIE_HUM_URL: 'off', FLACIE_RATE_SCALE: '50', FLACIE_RADIO_DIRECTORY: `http://127.0.0.1:${station.port}` } });
  web.stdout!.on('data', (d) => { for (const l of String(d).split('\n')) if (/^\s+Radio:/.test(l)) said.push(l.trim()); });
  await up(`http://127.0.0.1:${webPort}/healthz`);
}
const stopWeb = async () => { const w = web; web = null; if (!w || w.exitCode !== null) return; const gone = new Promise((r) => w.once('exit', r)); w.kill('SIGKILL'); await gone; };

test.beforeAll(async () => {
  test.setTimeout(120_000);
  data = fs.mkdtempSync(path.join(os.tmpdir(), 'flacie-drops-')); station = new Station(); await station.open(); webPort = await freePort(); await startWeb();
  line = new Line(); await line.open(() => webPort);
  // a real browser's own rules: a tab in the background is slowed down, and sound needs a press first
  browser = await chromium.launch({ args: ['--autoplay-policy=document-user-activation-required'], ignoreDefaultArgs: ['--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding'],
    ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}) });
});
test.afterAll(async () => { await browser?.close(); line?.close(); station?.close(); await stopWeb(); fs.rmSync(data, { recursive: true, force: true }); });

test.beforeEach(async () => {
  // (a song over the adverts is shared with whoever comes to the break later, who joins it half way: a FLACie that knows of none, so it always begins at its start)
  if (/^back from a short break/.test(test.info().title)) { await stopWeb(); await startWeb(); }
  said = []; station.heldUntil = 0; station.old = 10;
  const own = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-GB', baseURL: `http://127.0.0.1:${line.port}` }); page = await own.newPage();
  // (the player's own audio element is not on the page: remember each one that is told to play)
  await page.addInitScript(() => { const play = HTMLMediaElement.prototype.play; (window as any).__played = new Set(); HTMLMediaElement.prototype.play = function () { (window as any).__played.add(this); return play.call(this); };
    // what the player and its connections did, second by second: a silence that is too long is explained by it (24 Dec: 1.2, 1.7, 1.8 and 2.4 s for the same thing)
    const did: [number, string][] = (window as any).__did = [], say = (w: string) => { did.push([Date.now(), w]); if (did.length > 400) did.shift(); };
    const src = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'src')!, muted = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'muted')!, seen = new WeakSet();
    Object.defineProperty(HTMLMediaElement.prototype, 'src', { ...src, set(this: HTMLMediaElement, v) { if (!seen.has(this)) { seen.add(this); for (const e of ['stalled', 'waiting', 'playing', 'loadedmetadata', 'error', 'ended']) this.addEventListener(e, () => say(e)); } say('asked for'); src.set!.call(this, v); } });
    Object.defineProperty(HTMLMediaElement.prototype, 'muted', { ...muted, set(v) { say(v ? 'quiet' : 'sound on'); muted.set!.call(this, v); } });
    const f = window.fetch; window.fetch = (...a) => { const h = /healthz/.test(String(a[0])); if (!h) return f(...a); say('line?'); return f(...a).then((r) => { say('line ok'); return r; }, (e) => { say('line dead'); throw e; }); }; });
  await page.goto('/login'); await page.locator('#jf-form summary').click(); await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click(); await page.waitForURL((u) => !u.pathname.startsWith('/login')); await page.waitForLoadState('load'); await sl(1500);
  await page.goto('/radio'); const play = page.getByRole('button', { name: 'Play Lab Drops FM' }).first(); await play.waitFor({ timeout: 20_000 }); await play.click();
});
test.afterEach(async () => { await page.context().close(); await sl(500); });

const SONGS = ['Aurora Vale - Velvet 1', 'Brass Monkeys - Velvet 9', 'Cobalt Sky - Velvet 17'];
type Look = { at: number; quiet: boolean; ahead: number };
const look = (): Promise<Look> => page.evaluate(() => { const a = [...((window as any).__played ?? [])].filter((x: HTMLAudioElement) => /\/api\/radio\/live\//.test(x.currentSrc)).pop() as HTMLAudioElement | undefined;
  return { at: a?.currentTime ?? -1, quiet: !a || a.paused || a.muted || a.playbackRate < 0.5, ahead: a && a.buffered.length ? a.buffered.end(a.buffered.length - 1) - a.currentTime : 0 }; }).catch(() => ({ at: -1, quiet: true, ahead: 0 }));
/** Listens for [secs] while [wrong] happens after two seconds, and says how long there was no sound, stretch by stretch. */
async function listen(what: string, secs: number, wrong: () => unknown) {
  await expect.poll(async () => { const s = await look(); return !s.quiet && s.at > 1; }, { timeout: 40_000 }).toBe(true);
  await sl(5000);
  const t0 = Date.now(), gaps: string[] = []; let last = await look(), since = 0, sum = 0, begun = false, from = 0, over = 0, dry = 0, dryAt = 0, back = 0; let heard = last.at; const joins = station.joins;
  while (Date.now() - t0 < secs * 1000) {
    if (!begun && Date.now() - t0 > 2000) { begun = true; from = Date.now(); void Promise.resolve(wrong()).then(() => { over = Date.now(); }); }
    await sl(100); const s = await Promise.race([look(), sl(1000).then(() => ({ at: -1, quiet: true, ahead: 0 }))]), now = Date.now();
    if (s.quiet || s.at === last.at) since ||= now; else if (since) { if (now - since > 500) { gaps.push(`${((now - since) / 1000).toFixed(1)} s at ${((since - t0) / 1000).toFixed(0)}`); sum += now - since; if (!dry) { dry = since; dryAt = heard; } back = now; } since = 0; }
    if (s.at > 0 && !s.quiet) heard = s.at;
    last = s;
  }
  if (since && Date.now() - since > 500) { gaps.push(`${((Date.now() - since) / 1000).toFixed(1)} s, never came back`); sum = Infinity; }
  const did = gaps.length ? await page.evaluate((t) => ((window as any).__did as [number, string][]).filter((d) => d[0] > t).map((d) => `${((d[0] - t) / 1000).toFixed(1)} ${d[1]}`).join(', '), t0).catch(() => '') : '';
  const line = `${what}: ${(sum / 1000).toFixed(1)} s of silence [${gaps.join(', ')}], ${station.joins - joins} times joined again, ${last.ahead.toFixed(1)} s in hand at the end`
    + (dry ? `; ran dry ${((dry - from) / 1000).toFixed(1)} s after it began, at second ${dryAt.toFixed(2)} of the sound (${(dryAt * 16000 / 32768).toFixed(2)} blocks), back ${((back - over) / 1000).toFixed(1)} s after it was over` : '');
  console.log(line); if (did) console.log(`  what the player did (s): ${did}`); test.info().annotations.push({ type: 'silence', description: line }); if (process.env.DROPS_LOG) fs.appendFileSync(process.env.DROPS_LOG, `${line}\n  ${did}\n`);
  return { secs: sum / 1000, hand: dry ? (dry - from) / 1000 : Infinity, late: dry ? (since ? Infinity : (back - over) / 1000) : 0, line: line + (did ? `\nWhat the player did (s): ${did}` : '') + '\n' + said.join('\n') };
}
/** Every silence is in the radio's own log, with its cause (1h4). */
const cause = (why: RegExp) => expect.poll(() => { try { return fs.readFileSync(path.join(data, 'radio-log.txt'), 'utf8').split('\n').filter((l) => /was silent for/.test(l)).pop() ?? ''; } catch { return ''; } }, { message: 'the radio log says why', timeout: 15_000 }).toMatch(why);
const within = (r: { secs: number; line: string }, most: number) => expect(r.secs, r.line).toBeLessThanOrEqual(most);
/** Away for longer than what is in hand: some silence there must be, and how much was luck. Chrome plays whole blocks of 32 kB only, 2.05 s of this station, so of the
 *  ten seconds in hand 8 to 10 are heard, by where the block falls (24 Dec: it always ran dry at 8.9 blocks, one look before the ninth, or at the eighth). What counts
 *  is measured by itself: the sound in hand is played to its end, and it is back [late] seconds after the trouble is over. */
const soonBack = (r: { hand: number; late: number; line: string }, late: number) => { expect(r.hand, `what was in hand is played: ${r.line}`).toBeGreaterThanOrEqual(7.5); expect(r.late, `back soon: ${r.line}`).toBeLessThanOrEqual(late); };
const held = async (secs: number) => { station.hold(secs); await sl(secs * 1000); };

// 1w7: the station's own burst is 10 s, all of it kept as the cushion; what the browser adds before its first sound is counted here
test('how far behind the station the sound is', async () => {
  await expect.poll(async () => { const s = await look(); return !s.quiet && s.at > 5; }, { timeout: 40_000 }).toBe(true);
  const s = await look(), behind = (Date.now() - station.joinedAt) / 1000 + 10 - s.at;
  console.log(`behind the station's own sound: ${behind.toFixed(1)} s, 10 s of it the cushion`); expect(behind).toBeLessThan(15);
});
// the same for a browser whose line has been calm (LiveCushion): 5.5 s and the block it can't play yet, and what the station does wrong is still not heard
test('a calm line is nearer the station, and a frozen or held station is not heard', async () => {
  test.setTimeout(200_000);
  await page.evaluate(() => localStorage.setItem('flacie.cushion', '5.5 5.5')); await page.goto('/radio'); said = [];
  const play = page.getByRole('button', { name: 'Play Lab Drops FM' }).first(); await play.waitFor({ timeout: 20_000 }); await play.click();
  await expect.poll(async () => { const s = await look(); return !s.quiet && s.at > 5; }, { timeout: 40_000 }).toBe(true);
  await expect.poll(() => said.join('\n')).toMatch(/2\.[3-6] s of old sound left out, 7\.[4-7] s kept/);
  const s = await look(), behind = (Date.now() - station.joinedAt) / 1000 + 7.5 - s.at;
  console.log(`behind the station's own sound, calm line: ${behind.toFixed(1)} s, 7.5 s of it the cushion`); expect(behind).toBeLessThan(12.5);
  within(await listen('calm line, station frozen', 20, () => station.freeze()), 0); within(await listen('calm line, station held 4 s', 20, () => held(4)), 0);
  // the hold-up of the line itself puts the whole cushion back for the next time
  await listen('calm line, line held 6 s', 20, () => line.hold(6)); expect(await page.evaluate(() => localStorage.getItem('flacie.cushion'))).toMatch(/^10\.0 /);
});
for (const secs of [5, 10, 15, 20, 30])
  test(`the station holds its sound back for ${secs} s`, async () => { test.setTimeout(150_000); const r = await listen(`station held ${secs} s`, secs + 25, () => held(secs)); if (secs < 8) within(r, 0); else soonBack(r, 1.5); if (secs === 20) await cause(/in the browser, \d+ s in: the station sent nothing for (1[5-9]|2\d)/); });
test('the station freezes on this listener and answers a new one', async () => { test.setTimeout(150_000); within(await listen('station frozen', 25, () => station.freeze()), 0); });
test('the station hangs up', async () => { test.setTimeout(150_000); within(await listen('station hung up', 25, () => station.hangUp()), 0); });
// 4t6 (31 Dec): a station's line that stops again and again. Each stop took some of the sound in hand for good, until every next one was a silence
const again = async (times: number, every: number, wrong: () => void) => { for (let i = 0; i < times; i++) { wrong(); await sl(every * 1000); } };
test('the station ends every line after 8 s', async () => { test.setTimeout(180_000); within(await listen('ended every 8 s', 52, () => again(6, 8, () => station.hangUp())), 0); });
test('the station pauses for 4 s again and again, and hands a new listener no old sound', async () => { test.setTimeout(180_000); within(await listen('paused every 9 s', 52, () => { station.old = 0; return again(5, 9, () => station.pause(4)); }), 0); });
test('the station freezes again and again, and hands a new listener no old sound', async () => { test.setTimeout(180_000); within(await listen('frozen every 12 s', 55, () => { station.old = 0; return again(4, 12, () => station.freeze()); }), 0); });
for (const secs of [5, 10, 20])
  test(`the line to FLACie is held back for ${secs} s`, async () => { test.setTimeout(150_000); const r = await listen(`line held ${secs} s`, secs + 25, () => line.hold(secs)); if (secs < 8) within(r, 0); else soonBack(r, 1.5); if (secs === 20) await cause(/: the line to the listener/); });
test('the line dies without a word, a new one works (another network)', async () => { test.setTimeout(150_000); within(await listen('line dead', 30, () => line.die()), 1.5); });
for (const secs of [1, 5, 20])
  test(`the line is cut for ${secs} s and comes back as another`, async () => { test.setTimeout(150_000); const r = await listen(`line cut ${secs} s`, secs + 30, () => line.lose(secs)); if (secs < 8) within(r, 1); else soonBack(r, 2.5); });   // (tried again every 1.5 s)
// several tries wait in a held line and arrive together: the place was counted from the newest of them, so nothing was left in hand for the next drop (23 Dec, found on the phone)
test('the line is held for 20 s, and cut for 5 s a little later', async () => {
  test.setTimeout(200_000); await listen('line held 20 s', 40, () => line.hold(20)); within(await listen('then cut 5 s', 30, () => line.lose(5)), 1);
});
// (4j6, 24 Dec: the page that comes back after a restart never plays by itself)
test('FLACie is restarted while listening: the station is there again, paused, and Play brings it back', async () => {
  test.setTimeout(200_000);
  await expect.poll(async () => { const s = await look(); return !s.quiet && s.at > 1; }, { timeout: 40_000 }).toBe(true);
  const back = page.waitForEvent('load', { timeout: 90_000 }); await stopWeb(); await sl(4000); await startWeb(); await back;
  const play = page.getByRole('button', { name: 'Play', exact: true }).first(); await play.waitFor({ timeout: 40_000 }); await sl(6000);
  expect((await look()).quiet, 'nothing plays by itself').toBe(true);
  await play.click(); await expect.poll(async () => { const s = await look(); return !s.quiet && s.at > 1; }, { timeout: 20_000 }).toBe(true);
});
test('in the background: hung up on, the line cut, all of it as in front', async () => {
  test.setTimeout(200_000);
  const cdp = await page.context().newCDPSession(page); await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: false }); const other = await page.context().newPage(); await other.goto('about:blank'); await other.bringToFront();
  console.log('the tab is', await page.evaluate(() => document.visibilityState));
  within(await listen('background: hung up, then cut for 5 s', 45, async () => { station.hangUp(); await sl(12_000); await line.lose(5); }), 1.5); await other.close();
});
// 4m7 (27 Dec): opening a graph asked for the station a second time as the same player; the server ended the first recording and the sound ran dry at the next small drop
test('a graph on a station listens along: the station is asked for once, and the graph moves', async () => {
  test.setTimeout(90_000); await expect.poll(async () => { const s = await look(); return !s.quiet && s.at > 1; }, { timeout: 40_000 }).toBe(true);
  const asked: string[] = [], note = (q: { url(): string }) => { if (/\/api\/radio\/live\/[^/?]+\?/.test(q.url())) asked.push(q.url()); }; page.on('request', note);
  try {
    await page.getByRole('button', { name: 'Open Now Playing' }).first().click(); await page.locator('button[aria-label="Visualisers"]:visible').first().click(); await page.locator('.viz-tile').first().click();
    const picture = () => page.evaluate(() => { const c = document.querySelector('#viz') as HTMLCanvasElement | null; if (!c?.width) return ''; const k = document.createElement('canvas'); k.width = k.height = 32; const g = k.getContext('2d')!; g.drawImage(c, 0, 0, 32, 32); return [...g.getImageData(0, 0, 32, 32).data].join(); });
    const seen = new Set<string>(); await expect.poll(async () => { const p = await picture(); if (p) seen.add(p); return seen.size; }, { timeout: 20_000, intervals: [300] }).toBeGreaterThan(4);
    expect(await page.evaluate(() => (window as any).flacie.vizSource()), 'the graph reads the sound that is played').toBe('station'); expect(asked, 'nobody asks for the station again').toEqual([]);
  } finally { page.off('request', note); await page.keyboard.press('Escape'); await page.getByRole('button', { name: /^(Close|Minimi[sz]e|Close Now Playing)$/ }).first().click({ timeout: 3000 }).catch(() => { }); }
});
// 4t6 (31 Dec): the way back from a break, with songs as long as real ones (240 s; the mock's own last 3 s, and end before the break does). The adverts are short, so the song
// over them has barely begun when the station's music is back, and gives way at once
for (const [what, when] of [['nothing goes wrong', ''], ['the station holds its sound back for 5 s as it is come back to', 'back'], ['the station holds its sound back for 5 s as its music begins', 'music'],
  ['the station takes 2 s to answer as it is come back to', 'slow'], ['the station cannot be reached for 12 s as it is come back to', 'away'], ['paused while the station cannot be reached', 'pause']] as const)
  test(`back from a short break: ${what}`, async () => {
    test.setTimeout(180_000); await fetch(`${MOCK}/__long?secs=240`);
    try {
      const start = station.now() / 16000, t0 = Date.now(), secs = () => (Date.now() - t0) / 1000; station.show = (s: number) => s < start + 14 ? SONGS[0] : s < start + 32 ? null : SONGS[1]; station.hangUp();   // (joined again, now with names)
      let covered = false, back = 0; const LIVE = /\/api\/radio\/live\/[^/?]+\?/, gone = when === 'away' || when === 'pause'; const did: string[] = [], hold = () => { did.push(`${secs().toFixed(1)} held 5 s`); station.hold(5); };
      page.on('request', (q) => { if (covered && !back && /\/api\/radio\/live\/[^/?]+\?/.test(q.url())) { back = Date.now(); did.push(`${secs().toFixed(1)} the station asked for`); if (when === 'back') hold(); } });
      const song = () => page.evaluate(() => Math.max(0, ...[...((window as any).__played ?? [])].filter((a: HTMLAudioElement) => !a.paused && !a.muted && a.currentTime > 0.5 && !/\/api\/radio\/live\//.test(a.currentSrc)).map((a: HTMLAudioElement) => a.duration)));
      await expect.poll(song, { message: 'a song of real length goes over the adverts', timeout: 60_000, intervals: [100] }).toBeGreaterThan(90); covered = true; did.push(`${secs().toFixed(1)} your song on`);
      if (gone) await page.route(LIVE, (r) => r.abort());
      if (when === 'slow') await page.route(LIVE, async (r) => { await sl(2000); await r.continue().catch(() => { }); });
      // every tenth of a second: is any of the page's players heard, and has its sound moved on?
      await page.evaluate(() => { const w = window as any, at = new Map<HTMLAudioElement, number>(); w.__gaps = []; w.__late = []; w.__both = []; let since = 0, due = Date.now() + 100;
        setInterval(() => { const l = Date.now() - due; if (l > 200) w.__late.push([Date.now(), l]); due = Date.now() + 100; let heard = false; const loud: number[] = []; for (const a of w.__played as Set<HTMLAudioElement>) { if (!a.paused && !a.muted && a.volume > 0 && a.playbackRate >= .5 && a.currentTime !== at.get(a)) { heard = true; loud.push(a.volume); } at.set(a, a.currentTime); }
          if (loud.length > 1) w.__both.push(loud.map((v) => Math.round(v * 100) / 100));   // (fading into each other: the squares make one full sound between them)
          const now = Date.now(); if (!heard) since ||= now; else if (since) { w.__gaps.push([since, now - since]); since = 0; } w.__since = since; }, 100); });
      // how slow this machine is meanwhile: FLACie past the browser, and the page's own clock (a starved PC makes silences no listener has)
      const slow: string[] = []; let asking = true; const probe = (async () => { while (asking) { const q = Date.now(); await fetch(`http://127.0.0.1:${webPort}/healthz`, { signal: AbortSignal.timeout(20_000) }).catch(() => { }); if (Date.now() - q > 200) slow.push(`${((q - t0) / 1000).toFixed(1)} FLACie ${Date.now() - q} ms`); const z = Date.now(); await sl(100); if (Date.now() - z > 300) slow.push(`${((z - t0) / 1000).toFixed(1)} the test ${Date.now() - z - 100} ms late`); } })();
      if (when === 'music') { while (station.now() / 16000 < start + 33) await sl(50); hold(); }
      await expect.poll(() => back, { message: 'the station is come back to', timeout: 60_000, intervals: [100] }).toBeGreaterThan(0);
      if (when === 'pause') {
        await sl(3000); expect(await page.evaluate(() => (window as any).__since), 'your song goes on while the station is away').toBe(0);
        await page.getByRole('button', { name: 'Pause', exact: true }).first().click();
        await expect.poll(() => page.evaluate(() => { const s = (window as any).__since; return s ? Date.now() - s : 0; }), { message: 'paused is silent, and stays it', timeout: 15_000 }).toBeGreaterThan(4000);
        asking = false; await probe; return;
      }
      if (when === 'away') { await sl(12_000); await page.unroute(LIVE); did.push(`${secs().toFixed(1)} the station can be reached`); }
      await sl(25_000); asking = false; await probe;
      for (const [a, l] of await page.evaluate(() => (window as any).__late as [number, number][])) slow.push(`${((a - t0) / 1000).toFixed(1)} the page ${l} ms late`);
      const { gaps, since, deeds } = await page.evaluate(() => ({ gaps: (window as any).__gaps as [number, number][], since: (window as any).__since as number, deeds: (window as any).__did as [number, string][] })); if (since) gaps.push([since, Date.now() - since]);
      const told = `back from a break, ${what}: silences [${gaps.filter((g) => g[1] > 200).map(([a, l]) => `${(l / 1000).toFixed(1)} s at ${((a - t0) / 1000).toFixed(1)}`).join(', ')}]; slow: ${slow.join(', ') || 'nothing'}; ${did.join(', ')}; the player did (s): ${deeds.map((d) => `${((d[0] - t0) / 1000).toFixed(1)} ${d[1]}`).join(', ')}\n${said.join('\n')}`;
      console.log(told); test.info().annotations.push({ type: 'silence', description: told }); if (process.env.DROPS_LOG) fs.appendFileSync(process.env.DROPS_LOG, told + '\n');
      const both = await page.evaluate(() => (window as any).__both as number[][]); console.log(`two at once: ${JSON.stringify(both)}`);
      expect(both.filter((v) => v.reduce((n, x) => n + x * x, 0) > 1.1), `never two sounds at full level: ${told}`).toEqual([]);
      if (when !== 'away') expect(Number(/back after a break, .* (\d+) s behind/.exec(said.join(' '))?.[1]), `your song had barely begun, so little of the station waits: ${told}`).toBeLessThan(16);
      expect((await look()).quiet, `the station plays: ${told}`).toBe(false); expect(gaps.filter(([, l]) => l > 700), `no silence is heard: ${told}`).toEqual([]);
    } finally { station.show = null; await page.unrouteAll({ behavior: 'ignoreErrors' }); await fetch(`${MOCK}/__long?secs=0`); }
  });
// 4m7 (27 Dec): the faults a listener notices at once, in one long listen: a station that stalls, freezes and hangs up between songs and adverts. No gap, and the name,
// the cover, the lyrics and the graph go with it. Ten minutes in the daily run of everything only; FLACIE_LONG=<seconds> anywhere else.
const LONG = Number(process.env.FLACIE_LONG || 0), SONG = 55, ADS = 15;
test('ten minutes of a station that stalls, drops and has adverts', async () => {
  test.skip(!LONG, 'only in the daily run of everything (FLACIE_LONG)'); test.setTimeout((LONG + 240) * 1000);
  // two songs, adverts, two songs, ... counted from now, in the station's own seconds
  const start = station.now() / 16000, ROUND = 2 * SONG + ADS, on = (sec: number) => { const at = Math.max(0, sec - start), r = Math.floor(at / ROUND), i = at % ROUND; return i >= 2 * SONG ? null : SONGS[(2 * r + (i >= SONG ? 1 : 0)) % SONGS.length]; };
  station.show = on; station.hangUp();   // (joined again, now with names)
  try {
    await page.getByRole('button', { name: 'Open Now Playing' }).first().click(); await page.locator('button[aria-label="Lyrics"]:visible').first().click({ timeout: 15_000 });
    await expect(page.locator('.np-live-song')).toHaveText(/Velvet/, { timeout: 60_000 });
    // every fifth of a second: is any of the page's players heard, and has its sound moved on? (a break may be covered by a song of the library, in another player)
    await page.evaluate(() => { const w = window as any, at = new Map<HTMLAudioElement, number>(); w.__gaps = []; let since = 0;
      w.__ear = setInterval(() => { let heard = false; for (const a of w.__played as Set<HTMLAudioElement>) { if (!a.paused && !a.muted && a.volume > 0 && a.playbackRate >= .5 && a.currentTime !== at.get(a)) heard = true; at.set(a, a.currentTime); }
        const now = Date.now(); if (!heard) since ||= now; else if (since) { if (now - since > 700) w.__gaps.push([since, now - since]); since = 0; } w.__since = since; }, 200); });
    const joined = station.now() / 16000 - start;
    const t0 = Date.now(), faults: [string, () => void][] = [['held 5 s', () => station.hold(5)], ['hung up', () => station.hangUp()], ['froze', () => station.freeze()]], did: string[] = [], named = new Set<string>(), lines = new Map<string, Set<string>>(), blank: string[] = [];
    let next = 0, graph = false, moved = 0, words = '', sung = 0, slowest = 0, slow = 0;
    for (let n = 0; Date.now() - t0 < LONG * 1000; n++) {
      const secs = (Date.now() - t0) / 1000;
      if (secs > 20 + next * 40) { const [what, go] = faults[next++ % faults.length]; did.push(`${secs.toFixed(0)} ${what}`); go(); }
      if (n === 12) { await page.screenshot({ path: 'test-results/shots/4m7-long-listen.png' }); words = (await page.locator('.ls-panel').first().innerText().catch(() => 'no panel')).slice(0, 200).replace(/\s+/g, ' '); }
      if (!graph && secs > LONG * .7) { graph = true; sung = named.size; did.push(`${secs.toFixed(0)} graph opened`); await page.locator('button[aria-label="Visualisers"]:visible').first().click(); await page.locator('.viz-tile').first().click(); }
      const s = await page.evaluate(async () => { const c = document.querySelector('#viz') as HTMLCanvasElement | null, small = () => { const k = document.createElement('canvas'); k.width = k.height = 32; const g = k.getContext('2d')!; g.drawImage(c!, 0, 0, 32, 32); return [...g.getImageData(0, 0, 32, 32).data]; };
        let light = 0; if (c?.width) { const a = small(); await new Promise((r) => setTimeout(r, 300)); const b = small(); light = b.reduce((n, v, i) => n + Math.abs(v - a[i]), 0); }
        return { song: document.querySelector('.np-live-song')?.textContent?.trim() ?? '', line: document.querySelector('#lyrics li')?.textContent?.trim() ?? '', art: !!document.querySelector('.np-onair img'), light }; });
      if (/Velvet/.test(s.song)) { named.add(s.song);   // (a song: "Ad break" and the station's own name have no cover)
        if (s.line) (lines.get(s.song) ?? lines.set(s.song, new Set()).get(s.song)!).add(s.line); if (!s.art) blank.push(`${secs.toFixed(0)} ${s.song}`); } if (graph) moved += s.light;
      // how fast FLACie itself answers, past the browser and its line: a PC that is starved makes silences no listener has (27 Dec: 33 s for the station, and 99 s of silence)
      const q = Date.now(); await fetch(`http://127.0.0.1:${webPort}/healthz`, { signal: AbortSignal.timeout(20_000) }).catch(() => { }); const took = Date.now() - q; slowest = Math.max(slowest, took); if (took > 1000) slow++;
      await sl(2000);
    }
    const { gaps, since } = await page.evaluate(() => ({ gaps: (window as any).__gaps as [number, number][], since: (window as any).__since as number }));
    if (since && Date.now() - since > 700) gaps.push([since, Date.now() - since]);
    const deeds = gaps.length ? await page.evaluate((t) => ((window as any).__did as [number, string][]).map((d) => `${((d[0] - t) / 1000).toFixed(1)} ${d[1]}`).join(', '), t0) : '';
    const told = `${slow ? `THIS MACHINE WAS STARVED: ${slow} answers of FLACie took over a second; ` : ''}slowest answer ${slowest} ms; ${gaps.length} gaps [${gaps.map(([a, l]) => `${(l / 1000).toFixed(1)} s at ${((a - t0) / 1000).toFixed(0)}`).join(', ')}]; done to it: ${did.join(', ')}; the player did (s): ${deeds}; named ${[...named].join(', ')}; lyrics ${[...lines].map(([k, v]) => `${k}: ${[...v].join(' | ')}`).join(', ')}; graph ${moved}; its panel said: ${words}\n${said.join('\n')}`;
    console.log(told); test.info().annotations.push({ type: 'silence', description: told });
    // the way into and out of a break (a library song over the adverts) has a short silence of its own while the station is asked for again: 4m0's. Here it may be no
    // longer than it is today; everywhere else a drop, a stall or a freeze must not be heard at all
    const atBreak = (a: number) => { const i = ((a - t0) / 1000 + joined) % ROUND; return i >= 2 * SONG - 6 || i < 18; };
    expect(gaps.filter(([a]) => !atBreak(a)), `no gap is heard: ${told}`).toEqual([]);
    expect(gaps.filter(([, l]) => l > 3000), `into and out of a break in 3 s: ${told}`).toEqual([]);
    expect(named.size, `the songs are named as they come: ${told}`).toBeGreaterThanOrEqual(2); expect(blank, 'every song has its cover').toEqual([]);
    // (this station's tone is no song, so the words cannot be placed in it and stand still: that they follow the sound is 1z-radio-breaks.spec.ts, 1s7)
    expect(new Set([...lines.values()].flatMap((v) => [...v])).size, `each song has its own lyrics: ${told}`).toBeGreaterThanOrEqual(Math.min(2, sung)); expect(moved, `the graph moves: ${told}`).toBeGreaterThan(0);
  } finally { station.show = null; }
});
