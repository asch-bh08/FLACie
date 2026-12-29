// Changing pages in Now Playing never touches the sound (4j8, 24 Dec). The song is a steady tone and the tab's real sound is recorded by a second tab:
// any gap, jump or restart breaks the tone and shows as a click. The song's element is watched too: no pause, seek, reload or new sound path.
// (Tried one by one on a bare page: opening a sound graph, a silent copy in it and closing it leave the tone whole; moving the song into one is 60 ms gone.)
import { test, expect, chromium, Page } from '@playwright/test';

const HZ = 440, RATE = 44100;
/** Two minutes of a steady tone, as a WAV: very soft, as the browser is not muted (a muted one records nothing). */
const tone = (() => {
  const n = RATE * 120, b = Buffer.alloc(44 + n * 4);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 4, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22);
  b.writeUInt32LE(RATE, 24); b.writeUInt32LE(RATE * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) { const v = Math.round(Math.sin(2 * Math.PI * HZ * i / RATE) * 600); b.writeInt16LE(v, 44 + i * 4); b.writeInt16LE(v, 46 + i * 4); }
  return b;
})();

async function signIn(page: Page, base: string) {
  await page.goto(base + '/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForLoadState('load'); await page.waitForTimeout(1200);
}

/** The recorder's page: hears the player's tab and notes every moment the tone is broken. */
async function recorder(rec: Page, base: string) {
  await rec.route('**/__recorder', (r) => r.fulfill({ contentType: 'text/html', body: '<title>rec</title><button>go</button>' }));
  await rec.goto(base + '/__recorder');
  await rec.evaluate((hz) => {
    document.querySelector('button')!.onclick = async () => {
      const w = window as any;
      try {
        const s = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, suppressLocalAudioPlayback: true } as any });
        const c = new AudioContext({ sampleRate: 48000 });
        const code = `registerProcessor('t', class extends AudioWorkletProcessor { constructor() { super(); this.a = 0; this.b = 0; this.n = 0; this.e = 0; this.p = 0; this.k = 2 * Math.cos(2 * Math.PI * ${hz} / sampleRate); }
          process([i]) { const x = i[0]; if (!x) return true; for (const v of x) { this.e = Math.max(this.e, Math.abs(v - this.k * this.a + this.b)); this.p += v * v; this.b = this.a; this.a = v; if (++this.n === 480) { this.port.postMessage([this.e, Math.sqrt(this.p / 480)]); this.n = this.e = this.p = 0; } } return true; } })`;
        await c.audioWorklet.addModule(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })));
        const t = new AudioWorkletNode(c, 't'); w.blocks = [];
        t.port.onmessage = (e) => w.blocks.push(e.data);
        c.createMediaStreamSource(new MediaStream(s.getAudioTracks())).connect(t).connect(c.destination);
        w.ready = s.getAudioTracks().length ? 'yes' : 'no sound track';
      } catch (e) { w.ready = String(e); }
    };
  }, HZ);
  await rec.locator('button').click();
  await expect.poll(() => rec.evaluate(() => (window as any).ready)).toBe('yes');
}
/** What was heard since the last look: hundredths of a second, those with a click in them, those that were quiet. */
const heard = (rec: Page) => rec.evaluate(() => {
  const b: [number, number][] = (window as any).blocks.splice(0), loud = b.map((x) => x[1]).sort((a, c) => a - c)[b.length >> 1] || 0;
  return { n: b.length, loud, clicks: b.filter((x) => x[0] > loud * 0.02).length, quiet: b.filter((x) => x[1] < loud * 0.9).length };
});

