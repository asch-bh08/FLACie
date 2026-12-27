import { test, expect, Page } from '@playwright/test';
test.use({ locale: 'en-GB' });   // the Radio page lists the stations of the device's country: without it GitHub's machines have no Lab FM London

// 4t1 (27 Dec): the cover and the buttons are the right size on every upright screen, on a song and on a station: a small phone's cover isn't a stamp over big buttons, a tablet's
// buttons and words aren't a phone's, spread from edge to edge. Also while the first-run tip is there.
async function signIn(page: Page) {
  await page.goto('/login'); await page.locator('#jf-form summary').click(); await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click(); await page.waitForURL((u) => !u.pathname.startsWith('/login')); await page.waitForLoadState('load'); await page.waitForTimeout(1200);
}
// width, height, the least the cover's side may be (with the tip there), the most the play row may span, the least play may be wide, the least the name's letters may be
// (320 wide, with play and skip 90 px clear of the foot: 133 with a "Downloaded" line under the name, 155 without)
const sizes: [number, number, number, number, number, number][] = [[320, 568, 130, 320, 66, 24], [360, 640, 190, 360, 74, 26], [375, 667, 205, 375, 78, 26], [390, 844, 300, 390, 80, 28], [412, 915, 330, 412, 84, 28],
  [600, 960, 380, 560, 104, 36], [768, 1024, 420, 640, 112, 40], [820, 1180, 540, 640, 112, 40], [1024, 1366, 660, 680, 112, 40]];
const measure = (page: Page) => page.evaluate(() => {
  const b = (s: string) => document.querySelector(s)?.getBoundingClientRect(), all = [...document.querySelectorAll('.ls-stage .ls-shuf, .ls-stage .ls-prev, .ls-stage .ls-play, .ls-stage .ls-next, .ls-stage .ls-rep')].map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0);
  return { cover: Math.round(b('.ls-cover')!.width), row: Math.round(Math.max(...all.map((r) => r.right)) - Math.min(...all.map((r) => r.left))), play: Math.round(b('.ls-play')!.width), mid: Math.round(b('.ls-play')!.left + b('.ls-play')!.width / 2 - innerWidth / 2),
    name: parseFloat(getComputedStyle(document.querySelector('.ls-names h2')!).fontSize), tip: !!b('.ls-tip')?.height, act: Math.round(b('.ls-actions')!.height), low: Math.round(innerHeight - b('.ls-actions')!.bottom) };
});

for (const what of ['a song', 'a station'] as const) test(`${what}: cover, buttons and name are the right size on every upright screen`, async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 }); await signIn(page);
  if (what === 'a song') { await page.goto('/songs'); await page.locator('.track .track-main').first().click(); }
  else { await page.goto('/radio'); await page.locator('.tuner-stop').filter({ hasText: 'Lab FM London' }).first().click(); }
  await expect(page.locator('.player')).toBeVisible({ timeout: 20_000 }); await page.waitForTimeout(800); await page.locator('.player .bar-song').click(); await expect(page.locator('.ls-stage .ls-play')).toBeVisible({ timeout: 15_000 });
  const wrong: string[] = [];
  for (const tip of [true, false]) {
    if (!tip) { const ok = page.locator('.ls-tip button'); if (await ok.isVisible()) await ok.click(); }
    for (const [w, h, cover, row, play, name] of sizes) {
      await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(900); const m = await measure(page), at = `${what} ${w}x${h}${m.tip ? ' with the tip' : ''}`;
      console.log(`SIZE ${at}: ${JSON.stringify(m)}`); await page.screenshot({ path: test.info().outputPath(`${what.slice(2)}-${w}x${h}${m.tip ? '-tip' : ''}.png`) });
      if (m.cover < cover) wrong.push(`${at}: cover ${m.cover}, at least ${cover}`); if (m.row > row) wrong.push(`${at}: the play row spans ${m.row}, at most ${row}`);
      if (m.play < play) wrong.push(`${at}: play ${m.play} wide, at least ${play}`); if (m.name < name) wrong.push(`${at}: name ${m.name}, at least ${name}`); if (Math.abs(m.mid) > 2) wrong.push(`${at}: play is ${m.mid} off the middle`);
    }
  }
  expect(wrong).toEqual([]);
});
