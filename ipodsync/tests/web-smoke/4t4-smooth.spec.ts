import { test, expect, Page } from '@playwright/test';
import { signIn } from './sharp-helpers';
import { setupDone } from './setup-done';

/** Home with its columns and its dial: the library read in (Home has neither without a song, and this file may be the first to ask) and the setup guide done. */
async function home(page: Page) {
  await signIn(page);
  await page.goto('/songs'); await expect(page.locator('.tracks .track-main').first()).toBeVisible({ timeout: 30_000 });
  await page.goto('/'); await setupDone(page);
}

// 4t4 (31 Dec): what made frames late on every page. The numbers are measured with tools/perf/smooth.mjs (docs/BENCHMARKS.md); here only the causes:
// - a wheel listener on the whole page that may stop the scroll: every notch waited for the page's own thread
// - the same for a finger: touch listeners on the whole page (Now Playing's pull, the faders of the old players)
// - Home's columns laid out from nothing again though nothing about them had changed

test('4t4: no scroll waits for the page, and the wheel still turns the volume', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => {
    const w = window as any, was = EventTarget.prototype.addEventListener; w.__holds = [];
    EventTarget.prototype.addEventListener = function (this: any, type: string, f: any, o: any) {
      if (type === 'wheel' && o?.passive === false && (this === document || this === window || this === document.body || this === undefined)) w.__holds.push(String(f).slice(0, 80));
      return was.call(this, type, f, o);
    };
  });
  await signIn(page);
  await page.goto('/artist/Hires%20Lab');
  await page.getByRole('link', { name: /Lab Album/ }).first().click();
  await page.locator('.tracks .track-main').first().click();
  expect(await page.evaluate(() => (window as any).__holds)).toEqual([]);
  const bar = page.locator('input[type=range][aria-label="Volume"]:visible').first();
  await expect(bar).toBeVisible();
  const at = async () => Number(await bar.inputValue());
  const was = await at(), way = was > 50 ? 1 : -1, y = await page.evaluate(() => scrollY);
  await bar.hover(); await page.mouse.wheel(0, 100 * way);
  await expect.poll(async () => (await at() - was) * -way).toBeGreaterThan(0);
  expect(await page.evaluate(() => scrollY)).toBe(y);   // (the page under it stands still)
});

test('4t4: Home\'s columns are worked out again only when something about them changed', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await home(page);
  const tri = page.locator('.home-tri').first();
  await expect(tri).toBeVisible();
  await page.waitForTimeout(4000);   // (its covers and words are in, and it was fitted to them)
  const written = (change: string) => tri.evaluate(async (t, change) => {
    let n = 0; const mo = new MutationObserver((l) => { n += l.length; }); mo.observe(t, { attributes: true, attributeFilter: ['style'] });
    if (change) (t as HTMLElement).style.setProperty('--acts', change);
    await new Promise((r) => setTimeout(r, 50)); mo.takeRecords(); n = 0;
    (window as any).flacie.homeLevel(); await new Promise((r) => setTimeout(r, change ? 1500 : 300)); mo.disconnect(); return n;
  }, change);
  const stood = await tri.getAttribute('style');
  expect(await written('')).toBe(0);
  expect(await tri.getAttribute('style')).toBe(stood);
  expect(await written('77px')).toBeGreaterThan(0);   // (something is not as it was left: fitted again, to the same)
  expect(await tri.evaluate((t) => (t as HTMLElement).style.getPropertyValue('--acts'))).not.toBe('77px');
});