for (const [eq, words] of [[false, true], [false, false], [true, true]]) test(`no page of Now Playing touches the sound (EQ ${eq ? 'on' : 'off'}, ${words ? 'timed lyrics' : 'no lyrics'})`, async ({ baseURL }) => {
  test.setTimeout(120_000);
  const base = baseURL!;
  const browser = await chromium.launch({ ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : { channel: 'chromium' }), ignoreDefaultArgs: ['--mute-audio'], args: ['--auto-select-tab-capture-source-by-title=THE-PLAYER', '--autoplay-policy=no-user-gesture-required'] });
  try {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } }), page = await ctx.newPage();
    page.setDefaultTimeout(20_000);
    await page.route(/\/stream\?/, (r) => {
      const m = /bytes=(\d+)-(\d*)/.exec(r.request().headers()['range'] || ''), from = m ? +m[1] : 0, to = m && m[2] ? Math.min(+m[2], tone.length - 1) : tone.length - 1;
      return r.fulfill({ status: m ? 206 : 200, headers: { 'content-type': 'audio/wav', 'accept-ranges': 'bytes', ...(m ? { 'content-range': `bytes ${from}-${to}/${tone.length}` } : {}) }, body: tone.subarray(from, to + 1) });
    });
    await page.addInitScript((on) => {
      localStorage.setItem('flacie.volume', '0.5');   // (at full volume a quiet song already goes through the sound graph, 4x9: nothing left to hear breaking, and no silent copy)
      if (on) localStorage.setItem('flacie.eq', '0,0,0,0,0.01');
      const w = window as any; w.did = [];
      // the graphs drawn ten times a second: at full speed, without a graphics card, they leave the recorder too little time and it breaks the tone itself
      w.requestAnimationFrame = (f: FrameRequestCallback) => setTimeout(() => f(performance.now()), 100); w.cancelAnimationFrame = (id: number) => clearTimeout(id);
      const plug = AudioContext.prototype.createMediaElementSource;
      AudioContext.prototype.createMediaElementSource = function (this: AudioContext, el: HTMLMediaElement) { if (el === w.song) w.did.push('new sound path'); return plug.call(this, el); };
      const play = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
        if (!w.song) { w.song = this; for (const e of ['pause', 'seeking', 'waiting', 'stalled', 'emptied', 'ratechange', 'volumechange']) this.addEventListener(e, () => w.did.push(e)); }
        return play.call(this);
      };
    }, eq);
    await signIn(page, base);
    await page.goto(base + (words ? '/artist/Hires%20Lab' : '/artist/Echo%20Harbour'));
    await page.locator('main a[href*="/album/"]', { hasText: words ? 'Lab Album' : 'Echo Album 2' }).first().click();
    await page.locator('.tracks .track-main', { hasText: words ? 'Lab 1' : 'Meridian 39' }).first().click();   // (without any, and no other spec makes words for it)
    await page.getByRole('button', { name: 'Open Now Playing' }).click();
    const tab = (n: string) => page.getByRole('tab', { name: n, exact: true });
    await tab('Up next').click(); await page.waitForTimeout(2000);
    let rec: Page | null = null;
    // a recorder that hears a clean tone while nothing is pressed (one that fell behind stays broken: a new one is opened)
    const clean = async () => {
      for (let i = 0; i < 6; i++) {
        if (rec) { await heard(rec); await page.waitForTimeout(400); const h = await heard(rec); if (h.n > 25 && h.loud > 0.001 && !h.clicks && !h.quiet) return rec; }
        if (rec && i % 2) { await rec.close(); rec = null; }
        if (!rec) { await page.evaluate(() => { document.title = 'THE-PLAYER'; }); rec = await ctx.newPage(); await recorder(rec, base); await page.bringToFront(); await page.waitForTimeout(700); }
      }
      throw new Error('the recorder never heard a clean tone');
    };
    await clean(); await page.evaluate(() => { (window as any).did = []; });
    const touched: string[] = [], broken: string[] = []; let glow = 0;
    // every page to every other. What happens to the song's element counts always; a broken tone counts when it breaks again on the same switch (a busy PC breaks one now and then)
    const pages = ['Up next', 'Lyrics', 'Info', 'Visualisers', 'Lyrics', 'Up next', 'Visualisers', 'Info', 'Lyrics', 'Visualisers', 'Up next', 'Info', 'Up next'];
    for (let i = 1; i < pages.length; i++) {
      const name = `${pages[i - 1]} > ${pages[i]}`; let bad = '';
      for (let go = 0; go < 3; go++) {
        if (go) { await tab(pages[i - 1]).click(); await page.waitForTimeout(700); }
        const r = await clean(); await tab(pages[i]).click(); await page.waitForTimeout(900);
        const h = await heard(r), did: string[] = await page.evaluate(() => (window as any).did.splice(0));
        if (did.length) touched.push(`${name}: ${did.join(', ')}`);
        bad = h.clicks || h.quiet ? `${name}: ${h.clicks} broken, ${h.quiet} quiet of ${h.n}` : ''; if (!bad) break;
      }
      if (bad) broken.push(bad);
      if (pages[i] === 'Lyrics') {
        await expect(page.locator('#lyrics')).toHaveCount(words ? 1 : 0);
        glow = Math.max(glow, await page.locator('.ls-aura').evaluateAll((es) => Math.max(...es.map((e) => Math.max(...['--aura-lo', '--aura-mid'].map((v) => +(e as HTMLElement).style.getPropertyValue(v) || 0))))));
      }
    }
    expect.soft(touched).toEqual([]); expect.soft(broken).toEqual([]);
    expect.soft(glow, 'the glows of the Lyrics page still follow the music').toBeGreaterThan(0);
    // and the recorder does hear a break: the EQ turned on for the first time moves the song into its graph
    if (!eq) { const r = await clean(); await page.evaluate(() => (window as any).flacie.eq([1, 0, 0, 0, 0])); await page.waitForTimeout(900); expect((await heard(r)).clicks, 'a real break is heard').toBeGreaterThan(0); }
  } finally { await browser.close(); }
});

