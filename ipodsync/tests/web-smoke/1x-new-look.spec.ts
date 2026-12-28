import { test, expect, Page } from '@playwright/test';
import { playerOptions, songOptions } from './player-options';

// the visualisers sit under the song's details since 9 Dec: scrolled to, as a person would, then wholly on screen. The test songs are 3 s long and
// each new one rebuilds the panel (and its scroll), so this scrolls and looks again until it holds
async function scrolledTo(page: Page, sel: string) {
  await expect.poll(async () => {
    try {
      const l = page.locator(sel).first();
      await l.evaluate((e) => e.scrollIntoView({ block: 'center' }));
      return await l.evaluate((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.top >= 0 && r.bottom <= innerHeight; });
    } catch { return false; }
  }, { timeout: 15_000, message: sel + ' scrolled into view' }).toBe(true);
}

// The full-screen player in design "I" (docs/superpowers/specs/design-2026-10-19): the cover runs full-bleed across the top and fades into the cover's
// ground colour, a serif title with its last word in italics, a RING seek bar (the song's loudness as bars round a rounded-square play button), tinted pill
// previous / next, nothing important in the bottom 100px of a phone, and on a PC a cover card, a wide panel and a bar along the bottom.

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

async function openPlayer(page: Page) {
  // clicks only once the page is live: a click on the copy the server drew first goes nowhere when it is replaced
  const ws = page.waitForEvent('websocket', { predicate: (w) => w.url().includes('_blazor'), timeout: 20_000 });
  await page.goto('/artist/Hires%20Lab');
  await ws; await page.waitForTimeout(600);
  await page.getByRole('link', { name: /Lab Album/ }).first().click();
  await page.locator('.tracks .track-main').first().click();
  await page.getByRole('button', { name: 'Open Now Playing' }).click();
  await expect(page.locator('.ls-names h2')).toBeVisible();
  await page.waitForTimeout(700);
}

