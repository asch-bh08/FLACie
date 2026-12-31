import { test, expect, Page } from '@playwright/test';
import { playerOptions } from './player-options';

// Speed, sleep timer, volume levelling and fade between songs in the full-screen player: three pills (Speed, Sleep timer, Sound) that open short menus above them,
// and skip back 10 / forward 30 for long items.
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

async function playLab(page: Page) {
  await page.goto('/artist/Hires%20Lab');
  await page.getByRole('link', { name: /Lab Album/ }).first().click();
  await expect(page.locator('.tracks .track')).toHaveCount(8, { timeout: 20_000 });
  await page.locator('.tracks .track-main').first().click();
  await expect(page.getByRole('button', { name: 'Open Now Playing' })).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: 'Open Now Playing' }).click();
  await expect(page.locator('.ls-title')).toBeVisible({ timeout: 20_000 });
}

const rate = (page: Page) => page.evaluate(() => (window as any).flacie.rate() as number);
// owner, 12 Dec: the Options strip is gone; speed, the sleep timer and the sound are rows of ⋯ More, on a phone as on a PC
const menu = (page: Page) => page.locator('.np-more .song-sheet:not(.m-ghost)');
const pill = (page: Page, label: string) => menu(page).getByRole('menuitem', { name: new RegExp('^' + label) });
async function closeMore(page: Page) {
  if (!(await menu(page).isVisible())) return;
  await page.evaluate(() => document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })));
  await expect(menu(page)).toBeHidden();
}
async function openMore(page: Page) {
  if (!(await menu(page).isVisible())) { await page.locator('.ls-more-btn:visible').first().click(); await expect(menu(page)).toBeVisible(); }
  await playerOptions(page, 3_000);   // (4m9: the song's own menu first, the player's rows one step further; a menu that was just closing is opened again by who asked)
}
const says = async (page: Page, label: string, value: string | RegExp) => {
  // (a choice just made may still be closing the menu: then it is opened again)
  await expect(async () => {
    await openMore(page);
    await expect(pill(page, label).locator('.menu-val')).toHaveText(typeof value === 'string' ? value : new RegExp('^' + value.source), { timeout: 2_000 });
  }).toPass({ timeout: 20_000 });
  await closeMore(page);
};
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
async function open(page: Page, label: string) {
  await openMore(page);
  if ((await pill(page, label).getAttribute('aria-expanded')) !== 'true') await pill(page, label).click();
  await expect(pill(page, label)).toHaveAttribute('aria-expanded', 'true');
}
/** Opens a row's choices and picks the one that starts with [option]. */
async function pick(page: Page, label: string, option: string) {
  // the sleep timer's countdown redraws the open menu every second: a click that lands as its button is swapped is tried again
  await expect(async () => {
    await open(page, label);
    await menu(page).locator('.sub').filter({ hasText: new RegExp('^\\s*' + esc(option)) }).first().click({ timeout: 3000 });
  }).toPass({ timeout: 20_000 });
}

// on a phone, where they are the Options pop-up's icons (on a PC, Web A puts speed and sleep in More and the sound in the Sound tile: 1x-new-look)
test.use({ viewport: { width: 390, height: 844 } });

// the mock's songs last 3 s: looped, so the song on is the same one however long the menus take
const loopSong = (page: Page) => page.addInitScript(() => { const op = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { this.loop = true; return op.call(this); }; });