test.describe('4t4: a finger', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
  test('no scroll by finger waits for the page, and Now Playing and a fader still follow it', async ({ page }) => {
    await page.addInitScript(() => {
      const w = window as any, was = EventTarget.prototype.addEventListener; w.__holds = []; w.__stopped = [];
      EventTarget.prototype.addEventListener = function (this: any, type: string, f: any, o: any) {
        if (/^touch(start|move)$/.test(type) && o?.passive === false && (this === document || this === window || this === document.body || this === undefined)) { if (!String(f).includes('_hitTargetInterceptor')) w.__holds.push(type + String(f).slice(0, 80)); };
        return was.call(this, type, f, o);
      };
      for (const t of ['touchstart', 'touchmove']) was.call(window, t, (e: any) => w.__stopped.push([t, e.defaultPrevented]), { passive: true });
    });
    await signIn(page);
    const c = await page.context().newCDPSession(page);
    const send = (type: string, x = 0, y = 0) => c.send('Input.dispatchTouchEvent', { type: type as any, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
    const stopped = (t: string) => page.evaluate((t) => (window as any).__stopped.some((s: any) => s[0] === t && s[1]), t);
    await page.goto('/songs');
    await page.locator('.track-main').first().click();
    await page.locator('.player [aria-label="Open Now Playing"]').first().click();
    const np = page.locator('.np.ls:not(.closing)');
    await expect(np).toBeVisible();
    await page.waitForTimeout(1200);   // (it has grown to its full size)
    const b = (await np.locator('.np-cover').first().boundingBox())!, x = b.x + b.width / 2, y = b.y + 60;
    const top = () => np.evaluate((e) => Math.round(e.getBoundingClientRect().top));
    await send('touchStart', x, y);
    for (let i = 1; i <= 8; i++) { await send('touchMove', x, y + i * 18); await page.waitForTimeout(16); }
    await expect.poll(top).toBeGreaterThan(40);
    expect(await stopped('touchmove')).toBe(true);
    await send('touchEnd');
    await expect.poll(top).toBe(0);
    // the picture under the finger goes while it is pulled (the next song's cover comes): it still follows, and goes back when let go
    await page.waitForTimeout(500);
    await page.evaluate(([x, y]) => { const s = document.createElement('div'); s.id = 'gone'; s.style.cssText = `position:fixed;left:${x - 40}px;top:${y - 40}px;width:80px;height:80px;z-index:99`; document.querySelector('.np.ls:not(.closing)')!.append(s); }, [x, y]);
    await send('touchStart', x, y);
    for (let i = 1; i <= 4; i++) { await send('touchMove', x, y + i * 18); await page.waitForTimeout(16); }
    const half = await top(); await page.evaluate(() => document.getElementById('gone')!.remove());
    for (let i = 5; i <= 8; i++) { await send('touchMove', x, y + i * 18); await page.waitForTimeout(16); }
    await expect.poll(top).toBeGreaterThan(half);
    await send('touchEnd');
    await expect.poll(top).toBe(0);
    // the boombox's volume goes to where the finger is
    await page.evaluate(() => localStorage.setItem('flacie.ipod', JSON.stringify({ model: 'classic6', look: 1, panel: false, scene: 3 })));
    await page.goto('/ipod');
    const f = page.locator('[data-testid=retro] input[data-fader][data-ctl=volume]').first();
    await expect(f).toBeVisible({ timeout: 20_000 });
    await page.waitForTimeout(800);
    const r = (await f.boundingBox())!, fx = r.x + r.width / 2;
    await send('touchStart', fx, r.y + r.height * 0.3);
    for (let i = 1; i <= 6; i++) { await send('touchMove', fx, r.y + r.height * (0.3 + i * 0.08)); await page.waitForTimeout(16); }
    expect(Math.abs(Number(await f.inputValue()) - 15)).toBeLessThanOrEqual(10);
    expect(await stopped('touchstart')).toBe(true);
    await send('touchEnd');
    expect(await page.evaluate(() => (window as any).__holds)).toEqual([]);
  });
});

test('4t4: Home at rest asks for no frames, and its dial still turns by key, click and drag', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  // how often each piece of the page's own script asks for the next frame, by the name of what is to run
  await page.addInitScript(() => {
    const w = window as any, was = w.requestAnimationFrame.bind(w); w.__asks = {};
    w.requestAnimationFrame = (f: any) => { w.__asks[f.name || '?'] = (w.__asks[f.name || '?'] || 0) + 1; return was(f); };
  });
  await home(page);
  const stage = page.locator('.odial-stage:visible').first(), item = stage.locator('.odial-item').first();
  await expect(item).toBeVisible();
  await page.waitForTimeout(4000);   // (its covers are in and it was laid out)
  const place = () => item.evaluate((e) => (e as HTMLElement).style.transform);
  const asks = () => page.evaluate(async () => { const w = window as any; w.__asks = {}; await new Promise((r) => setTimeout(r, 1000)); return Math.max(0, ...Object.values(w.__asks) as number[]); });
  expect(await asks()).toBeLessThan(10);   // (it was 60)
  const settled = async (from: string) => { await expect.poll(place).not.toBe(from); await page.waitForTimeout(1500); expect(await asks()).toBeLessThan(10); };
  let was = await place();
  await stage.focus(); await page.keyboard.press('ArrowRight'); await settled(was);
  was = await place();
  // (the one beside the chosen one: an account with two covers on its dial has no third to click, 1 Jan)
  const n = await stage.locator('.odial-item').count(), at = Number(await stage.locator('.odial-item[aria-pressed=true]').getAttribute('data-i'));
  await stage.locator(`.odial-item[data-i="${(at + 1) % n}"]`).click(); await settled(was);
  was = await place();
  const b = (await stage.boundingBox())!, y = b.y + b.height * .75;
  await page.mouse.move(b.x + b.width / 2, y); await page.mouse.down(); for (let i = 1; i <= 10; i++) await page.mouse.move(b.x + b.width / 2 - i * 14, y); await page.mouse.up(); await settled(was);
});