test.describe('phone (390 x 844)', () => {
  test.beforeEach(async ({ page }) => {
    // (the sound itself, for the repeat test below)
    await page.addInitScript(() => { const op = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { if (!this.src.includes('pre=1')) (window as any).__sound = this; return op.call(this); }; });
    await page.setViewportSize({ width: 390, height: 844 }); await signIn(page); await openPlayer(page);
  });

  // owner, 12 Dec: "…": repeat-one shows its line with the times round, in place of Up next
  test('repeat one shows the On repeat line with the round, and the Up next peek goes', async ({ page }) => {
    const tip = page.locator('.ls-tip button');   // the first-run tip has the line's place until it is read (4s5)
    if (await tip.isVisible()) await tip.click();
    const rep = page.locator('.ls-transport .ls-rep');
    await rep.click(); await rep.click();   // off → all → one
    await expect(rep).toHaveAttribute('aria-label', /Repeat one/);
    const line = page.locator('.ls-onrepeat:not(.in-dock)');
    await expect(line).toBeVisible();
    await expect(line).toContainText('On repeat');
    // the round it is on: the first, or on a slow machine already a later one (the test song lasts 3 s; 25 Dec it stood at 6 by the time it was read)
    await expect(line.locator('.beads i.now')).toHaveText(/^\d+$/);
    const round = Number(await line.locator('.beads i.now').textContent());
    await expect(page.locator('.ls-peek')).toHaveCount(0);
    // the song goes round: the round counts up. Moved to near its end first: a spec before this one can have left the song at 2.5 minutes instead of 3 s (28 Dec)
    await page.evaluate(() => { const a = (window as any).__sound as HTMLMediaElement; if (a.duration > 10) a.currentTime = a.duration - 3; });
    await expect(line.locator('.beads i.now')).not.toHaveText(String(round), { timeout: 15_000 });
    expect(Number(await line.locator('.beads i.now').textContent())).toBeGreaterThan(round);
  });

  // 25 Dec (4j4's fresh eyes): the card was 46 px wide with its words one under the other and the rounds over them
  test('the On repeat card is as wide as the buttons over it, its words on one line, clear of the rounds', async ({ page }) => {
    const rep = page.locator('.ls-transport .ls-rep'); await rep.click(); await rep.click(); await expect(rep).toHaveAttribute('aria-label', /Repeat one/);
    for (const [w, h] of [[390, 844], [360, 780], [320, 640], [412, 915], [820, 1180]]) {
      await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(800);
      const r = await page.evaluate(() => { const e = document.querySelector('.ls-onrepeat:not(.in-dock)')!, q = (s: string) => { const b = e.querySelector(s)!.getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top, b: b.bottom, h: b.height }; }, c = getComputedStyle(e), o = e.getBoundingClientRect(), a = document.querySelector('.ls-actions.ls-phone')!.getBoundingClientRect();
        return { shown: c.display !== 'none', l: o.left, r: o.right, t: o.top, b: o.bottom, al: a.left, ar: a.right, words: q('b'), beads: q('.beads')}; });
      if (!r.shown) continue;
      const at = `${w}x${h}: ${JSON.stringify(r)}`;
      expect(r.r - r.l, at).toBeGreaterThan((r.ar - r.al) * .9); expect(r.words.h, at).toBeLessThan(26); expect(r.words.r, at).toBeLessThanOrEqual(r.beads.l + 1); expect(r.beads.r, at).toBeLessThanOrEqual(r.r); expect(r.b, at).toBeLessThanOrEqual(h);
    }
  });

  test('no picture is behind the player: the cover\'s own colour sinks into the ground (3h3a, 23 Dec)', async ({ page }) => {
    await expect(page.locator('.ls-hero')).toHaveCount(0);
    expect(await page.locator('.ls').evaluate((el) => getComputedStyle(el).backgroundImage)).toContain('linear-gradient');
    const ground = await page.locator('.ls').evaluate((el) => getComputedStyle(el).getPropertyValue('--ground').trim());
    expect(ground).toMatch(/^rgb\(\d+, \d+, \d+\)$/);
  });

  test('the title is serif with its last word in italics, the artist is bold, and the file is a mono chip', async ({ page }) => {
    const h2 = page.locator('.ls-names h2');
    expect(await h2.evaluate((e) => getComputedStyle(e).fontFamily)).toContain('Instrument Serif');
    const words = (await h2.innerText()).trim().split(/\s+/);
    expect((await h2.locator('i').innerText()).trim()).toBe(words[words.length - 1]);
    expect(await page.locator('.ls-artist').evaluate((e) => getComputedStyle(e).fontWeight)).toBe('700');
    expect(await page.locator('.ls-chip').first().evaluate((e) => getComputedStyle(e).fontFamily)).toContain('DM Mono');
    // the top pill names the album and the track
    await expect(page.locator('.ls-where')).toHaveText(/·\s*TRACK \d+$/);
  });

  test('the seek bar is a frame of the song shape round the cover card (as on a PC), with the time right under it; play is a rounded square', async ({ page }) => {
    const frame = (await page.locator('.ls-frame').boundingBox())!, cover = (await page.locator('.ls-cover').boundingBox())!, time = (await page.locator('.ls-times').boundingBox())!;
    expect(frame.width).toBeGreaterThan(250); expect(Math.abs(frame.width - frame.height)).toBeLessThan(1);
    expect(frame.x).toBeLessThan(cover.x); expect(frame.x + frame.width).toBeGreaterThan(cover.x + cover.width);
    // the time's row starts right under the frame (1g-2: the time has the row to itself)
    expect(time.y - (frame.y + frame.height)).toBeLessThan(10);
    expect(await page.locator('.ls-play').evaluate((e) => getComputedStyle(e).borderRadius)).not.toBe('50%');
    const wave = page.locator('.ls-frame canvas');
    await expect.poll(() => wave.evaluate((c: HTMLCanvasElement) => c.width), { timeout: 5_000 }).toBeGreaterThan(100);
    // (the canvas is sized before the shape arrives from the server, or from the browser working it out, so wait for the bars to be drawn)
    await expect.poll(() => wave.evaluate((c: HTMLCanvasElement) => { const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return n; }), { timeout: 20_000 }).toBeGreaterThan(200);
  });

  test('a tap on the frame seeks (the middle of its right side is a quarter of the song)', async ({ page }) => {
    const fr = (await page.locator('.ls-frame').boundingBox())!;
    const input = page.locator('.ls-ring input[type=range]');
    const max = Number(await input.getAttribute('max'));
    await page.mouse.click(fr.x + fr.width - 10, fr.y + fr.height / 2);
    // (the stand-in's songs are a few seconds long, so the value is whole seconds: allow one second either way)
    await expect.poll(async () => Math.abs(Number(await input.inputValue()) - max / 4), { timeout: 5_000 }).toBeLessThanOrEqual(1);
  });

  test('previous and next are tinted rounded rectangles; Shuffle and Repeat end the play row, the smallest, lit when on ("oO0Oo")', async ({ page }) => {
    const css = (n: string) => page.locator('.ls-transport').getByRole('button', { name: n }).evaluate((e) => { const s = getComputedStyle(e); return [s.backgroundColor, s.borderTopLeftRadius]; });
    for (const n of ['Previous', 'Next']) {
      const [bg, r] = await css(n);
      expect(bg, n).not.toBe('rgba(0, 0, 0, 0)'); expect(['16px', '18px'], n).toContain(r);
    }
    const shuf = page.locator('.ls-transport .ls-shuf'), rep = page.locator('.ls-transport .ls-rep');
    await expect(shuf).toBeVisible(); await expect(rep).toBeVisible();
    const words = await page.locator('.ls-actions > .ls-slot, .ls-actions .ls-more-btn').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')));
    expect(words).toEqual(['Lyrics', 'Visualisers', 'Info', 'More options']);   // (icons only since 28 Nov; Visualisers since 10 Dec)
    const before = await shuf.evaluate((e) => getComputedStyle(e).backgroundColor);
    await shuf.click(); await page.waitForTimeout(400);
    expect(await shuf.evaluate((e) => getComputedStyle(e).backgroundColor)).not.toBe(before);
    await shuf.click();
  });

  test('no main control is in the bottom 100px and there are no lyrics on the main screen', async ({ page }) => {
    // (the four buttons are under the Up next line since 27 Dec, 4s5, so they are the ones at the foot: clear of its edge)
    for (const [sel, clear] of [['.ls-prev', 90], ['.ls-ring', 90], ['.ls-next', 90], ['.ls-times', 90], ['.ls-actions', 20]] as const) {
      const b = (await page.locator(sel).boundingBox())!;
      expect(b.y + b.height, sel).toBeLessThanOrEqual(844 - clear);
    }
    await expect(page.locator('.ls-lyrics')).toHaveCount(0);
    // the time is easy to read and sits above the transport (shuffle and repeat beside it, previous / play / next below)
    const ring = (await page.locator('.ls-ring').boundingBox())!, time = (await page.locator('.ls-times').boundingBox())!;
    expect(time.y + time.height).toBeLessThanOrEqual(ring.y);
    expect(parseFloat(await page.locator('.ls-times').evaluate((e) => getComputedStyle(e).fontSize))).toBeGreaterThanOrEqual(14);
    // Info is a button under the controls again (owner, 28 Nov: "where's Info")
    await page.locator('.ls-actions').getByRole('button', { name: 'Info', exact: true }).click();
    await expect(page.locator('.ls')).toHaveClass(/panel-open/);
    // F (owner, 15 Dec): no tabs at the top on a phone; the foot's Info is lit and takes you back to the cover
    const footInfo = page.locator('.ls-side .ls-actions').getByRole('button', { name: 'Info', exact: true });
    await expect(footInfo).toHaveClass(/\bon\b/);
    await footInfo.click();
    await expect(page.locator('.ls-side .ls-actions')).toHaveCount(0);   // (the panel slides away with its own buttons: until it has gone there are two of each)
    await page.locator('.ls-actions').getByRole('button', { name: 'Lyrics' }).click();
    await expect(page.locator('.ls')).toHaveClass(/panel-open/);
  });

  // owner, 12 Dec: the Options button is gone; rating, speed, sleep, sound and the equaliser are rows of the one ⋯ menu, as on the phone
  test('rating, speed, sleep, sound and the equaliser are in the one ⋯ menu; no Options button', async ({ page }) => {
    await expect(page.getByRole('button', { name: 'Options', exact: true })).toHaveCount(0);
    await page.locator('.ls-more-btn:visible').first().click();
    const m = page.locator('.np-more .song-sheet:not(.m-ghost)');
    await songOptions(page); await expect(m.getByRole('group', { name: 'Rate this song' })).toBeVisible();
    await page.keyboard.press('Escape'); await expect(m).toHaveCount(0); await page.locator('.ls-more-btn:visible').first().click(); await playerOptions(page);
    for (const n of [/^Speed/, /^Sleep timer/, /^Sound/, /^Equaliser/]) await expect(m.getByRole('menuitem', { name: n })).toBeVisible();
    await m.getByRole('menuitem', { name: /^Equaliser/ }).click();
    await expect(m.getByRole('group', { name: 'Equaliser' }).locator('input[type=range]')).toHaveCount(5);
  });
});

