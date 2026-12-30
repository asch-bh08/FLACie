import { test, expect, Page } from '@playwright/test';

// 4w8, the talk bar (docs/mockups/bar-words): the words while the mic is talked to, and the DJ's answer, are in the player itself. On a PC the mic
// stretches left into them (A) and both sides of the play buttons stay equally wide; on a phone the quality label opens into them (K).
// Headless Chromium has no recogniser: a stand-in "hears" what each start is told to.
const SHOTS = process.env.TALK_SHOTS;

async function signIn(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForLoadState('load');
  await page.waitForTimeout(1500);
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    // "hold:<words>": says them word by word and goes on hearing them (still talking); "ask:<words>": says them and stops; nothing planned: silence
    (window as any).__plan = [];
    class FakeRecogniser {
      onresult: any; onend: any; onerror: any; onspeechstart: any; lang = ''; continuous = false; interimResults = false; maxAlternatives = 1;
      t: any = 0; done = false;
      start() {
        const step: string = (window as any).__plan.shift() || '';
        if (!step) return;
        const words = step.slice(step.indexOf(':') + 1).split(' ');
        let n = 0;
        this.t = setInterval(() => {
          if (n >= words.length && step.startsWith('ask:')) return clearInterval(this.t);
          n = Math.min(words.length, n + 1);
          this.onspeechstart?.(); this.onresult?.({ results: [[{ transcript: words.slice(0, n).join(' ') }]] });
        }, 150);
      }
      finish() { clearInterval(this.t); if (this.done) return; this.done = true; setTimeout(() => this.onend?.(), 10); }
      stop() { this.finish(); }
      abort() { this.finish(); }
    }
    (window as any).SpeechRecognition = FakeRecogniser; (window as any).webkitSpeechRecognition = FakeRecogniser;
    const ss = window.speechSynthesis as any;
    if (ss) ss.speak = (u: any) => { setTimeout(() => { u.onstart?.(); setTimeout(() => u.onend?.(), 800); }, 50); };
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  expect((await page.request.post('/api/dj/settings', { data: { enabled: true, chatty: 'rare', deviceVoice: true, captions: true, cue: false } })).ok()).toBe(true);
  await page.goto('/songs');
  await page.waitForTimeout(1200);
  await page.getByRole('button', { name: /^Play .+ by / }).first().click();
  await expect(page.locator('section.player')).toBeVisible({ timeout: 20_000 });
  await page.locator('section.player .bar-song').click();
  await expect(page.locator('.np')).toBeVisible();
  await page.waitForTimeout(1500);
  await expect(page.locator('.np[data-talk]')).toHaveCount(0, { timeout: 20_000 });   // (what the DJ says over the first song is shown there too, 4z3)
  await page.mouse.move(700, 300);   // the pointer was on the small bar, where Up next now is: a button under it is drawn lifted
});

test.afterEach(async ({ page }) => {
  await page.request.post('/api/dj/settings', { data: { enabled: false, deviceVoice: false, chatty: 'often', cue: true } });
});

