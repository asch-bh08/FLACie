import { test, expect, Page } from '@playwright/test';

// 27 Dec, 4s3-4s6, on a phone: a swipe between the graphs never moves the song and needs no arrows; Up next stands over the row of buttons; FLAC wears the theme
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

async function playing(page: Page) {
  await page.goto('/login'); await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login')); await page.waitForLoadState('load'); await page.waitForTimeout(1500);
  await page.goto('/songs'); await page.locator('.track .track-main').first().click();
  await page.locator('.player .bar-song').click(); await expect(page.locator('.ls-cover')).toBeVisible({ timeout: 15_000 });
  // the first-run tip stands where the line comes, and the cover stays put when it goes
  const ok = page.locator('.ls-tip:visible button'), cover = () => page.locator('.ls-cover').evaluate((e) => { const b = e.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2, width: (e as HTMLElement).offsetWidth }; }); const play = page.locator('.ls-play:visible');
  await play.click(); await expect(play).toHaveAccessibleName('Play'); await page.waitForTimeout(1200);   // paused: these songs last 3 s, and the next one has no line under its quality, which moves the cover
  await page.screenshot({ path: test.info().outputPath('tip.png') });
  await expect(ok).toBeVisible(); const before = await cover(); await ok.click(); await page.waitForTimeout(400); const after = await cover(); for (const k of ['x', 'y', 'width'] as const) expect(Math.abs(after[k] - before[k]), k).toBeLessThan(3);   // (its middle and own size: it breathes with the music, up to 2.4 %, about 8 px across)
  await play.click(); await expect(play).toHaveAccessibleName('Pause');
}
async function swipe(page: Page, x0: number, x1: number, y: number) {
  const c = await page.context().newCDPSession(page); const at = (x: number) => [{ x, y }];
  await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(x0) });
  for (let i = 1; i <= 8; i++) { await c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(x0 + (x1 - x0) * i / 8) }); await page.waitForTimeout(16); }
  await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

test('Up next stands between the play controls and the row of buttons, on the cover and on Lyrics', async ({ page }) => {
  await playing(page);
  const y = (q: string) => page.locator(q).evaluateAll((e) => { const r = e.map((x) => x.getBoundingClientRect()).find((b) => b.width > 1)!; return [r.top, r.bottom]; });
  await expect(page.locator('.ls-stage > .ls-peek')).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('cover.png') });
  let [play, peek, row] = [await y('.ls-ring'), await y('.ls-stage > .ls-peek'), await y('.ls-stage > .ls-actions')];
  expect(peek[0], 'under the play controls').toBeGreaterThanOrEqual(play[1]); expect(peek[1], 'over the buttons').toBeLessThanOrEqual(row[0]); expect(row[1]).toBeLessThanOrEqual(844);
  await page.locator('.ls-stage .ls-slot[aria-label="Lyrics"]').click(); await expect(page.locator('.ls-side-foot .ls-peek')).toBeVisible();
  await page.waitForTimeout(500); await page.screenshot({ path: test.info().outputPath('lyrics.png') });
  [peek, row] = [await y('.ls-side-foot .ls-peek'), await y('.ls-side-foot .ls-actions')];
  expect(peek[1]).toBeLessThanOrEqual(row[0]);
});

test('the FLAC label and the Jellyfin mark stand on the cover\'s own tone; the mark\'s part the other way round', async ({ page }) => {
  await playing(page);
  const got = await page.locator('.ls-chips').first().evaluate((row) => {
    const probe = document.createElement('i'); probe.style.cssText = 'background: var(--tone); color: var(--tonefg)'; row.append(probe); const want = getComputedStyle(probe);
    const look = (q: string) => { const e = row.querySelector(q); return e && [getComputedStyle(e).backgroundColor, getComputedStyle(e).color]; };
    const r = { tone: want.backgroundColor, ink: want.color, flac: look('.fmt.lossless'), mark: look('.ls-from') }; probe.remove(); return r;
  });
  expect(got.flac).toEqual([got.tone, got.ink]); expect(got.mark).toEqual([got.ink, got.tone]);
});

test('a swipe on the seek line under a graph goes to the next graph and leaves the song where it is; a tap seeks', async ({ page }) => {
  await playing(page);
  await page.locator('.ls-stage .ls-ring button.play, .ls-stage .ls-play').first().click(); await page.waitForTimeout(700);   // paused: only a seek can move it
  await page.locator('.ls-stage .ls-slot-viz').click(); await page.locator('.viz-tile[data-viz]').nth(1).click();
  const name = page.locator('.gs-name h4'); await expect(name).toBeVisible(); const first = await name.textContent();
  await expect(page.locator('.gs-step:visible')).toHaveCount(0);
  await page.screenshot({ path: test.info().outputPath('graph.png') });
  const line = page.locator('.ls-side-seek input'); const b = (await line.boundingBox())!; const at = async () => Number(await line.inputValue()) / Number(await line.getAttribute('max'));
  const was = await at();
  await swipe(page, b.x + b.width * .9, b.x + b.width * .45, b.y + b.height / 2);
  await expect(name).not.toHaveText(first!); expect(await at() - was, 'the song did not jump').toBeLessThan(.01);
  const g = (await page.locator('.graph-box.gs').boundingBox())!; const second = await name.textContent();
  await swipe(page, 320, 90, g.y + g.height / 2); await expect(name).not.toHaveText(second!); await expect(page.locator('.graph-box.gs')).toBeVisible();
  expect(await at()).toBeCloseTo(was, 2);
  await page.touchscreen.tap(b.x + b.width * .7, b.y + b.height / 2); await expect.poll(at).toBeGreaterThan(.6); expect(await at()).toBeLessThan(.8);
});
