import { test, expect, Page } from '@playwright/test';
import { toRow } from './ipod-helpers';
import { freshSongs } from './fresh-songs';
import { playerOptions } from './player-options';
import { vuGaps, vuWrong } from '../../tools/loadtest/vu-gaps.mjs';

// Retro (4p2, 4p3): its lyrics are at the line that is sung, by the song's own clock, as Now Playing is; and the VU meter's numbers stand clear of its arc and marks.
// The test library's songs have twelve lines, one every 0.6 s, so a display that is late is a line behind.
const EVERY = 600, MOCK = `http://127.0.0.1:${process.env.MOCK_PORT || 8196}`;
// songs of 45 s: the usual ones are over after three
test.beforeAll(async () => { await fetch(`${MOCK}/__tunes?on=1`); });
test.afterAll(async () => { await fetch(`${MOCK}/__tunes?on=0`); });
async function open(page: Page, prefs: Record<string, unknown>) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login')); await page.waitForTimeout(800);
  await page.evaluate((p) => localStorage.setItem('flacie.ipod', JSON.stringify(p)), prefs);
  await page.goto('/ipod'); await expect(page.getByTestId('ipod')).toHaveAttribute('data-model', String(prefs.model), { timeout: 20_000 }); await page.waitForTimeout(700);
  await page.evaluate(() => document.fonts.ready); await page.getByTestId('ipod-keys').focus(); await toRow(page, 'Shuffle Songs'); await page.keyboard.press('Enter');
  await expect(page.getByTestId('ipod-np')).toBeVisible({ timeout: 20_000 });
}
// Now Playing lights a line 150 ms early, Retro 250 (ten times a second): side by side they are a tenth of a second apart, and 200 ms is allowed
/** How far off its turn each line came, in ms (over 0: late), over some seconds. The turn is the line's own time; a quarter second early is meant. */
const late = (page: Page, sel: string, seconds: number) => page.evaluate(async ([q, s, every]) => {
  const out: number[] = []; const all: string[] = []; const t0 = performance.now(); let was: string | null = null; const end = performance.now() + +s * 1000;
  while (performance.now() < end) {
    const el = document.querySelector(q as string), said = el?.textContent?.trim() ?? null, n = Number(/mock lyric (\d+)/.exec(said ?? '')?.[1] ?? NaN);
    if (said !== was) { all.push(`${Math.round(performance.now() - t0)}:${(window as any).flacie.clock()[0].toFixed(1)}:${said}`); if (was !== null && !isNaN(n)) out.push(Math.round((window as any).flacie.clock()[0] * 1000 - (n - 1) * +every)); was = said; }
    await new Promise((r) => requestAnimationFrame(r));
  }
  (window as any).seen = all.join(' | ') + ' end ' + (window as any).flacie.clock().join(',');
  return out;
}, [sel, seconds, EVERY] as const);
const middle = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
async function inStep(page: Page, sel: string, what: string, from = 0) {
  // (words that are really out of step are so every time; on a slow machine the page itself stands still for a moment and one look came out up to 325 ms off both ways, 30 Dec: looked at three times at most)
  let l: number[] = [];
  for (let i = 0; i < 3; i++) {
    await page.evaluate((s) => (window as any).flacie.seek(s), from);   // (a jump, each time: the twelve lines are over in seven seconds)
    await page.waitForTimeout(700); l = await late(page, sel, 5 - from); console.log(what, l.join(' '));
    if (l.length > 1 && middle(l) < 50 && middle(l) > -450) break;
  }
  expect(l.length, `${what}: the lines move on: ${await page.evaluate(() => (window as any).seen)}`).toBeGreaterThan(1);
  expect(middle(l), `${what}: ms after its turn, ${l}`).toBeLessThan(50); expect(middle(l), `${what}: not long before it`).toBeGreaterThan(-450);
}

test('the desk journal and the iPod\'s own lyrics are at the line that is sung, also after a jump and a skip', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1600, height: 900 }); await open(page, { model: 'classic6', look: 2 });
  const pen = '[data-testid=desk-lyric].writing', own = '[data-testid=ipod-lyrics] .on';
  // Shuffle can start at one of the library's songs without words, or whose words have no times: the next one, then
  const worded = async () => { for (let i = 0; i < 8; i++) { if (await page.getByTestId('desk-lyric').filter({ hasText: /mock lyric \d+ for/ }).first().waitFor({ timeout: 6_000 }).then(() => true, () => false)) return; await page.getByTestId('ipod-keys').focus(); await page.keyboard.press('ArrowRight'); await page.waitForTimeout(800); } throw new Error('no song with lyrics in eight'); };
  await worded();
  await inStep(page, pen, 'journal');
  const ly = page.getByTestId('ipod-lyrics');
  await expect(async () => { if (!(await ly.count())) await page.keyboard.press('Enter'); await page.waitForTimeout(150); expect(await ly.count()).toBe(1); }).toPass({ timeout: 40_000 });
  await inStep(page, own, 'iPod');
  await inStep(page, own, 'iPod after a jump further', 1.5);
  await page.keyboard.press('ArrowRight'); await page.waitForTimeout(2500); await worded(); await inStep(page, pen, 'journal after a skip');
});

