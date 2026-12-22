import { test, expect } from '@playwright/test';
import { signIn } from './sharp-helpers';

const MOCK = Number(process.env.MOCK_PORT || 8196);
const OPUS = `http://127.0.0.1:${MOCK}/Audio/s22/stream?static=true`;

// 3q8 (22 Dec), the web app on an iPhone's home screen. Two things only Safari does, made here in Chromium.
test('a browser that cannot play Opus or Ogg says so, and one that can does not', async ({ page, context }) => {
  const cookie = async () => (await context.cookies()).find((c) => c.name === 'flacie.cant')?.value ?? '';
  await signIn(page);
  await page.goto('/songs');
  expect(await cookie()).toBe('');
  await page.addInitScript(() => {
    const can = HTMLMediaElement.prototype.canPlayType;
    HTMLMediaElement.prototype.canPlayType = function (t: string) { return /ogg|webm/.test(t) ? '' : can.call(this, t); };
  });
  await page.goto('/songs');
  expect(await cookie()).toBe('opus.ogg.webm');
});

test('with the equaliser on, sound put to rest by a call is woken as the music goes on', async ({ page }) => {
  await signIn(page);
  await page.addInitScript(() => {
    localStorage.setItem('flacie.eq', '3,0,0,0,0');
    const w = window as any, real = Object.getOwnPropertyDescriptor(BaseAudioContext.prototype, 'state')!, resume = AudioContext.prototype.resume;
    w.__called = false; w.__woken = 0;
    Object.defineProperty(BaseAudioContext.prototype, 'state', { configurable: true, get() { return w.__called ? 'interrupted' : real.get!.call(this); } });
    AudioContext.prototype.resume = function () { if (w.__called) { w.__woken++; w.__called = false; } return resume.call(this); };
  });
  await page.goto('/songs');
  await page.locator('.track button.track-main').first().click();
  await expect(page.locator('.player button[aria-label^="Pause"]').first()).toBeVisible();
  await page.waitForTimeout(1000);
  await page.evaluate(() => (window as any).flacie.pause());
  await page.evaluate(() => { (window as any).__called = true; (window as any).flacie.play(); });
  await expect.poll(() => page.evaluate(() => (window as any).__woken)).toBeGreaterThan(0);
});

test('an Opus song goes as it is to a browser that plays it, and as an ordinary MP3 with a length to one that does not', async ({ page, context }) => {
  await signIn(page);
  await page.goto('/songs');
  const song = '/stream?p=' + encodeURIComponent(OPUS), ask = (range?: string) => page.evaluate(async ([u, r]) => { const x = await fetch(u!, { headers: r ? { Range: r } : {} }); const b = await x.arrayBuffer(); return { status: x.status, type: x.headers.get('content-type'), range: x.headers.get('content-range'), bytes: b.byteLength }; }, [song, range]);
  expect((await ask('bytes=0-1')).type).not.toContain('mpeg');
  await context.addCookies([{ name: 'flacie.cant', value: 'opus.ogg.webm', url: new URL(page.url()).origin }]);
  const first = await ask('bytes=0-1');
  expect(first).toMatchObject({ status: 206, bytes: 2 });
  expect(first.type).toContain('audio/mpeg');
  expect(first.range).toMatch(/^bytes 0-1\/\d+$/);
  const total = Number(first.range!.split('/')[1]);
  expect((await ask(`bytes=${total - 100}-`)).bytes).toBe(100);   // the end of the song: what a seek asks for
});