test('on a slow line Lyrics opens no second copy of the song until enough of the song is here', async ({ page, baseURL }) => {
  test.setTimeout(90_000);
  await page.route(/\/stream\?/, (r) => {
    const m = /bytes=(\d+)-(\d*)/.exec(r.request().headers()['range'] || ''), from = m ? +m[1] : 0, to = m && m[2] ? Math.min(+m[2], tone.length - 1) : tone.length - 1;
    return r.fulfill({ status: m ? 206 : 200, headers: { 'content-type': 'audio/wav', 'accept-ranges': 'bytes', ...(m ? { 'content-range': `bytes ${from}-${to}/${tone.length}` } : {}) }, body: tone.subarray(from, to + 1) });
  });
  await page.addInitScript(() => {
    localStorage.setItem('flacie.volume', '0.5');   // (at full volume a quiet song already goes through the sound graph, 4x9: nothing left to hear breaking, and no silent copy)
    const w = window as any; w.slow = true; w.players = new Set();
    const real = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'buffered')!.get!;
    Object.defineProperty(HTMLMediaElement.prototype, 'buffered', { configurable: true, get(this: HTMLMediaElement) { const t = this.currentTime; return w.slow ? { length: 1, start: () => 0, end: () => t + 2 } : real.call(this); } });
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) { if (this.src.includes('/stream?')) w.players.add(this); return play.call(this); };
  });
  await signIn(page, baseURL!);
  await page.goto(baseURL + '/artist/Hires%20Lab');
  await page.locator('main a[href*="/album/"]', { hasText: 'Lab Album' }).first().click();
  await page.locator('.tracks .track-main', { hasText: 'Lab 1' }).first().click();
  await page.getByRole('button', { name: 'Open Now Playing' }).click();
  await page.getByRole('tab', { name: 'Lyrics', exact: true }).click();
  await expect(page.locator('#lyrics')).toHaveCount(1);
  await page.waitForTimeout(2000);
  const players = () => page.evaluate(() => (window as any).players.size);
  expect(await players(), 'only the song itself while the line is slow').toBe(1);
  await page.evaluate(() => { (window as any).slow = false; });
  await expect.poll(players, { message: 'the glows get their silent copy once the song is well ahead' }).toBe(2);
});
