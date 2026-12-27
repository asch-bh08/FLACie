import { test, expect, Page } from '@playwright/test';

// 4n1: a tap on a lyric line gave seconds of silence. Most FLAC files have no table of where each second lies, so for one jump the browser asks for the file in
// place after place, and Jellyfin took its time over every one of them. The server now holds a copy of the song being listened to and answers from that.
// The other half: "Weak signal" stood on the screen for its whole 8 s, over music that had long come back.

const MOCK = `http://127.0.0.1:${process.env.MOCK_PORT || 8196}`;

test.afterEach(async ({ request }) => { await request.get(`${MOCK}/__stream?first=0`); await request.get(`${MOCK}/__flac?on=0`); });

// (a person of its own: FLACie keeps the starts of songs per person, and an earlier test's three-second Lab 1 was played here in place of the FLAC, 27 Dec)
async function playLab1(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/login'); await page.locator('#jf-form summary').click(); await page.locator('#user').fill('lyricjump'); await page.locator('#password').fill('pw'); await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.goto('/artist/Hires%20Lab'); await page.getByRole('link', { name: /Lab Album/ }).first().click();
  // (a press before the page's line is open is lost: on a slow PC no song ever started)
  await expect(page.locator('html[data-live]')).toBeAttached({ timeout: 20_000 });
  await expect(async () => { if (!await page.locator('.player').count()) await page.locator('.tracks .track-main').first().click(); await expect(page.locator('.player')).toBeVisible({ timeout: 4_000 }); }).toPass({ timeout: 30_000 });
}
const clock = (page: Page) => page.evaluate(() => (window as any).flacie.clock()[0] as number);

test('a tap on a lyric line sounds within a second, though Jellyfin takes half a second over every answer', async ({ page, request }) => {
  test.slow();
  await request.get(`${MOCK}/__flac?on=1`); await request.get(`${MOCK}/__stream?first=500`);
  await playLab1(page);
  await expect.poll(() => clock(page), { timeout: 20_000 }).toBeGreaterThan(0.2);
  await page.locator('.player [aria-label="Open Now Playing"]').first().click();
  await page.locator('[role=tab]:has-text("Lyrics"):visible, button[aria-label="Lyrics"]:visible').first().click();
  await expect(page.locator('.ls-lyrics li').nth(34)).toBeAttached({ timeout: 10_000 });
  await expect.poll(() => clock(page), { timeout: 20_000 }).toBeGreaterThan(6);   // heard for a few seconds, as when somebody reads along
  // lines far apart, forwards and back; each is 3 s after the one before it
  const took: number[] = [];
  for (const line of [34, 25, 45]) {
    took.push(await page.evaluate(async (n) => {
      const li = document.querySelectorAll('.ls-lyrics li')[n] as HTMLElement, to = n * 3, t0 = performance.now();
      ((li.querySelector('button') as HTMLElement | null) ?? li).click();
      while (performance.now() - t0 < 15_000) { await new Promise((r) => setTimeout(r, 20)); const at = (window as any).flacie.clock()[0]; if (at > to + 0.05 && at < to + 2.9) return Math.round(performance.now() - t0); }
      return 99_999;
    }, line));
    await page.waitForTimeout(1_200);
  }
  console.log(`sound again after ${took.join(', ')} ms`);
  expect(Math.max(...took)).toBeLessThan(1_000);
});

test('"Weak signal" goes once the sound is back', async ({ page, request }) => {
  await request.get(`${MOCK}/__flac?on=1`);
  // the song is held until the message is read, and then comes at once: so the message still has most of its 8 s to go, however slow the PC
  let letGo = () => {}; const held = new Promise<void>((x) => { letGo = x; });
  await page.route('**/stream?*', async (r) => { await held; await r.continue().catch(() => {}); });
  await playLab1(page);
  const says = page.locator('.player .bar-text .says');
  await expect(says).toContainText('Weak signal', { timeout: 30_000 });
  // timed in the page itself: when the message left and when the sound came, both counted from now
  const seen = page.evaluate(async () => {
    const t0 = performance.now(); let sound = 0, gone = 0;
    while (performance.now() - t0 < 25_000 && !(sound && gone)) {
      await new Promise((r) => setTimeout(r, 20));
      if (!sound && (window as any).flacie.clock()[0] > 0.1) sound = performance.now() - t0;
      if (!gone && !document.querySelector('.player .bar-text .says')?.textContent?.includes('Weak signal')) gone = performance.now() - t0;
    }
    return { sound: Math.round(sound), gone: Math.round(gone) };
  });
  letGo();
  const { sound, gone } = await seen;
  expect(sound).toBeGreaterThan(0); expect(gone).toBeGreaterThan(0);
  expect(gone - sound, `sound after ${sound} ms, message gone after ${gone} ms`).toBeLessThan(1_500);
});