for (const [w, h] of [[1280, 720], [1440, 900]]) {
  test.describe(`PC (${w} x ${h})`, () => {
    test.beforeEach(async ({ page }) => { await page.setViewportSize({ width: w, height: h }); await signIn(page); await openPlayer(page); });

    test('two halves: the cover, title and controls on the left, the panel on the right, the time right under the ring', async ({ page }) => {
      const box = async (s: string) => (await page.locator(s).first().boundingBox())!;
      // measured once the cover stands still: the page glides open, and on a busy machine it was still on its way (25 Dec)
      let last = ''; await expect.poll(async () => { const b = await box('.ls-cover'), now = `${Math.round(b.x)} ${Math.round(b.y)} ${Math.round(b.width)}`, same = now === last; last = now; return same; }, { intervals: [300], timeout: 15_000 }).toBe(true);
      const cover = await box('.ls-cover'), panel = await box('.ls-side'), title = await box('.ls-title'), tr = await box('.ls-transport'), frame = await box('.ls-frame'), time = await box('.ls-times');
      expect(panel.width / w).toBeGreaterThan(0.4); expect(panel.width / w).toBeLessThan(0.55);
      expect(panel.x).toBeGreaterThanOrEqual(cover.x + cover.width + 20);
      // the transport is in the now-playing bar along the bottom, below both halves
      expect(tr.y).toBeGreaterThanOrEqual(panel.y + panel.height - 1);
      expect(cover.y + cover.height).toBeLessThanOrEqual(title.y + 1);
      expect(title.y + title.height).toBeLessThanOrEqual(tr.y + 1);
      // the seek bar is a frame round the cover, and the time sits right under it
      expect(frame.x).toBeLessThan(cover.x); expect(frame.x + frame.width).toBeGreaterThan(cover.x + cover.width);
      expect(time.y).toBeGreaterThanOrEqual(cover.y + cover.height); expect(time.y - (frame.y + frame.height)).toBeLessThan(8);
      // no empty band above the player
      expect((await box('.ls-top')).y).toBeLessThan(30);
      expect(time.y + time.height).toBeLessThanOrEqual(h);
      expect(panel.y + panel.height).toBeLessThanOrEqual(h);
    });

    test('the Info tab: the file at a glance, its numbers as tiles, graph tabs and a live graph', async ({ page }) => {
      await page.getByRole('tab', { name: 'Info', exact: true }).click();
      await expect(page.locator('.info .fmt-big')).toBeVisible({ timeout: 20_000 });
      expect(await page.locator('.info-stats .stat').count()).toBeGreaterThanOrEqual(2);
      // where it plays from is no card in Info, and no word on the player (3t2), only Jellyfin's own mark (4d2)
      await expect(page.locator('.info-from')).toHaveCount(0);
      await expect(page.locator('.ls-chips .ls-from')).toHaveText('');
      // owner, 9 Dec: the song's details first; 10 Dec: the visualisers have their own tab, so Info has no graph
      expect(await page.locator('.info > *').first().getAttribute('class')).toContain('info-file');
      await expect(page.locator('.ls-info .graph-box')).toHaveCount(0);
      await expect(page.locator('.info-stats .stat', { hasText: 'kHz' })).toBeVisible();
      await page.getByRole('tab', { name: 'Visualisers', exact: true }).click();
      await page.locator('.viz-tile[data-viz="curve"]').click();   // the wall of every graph first (17 Dec, 2a5)
      await expect(page.locator('.ls-viz .graph-box')).toBeVisible({ timeout: 20_000 });
      const tabs = (await page.locator('.graph-tabs [role=tab]').allInnerTexts()).map((t) => t.trim());
      expect(tabs.slice(0, 8)).toEqual(['Ribbons', 'Round bars', 'Landscape', 'Drops', 'Spectrum', 'Visualizer', 'Spectrogram', 'Loudness']);
      await page.locator('.graph-tabs [role=tab]', { hasText: 'Spectrogram' }).dispatchEvent('click');
      await expect(page.locator('.graph-tabs [role=tab]', { hasText: 'Spectrogram' })).toHaveAttribute('aria-selected', 'true');
      await expect(page.locator('#viz.wall')).toBeVisible();
      // the graph on the whole screen (owner, 8 Nov): fills the screen, the tabs still switch it, and its ✕ closes it (Esc too, in a real browser)
      await page.locator('.graph-full-btn').click();
      await expect.poll(() => page.locator('#viz').evaluate((c) => c.getBoundingClientRect().height)).toBeGreaterThan(page.viewportSize()!.height * .5);
      await page.screenshot({ path: `test-results/graph-full-${page.viewportSize()!.width}.png` });
      // the row of names is there for a screen reader only: a click on the graph's name and ‹ › are how it is switched, and those are in one line at the top, uncut
      await expect(page.locator('.graph-box .graph-tabs')).toHaveClass(/sr-only/);
      const head = (await page.locator('.graph-box .graph-head').boundingBox())!, step = (await page.locator('.graph-box .gs-step.next').boundingBox())!;
      expect(head.y).toBeGreaterThanOrEqual(0); expect(step.y + step.height).toBeLessThanOrEqual(head.y + head.height + 0.5);
      await page.locator('.graph-tabs [role=tab]', { hasText: 'Spectrum' }).dispatchEvent('click');
      await expect(page.locator('#viz.curve')).toBeVisible();
      // play / pause without leaving the graph
      await page.locator('.graph-play').click();
      await expect(page.locator('.graph-play')).toHaveAttribute('aria-label', 'Play');
      await page.locator('.graph-play').click();
      await expect(page.locator('.graph-play')).toHaveAttribute('aria-label', 'Pause');
      await scrolledTo(page, '.graph-play');
      // the song and a seek bar in full screen (owner, 11 Nov), and the two new graphs
      await expect(page.locator('.graph-now .graph-song b')).toHaveText(/\S/);
      await scrolledTo(page, '.graph-seek input');
      // shuffle and repeat beside the transport, as in the player bar (owner, 12 Nov)
      await scrolledTo(page, '.graph-transport button[aria-label^="Shuffle"]');
      await scrolledTo(page, '.graph-transport button[aria-label^="Repeat"]');
      for (const [tab, cls] of [['Circle', 'ring'], ['Waveform', 'scope'], ['Orbit', 'orbit'], ['Skyline', 'skyline'], ['Dust', 'dust'], ['Bars', 'bars'], ['Aura', 'aura']]) {
        await page.locator('.graph-tabs [role=tab]', { hasText: new RegExp(`^\\s*${tab}\\s*$`) }).dispatchEvent('click');
        await expect(page.locator('#viz.' + cls)).toBeVisible();
        await page.waitForTimeout(600);
        await page.screenshot({ path: `test-results/graph-${cls}-${page.viewportSize()!.width}.png` });
      }
      await page.locator('.graph-full-btn').click();
      await expect(page.locator('.graph-box.full')).toHaveCount(0);
      // the graphs page (owner, 10 Dec night: "…"): ‹ › step through every graph, round from the last to the first
      const name = page.locator('.graph-box .gs-name h4'), count = page.locator('.graph-box .gs-count');
      await page.locator('.graph-tabs [role=tab]', { hasText: 'Spectrum' }).dispatchEvent('click');
      await expect(count).toHaveText(/^5 of \d+$/);
      await page.locator('.gs-step.next').click();
      await expect(name).toHaveText('Visualizer');
      await expect(count).toHaveText(/^6 of /);
      await page.locator('.graph-tabs [role=tab]', { hasText: 'Ribbons' }).dispatchEvent('click');
      await expect(count).toHaveText(/^1 of /);
      await page.locator('.gs-step.prev').click();
      await expect(count).toHaveText(/^(\d+) of \1$/);
      // ←/→ step too while the graphs have focus
      await page.locator('.gs-step.next').focus();
      await page.keyboard.press('ArrowRight');
      await expect(count).toHaveText(/^1 of /);
    });

    test('a press on the frame seeks: the middle of its right side is a quarter of the song', async ({ page }) => {
      const fr = (await page.locator('.ls-frame').boundingBox())!, input = page.locator('.ls-ring input[type=range]'), max = Number(await input.getAttribute('max'));
      // (the shape arrives after the canvas is sized, so wait for the bars to be drawn)
      await expect.poll(() => page.locator('.ls-frame canvas').evaluate((c: HTMLCanvasElement) => { const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return n; }), { timeout: 20_000 }).toBeGreaterThan(200);
      await page.mouse.click(fr.x + fr.width - 14, fr.y + fr.height / 2);
      await expect.poll(async () => Math.abs(Number(await input.inputValue()) - max / 4), { timeout: 5_000 }).toBeLessThanOrEqual(1);
    });

    test('Up next opens first; Lyrics and Info are there too; the options show inline', async ({ page }) => {
      // F (owner, 15 Dec): the phone's buttons in its order, Lyrics on the left, Up next on the right; Up next is still the one open first
      const tabs = await page.locator('.ls-seg [role=tab]').evaluateAll((b) => b.map((x) => x.getAttribute('aria-label')));
      expect(tabs).toEqual(['Lyrics', 'Visualisers', 'Info', 'Up next']);
      await expect(page.getByRole('tab', { name: 'Up next' })).toHaveAttribute('aria-selected', 'true');
      await expect(page.locator('.ls-tiles .eq-menu .chipbtn')).toBeVisible();   // Web A: the options are the bar's tiles (rating, speed and sleep in More)
      await expect(page.getByRole('button', { name: 'Options', exact: true })).toBeHidden();
      // the lyrics are in the app's own bold sans, not the title serif
      expect(await page.locator('.ls').evaluate((el) => { const o = document.createElement('ol'); o.className = 'ls-lyrics'; el.appendChild(o); const f = getComputedStyle(o).fontFamily; o.remove(); return f; })).not.toContain('Instrument Serif');
    });
  });
}