const YOU = 'play something slower by Aurora Vale and keep it going';
const plan = (page: Page, ...steps: string[]) => page.evaluate((s) => { (window as any).__plan.push(...s); }, steps);
const shot = async (page: Page, name: string) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/web-${name}.png` }); };
const still = (page: Page) => page.evaluate(() => ['.ls-title h2', '.ls-title .ls-heart', '.ls-times', '.ls-frame'].map((q) => { const r = document.querySelector(q)?.getBoundingClientRect(); return r ? [q, Math.round(r.top), Math.round(r.height)] : [q]; }));
const settle = (page: Page) => page.waitForTimeout(800);
// how wide each side's buttons are together, and where they sit
const sides = async (page: Page) => { await page.mouse.move(700, 300); await page.waitForTimeout(400); return page.evaluate(() => {
  const span = (sel: string) => {
    const r = [...document.querySelectorAll(sel)].map((e) => e.getBoundingClientRect()).filter((b) => b.width > 0 && b.height > 0);
    return { l: Math.min(...r.map((b) => b.left)), r: Math.max(...r.map((b) => b.right)), t: Math.min(...r.map((b) => b.top)) };
  };
  const left = span('.ls-dock-l .np-more, .ls-dock-l .devpick button, .ls-dock-next .ls-peek');
  const right = span('.ls-tiles > .ls-dj, .ls-tiles > .ls-dock-mic, .ls-tiles > .ls-dock-heart, .ls-tiles .ls-tile-eq .chipbtn, .ls-tiles .snd-speaker');
  return { left: left.r - left.l, right: right.r - right.l, lr: left.r, rl: right.l };
}); };
const transport = ['.ls-shuf', '.ls-prev', '.ls-play', '.ls-next', '.ls-rep'].map((s) => `.ls-transport ${s}`);

for (const [w, h] of [[1900, 1000], [1440, 900], [1280, 800]]) {
  test(`PC ${w}: the mic stretches into the words, both sides equally wide`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(900);
    const rest = await sides(page);
    expect(Math.abs(rest.left - rest.right), JSON.stringify(rest)).toBeLessThanOrEqual(1);
    await shot(page, `${w}-rest`);
    await plan(page, `hold:${YOU}`);
    const mic = page.locator('.ls-dock-mic button');
    await mic.click();
    const box = page.locator('.ls-dock-mic');
    await expect(box.locator('.tw-lane.you .tw-tx')).toHaveText(new RegExp('keep it going'), { timeout: 8_000 });
    await settle(page);
    const talk = await sides(page);
    expect(Math.abs(talk.left - talk.right), JSON.stringify(talk)).toBeLessThanOrEqual(1);
    expect((await box.boundingBox())!.width).toBeGreaterThan(150);
    // the DJ has slid beside Repeat, the words are between it and Like
    const dj = (await page.locator('.ls-tiles > .ls-dj').boundingBox())!, b = (await box.boundingBox())!, like = (await page.locator('.ls-tiles > .ls-dock-heart').boundingBox())!;
    expect(dj.x + dj.width).toBeLessThanOrEqual(b.x + 1);
    expect(b.x + b.width).toBeLessThanOrEqual(like.x + 1);
    // every other control is there and usable
    for (const s of transport) await expect(page.locator(s)).toBeVisible();
    const rep = (await page.locator('.ls-transport .ls-rep').boundingBox())!;
    expect(dj.x).toBeGreaterThanOrEqual(rep.x + rep.width - 1);
    await shot(page, `${w}-you`);
    // play/pause works while the words show (the press on the mic paused the song)
    const play = page.locator('.ls-transport .ls-play');
    await expect(play).toHaveAttribute('aria-label', 'Play');
    await play.click();
    await expect(play).toHaveAttribute('aria-label', 'Pause');
    // the music coming back ends a later turn only, so the mic is pressed again to stop
    await mic.click();
    // (stopping the mic sends what it heard, so the answer shows before the box closes)
    await expect.poll(async () => (await box.boundingBox())!.width, { timeout: 40_000 }).toBeLessThan(60);
  });
}

test('the DJ answers in the same place, then it closes', async ({ page }) => {
  test.setTimeout(90_000);
  await plan(page, "ask:what's this song");
  await page.locator('.ls-dock-mic button').click();
  await expect(page.locator('.np[data-talk="dj"]')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('.ls-dock-mic .tw-lane.dj .tw-tx')).not.toBeEmpty();
  await page.waitForTimeout(1500);
  await shot(page, '1440-dj');
  await expect(page.locator('.np[data-talk]')).toHaveCount(0, { timeout: 40_000 });
});

test('a narrow window puts the words above the bar', async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 800 });
  await page.waitForTimeout(900);
  // (the DJ's own hello may still be in the box)
  await expect.poll(async () => { const rest = await sides(page); return Math.abs(rest.left - rest.right); }, { timeout: 40_000 }).toBeLessThanOrEqual(1);
  await plan(page, `hold:${YOU}`);
  await page.locator('.ls-dock-mic button').click();
  await expect(page.locator('.ls-dock-mic .tw-lane.you .tw-tx')).toHaveText(/keep it going/, { timeout: 8_000 });
  await settle(page);
  const b = (await page.locator('.ls-dock-mic').boundingBox())!, like = (await page.locator('.ls-tiles > .ls-dock-heart').boundingBox())!;
  expect(b.y + b.height).toBeLessThanOrEqual(like.y);
  expect(b.x + b.width).toBeLessThanOrEqual(1000);
  const talk = await sides(page);
  expect(Math.abs(talk.left - (like.width * 4 + 30)), JSON.stringify(talk)).toBeLessThanOrEqual(1);
  await shot(page, '1000-you');
});

for (const w of [390, 360, 320]) {
  test(`phone ${w}: the label opens into the words and closes again`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: w === 320 ? 640 : 844 });
    await page.locator('#ls-tip button').click({ timeout: 3_000 }).catch(() => { });
    await page.waitForTimeout(900);
    const box = page.locator('.ls-chips .tw');
    await expect(box).toHaveCSS('opacity', '0');
    await shot(page, `${w}-rest`);
    const rest = await still(page);
    await plan(page, `hold:${YOU}`);
    await page.locator('.ls-top-mic button').click();
    await expect(box.locator('.tw-lane.you .tw-tx')).toHaveText(/keep it going/, { timeout: 8_000 });
    await settle(page);
    const b = (await box.boundingBox())!, play = (await page.locator('.ls-transport .ls-play').boundingBox())!;
    expect(Math.round(b.height)).toBe(46);
    expect(b.width).toBeGreaterThan(w - 120);
    expect(b.x).toBeGreaterThanOrEqual(0);
    expect(b.x + b.width).toBeLessThanOrEqual(w);
    expect(b.y + b.height).toBeLessThanOrEqual(play.y + 1);
    // nothing else moved for the words (4z3), and the artist's name is out of the way
    expect(await still(page)).toEqual(rest);
    await expect(page.locator('.ls-artist')).toHaveCSS('opacity', '0');
    for (const s of transport) await expect(page.locator(s)).toBeVisible();
    await shot(page, `${w}-you`);
    await page.locator('.ls-transport .ls-play').click();
    await expect(page.locator('.ls-transport .ls-play')).toHaveAttribute('aria-label', 'Pause');
    await page.locator('.ls-top-mic button').click();
    await expect(page.locator('.np[data-talk]')).toHaveCount(0, { timeout: 8_000 });
    await expect(box).toHaveCSS('opacity', '0');
  });
}

test('PC: the volume is one button with an upright slider under the pointer', async ({ page }) => {
  const slider = page.locator('.ls-tiles .ls-volpill input[type="range"]');
  expect((await page.locator('.ls-tiles .ls-volpill').boundingBox())!.width).toBeLessThan(60);
  await expect(slider).toHaveCSS('opacity', '0');
  await page.locator('.ls-tiles .snd-speaker').hover();
  await expect(slider).toHaveCSS('opacity', '1');
  const r = (await slider.boundingBox())!;
  expect(r.height).toBeGreaterThan(r.width * 3);
  await page.mouse.click(r.x + r.width / 2, r.y + r.height * 0.75);
  await expect.poll(() => slider.inputValue().then(Number)).toBeLessThan(45);
  // the player was told (the level it draws comes back from there)
  await expect(slider).toHaveAttribute('aria-valuetext', /^[23]\d%$/);
  await shot(page, '1440-volume');
});