test('4t4: a song\'s menu opened and closed on Home does not lay its columns out again', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await home(page);
  const tri = page.locator('.home-tri').first();
  await expect(tri).toBeVisible();
  await page.waitForTimeout(4000);
  await tri.evaluate((t) => { const w = window as any; w.__wrote = 0; new MutationObserver((l) => { w.__wrote += l.length; }).observe(t, { attributes: true, attributeFilter: ['style'] }); });
  const stood = await tri.getAttribute('style');
  await tri.locator('.htri-mid li.track button[aria-haspopup]:visible').first().click();
  const menu = page.locator('.song-sheet:not(.m-ghost)').first();
  await expect(menu).toBeVisible(); await page.waitForTimeout(700);
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden(); await page.waitForTimeout(700);
  expect(await page.evaluate(() => (window as any).__wrote)).toBe(0);   // (it was laid out five times)
  expect(await tri.getAttribute('style')).toBe(stood);
});

/** Notes each time the page's own script asks for a frame: whose, and when. */
const noteFrames = (page: Page) => page.addInitScript(() => {
  const w = window as any, was = w.requestAnimationFrame.bind(w); w.__frames = [];
  w.requestAnimationFrame = (f: any) => { w.__frames.push([f.name || '?', performance.now()]); return was(f); };
});
const framesOf = (page: Page, name: string, ms = 1000) => page.evaluate(async ([n, t]) => { const w = window as any; w.__frames = []; await new Promise((r) => setTimeout(r, t as number)); return w.__frames.filter((x: any) => x[0] === n).length as number; }, [name, ms] as const);

test('4t4: fade between songs asks for frames only while a song fades', async ({ page }) => {
  test.setTimeout(120_000);
  await noteFrames(page);
  await page.addInitScript(() => { const op = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { this.loop = true; return op.call(this); }; });   // (the song stays on)
  await signIn(page);
  await page.goto('/artist/Hires%20Lab');
  await page.getByRole('link', { name: /Lab Album/ }).first().click();
  await page.locator('.tracks .track-main').first().click();
  const f = (code: string) => page.evaluate(`(() => { const f = window.flacie; return ${code}; })()`) as Promise<any>;
  await expect.poll(() => f('!f.clock()[2] && f.clock()[1] > 3'), { timeout: 20_000 }).toBe(true);
  // (one second of fade, so there is a middle of the song to sit in)
  await f('(f.xfade(1, true, true), f.seek(0.2))');
  await expect.poll(() => f('f.xfade()'), { timeout: 5_000 }).toBeLessThan(0.9);
  // the quiet middle: counted at every step until it was one (it was 60 a second all through the song)
  await page.evaluate(() => { const w = window as any, len = w.flacie.clock()[1]; w.__mid = []; w.__t = setInterval(() => { const t = w.flacie.clock()[0]; if (t > 1.3 && t < len - 1.5) { w.__mid.push(w.__frames.filter((x: any) => x[0] === 'xfadeStep' && x[1] > performance.now() - 100).length); } }, 100); });
  await expect.poll(() => page.evaluate(() => (window as any).__mid.length), { timeout: 20_000 }).toBeGreaterThan(8);
  const mid = await page.evaluate(() => { const w = window as any; clearInterval(w.__t); return w.__mid as number[]; });
  console.log('fade frames in the middle', JSON.stringify(mid));
  expect(mid.reduce((a, b) => a + b, 0) / mid.length).toBeLessThan(1);
  // and it still fades out at the end, and in after a seek
  await f('f.seek(f.clock()[1] - 0.5)');
  await expect.poll(() => f('f.xfade()'), { timeout: 5_000, intervals: [30] }).toBeLessThan(0.9);
  await f('f.seek(2)'); await expect.poll(() => f('f.xfade()'), { timeout: 5_000 }).toBe(1);
  await f('f.pause()'); await page.waitForTimeout(400);
  expect(await framesOf(page, 'xfadeStep')).toBeLessThan(5);
});

