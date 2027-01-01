import { test, expect, chromium, Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';

// 4v2, heard with a real voice: a spoken sentence (made into a file by Windows' own voice, never played) is the browser's microphone, and the words it is
// heard as go through the player bar. Only on a Windows PC, when asked: it needs Google Chrome, whose recogniser asks Google, and ffmpeg.
//   REAL_VOICE=1 node squad/test/check.mjs --here --say 1z-real-voice
test.skip(!process.env.REAL_VOICE || process.platform !== 'win32', 'asked for with REAL_VOICE=1, on Windows');
test.setTimeout(120_000);

const ps = (script: string) => execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', 'Add-Type -AssemblyName System.Speech; ' + script], { encoding: 'utf8', timeout: 60_000, windowsHide: true }).trim();
const format = 'New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(48000, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono)';
// a second of quiet first, as between a press and the first word
const speak = (words: string, wav: string) => ps(`$v = New-Object System.Speech.Synthesis.SpeechSynthesizer; $v.SetOutputToWaveFile('${wav}', (${format})); $b = New-Object System.Speech.Synthesis.PromptBuilder; $b.AppendBreak([TimeSpan]::FromMilliseconds(1000)); $b.AppendText("${words}"); $v.Speak($b); $v.Dispose()`);
const writeDown = (wav: string) => ps(`$r = New-Object System.Speech.Recognition.SpeechRecognitionEngine; $r.LoadGrammar((New-Object System.Speech.Recognition.DictationGrammar)); $r.SetInputToWaveFile('${wav}'); $t = @(); while ($x = $r.Recognize()) { $t += $x.Text }; $t -join ' '`);

async function open(wav: string, baseURL: string, channel?: 'chrome') {
  const browser = await chromium.launch({ channel: channel ?? 'chromium', headless: true, args: ['--mute-audio', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-audio-capture=${wav}%noloop`] });
  const page = await (await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 } })).newPage();
  await page.addInitScript(() => {
    const w = window as any;
    w.__errors = [];
    // the recogniser is the browser's own, given the microphone made of the file: on its own it might open this PC's real one
    const R = w.webkitSpeechRecognition;
    if (R) {
      const start = R.prototype.start;
      R.prototype.start = function () {
        this.addEventListener('error', (e: any) => w.__errors.push(e.error));
        navigator.mediaDevices.getUserMedia({ audio: true }).then((s) => {
          const t = s.getAudioTracks()[0];
          if (!/fake/i.test(t.label)) { t.stop(); w.__errors.push('not the made microphone: ' + t.label); return; }
          start.call(this, t);
        });
      };
    }
    // the DJ's voice is the device's: never aloud here
    const ss = window.speechSynthesis as any;
    if (ss) ss.speak = (u: any) => { setTimeout(() => { u.onstart?.(); setTimeout(() => u.onend?.(), 2500); }, 50); };
    // what the bar shows, each time it changes
    w.__seen = []; let last = '', t0 = 0;
    setInterval(() => {
      const np = document.querySelector<HTMLElement>('.np'), who = np?.dataset.talk || '';
      const text = who ? document.querySelector(`.ls-dock-mic .tw-lane.${who} .tw-tx`)?.textContent?.trim() || '' : '';
      if (who + text === last) return;
      last = who + text; t0 ||= performance.now();
      w.__seen.push({ ms: Math.round(performance.now() - t0), who, text });
    }, 40);
  });
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  expect((await page.request.post('/api/dj/settings', { data: { enabled: true, chatty: 'rare', deviceVoice: true, captions: true, cue: false } })).ok()).toBe(true);
  await page.goto('/songs');
  await page.waitForTimeout(1200);
  await page.getByRole('button', { name: /^Play .+ by / }).first().click();
  await expect(page.locator('section.player')).toBeVisible({ timeout: 20_000 });
  await page.locator('section.player .bar-song').click();
  await expect(page.locator('.np')).toBeVisible();
  await page.waitForTimeout(1500);
  await expect(page.locator('.np[data-talk]')).toHaveCount(0, { timeout: 20_000 });
  await page.evaluate(() => { (window as any).__seen.length = 0; });
  return { browser, page };
}
type Seen = { ms: number; who: string; text: string };
const seen = (page: Page): Promise<Seen[]> => page.evaluate(() => (window as any).__seen);
const where = (page: Page) => page.evaluate(() => {
  const r = (q: string) => { const b = document.querySelector(q)!.getBoundingClientRect(); return { l: Math.round(b.left), r: Math.round(b.right) }; };
  return { repeat: r('.ls-transport .ls-rep'), dj: r('.ls-tiles > .ls-dj'), words: r('.ls-dock-mic'), like: r('.ls-tiles > .ls-dock-heart') };
});
const tell = async (page: Page, name: string) => {
  const s = await seen(page), you = s.filter((x) => x.who === 'you'), dj = s.filter((x) => x.who === 'dj');
  console.log(name, 'errors', JSON.stringify(await page.evaluate(() => (window as any).__errors)), 'you', you.map((x) => `${x.ms}:${x.text}`).join(' | '));
  console.log(name, `dj ${dj[0]?.ms} to ${dj.at(-1)?.ms}:`, dj.reduce((a, x) => x.text.length > a.length ? x.text : a, ''));
};

for (const [name, words, want] of [['song', "What's this song?", /what.?s this song/i], ['beatles', 'Play something by the Beatles', /play something by the beatles/i]] as const) {
  test(`Chrome's own recogniser hears "${words}"`, async ({ baseURL }, info) => {
    const wav = info.outputPath(name + '.wav'); fs.mkdirSync(info.outputDir, { recursive: true }); speak(words, wav);
    const { browser, page } = await open(wav, baseURL!, 'chrome');
    try {
      await page.locator('.ls-dock-mic button').click();
      await expect(page.locator('.np[data-talk="you"]')).toBeVisible({ timeout: 15_000 });
      await page.waitForTimeout(400);
      const at = await where(page); console.log(name, JSON.stringify(at));
      await expect(page.locator('.np[data-talk="dj"]')).toBeVisible({ timeout: 20_000 });
      await expect(page.locator('.np[data-talk]')).toHaveCount(0, { timeout: 40_000 });
      const s = await seen(page), you = s.filter((x) => x.who === 'you' && x.text), dj = s.filter((x) => x.who === 'dj' && x.text);
      expect(you.at(-1)!.text).toMatch(want);
      expect(you.length, 'the words came live, not all at once').toBeGreaterThan(1);
      expect(dj.length).toBeGreaterThan(0);
      expect(at.words.l).toBeGreaterThanOrEqual(at.repeat.r);
      expect(at.words.r).toBeLessThanOrEqual(at.like.l + 1);
    } finally { await tell(page, name); await browser.close(); }
  });
}

// "What's this song?" is answered at once: the words still have to stand long enough to be read. (Windows mishears that one even from the clean file,
// so there the sentence itself is given back, and only the Beatles are written down from the recording, whose "Play" it may take for another word.)
for (const [name, words, want] of [['recorded', 'Play something by the Beatles', /something by the beatles/i], ['recorded-quick', "What's this song?", null]] as const) {
  test(`a browser whose recogniser has no service records "${words}", and what is written down goes through the bar`, async ({ baseURL }, info) => {
    const wav = info.outputPath('mic.wav'), sent = info.outputPath('sent.webm'), heard = info.outputPath('heard.wav');
    fs.mkdirSync(info.outputDir, { recursive: true }); speak(words, wav);
    const { browser, page } = await open(wav, baseURL!);
    await page.evaluate(() => localStorage.setItem('flacie.micRecord', '1'));   // what the page keeps once a recogniser had no service (Brave)
    let text = '';
    try {
      // Cloudflare's Whisper is not asked here: Windows' own recogniser writes down the very recording the page sent
      await page.route('**/api/dj/hear', async (route) => {
        fs.writeFileSync(sent, route.request().postDataBuffer()!);
        execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', sent, '-ar', '48000', '-ac', '1', heard], { timeout: 30_000, windowsHide: true });
        text = want ? writeDown(heard) : words;
        console.log(name, JSON.stringify({ seconds: route.request().headers()['x-seconds'], bytes: fs.statSync(sent).size, text }));
        await route.fulfill({ json: { text } });
      });
      await page.locator('.ls-dock-mic button').click();
      await expect(page.locator('.np[data-talk="dj"]')).toBeVisible({ timeout: 40_000 });
      await expect(page.locator('.np[data-talk]')).toHaveCount(0, { timeout: 40_000 });
      if (want) expect(text).toMatch(want);
      const s = await seen(page), you = s.findIndex((x) => x.who === 'you' && x.text);
      expect(s[you]?.text).toBe(text);
      expect(s[you + 1].ms - s[you].ms, 'the words stand before the answer takes their place').toBeGreaterThan(600);
      expect(s.filter((x) => x.who === 'dj' && x.text).length).toBeGreaterThan(0);
    } finally { await tell(page, name); await browser.close(); }
  });
}