test('beside Now Playing in the same song, also with its lyrics moved by hand', async ({ page }) => {
  test.setTimeout(120_000); page.setDefaultTimeout(15_000);
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto('/login'); await page.locator('#jf-form summary').click(); await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click(); await page.waitForURL((u) => !u.pathname.startsWith('/login')); await page.waitForTimeout(1500); await freshSongs(page);
  await page.evaluate(() => localStorage.setItem('flacie.ipod', JSON.stringify({ model: 'classic6', look: 2 })));
  const sung = '.ls-lyrics.synced li.cur', pen = '[data-testid=desk-lyric].writing', reset = page.locator('.ls-sync').getByRole('button', { name: 'Reset' });
  // (inside the app all the way: a page loaded anew has no song in hand)
  const go = (to: string) => page.evaluate((u) => (window as any).Blazor.navigateTo(u), to); let playing = false;
  const nowPlaying = async () => {
    await go(playing ? '/' : '/artist/Aurora%20Vale'); if (!playing) { // (once, 27 Dec, a press just as the artist's page came in did nothing: pressed again, and said)
      const song = page.locator('.track-main', { hasText: 'Static 6' }).first(); let presses = 0;
      await expect(async () => { if (!(await song.count())) { presses++; await page.getByRole('link', { name: /Aurora Album 2/ }).first().click({ timeout: 3_000 }); } await expect(song).toBeVisible({ timeout: 4_000 }); }).toPass({ timeout: 25_000 });
      if (presses > 1) console.log(`the album opened at press ${presses}`); await song.click(); playing = true; }
    await page.locator('.player [aria-label="Full screen player"], .player [aria-label="Open Now Playing"]').first().click();
    await page.locator('[role=tab]:has-text("Lyrics"):visible, button[aria-label="Lyrics"]:visible').first().click(); await expect(page.locator('.ls-lyrics.synced li').nth(3)).toBeVisible();
    await page.locator('.ls [aria-label="More options"]:visible').last().click(); await playerOptions(page); await page.locator('[role=menuitem]:visible', { hasText: 'Lyrics timing' }).first().click();
    await expect(page.getByTestId('lyrics-sync')).toBeVisible();
  };
  const of = async (sel: string, what: string) => { await page.evaluate(() => (window as any).flacie.seek(0)); await page.waitForTimeout(700); const l = await late(page, sel, 5); console.log(what, l.join(' ')); expect(l.length, `${what}: the lines move on`).toBeGreaterThan(2); return middle(l); };
  const retro = async () => {
    await go('/ipod'); await expect(page.getByTestId('ipod')).toBeVisible({ timeout: 20_000 }); await expect(page.getByTestId('desk-lyric').filter({ hasText: /mock lyric \d+ for/ }).first()).toBeAttached({ timeout: 20_000 });
  };
  await nowPlaying(); if (await reset.isVisible()) await reset.click();
  try {
    const np = await of(sung, 'Now Playing'); await retro(); const own = await of(pen, 'journal beside it');
    expect(Math.abs(own - np), `Retro ${own}, Now Playing ${np}`).toBeLessThan(200);
    await nowPlaying(); for (let i = 1; i <= 4; i++) { await page.getByTestId('lyrics-early').click(); await expect(page.locator('.ls-sync-now')).toHaveText(`Shown 0.${i} s later`); }
    const np4 = await of(sung, 'Now Playing, moved'); await retro(); const own4 = await of(pen, 'journal, moved');
    expect(np4 - np, 'Now Playing moved').toBeGreaterThan(250); expect(own4 - own, 'Retro moved as far').toBeGreaterThan(250); expect(Math.abs(own4 - np4), `Retro ${own4}, Now Playing ${np4}`).toBeLessThan(200);
  } finally { await nowPlaying(); if (await reset.isVisible()) await reset.click(); await expect(reset).toHaveCount(0); }   // (a song's times are the server's, for every test after this)
});

test('the VU meter: no number touches the arc, a mark or another number, and the needle ends under them', async ({ page }) => {
  test.setTimeout(90_000);
  // (the panel takes 340: 1420 wide is about the smallest that still has the whole desk)
  for (const [w, h] of [[1600, 900], [1420, 620], [1920, 1080], [2560, 1440]]) {
    await page.setViewportSize({ width: w, height: h });
    if (w === 1600) await open(page, { model: 'classic6', look: 2 }).then(() => page.getByTestId('desk-preamp').locator('[data-meter=vu]').click({ force: true, timeout: 15_000 })); else await page.waitForTimeout(500);
    const m = await page.getByTestId('desk-preamp').evaluate(vuGaps);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/desk-${w}.png` });
    expect(vuWrong(m), `${w}x${h}`).toBe('');
  }
  if (process.env.SHOTS) await page.getByTestId('desk-preamp').screenshot({ path: `${process.env.SHOTS}/vu.png` });
  // a small desk puts the meter away whole, never a piece of it, also with big text
  for (const [w, h, big] of [[390, 844, 0], [320, 568, 0], [320, 568, 1]]) {
    await page.setViewportSize({ width: w, height: h }); if (big) await page.addStyleTag({ content: 'html { font-size: 130% }' }); await page.waitForTimeout(500);
    await expect(page.getByTestId('desk-preamp')).toBeHidden(); expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${w}: nothing scrolls sideways`).toBe(true);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/desk-${w}${big ? '-big' : ''}.png` });
  }
});