test('4t4: a paused song\'s ring asks for no frames, and still follows a press, a new size and Play', async ({ page }) => {
  test.setTimeout(120_000);
  await noteFrames(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => { const op = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { this.loop = true; return op.call(this); }; });
  await signIn(page);
  await page.goto('/artist/Hires%20Lab');
  await page.getByRole('link', { name: /Lab Album/ }).first().click();
  await page.locator('.tracks .track-main').first().click();
  await page.locator('.player [aria-label="Open Now Playing"]').click();
  const cv = page.locator('.ls-frame canvas'); await expect(cv).toBeVisible();
  const paused = () => page.evaluate(() => (window as any).flacie.clock()[2] as boolean);
  await expect.poll(paused, { timeout: 20_000 }).toBe(false);
  await expect.poll(() => framesOf(page, 'draw'), { timeout: 15_000 }).toBeGreaterThan(10);   // while it plays it moves in every frame
  await page.evaluate(() => (window as any).flacie.pause());
  await expect.poll(paused).toBe(true); await page.waitForTimeout(1000);
  expect(await framesOf(page, 'draw')).toBeLessThan(10);   // (it was 60)
  const drawn = () => cv.evaluate((c) => (c as HTMLCanvasElement).toDataURL());
  // a press on the frame at three o'clock, held: the bars up to there light up while it is still paused
  const was = await drawn(), b = (await cv.boundingBox())!;
  await page.mouse.move(b.x + b.width - 14, b.y + b.height / 2); await page.mouse.down();
  await expect.poll(drawn, { timeout: 3000 }).not.toBe(was);
  await page.mouse.up(); await page.waitForTimeout(600);
  // another window: drawn again at its size
  const wide = await cv.evaluate((c) => (c as HTMLCanvasElement).width);
  await page.setViewportSize({ width: 1100, height: 720 });
  await expect.poll(() => cv.evaluate((c) => { const k = c as HTMLCanvasElement; return Math.abs(k.width - k.clientWidth * devicePixelRatio) <= 1; }), { timeout: 3000 }).toBe(true);
  expect(await cv.evaluate((c) => (c as HTMLCanvasElement).width)).not.toBe(wide);
  await page.evaluate(() => (window as any).flacie.play());
  await expect.poll(paused).toBe(false);
  await expect.poll(() => framesOf(page, 'draw'), { timeout: 10_000 }).toBeGreaterThan(10);
});

test('4t4: words that roll ask for no frames while they stand still at an end', async ({ page }) => {
  test.setTimeout(90_000);
  await noteFrames(page);
  await page.setViewportSize({ width: 360, height: 780 });
  await signIn(page);
  await page.goto('/songs');
  const title = page.locator('.frame-title').first();
  await expect(title).toBeVisible(); await page.waitForTimeout(1500);
  await title.evaluate((e) => { e.textContent = 'Music for the Jilted Generation'; });
  await expect(title).toHaveAttribute('data-roll', 'on', { timeout: 10_000 });
  // it goes to its end and comes back, resting 1.6 s at each; the longest time in which nothing asked for a frame is such a rest (it was one frame)
  const r = await title.evaluate(async (e) => {
    const w = window as any, xs: number[] = []; w.__frames = [];
    for (let i = 0; i < 120; i++) { xs.push(e.scrollLeft); await new Promise((f) => setTimeout(f, 100)); }
    const at = w.__frames.filter((x: any) => x[0] === 'step').map((x: any) => x[1] as number); let gap = 0; for (let i = 1; i < at.length; i++) gap = Math.max(gap, at[i] - at[i - 1]);
    return { gap, most: Math.max(...xs), over: e.scrollWidth - e.clientWidth, back: xs.lastIndexOf(0) > xs.indexOf(Math.max(...xs)) };
  });
  console.log('roll', JSON.stringify(r));
  expect(r.most).toBeGreaterThanOrEqual(r.over - 1);   // all the way to the end
  expect(r.back).toBe(true);                            // and back
  expect(r.gap).toBeGreaterThan(1000);
});
