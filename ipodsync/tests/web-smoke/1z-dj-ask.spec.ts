import { test, expect, Page } from '@playwright/test';

// "Talk to the DJ" (docs/dj-ask-report.md): POST /api/dj/ask turns the recognised words into an action for the signed-in person, and the mic button beside the
// controls (Now Playing, the player bar, the search box) listens with the browser's recogniser, here a stand-in that "hears" window.__said. The test server has no
// Cloudflare, so answers come back with no clip and show as a toast. Also: Settings → DJ from Now Playing's DJ button closes the player first.

async function signIn(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForLoadState('load');
  await page.waitForTimeout(1000);
}

async function live(page: Page, url: string) {
  const ws = page.waitForEvent('websocket', { predicate: (w) => w.url().includes('_blazor'), timeout: 20_000 });
  await page.goto(url);
  await ws; await page.waitForTimeout(800);
}

async function newQueue(page: Page) {
  await live(page, '/songs');
  await page.getByRole('button', { name: /^Play .+ by / }).first().click();
  await expect(page.getByRole('button', { name: 'Open Now Playing' })).toBeVisible({ timeout: 20_000 });
}

// a stand-in recogniser: start() "hears" window.__said after a moment (or nothing, when it is null, until stop())
const fakeRecogniser = () => {
  class FakeRec {
    lang = ''; continuous = false; interimResults = false; maxAlternatives = 1;
    onresult: any = null; onend: any = null; onerror: any = null; running = false;
    start() {
      const w = window as any;
      this.running = true; w.__listening = true; w.__starts = (w.__starts || 0) + 1;
      // a conversation: each start hears the next of __turns ('' = silence: the recogniser gives up, as a real one does when nobody speaks)
      const said = Array.isArray(w.__turns) && w.__turns.length ? w.__turns.shift() : w.__said;
      if (said) setTimeout(() => { if (!this.running) return; this.onresult?.({ results: [[{ transcript: said }]] }); this.stop(); }, 150);
      else if (said === '') setTimeout(() => this.stop(), 150);
    }
    stop() { if (!this.running) return; this.running = false; (window as any).__listening = false; setTimeout(() => this.onend?.(), 10); }
    abort() { this.stop(); }
  }
  // both names: newer Chromium has the unprefixed one too, and the page prefers it, so a stand-in under one name alone would be bypassed by the real recogniser
  (window as any).webkitSpeechRecognition = FakeRec;
  (window as any).SpeechRecognition = FakeRec;
  (window as any).__said = null;
};

