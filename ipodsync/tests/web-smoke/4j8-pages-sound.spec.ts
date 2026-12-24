// Changing pages in Now Playing never touches the sound (4j8, 24 Dec). The song is a steady tone and the tab's real sound is recorded by a second tab:
// any gap, jump or restart breaks the tone and shows as a click. The song's element is watched too: no pause, seek, reload or new sound path.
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

for (const eq of [false, true]) test(`no page of Now Playing touches the sound (EQ ${eq ? 'on' : 'off'})`, async ({ baseURL }) => {
  test.setTimeout(150_000);
  const base = baseURL!, mock = `http://127.0.0.1:${process.env.MOCK_PORT || 8196}`;
  const browser = await chromium.launch({ ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : { channel: 'chromium' }), ignoreDefaultArgs: ['--mute-audio'], args: ['--auto-select-tab-capture-source-by-title=THE-PLAYER', '--autoplay-policy=no-user-gesture-required'] });
  try {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } }), page = await ctx.newPage();
    page.setDefaultTimeout(20_000);
    await page.route(/\/stream\?/, (r) => {
      const m = /bytes=(\d+)-(\d*)/.exec(r.request().headers()['range'] || ''), from = m ? +m[1] : 0, to = m && m[2] ? Math.min(+m[2], tone.length - 1) : tone.length - 1;
      return r.fulfill({ status: m ? 206 : 200, headers: { 'content-type': 'audio/wav', 'accept-ranges': 'bytes', ...(m ? { 'content-range': `bytes ${from}-${to}/${tone.length}` } : {}) }, body: tone.subarray(from, to + 1) });
    });
    await page.addInitScript((on) => {
      if (on) localStorage.setItem('flacie.eq', '0,0,0,0,0.01');
      const w = window as any; w.did = []; w.paths = 0;
      const plug = AudioContext.prototype.createMediaElementSource;
      AudioContext.prototype.createMediaElementSource = function (this: AudioContext, el: HTMLMediaElement) { if (el === w.song) { w.paths++; w.did.push('new sound path'); } return plug.call(this, el); };
      const play = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
        if (!w.song) { w.song = this; for (const e of ['pause', 'seeking', 'waiting', 'stalled', 'emptied', 'ratechange', 'volumechange']) this.addEventListener(e, () => w.did.push(e)); }
        return play.call(this);
      };
    }, eq);
    await fetch(`${mock}/__nolyrics?ids=h2`);
    await signIn(page, base);
    // one song with timed lyrics, one with none
    for (const words of [true, false]) {
      await page.goto(base + '/artist/Hires%20Lab');
      await page.getByRole('link', { name: /Lab Album/ }).first().click();
      await page.locator('.tracks .track-main').nth(words ? 0 : 1).click();
      await page.getByRole('button', { name: 'Open Now Playing' }).click();
      const tab = (n: string) => page.getByRole('tab', { name: n, exact: true });
      await tab('Up next').click(); await page.waitForTimeout(2500);
      await page.evaluate(() => { document.title = 'THE-PLAYER'; });
      const rec = await ctx.newPage(); await recorder(rec, base); await page.bringToFront();
      await page.waitForTimeout(1500); await heard(rec);
      const still = await (async () => { await page.waitForTimeout(1500); return heard(rec); })();
      expect(still.n, 'the recorder hears the tab').toBeGreaterThan(100); expect(still.loud).toBeGreaterThan(0.001); expect(still.clicks, 'a page left alone is clean').toBe(0);
      const from = await page.evaluate(() => { const w = window as any; w.did = []; return { t: w.song.currentTime, at: performance.now() }; });
      const out: string[] = []; let glow = 0;
      // every page to every other
      const pages = ['Up next', 'Lyrics', 'Info', 'Visualisers', 'Lyrics', 'Up next', 'Visualisers', 'Info', 'Lyrics', 'Visualisers', 'Up next', 'Info', 'Up next'];
      for (let i = 1; i < pages.length; i++) {
        await tab(pages[i]).click(); await page.waitForTimeout(1300);
        if (pages[i] === 'Lyrics') {
          await expect(page.locator('#lyrics')).toHaveCount(words ? 1 : 0);
          glow = Math.max(glow, await page.locator('.ls-aura').evaluateAll((es) => Math.max(...es.map((e) => +(e as HTMLElement).style.getPropertyValue('--aura-lo') || 0))));
        }
        const h = await heard(rec), did = await page.evaluate(() => (window as any).did.splice(0));
        if (h.clicks || h.quiet || did.length) out.push(`${pages[i - 1]} > ${pages[i]}: ${h.clicks} broken, ${h.quiet} quiet of ${h.n}; ${did.join(', ')}`);
      }
      const drift = await page.evaluate((f) => (window as any).song.currentTime - f.t - (performance.now() - f.at) / 1000, from);
      console.log(`EQ ${eq}, words ${words}: drift ${drift.toFixed(3)} s; ${out.length ? out.join(' | ') : 'clean'}`);
      expect.soft(out).toEqual([]); expect.soft(Math.abs(drift)).toBeLessThan(0.08);
      expect.soft(glow, 'the glows of the Lyrics page still follow the music').toBeGreaterThan(0);
      await rec.close();
    }
  } finally { await browser.close(); await fetch(`${mock}/__nolyrics`).catch(() => {}); }
});