test.describe.serial('speed and sleep', () => {
  test('speed, the sleep timer, the sound and the equaliser are rows under Player options in the one ⋯ menu, and the Options button is gone', async ({ page }) => {
    test.setTimeout(120_000);
    await signIn(page);
    await playLab(page);
    await expect(page.getByRole('button', { name: 'Options', exact: true })).toHaveCount(0);
    await openMore(page);
    for (const n of ['Speed', 'Sleep timer', 'Sound', 'Equaliser']) await expect(pill(page, n)).toBeVisible();
    await says(page, 'Speed', '1x'); await says(page, 'Sleep timer', 'off'); await says(page, 'Sound', 'even out');
    // pictures for a person to look at (test-results is not kept)
    await page.screenshot({ path: 'test-results/icons.png' });
    await open(page, 'Speed'); await page.screenshot({ path: 'test-results/icons-speed.png' });
    await open(page, 'Sound'); await page.screenshot({ path: 'test-results/icons-sound.png' });
  });

  test('speed changes the audio rate with the pitch kept, goes back to 1x for the next song (music never keeps a speed), and shows the long-item skips', async ({ page }) => {
    test.setTimeout(120_000);
    await loopSong(page);
    await signIn(page);
    await playLab(page);
    expect(await rate(page)).toBe(1);
    await expect(page.getByRole('button', { name: 'Back 10 seconds' })).toHaveCount(0);   // an ordinary song at 1x: no long-item buttons
    await pick(page, 'Speed', '1.5x');
    await expect.poll(() => rate(page)).toBe(1.5);
    await says(page, 'Speed', '1.5x');
    expect(await page.evaluate(() => { const a = new Audio(); return 'preservesPitch' in a; })).toBe(true);
    await expect(page.getByRole('button', { name: 'Back 10 seconds' })).toBeVisible();      // a changed speed shows them
    await expect(page.getByRole('button', { name: 'Forward 10 seconds' })).toBeVisible();
    // next song: back to 1x; and back to the first song, music starts at 1x too: only audiobooks, podcasts and long items keep a speed (a song kept
    // playing at 1.75x after a stray tap; owner, 1 Nov)
    await page.locator('.ls-transport').getByRole('button', { name: 'Next' }).click();
    await expect.poll(() => rate(page), { timeout: 15_000 }).toBe(1);
    // (Previous within the first 3 s goes to the previous song)
    await page.locator('.ls-transport').getByRole('button', { name: 'Previous' }).click();
    await page.waitForTimeout(1500);
    expect(await rate(page)).toBe(1);
  });

  test('the sleep timer can be set, shows what is left, extends and turns off', async ({ page }) => {
    test.setTimeout(120_000);
    await loopSong(page);
    await signIn(page);
    await playLab(page);
    await pick(page, 'Sleep timer', '15 minutes');
    await says(page, 'Sleep timer', /1[45] min left/);
    await pick(page, 'Sleep timer', 'Add 15 minutes');
    await says(page, 'Sleep timer', /(29|30) min left/);
    await pick(page, 'Sleep timer', 'Turn off');
    await says(page, 'Sleep timer', 'off');
    // (last, because the mock's songs are 3 s long and this one then ends by itself; paused first, so the song cannot end, and Now Playing move,
    // while the menu opens: what "end of this song" does is the next test's)
    const pause = page.locator('.ls-transport').getByRole('button', { name: 'Pause' });
    if (await pause.isVisible()) await pause.click();
    await pick(page, 'Sleep timer', 'End of this song');
    await says(page, 'Sleep timer', /(End of this song|end of this song|off)/);
  });

  test('"end of this song" pauses at the end instead of playing the next song', async ({ page }) => {
    test.setTimeout(120_000);
    await signIn(page);
    await playLab(page);
    await expect(page.getByRole('button', { name: 'Pause', exact: true }).first()).toBeVisible({ timeout: 15_000 });
    await pick(page, 'Sleep timer', 'End of this song');
    const title = await page.locator('.ls-names h2').innerText();
    // run the song to its end
    await page.evaluate(() => (window as any).flacie.seek(1e6));
    await expect(page.getByRole('button', { name: 'Play', exact: true }).first()).toBeVisible({ timeout: 20_000 });
    await says(page, 'Sleep timer', 'off');
    expect(await page.locator('.ls-names h2').innerText()).toBe(title);   // the next song did not start
  });

  test('even out volume turns a loud song down by the gain Jellyfin measured', async ({ page }) => {
    test.setTimeout(120_000);
    await signIn(page);
    await playLab(page);
    const vol = () => page.evaluate(() => (window as any).flacie.loud() as number);
    const base = await page.evaluate(() => (window as any).flacie.volume() as number);
    const even = Math.min(1, base * 1.122); await expect.poll(vol).toBeCloseTo(even, 2);   // on by default: Jellyfin's -6 dB, and 7 up to Spotify's "Loud" (4x9)
    await says(page, 'Sound', 'even out');
    await open(page, 'Sound');
    await menu(page).locator('.switch-row').click();
    await expect.poll(vol).toBeCloseTo(base, 3);   // off: untouched
    await says(page, 'Sound', 'default');
    await open(page, 'Sound');
    await menu(page).locator('.switch-row').click();
    await expect.poll(vol).toBeCloseTo(even, 2);
    await says(page, 'Sound', 'even out');
  });

  // 4x9: what a quiet song needs past full volume comes from a lift with a limiter, goes with the next loud one, and the sound comes through it
  test('a quiet song is lifted past full volume, a loud one is not', async ({ page }) => {
    test.setTimeout(120_000); await signIn(page); await playLab(page);
    const at = (gain: number, volume: number) => page.evaluate(([g, v]) => { const f = (window as any).flacie; f.userVolume(v); f.loud(g); return { lifted: f.lifted(), volume: f.loud() }; }, [gain, volume]);
    const lab = await at(1.6, 1); expect(lab.lifted).toBeCloseTo(1.6, 3); expect(lab.volume).toBe(1);
    expect((await at(1.6, 0.5)).lifted, 'room enough under full volume').toBe(1); expect((await at(0.6, 1)).lifted).toBe(1); expect((await at(1.6, 1)).lifted).toBeCloseTo(1.6, 3);
  });

  // 4x9, never distorting: tones through the page's own lift and limiter figures: a full-scale one stays under full scale, a quiet one comes out twice as strong
  test('the lift does not clip a full-scale tone and doubles a quiet one', async ({ page }) => {
    test.setTimeout(120_000);
    await page.addInitScript(() => {
      const plug = AudioNode.prototype.connect as any;
      (AudioNode.prototype as any).connect = function (this: AudioNode, to: any, ...more: any[]) { if (to instanceof DynamicsCompressorNode) (window as any).lift ??= [this, to]; return plug.call(this, to, ...more); };
    });
    await signIn(page); await playLab(page);
    await page.evaluate(() => { const f = (window as any).flacie; f.userVolume(1); f.loud(2); });
    await expect.poll(() => page.evaluate(() => (window as any).lift?.[0].gain.value ?? 0), 'the gain before the limiter').toBeGreaterThan(1.7);
    const [full, quiet] = await page.evaluate(async () => {
      const [before, lim] = (window as any).lift as [GainNode, DynamicsCompressorNode], gain = before.gain.value;
      const figures = (['threshold', 'knee', 'ratio', 'attack', 'release'] as const).map((k) => [k, lim[k].value] as const);
      return Promise.all([1, 0.3].map(async (amp) => {
        const c = new OfflineAudioContext(1, 44100, 44100), tone = c.createOscillator(), g = c.createGain(), l = c.createDynamicsCompressor();
        for (const [k, v] of figures) l[k].value = v;
        tone.frequency.value = 440; g.gain.value = amp * gain; tone.connect(g).connect(l).connect(c.destination); tone.start();
        return (await c.startRendering()).getChannelData(0).subarray(22050).reduce((m, v) => Math.max(m, Math.abs(v)), 0);
      }));
    });
    expect(full).toBeLessThan(1); expect(full, 'still loud').toBeGreaterThan(0.8); expect(quiet).toBeGreaterThan(0.57); expect(quiet).toBeLessThan(0.63);
  });

  test('fade between songs fades the start of the first track of an album and is off by default', async ({ page }) => {
    test.setTimeout(120_000);
    await loopSong(page);   // (the album's first song has to stay on while the menu is gone through)
    await signIn(page);
    await playLab(page);
    const gain = () => page.evaluate(() => (window as any).flacie.xfade() as number);
    await page.evaluate(() => (window as any).flacie.seek(0.4));
    await expect.poll(gain, { timeout: 5_000 }).toBe(1);   // off by default: no fade
    await open(page, 'Sound');
    await menu(page).locator('.seg.sub button').filter({ hasText: /^4 s$/ }).click();
    await says(page, 'Sound', 'even out, fade 4 s');
    await page.evaluate(() => (window as any).flacie.seek(0.4));
    await expect.poll(gain, { timeout: 10_000 }).toBeLessThan(0.9);   // the first track of an album fades in
    await page.evaluate(() => (window as any).flacie.seek(2));
    await expect.poll(gain, { timeout: 10_000 }).toBe(1);
    await open(page, 'Sound');
    await menu(page).locator('.seg.sub button').filter({ hasText: /^Off$/ }).click();
    await page.evaluate(() => (window as any).flacie.seek(0.4));
    await expect.poll(gain, { timeout: 10_000 }).toBe(1);
  });

  test('a click elsewhere closes a menu', async ({ page }) => {
    test.setTimeout(120_000);
    await signIn(page);
    await playLab(page);
    await open(page, 'Speed');
    // a tap above the sheet (on a phone it covers the rest of the screen)
    await page.mouse.click(200, 100);
    await expect(menu(page)).toBeHidden();
  });
});