test.describe.serial('talk to the DJ', () => {
  test('the endpoint understands requests for the signed-in person only', async ({ page, playwright, baseURL }) => {
    test.setTimeout(120_000);
    await signIn(page);
    await live(page, '/songs');
    const ask = async (text: string) => { const r = await page.request.post('/api/dj/ask', { data: { text } }); expect(r.ok()).toBe(true); return r.json(); };
    const artist = await ask('play Cobalt Sky');
    expect(artist).toMatchObject({ do: 'play', say: "Here's some Cobalt Sky.", clip: null, intent: 'Play' });
    expect(artist.paths.length).toBeGreaterThan(0);
    expect(await ask('next')).toMatchObject({ do: 'next', say: '' });
    expect(await ask('turn it up')).toMatchObject({ do: 'volumeup' });
    expect(await ask('DJ off')).toMatchObject({ do: 'djoff' });
    expect(await ask('shuffle my library')).toMatchObject({ do: 'play', say: 'Shuffling your library.' });
    expect(await ask('blah blah weather')).toMatchObject({ do: 'none', say: "Sorry, I didn't catch that." });
    // owner, 25 Nov: fillers, "something by", moods and decades on the web as on the phone
    expect(await ask('hey dj um can you play something by Cobalt Sky')).toMatchObject({ do: 'play', intent: 'Play' });
    expect((await ask('play late night music')).intent).toBe('Mood');
    expect((await ask('play some 90s music')).intent).toBe('Mood');
    expect(await ask('move on')).toMatchObject({ do: 'next' });
    expect((await page.request.post('/api/dj/ask', { data: { nope: 1 } })).status()).toBe(400);
    // no sign-in, no answer
    const anon = await playwright.request.newContext({ baseURL });
    expect((await anon.post('/api/dj/ask', { data: { text: 'next' } })).status()).toBe(401);
    expect((await anon.get('/api/dj/ask/landed?artist=a&title=b')).status()).toBe(401);
    await anon.dispose();
    expect(await (await page.request.get('/api/dj/ask/landed?artist=Nobody&title=Nothing')).json()).toEqual({ path: null });
  });

  test('the mic on Now Playing listens, then plays what was asked and shows the answer', async ({ page }) => {
    test.setTimeout(120_000);
    await page.addInitScript(fakeRecogniser);
    await signIn(page);
    await newQueue(page);
    // the player bar has one too
    await expect(page.locator('.player [data-testid="dj-mic"]')).toBeVisible();
    await page.getByRole('button', { name: 'Open Now Playing' }).click();
    await expect(page.locator('.ls-transport')).toBeVisible({ timeout: 20_000 });
    // on a PC the mic is in the bar under the controls, beside the DJ on the right (4w8)
    const mic = page.locator('.ls-tiles [data-testid="dj-mic"]');
    await expect(mic).toBeVisible();
    await expect(page.locator('.ls-tiles').getByRole('button', { name: 'DJ', exact: true })).toBeVisible();

    // nothing heard: listening until pressed again
    await mic.click();
    await expect(mic).toHaveAttribute('aria-pressed', 'true');
    await expect(mic).toHaveClass(/listening/);
    await expect.poll(() => page.evaluate(() => (window as any).__listening)).toBe(true);   // (the button shows the press at once; the recogniser follows when the server has answered)
    await mic.click();
    await expect(mic).toHaveAttribute('aria-pressed', 'false');
    await expect.poll(() => page.evaluate(() => (window as any).__listening)).toBe(false);

    // a request: carried out, and the answer shown (no Cloudflare here, so no voice)
    await page.evaluate(() => { (window as any).__said = 'play Cobalt Sky'; });
    await mic.click();
    // F26.5: the answer shows in the DJ bar's caption (or a toast where there is no bar)
    // what it heard shows in the DJ bar (F26.5); the song plays (the answer's words show as a toast or as the bar's caption when there is a voice)
    await expect(page.locator('.ls-np-title, .np-title, h1, h2').filter({ hasText: /Static|Meridian|Harbour|Orbit|Cobalt/ }).first()).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('.ls-transport')).toBeVisible();
    await expect(page.locator('.ls-side, .ls-main').getByText('Cobalt Sky').first()).toBeVisible({ timeout: 15_000 });
    await expect(mic).toHaveAttribute('aria-pressed', 'false');
    await page.screenshot({ path: 'test-results/shots/dj-ask-now-playing.png' });

    // a control: pause (once the new queue is really playing: a press while it is still loading would find nothing to pause, and the song would start after "pause")
    await expect(page.locator('.ls-play')).toHaveAttribute('aria-label', 'Pause', { timeout: 15_000 });
    await page.waitForTimeout(1000);
    await page.evaluate(() => { (window as any).__said = 'pause'; });
    await mic.click();
    await expect(page.locator('.ls-play')).toHaveAttribute('aria-label', 'Play', { timeout: 10_000 });
  });

  // talk to the DJ (owner, 28 Oct): the mic pauses the music (it heard the song otherwise); an answer as soon as they stop speaking, then (turn-taking,
  // 31 Oct) a short listen for a follow-up: nothing said, the mic stops and the song carries on (no waiting for "thanks"); asking for music plays it and ends it
  test('a request, an answer, a short listen for a follow-up: the music pauses while it listens, then the mic stops and the song carries on', async ({ page }) => {
    test.setTimeout(120_000);
    await page.addInitScript(fakeRecogniser);
    await signIn(page);
    await newQueue(page);
    await page.getByRole('button', { name: 'Open Now Playing' }).click();
    await expect(page.locator('.ls-play')).toHaveAttribute('aria-label', 'Pause', { timeout: 20_000 });
    const mic = page.locator('.ls-tiles [data-testid="dj-mic"]')   // (on a PC the mic is in the bar under the controls, beside the DJ)
    await page.evaluate(() => { (window as any).__turns = ["what's this song", '']; (window as any).__starts = 0; });
    await mic.click();
    await expect(page.locator('.ls-play')).toHaveAttribute('aria-label', 'Play', { timeout: 5_000 });   // paused while it listens
    await expect(page.locator('.ls-dock-mic .tw-lane.dj .tw-tx')).not.toBeEmpty({ timeout: 15_000 });     // the answer, in the player (4w8)
    await expect(page.locator('.ls-play')).toHaveAttribute('aria-label', 'Pause', { timeout: 10_000 });  // the song carries on
    await expect(mic).toHaveAttribute('aria-pressed', 'false');
    await page.waitForTimeout(1500);
    expect(await page.evaluate(() => (window as any).__starts)).toBe(2);                                 // the answer, one listen for a follow-up, then no more
    expect(await page.evaluate(() => (window as any).__listening)).toBe(false);

    // nothing said: it stops and the song carries on
    await page.evaluate(() => { (window as any).__turns = ['']; (window as any).__starts = 0; });
    await mic.click();
    // (it listened once, having paused the song first: only then is "Pause" again the song carrying on, and the next press a new conversation rather than the end of this one)
    await expect.poll(() => page.evaluate(() => (window as any).__starts)).toBe(1);
    await expect(page.locator('.ls-play')).toHaveAttribute('aria-label', 'Pause', { timeout: 10_000 });
    await expect(mic).toHaveAttribute('aria-pressed', 'false');

    // asking for music plays it at once, and nothing more is listened for
    await page.evaluate(() => { (window as any).__turns = ['play Echo Harbour', 'should not be heard']; (window as any).__starts = 0; });
    await mic.click();
    await expect(page.locator('.ls-side, .ls-main').getByText('Echo Harbour').first()).toBeVisible({ timeout: 15_000 });
    await page.waitForTimeout(1500);
    expect(await page.evaluate(() => (window as any).__starts)).toBe(1);
    await expect(page.locator('.ls-play')).toHaveAttribute('aria-label', 'Pause', { timeout: 10_000 });
  });

  test('the search box mic fills the search, or runs a request', async ({ page }) => {
    test.setTimeout(120_000);
    await page.addInitScript(fakeRecogniser);
    await signIn(page);
    await live(page, '/');
    const mic = page.locator('.top-search [data-testid="dj-mic"]');
    await expect(mic).toBeVisible();
    await page.evaluate(() => { (window as any).__said = 'delta hum'; });
    await mic.click();
    await page.waitForURL(/\/search\?q=delta%20hum/, { timeout: 15_000 });
    await expect(page.getByRole('searchbox', { name: 'Search' })).toHaveValue('delta hum');
    // a request is carried out instead of searched for
    await page.evaluate(() => { (window as any).__said = 'play Echo Harbour'; });
    await mic.click();
    await expect(page.getByRole('button', { name: 'Open Now Playing' })).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('.player .bar-text')).toContainText('Echo Harbour', { timeout: 15_000 });
    expect(new URL(page.url()).searchParams.get('q')).toBe('delta hum');
  });

  // owner, 17 Dec (2b6, 2b8): "…", and the DJ knows a live station, a radio station and DAB radio apart
  test('the DJ makes a live station of the liked songs and joins it, and plays a DAB station by name', async ({ page }) => {
    test.setTimeout(150_000);
    await page.addInitScript(fakeRecogniser);
    await signIn(page);
    await live(page, '/songs');
    const add = page.locator('.track button[aria-label="Add to liked songs"]');
    const liked = page.locator('.track button[aria-label="Remove from liked songs"]');
    // (each heart is seen on before the next: on a busy PC the same one was pressed twice, on and off, and four likes are no station)
    for (let n = await liked.count(); n < 6; n++) { await add.first().click(); await expect(liked).toHaveCount(n + 1); }
    const mic = page.locator('.top-search [data-testid="dj-mic"]');
    await page.evaluate(() => { (window as any).__said = 'create a live radio station called Sunday Best with my favourite songs'; });
    await mic.click();
    const bar = page.locator('section.player');
    // (the player shows the words said at once, 4w8: the station is made when the button is free again)
    // (and the answer itself is read: the words said hold the name too, so a DJ that played the liked songs instead got past here, 1 Jan)
    await expect(page.getByText(/Sunday Best is on air/).first()).toBeVisible({ timeout: 25_000 }); await expect(mic).not.toHaveClass(/busy/, { timeout: 25_000 });
    await page.screenshot({ path: 'test-results/shots/dj-made-station.png' });
    await live(page, '/stations');
    await expect(page.getByRole('region', { name: 'Made by you' }).getByRole('button', { name: /^Sunday Best/ })).toBeVisible({ timeout: 25_000 });
    await page.screenshot({ path: 'test-results/shots/dj-made-stations-page.png' });
    await page.evaluate(() => { (window as any).__said = 'play Lab FM London on DAB'; });
    await mic.click();
    await expect(bar.locator('.bar-text')).toContainText('Lab FM London', { timeout: 25_000 });
    // (the DJ is still answering while the button is busy, and takes no press; the station had begun before that)
    await expect(mic).not.toHaveClass(/busy/, { timeout: 15_000 });
    // (said once: the DJ listens on after its answer, and the same words heard again found no such station any more)
    await page.evaluate(() => { const w = window as any; w.__turns = ['delete my live station Sunday Best']; w.__said = ''; });
    await mic.click();
    await expect(page.getByText(/Sunday Best is off air/).first()).toBeVisible({ timeout: 25_000 }); await live(page, '/stations');
    await expect(page.getByRole('button', { name: /^Sunday Best/ })).toHaveCount(0);
  });

  // owner, 16 Dec (1r2) "…", reopened 17 Dec: each control said to the mic really happens on the page
  test('the DJ works the player: sound, speed, sleep, the queue, pages, and several at once', async ({ page }) => {
    test.setTimeout(240_000);
    await page.addInitScript(fakeRecogniser);
    await signIn(page);
    await newQueue(page);
    const toast = page.locator('.toast');
    const say = async (text: string) => {
      // whichever mic is on the screen: the player's own, or the bar's
      const mic = page.locator('.np [data-testid="dj-mic"]:visible, section.player [data-testid="dj-mic"]:visible').first();
      // (said once, then silence: the DJ listens on after an answer, heard the same words again, and the next press only ended that listening)
      await expect(mic).not.toHaveClass(/\b(on|busy|listening)\b/, { timeout: 20_000 });
      await page.evaluate((x) => { const w = window as any; w.__turns = [x]; w.__said = ''; }, text);
      await expect(mic).toBeEnabled({ timeout: 20_000 }); await mic.click(); await page.waitForTimeout(1500);
    };
    await say('set the volume to 40 and turn the bass up');
    await expect(toast.filter({ hasText: 'Volume 40. More bass.' })).toBeVisible({ timeout: 15_000 });
    expect(await page.evaluate(async () => (window as any).flacie.eqGet())).toEqual([4, 2, 0, 0, 0]);
    await expect.poll(() => page.evaluate(async () => Math.round((await (window as any).flacie.volume(null)) * 100))).toBe(40);
    await say("what's next");
    await expect(toast.filter({ hasText: /Next is .+, by .+/ })).toBeVisible({ timeout: 15_000 });
    await say('stop in an hour and show me the lyrics');
    await expect(page.locator('.np.lyrics-tab')).toBeVisible({ timeout: 15_000 });
    await page.screenshot({ path: 'test-results/shots/dj-control-lyrics.png' });
    await say('show me the visualisers');
    await expect(page.locator('.np.viz-tab')).toBeVisible({ timeout: 15_000 });
    await say('open the equaliser');
    await expect(page.locator('.np .eq-presets')).toBeVisible({ timeout: 15_000 });
    await page.screenshot({ path: 'test-results/shots/dj-control-eq.png' });
    await page.keyboard.press('Escape');
    await say('go to my playlists');
    await expect(page).toHaveURL(/\/playlists$/, { timeout: 15_000 });
    await say('make a queue of my most played then make a playlist called Gone Soon');
    await expect(page.getByText('Gone Soon', { exact: true }).first()).toBeVisible({ timeout: 15_000 });   // (each answer is waited for: on a busy PC the next words came before it)
    await say('delete the gone soon playlist');
    await expect(toast.filter({ hasText: 'Say yes to delete it.' })).toBeVisible({ timeout: 15_000 });
    await say('yes');   // (it asks first)
    await expect(page.getByText('Gone Soon', { exact: true })).toHaveCount(0, { timeout: 15_000 });
    await say('like this song and rate it 4 stars');
    await expect(toast.filter({ hasText: 'in your liked songs. 4 stars.' })).toBeVisible({ timeout: 15_000 });
    await say('move the music to the kitchen speaker');
    await expect(toast.filter({ hasText: /can’t see|Playing on/ })).toBeVisible({ timeout: 15_000 });
    await say('play it at 1.5 speed');
    // (these songs last three seconds and the next one starts at normal speed, so the words are checked; the rate itself is 1j's)
    await expect(toast.filter({ hasText: 'Playing at 1.5 times the speed.' })).toBeVisible({ timeout: 15_000 });
    await say('normal speed, turn autoplay off, clear the queue');
    await say("what's next");
    await expect(toast.filter({ hasText: 'Nothing’s lined up after this.' })).toBeVisible({ timeout: 15_000 });
    await say('turn autoplay on and cancel the sleep timer');
  });

  // a browser with no recogniser records instead (Brave, Firefox: /api/dj/hear); only one that can do neither has no mic
  test('no recogniser and no recorder in this browser: no mic anywhere', async ({ page }) => {
    test.setTimeout(120_000);
    await page.addInitScript(() => { delete (window as any).webkitSpeechRecognition; delete (window as any).SpeechRecognition; delete (window as any).MediaRecorder; });
    await signIn(page);
    await newQueue(page);
    await page.getByRole('button', { name: 'Open Now Playing' }).click();
    await expect(page.locator('.ls-transport')).toBeVisible({ timeout: 20_000 });
    await page.waitForTimeout(500);
    await expect(page.locator('[data-testid="dj-mic"]')).toHaveCount(0);
  });

  test('a title with descenders ("Lovegame") is not clipped on the player bar', async ({ page }) => {
    test.setTimeout(120_000);
    await signIn(page);
    await newQueue(page);
    const b = page.locator('.player .bar-text b').first();
    await expect(b).toBeVisible();
    // the bar's title set to "Lovegame" in the bar's own markup (last word in italics), then measured against every box that clips it
    const r = await b.evaluate((el) => {
      el.innerHTML = 'Love<i>game</i>';
      const range = document.createRange(); range.selectNodeContents(el);
      const text = range.getBoundingClientRect();
      let clip = Infinity;
      for (let n: HTMLElement | null = el; n; n = n.parentElement) {
        const s = getComputedStyle(n);
        // only a box that cuts downwards can cut a descender (the title clips sideways for its '…')
        if (s.overflowY !== 'visible') clip = Math.min(clip, n.getBoundingClientRect().bottom - parseFloat(s.borderBottomWidth || '0'));
      }
      return { textBottom: text.bottom, clip };
    });
    await page.screenshot({ path: '../../../docs/screens-new-look/dj-ask-bar-lovegame.png', clip: (await page.locator('.player').first().boundingBox())! });
    expect(r.textBottom).toBeLessThanOrEqual(r.clip + 0.5);
  });

  test('Settings → DJ from the DJ button closes Now Playing first', async ({ page }) => {
    test.setTimeout(120_000);
    await signIn(page);
    await newQueue(page);
    await page.getByRole('button', { name: 'Open Now Playing' }).click();
    await expect(page.locator('.ls-transport')).toBeVisible({ timeout: 20_000 });
    await page.locator('.ls-dock .ls-dj').click({ button: 'right' });   // (the top bar has one too, shown on a phone only)
    await page.waitForURL(/\/settings#dj$/, { timeout: 15_000 });
    await expect(page.locator('.ls-transport')).toHaveCount(0, { timeout: 10_000 });
    await expect(page.locator('#dj')).toBeVisible();
  });
});
