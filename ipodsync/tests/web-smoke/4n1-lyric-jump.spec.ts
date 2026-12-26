import { test, expect, Page } from '@playwright/test';

// 4n1: a tap on a lyric line gave seconds of silence. Most FLAC files have no table of where each second lies, so for one jump the browser asks for the file in
// place after place, and Jellyfin took its time over every one of them. The server now holds a copy of the song being listened to and answers from that.
// The other half: "Weak signal" stood on the screen for its whole 8 s, over music that had long come back.

const MOCK = `http://127.0.0.1:${process.env.MOCK_PORT || 8196}`;

test.afterEach(async ({ request }) => { await request.get(`${MOCK}/__stream?first=0`); await request.get(`${MOCK}/__flac?on=0`); });

async function playLab1(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/login'); await page.locator('#jf-form summary').click(); await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw'); await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.goto('/artist/Hires%20Lab'); await page.getByRole('link', { name: /Lab Album/ }).first().click();
  await page.locator('.tracks .track-main').first().click();
}
const clock = (page: Page) => page.evaluate(() => (window as any).flacie.clock()[0] as number);

test('a tap on a lyric line sounds within a second, though Jellyfin takes half a second over every answer', async ({ page, request }) => {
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
  await page.route('**/stream?*', async (r) => { await new Promise((x) => setTimeout(x, 5_000)); await r.continue().catch(() => {}); });
  await playLab1(page);
  const says = page.locator('.player .bar-text .says');
  await expect(says).toContainText('Weak signal', { timeout: 15_000 });
  await expect.poll(() => clock(page), { timeout: 20_000 }).toBeGreaterThan(0.1);
  await expect(says).toHaveCount(0, { timeout: 2_000 });
});
