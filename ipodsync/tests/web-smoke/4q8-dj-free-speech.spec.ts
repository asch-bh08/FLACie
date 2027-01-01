import { test, expect, Page } from '@playwright/test';

// 4q8: free speech to the DJ with no model set up: a story around the request, two things in one sentence, a word that leans on what was said before, and undo,
// each judged by what the player really did, on a phone's width and a PC's. The stand-in recogniser "hears" window.__said, as in 1z-dj-ask.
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

for (const [name, width, height] of [['small', 320, 568], ['phone', 390, 844], ['pc', 1366, 768]] as const) {
  test(`what is said in plain words is done by the player (${name})`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.addInitScript(fakeRecogniser);
    await page.setViewportSize({ width, height });
    await signIn(page);
    await newQueue(page);
    await page.getByRole('button', { name: 'Open Now Playing' }).click();
    const play = page.locator('.ls-play'), mic = page.locator(name === 'pc' ? '.ls-tiles [data-testid="dj-mic"]' : '[data-testid="dj-mic"]:visible').last();
    await expect(play).toHaveAttribute('aria-label', 'Pause', { timeout: 20_000 });
    const say = async (words: string) => {
      await page.evaluate((w) => { (window as any).__said = w; }, words);
      await expect(mic).toHaveAttribute('aria-pressed', 'false');
      const at = Date.now(); await mic.click(); return () => Date.now() - at;
    };
    const now = () => page.evaluate(() => ({ title: navigator.mediaSession.metadata?.title ?? '', artist: navigator.mediaSession.metadata?.artist ?? '' }));
    const shot = (n: string) => page.screenshot({ path: `test-results/shots/4q8-${name}-${n}.png` });

    // a story around it
    let took = await say("right people are coming round at seven so could you put some Cobalt Sky on");
    await expect.poll(async () => (await now()).artist, { timeout: 15_000 }).toContain('Cobalt Sky');
    console.log(`${name}: story ${took()} ms`);
    await expect(play).toHaveAttribute('aria-label', 'Pause', { timeout: 15_000 });
    await page.waitForTimeout(1000); await shot('story');

    // two things at once: paused, and the name said
    const title = (await now()).title; expect(title).not.toBe('');
    took = await say("pause that and remind me what it's called");
    await expect(play).toHaveAttribute('aria-label', 'Play', { timeout: 10_000 });
    console.log(`${name}: pause ${took()} ms`);
    await expect(page.getByText(new RegExp(`(this is|that's|it's|called).*${title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i')).filter({ visible: true }).first()).toBeVisible({ timeout: 10_000 });
    await shot('pause');

    // on again, and liked with words that lean on the song
    await say('ok carry on, and like this one while you are at it');
    await expect(play).toHaveAttribute('aria-label', 'Pause', { timeout: 10_000 });
    await expect(page.locator('button[aria-label^="Unlike"]:visible, button[aria-label^="Remove from"]:visible, button[aria-pressed="true"][aria-label*="ike"]:visible').first()).toBeVisible({ timeout: 10_000 });
    await shot('like');

    // talk in the room changes nothing
    await say('so I told him we should never play that at a wedding');
    await page.waitForTimeout(2500);
    expect((await now()).artist).toContain('Cobalt Sky');   // (the songs here are 3 s long, so the title may have gone on)
    await expect(play).toHaveAttribute('aria-label', 'Pause');
    await shot('room');
  });
}

// one short question when the request leaves something open, done on the answer and really there; then taken back. One press of the mic, one talk: what each side
// said is read from the player's own lines ("You: ...", "DJ: ...")
for (const [name, width, height] of [['phone', 390, 844], ['pc', 1366, 768]] as const) {
  test(`it asks once, does what the answer says, and takes it back (${name})`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.addInitScript(fakeRecogniser);
    await page.setViewportSize({ width, height });
    await signIn(page);
    await newQueue(page);
    await page.getByRole('button', { name: 'Open Now Playing' }).click();
    const play = page.locator('.ls-play'), mic = page.locator(name === 'pc' ? '.ls-tiles [data-testid="dj-mic"]' : '[data-testid="dj-mic"]:visible').last();
    await expect(play).toHaveAttribute('aria-label', 'Pause', { timeout: 20_000 });
    await page.evaluate(() => {
      const w = window as any; w.__talk = []; w.__before = [];   // (the last answer stays on the page until the next one: it is not heard twice)
      new MutationObserver(() => { for (const e of document.querySelectorAll('*')) if (!e.children.length && /^(You|DJ): ./.test(e.textContent ?? '') && w.__talk.at(-1) !== e.textContent && !w.__before.includes(e.textContent)) w.__talk.push(e.textContent); })
        .observe(document.body, { subtree: true, childList: true, characterData: true });
    });
    const list = name === 'pc' ? 'Rainy garden' : 'Night bus';
    const talk = async (...turns: string[]) => {
      await page.evaluate((t) => { const w = window as any; w.__turns = [...t, '']; w.__said = ''; w.__before = w.__talk; w.__talk = []; }, turns);
      await mic.click();
      await expect.poll(() => page.evaluate((n) => (window as any).__turns.length <= 1 && (window as any).__talk.filter((x: string) => x.startsWith('DJ: ')).length >= n, turns.length), { timeout: 30_000 }).toBe(true);   // (a thing done ends the talk: no listen after it)
      await expect(mic).toHaveAttribute('aria-pressed', 'false', { timeout: 10_000 });
      const said = await page.evaluate(() => (window as any).__talk as string[]); console.log(name, JSON.stringify(said)); return said.filter((x) => x.startsWith('DJ: '));
    };
    const lists = async () => { const p = await page.context().newPage(); await live(p, '/playlists'); const n = await p.getByText(list, { exact: true }).count(); await p.close(); return n; };
    const added = await talk('add this to a playlist', list);
    expect(added[0]).toMatch(/^DJ: Which playlist should I add it to\?/);
    expect(added[1]).toMatch(new RegExp(`^DJ: Added .+ to ${list}\\.`));
    expect(added.filter((x) => x.includes('?'))).toHaveLength(1);
    expect(await lists()).toBeGreaterThan(0);
    await page.screenshot({ path: `test-results/shots/4q8-${name}-asked.png` });
    const back = await talk('no, undo that');
    await page.screenshot({ path: `test-results/shots/4q8-${name}-undone.png` });
    expect(back.at(-1)).toBe(`DJ: ${list} is gone again.`);
    expect(await lists()).toBe(0);
  });
}