// Task 2: the seek bar's shape is there the moment a song starts. While one song plays (player open or not), the next two songs' shapes are fetched (or
// worked out) in the background and kept, so the next song draws at once without asking again. Not on mobile data.
test.describe('the shape is ready instantly', () => {
  const waveP = (u: string) => new URL(u).searchParams.get('p') ?? '';
  async function playAlbum(page: Page) {
    // clicks only once the page is live: a click on the copy the server drew first goes nowhere when it is replaced
  const ws = page.waitForEvent('websocket', { predicate: (w) => w.url().includes('_blazor'), timeout: 20_000 });
  await page.goto('/artist/Hires%20Lab');
  await ws; await page.waitForTimeout(600);
    await page.getByRole('link', { name: /Lab Album/ }).first().click();
    await page.locator('.tracks .track-main').first().click();
    await expect(page.locator('.bar-text b')).toBeVisible({ timeout: 20_000 });
  }

  test('the next two songs get their shapes while one plays, and the next one is drawn without asking again', async ({ page }) => {
    test.setTimeout(120_000);
    const asked: string[] = [];
    page.on('request', (r) => { if (r.url().includes('/api/wave') && r.method() === 'GET') asked.push(waveP(r.url())); });
    await signIn(page);
    // the server already keeps the album's shapes, as it does once anyone has played them (whether it does depends on which tests ran before: the page only
    // looks ahead for shapes the server has, and asks for the rest when a song starts)
    for (let i = 1; i <= 8; i++) {
      const p = `http://127.0.0.1:${process.env.MOCK_PORT || 8196}/Audio/h${i}/stream?static=true`;
      await expect.poll(async () => (await page.request.post('/api/wave?p=' + encodeURIComponent(p), { data: Array.from({ length: 200 }, (_, b) => 40 + (b % 50)) })).status(), { timeout: 20_000 }).toBe(204);
    }
    await playAlbum(page);
    // the player is not even open: two upcoming songs are asked about
    await expect.poll(() => new Set(asked).size, { timeout: 30_000 }).toBeGreaterThanOrEqual(2);
    const early = [...new Set(asked)];
    // the next song: its shape is already here, so opening the player on it asks nothing new for it
    await page.getByRole('button', { name: 'Next' }).first().click();
    await page.getByRole('button', { name: 'Open Now Playing' }).click();
    await expect(page.locator('.ls-names h2')).toBeVisible();
    await page.waitForTimeout(1500);
    const now = await page.evaluate(() => (window as any).flacie.npWaveFor?.() ?? '');
    expect(early).toContain(now);
    expect(asked.filter((p) => p === now)).toHaveLength(1);
  });

  test('on mobile data nothing is fetched ahead', async ({ page }) => {
    test.setTimeout(120_000);
    await page.addInitScript(() => Object.defineProperty(navigator, 'connection', { value: { type: 'cellular', saveData: false, addEventListener() { }, removeEventListener() { } }, configurable: true }));
    const asked: string[] = [];
    page.on('request', (r) => { if (r.url().includes('/api/wave')) asked.push(r.url()); });
    await signIn(page);
    await playAlbum(page);
    await page.waitForTimeout(6000);
    expect(asked).toHaveLength(0);
  });
});

test.describe('the full-screen player bar on a PC', () => {
  // owner, 12 Dec: "…": on a PC the times round sit in the bar, not under the title
  test('repeat one puts the On repeat line in the bar, between the mic and shuffle', async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await signIn(page); await openPlayer(page);
    const rep = page.locator('.ls-transport .ls-rep');
    await rep.click(); await rep.click();
    await expect(rep).toHaveAttribute('aria-label', /Repeat one/);
    const line = page.locator('.ls-dock-l .ls-onrepeat.in-dock');
    await expect(line).toBeVisible();
    await expect(page.locator('.ls-onrepeat:not(.in-dock)')).toBeHidden();
    const l = (await line.boundingBox())!, mic = (await page.locator('.ls-dock-l .ls-dock-mic button').first().boundingBox())!, shuf = (await page.locator('.ls-transport .ls-shuf').boundingBox())!;
    expect(l.x).toBeGreaterThanOrEqual(mic.x + mic.width); expect(l.x + l.width).toBeLessThanOrEqual(shuf.x);
    // one line, the bar's own height: never words stacked in a narrow column (12 Dec: it squeezed to one word a line)
    expect(l.height).toBeLessThanOrEqual(56);
    await expect(line.locator('.beads i.now')).toHaveText(/\d+/);
  });

  test('every button sits in one bar along the bottom with no seek bar in it, all one size, and its menus open upwards on screen', async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await signIn(page); await openPlayer(page);
    const bar = (await page.locator('.ls-dock').boundingBox())!;
    expect(bar.y + bar.height).toBeGreaterThanOrEqual(898);
    // owner, 28 Nov ("…"): More, Devices, the DJ and the mic on the left; Favourite, EQ and the volume on the right; Add and
    // Share are in More, not in the bar
    await expect(page.locator('.ls-dock button[aria-label="Add to playlist"], .ls-dock button[aria-label="Share"]')).toHaveCount(0);
    for (const sel of ['.ls-transport', '.ls-dock-l .ls-dock-mic button', '.ls-dock .np-more', '.ls-tiles .ls-dock-heart', '.ls-tiles .eq-menu .chipbtn', '.ls-tiles .ls-volpill']) {
      const b = (await page.locator(sel).first().boundingBox())!;
      expect(b.y, sel).toBeGreaterThanOrEqual(bar.y - 1); expect(b.y + b.height, sel).toBeLessThanOrEqual(bar.y + bar.height + 1);
    }
    // like the player bar on Home (owner, 12 Nov), the buttons on both sides one size, the DJ on the left and the mic on the right so they balance;
    // no seek bar in the bar ("…": the frame round the cover is the seek bar)
    await expect(page.locator('.ls-dock input[type=range][aria-label="Seek"]')).toHaveCount(0);
    await expect(page.locator('.ls-dock-l .ls-dj')).toBeVisible(); await expect(page.locator('.ls-dock-l .ls-dock-mic button')).toBeVisible();
    // and only there: the play row's own DJ and mic stay hidden on a PC (owner, 30 Nov: both showed twice)
    expect(await page.locator('.ls-transport .ls-dj, .ls-transport .dj-mic').evaluateAll((els) => els.filter((e) => (e as HTMLElement).offsetParent).length)).toBe(0);
    // the even dock (owner, 27 Nov: "…"): the left (4 slots) and the right (2 slots and the volume, two slots wide) are the same width
    // (measured over the buttons themselves: the groups' boxes can be a few px wider than what is drawn in them)
    await page.mouse.move(2, 2); await page.waitForTimeout(600);   // (a button under the mouse steps forward a little: 17 Dec, 1y4 11B)
    const extent = (sel: string) => page.evaluate((s) => { const rs = [...document.querySelectorAll(s)].map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0);
      return { l: Math.min(...rs.map((r) => r.left)), r: Math.max(...rs.map((r) => r.right)) }; }, sel);
    const lg = await extent('.ls-dock-l > *, .ls-dock-l .devpick, .ls-dock-l .ls-dock-mic button'), rg = await extent('.ls-tiles > *, .ls-tiles .eq-menu');
    expect(Math.abs((lg.r - lg.l) - (rg.r - rg.l))).toBeLessThanOrEqual(2);
    // every dock button is the same square slot with the kit's corner (18) and no word (owner, 28 Nov: "…"; the name stays in its
    // label); the transport cascades "oO0Oo": shuffle and repeat the smallest, previous / next bigger, play the biggest
    const slots = await page.locator('.ls-dock-l > button, .ls-dock-l .devpick button, .ls-dock-mic button, .ls-dock .np-more.d .ls-more-btn, .ls-tiles > button, .ls-tiles .eq-menu .chipbtn').evaluateAll((els) => els.filter((e) => (e as HTMLElement).offsetParent).map((e) => {
      const r = e.getBoundingClientRect(), ic = e.querySelector('svg')!.getBoundingClientRect(), word = [...e.querySelectorAll('span')].find((s) => (s as HTMLElement).offsetParent && s.textContent!.trim());
      return { n: e.getAttribute('aria-label'), w: Math.round(r.width), h: Math.round(r.height), r: getComputedStyle(e).borderTopLeftRadius, x: r.left, right: r.right, word: word ? word.getBoundingClientRect().top >= ic.bottom - 1 : false };
    }));
    expect(slots.length).toBe(6);
    for (const s of slots) { expect(s.w, s.n!).toBe(slots[0].w); expect(s.h, s.n!).toBe(s.w); expect(s.r, s.n!).toBe('18px'); expect(s.word, `${s.n} shows no word`).toBe(false); }
    const vol = (await page.locator('.ls-tiles .ls-volpill').boundingBox())!;
    expect(Math.round(vol.height)).toBe(slots[0].h);
    // the Volume slot's slider has the slot's width (owner, 28 Nov: it was squeezed between the mute and options buttons, under a word)
    expect((await page.locator('.ls-tiles .ls-volpill .vol input').boundingBox())!.width).toBeGreaterThan(60);
    // and no text in the slot (owner, 28 Nov: "…")
    expect(await page.locator('.ls-tiles .ls-volpill').evaluate((e) => [...e.querySelectorAll('*')].filter((x) => x.childNodes.length && [...x.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim()) && getComputedStyle(x).display !== 'none' && (x as HTMLElement).offsetParent !== null).length)).toBe(0);
    // the gaps are all the same, on both sides
    const lefts = slots.filter((s) => s.right <= vol.x).sort((a, b) => a.x - b.x);
    const gaps = lefts.slice(1).map((s, i) => Math.round(s.x - lefts[i].right));
    gaps.push(Math.round(vol.x - lefts[lefts.length - 1].right));
    const inGroups = gaps.filter((g) => g < 100);   // (not the one across the transport)
    expect(inGroups).toHaveLength(gaps.length - 1);
    for (const g of inGroups) expect(Math.abs(g - gaps[0])).toBeLessThanOrEqual(1);
    expect(Math.abs(vol.width - (2 * slots[0].w + gaps[0]))).toBeLessThanOrEqual(1);
    // balanced round the transport: as far from its left as the right group is from its right
    const tr = (await page.locator('.ls-transport').boundingBox())!;
    expect(Math.abs((tr.x - lg.r) - (rg.l - (tr.x + tr.width)))).toBeLessThanOrEqual(3);
    const transport = await page.locator('.ls-transport .ls-shuf, .ls-transport .ls-rep, .ls-transport .ls-pillbtn, .ls-transport .ls-play').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; }));
    expect(transport).toHaveLength(5);
    // (in the page's order: shuffle, previous, play, next, repeat)
    const [sh, pv, pl, nx, rp] = await Promise.all(['.ls-shuf', '.ls-prev', '.ls-play', '.ls-next', '.ls-rep'].map(async (c) => (await page.locator('.ls-transport ' + c).boundingBox())!));
    expect(sh.height).toBeLessThan(pv.height); expect(pv.height).toBeLessThan(pl.height);
    expect(rp.height).toBeLessThan(nx.height); expect(nx.height).toBeLessThan(pl.height);
    expect(sh.width).toBe(sh.height); expect(rp.width).toBe(rp.height);   // shuffle and repeat are squares
    // the top bar holds only close, where it plays from and Retro
    await expect(page.locator('.ls-top .ls-toolset')).toHaveCount(0);
    // More opens upwards, fully on screen
    const more = page.locator('.ls-dock .np-more button').first();
    const mb = (await more.boundingBox())!;
    await more.click();
    await page.waitForTimeout(600);   // (it grows out of the button for .4 s, 3m1)
    const menu = (await page.locator('.ls-dock .np-more .song-sheet:not(.m-ghost)').boundingBox())!;
    // above its button, fully on screen
    expect(menu.y).toBeGreaterThanOrEqual(0); expect(menu.y + menu.height).toBeLessThanOrEqual(mb.y + 1);
  });

  test('Web A: the left and right tiles sit evenly round the transport; the rest is in More; Sound pops up on hover with the volume', async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await signIn(page); await openPlayer(page);
    // since 10 Dec the dock's volume is the bar's own control (.vol inside the Sound tile)
    const tr = (await page.locator('.ls-transport').boundingBox())!;
    const left = (await page.locator('.ls-dock-l').boundingBox())!, right = (await page.locator('.ls-tiles').boundingBox())!;
    expect(left.x + left.width).toBeLessThan(tr.x); expect(right.x).toBeGreaterThan(tr.x + tr.width);
    // the left tiles line up with the title above them; the right ones are as far in from the right edge
    const title = (await page.locator('.ls-names h2').boundingBox())!;
    expect(Math.abs(left.x - title.x)).toBeLessThanOrEqual(3);
    expect(Math.abs((1440 - (right.x + right.width)) - left.x)).toBeLessThanOrEqual(3);
    await page.screenshot({ path: 'test-results/web-a-bar.png' });
    // the volume is in the bar itself (owner, 11 Nov: "…"): no pop-up to open first. Set, clicked, dragged, nudged with the keys and the wheel
    const bar = page.locator('.ls-volpill .vol input');
    await expect(bar).toBeVisible();
    const vol = () => page.evaluate(() => Math.round((window as any).flacie.volume() * 100));
    await bar.fill('40');
    await expect.poll(vol).toBe(40);
    await expect(page.locator('.ls-volpill .vol input')).toHaveAttribute('aria-valuetext', '40%');
    const tb = (await bar.boundingBox())!;
    await page.mouse.click(tb.x + tb.width * .9, tb.y + tb.height / 2);
    await expect.poll(vol).toBeGreaterThan(80);
    await page.mouse.move(tb.x + tb.width * .85, tb.y + tb.height / 2); await page.mouse.down();
    await page.mouse.move(tb.x + tb.width * .2, tb.y + tb.height / 2, { steps: 6 }); await page.mouse.up();
    await expect.poll(vol).toBeLessThan(35);
    const set = Number(await bar.inputValue());
    await bar.focus(); await page.keyboard.press('ArrowUp');
    await expect.poll(() => bar.inputValue()).toBe(String(set + 1));
    await page.mouse.move(tb.x + tb.width / 2, tb.y + tb.height / 2); await page.mouse.wheel(0, -100);
    // (2% a notch since the volume dial came in: flacie.js wheelStep)
    await expect.poll(() => bar.inputValue()).toBe(String(set + 3));
    await expect.poll(vol).toBe(set + 3);
    // the sound options open on a click of the speaker (owner, 10 Dec: the wave button went), everything inside the pop-up; Mute is a tile in it
    await page.getByRole('button', { name: 'Sound options' }).click();
    const pop = page.locator('.ls-volpill-pop');
    await pop.locator('.snd-mute').click();
    await expect.poll(vol).toBe(0);
    await pop.locator('.snd-mute').click();
    await expect.poll(vol).toBeGreaterThan(0);
    await expect(pop.getByRole('switch', { name: 'Even out volume' })).toBeVisible();
    const pb = (await pop.boundingBox())!;
    expect(pb.y).toBeGreaterThanOrEqual(0);
    for (const el of await pop.locator('.switch, .seg').all()) {
      const b = (await el.boundingBox())!;
      expect(b.x).toBeGreaterThanOrEqual(pb.x); expect(b.x + b.width).toBeLessThanOrEqual(pb.x + pb.width);
    }
    await page.screenshot({ path: 'test-results/web-a-sound.png' });
    await pop.getByRole('button', { name: 'Close', exact: true }).click();   // one X for every close (item 29)
    await expect(pop).toHaveCount(0);
    // a click outside it closes it too (owner, 12 Nov: "…")
    await page.getByRole('button', { name: 'Sound options' }).click();
    await expect(pop).toBeVisible();
    await page.mouse.click(700, 300);
    await expect(pop).toHaveCount(0);
    // More holds the rating, speed and the sleep timer (paused first: the test songs are 3 s long and a new music track starts at 1x)
    await page.mouse.move(10, 10);
    await page.locator('.ls-play[aria-label="Pause"]').click();
    await page.locator('.ls-dock .np-more button').first().click();
    const menu = page.locator('.ls-dock .np-more .song-sheet:not(.m-ghost)');
    await playerOptions(page);
    await menu.getByRole('menuitem', { name: /^Speed/ }).click();
    await menu.getByRole('menuitemradio', { name: '1.5x' }).click();
    await page.locator('.ls-dock .np-more button').first().click();
    await playerOptions(page);
    await expect(menu.getByRole('menuitem', { name: /^Speed/ })).toContainText('1.5x');
    await expect(menu.getByRole('menuitem', { name: /^Sleep timer/ })).toBeVisible();
    await page.screenshot({ path: 'test-results/web-a-more.png' });
    await songOptions(page); await expect(menu.getByRole('group', { name: 'Rate this song' })).toBeVisible();
  });
});
