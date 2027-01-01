import { test, expect, Page } from '@playwright/test';

// 4u9 (29 Dec): Now Playing's Simple view (docs/mockups/simple-np-2, A): a Simple / Full switch, the cover and five buttons, Up next, then everything else by scrolling.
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
  const ws = page.waitForEvent('websocket', { predicate: (w) => w.url().includes('_blazor'), timeout: 20_000 });
  await page.goto('/artist/Hires%20Lab');
  await ws; await page.waitForTimeout(600);
  await page.getByRole('link', { name: /Lab Album/ }).first().click();
  await page.locator('.tracks .track-main').first().click();
  await page.getByRole('button', { name: 'Open Now Playing' }).click();
  await expect(page.locator('.np .ls-names h2').first()).toBeVisible();
  await page.waitForTimeout(900);
}
const view = (page: Page, name: 'Simple' | 'Full') => page.getByTestId('np-view').getByRole('button', { name, exact: true });
/** Words and controls of the player that stick out of the window or out of their own box. */
const cut = (page: Page) => page.evaluate(() => {
  const bad: string[] = [];
  for (const e of document.querySelectorAll<HTMLElement>('.np-s h2, .np-s h3, .np-s p, .np-s b, .np-s small, .np-s button, .np-s a, .np-s span, .np-view button, .ls-top button')) {
    const r = e.getBoundingClientRect(); if (!r.width || getComputedStyle(e).visibility === 'hidden' || e.closest('.sr-only, .np-s-viz, .eq-inline') || innerWidth <= 760 && e.closest('.np-s-go')) continue;   // (on a phone the row of parts slides)
    const s = getComputedStyle(e);
    const off = r.left < -1 || r.right > innerWidth + 1, clipped = s.overflowX !== 'visible' && e.scrollWidth > e.clientWidth + 1;
    if (off || clipped) bad.push(`${e.tagName} ${e.className} "${(e.textContent || '').trim().slice(0, 40)}"`);
  }
  return bad;
});

for (const [w, h] of [[1440, 900], [390, 844], [320, 640]] as const) {
  test(`Simple at ${w}: the switch works and stays, the drawing's parts are there, nothing is cut, Full is as before`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: w, height: h });
    await signIn(page); await openPlayer(page);
    // Full is the default
    await expect(view(page, 'Full')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.ls-body')).toBeVisible();
    await expect(page.getByTestId('np-simple')).toHaveCount(0);
    const stage = (await page.locator('.ls-stage').boundingBox())!;
    await page.screenshot({ path: `test-results/4u9-${w}-full.png` });
    const oneRow = async () => expect((await page.locator('.ls-top').boundingBox())!.height, 'the top of the player stays one row').toBeLessThan(90);
    await oneRow();
    expect(await cut(page)).toEqual([]);

    await view(page, 'Simple').click();
    const s = page.getByTestId('np-simple');
    await expect(s).toBeVisible();
    await expect(page.locator('.ls-body, .ls-dock')).toHaveCount(0);
    await oneRow();
    for (const sel of ['.np-s-cover', '.np-s-name h2', '.np-s-name .ls-artist', '.np-s-heart', '.np-s-name .ls-more-btn', '.np-s-seek input', '.np-s-qhead h3']) await expect(s.locator(sel)).toBeVisible();
    await expect(s.locator('.np-s-tr button')).toHaveCount(7);   // with 10 seconds back and on (4y4)
    for (const name of [/Autoplay when the queue ends/, 'Save the queue as a playlist', "Save these songs' files to this computer"]) await expect(s.locator('.np-s-qhead').getByRole('button', { name })).toBeVisible();
    expect(await s.locator('.np-s-rest section[data-sec]').evaluateAll((a) => a.map((x) => (x as HTMLElement).dataset.sec))).toEqual(['queue', 'lyrics', 'viz', 'sound', 'play', 'song', 'more']);
    await expect(s.locator('.np-s-viz .ls-viz')).toBeAttached();
    // beside the song on a PC, under it on a phone
    const face = (await s.locator('.np-s-face').boundingBox())!, rest = (await s.locator('.np-s-rest').boundingBox())!;
    if (w > 760) expect(rest.x).toBeGreaterThanOrEqual(face.x + face.width - 1); else expect(rest.y).toBeGreaterThanOrEqual(face.y + face.height - 1);
    const playBox = (await s.locator('.np-s-play').boundingBox())!;
    expect(playBox.y + playBox.height, 'play is on screen without scrolling').toBeLessThanOrEqual(h);
    // 4y4: Up next and the parts each have a place of their own, in sight without scrolling; three beside each other on a wide window, else one above the other
    const up = (await s.locator('.np-s-queue').boundingBox())!, side = (await s.locator('.np-s-side').boundingBox())!;
    if (w >= 1240) { expect(side.x).toBeGreaterThanOrEqual(up.x + up.width); expect(Math.abs(side.y - up.y)).toBeLessThan(2); } else expect(side.y).toBeGreaterThanOrEqual(up.y + up.height);
    if (w < 600) {
      // 5b3: a phone is one page: a finger anywhere moves all of it, and no list inside holds it back
      const inner = await s.evaluate((e) => [...e.querySelectorAll('.np-s-rest, .np-s-queue, .np-s-list, .np-s-side, .np-s-parts')].filter((x) => x.scrollHeight > x.clientHeight + 1 && getComputedStyle(x).overflowY !== 'visible').map((x) => x.className));
      expect(inner, 'no list with a scroll of its own').toEqual([]);
      await expect(s.locator('.np-s-go')).toBeHidden();
      expect(await s.locator('.np-s-list li.q-item').evaluateAll((a) => a.filter((x) => (x as HTMLElement).offsetParent).length), 'the parts under Up next stay near').toBeLessThanOrEqual(8);
      await page.screenshot({ path: `test-results/4u9-${w}-simple.png` });
      const list = (await s.locator('.np-s-qhead').boundingBox())!; await page.mouse.move(w / 2, Math.min(list.y + 60, h - 20)); await page.mouse.wheel(0, 400); await page.waitForTimeout(400);
      expect(await s.evaluate((e) => e.scrollTop), 'the page moves, the song with it').toBeGreaterThan(200);
      await page.screenshot({ path: `test-results/4u9-${w}-simple-scrolled.png` });
      await s.evaluate((e) => e.scrollTo(0, e.scrollHeight)); await page.waitForTimeout(300);
      const more = (await s.locator('[data-sec="more"]').boundingBox())!; expect(more.y + more.height, 'the last part is reached').toBeLessThanOrEqual(h);
      await s.evaluate((e) => e.scrollTo(0, 0));
    } else {
    expect(up.height, 'Up next has room').toBeGreaterThan(120); expect(side.height, 'the words have room').toBeGreaterThan(120);
    expect(side.y + side.height).toBeLessThanOrEqual(h);
    // a part is one press away, and only its own column moves
    await s.locator('.np-s-go').getByRole('button', { name: 'Sound' }).click();
    await expect.poll(async () => (await s.locator('[data-sec="sound"]').boundingBox())!.y - (await s.locator('.np-s-parts').boundingBox())!.y).toBeLessThan(6);
    expect((await s.locator('.np-s-queue').boundingBox())!.y).toBe(up.y);
    await s.locator('.np-s-parts').evaluate((e) => e.scrollTo(0, 0));
    await page.waitForTimeout(500);
    await page.screenshot({ path: `test-results/4u9-${w}-simple.png` });
    }
    expect(await cut(page)).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    for (const sec of ['sound', 'more']) {
      await s.locator(`[data-sec="${sec}"]`).scrollIntoViewIfNeeded(); await page.waitForTimeout(300);
      await page.screenshot({ path: `test-results/4u9-${w}-simple-${sec}.png` });
      expect(await cut(page)).toEqual([]);
    }
    await s.getByRole('button', { name: 'Info', exact: true }).click();
    await expect(s.locator('[data-sec="song"] .ls-info')).toBeVisible();

    // it stays over a reload
    await page.reload(); await page.waitForLoadState('load'); await page.waitForTimeout(1500);
    if (!(await page.getByTestId('np-view').isVisible())) await page.getByRole('button', { name: 'Open Now Playing' }).click();
    await expect(page.getByTestId('np-simple')).toBeVisible({ timeout: 15_000 });

    // and Full is as it was
    await view(page, 'Full').click();
    await expect(page.getByTestId('np-simple')).toHaveCount(0);
    await expect(page.locator('.ls-body')).toBeVisible();
    await page.waitForTimeout(700);
    const back = (await page.locator('.ls-stage').boundingBox())!;
    expect(Math.abs(back.width - stage.width)).toBeLessThan(2);
    expect(Math.abs(back.y - stage.y)).toBeLessThan(2);
  });
}

// 5b3 (1 Jan): a finger that started on the words moved only the words and held the page
test.describe('with a finger', () => {
  test.use({ hasTouch: true });
  test('On a phone a finger on the lyrics moves the page, and all of them open in it', async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await signIn(page);
    await page.goto('/albums'); await page.locator('main a[href^="/album/"]', { hasText: 'Brass Album 2' }).first().click();
    await page.locator('.tracks > .track:not(.coming) .track-main').nth(1).click();
    // (paused: these songs sound for three seconds, and the next one rightly has its words folded again, so Show less was gone on a slow machine, 1 Jan)
    await expect(page.locator('.player [data-key=play]')).toHaveAttribute('aria-label', 'Pause'); await page.locator('.player [data-key=play]').click(); await expect(page.locator('.player [data-key=play]')).toHaveAttribute('aria-label', 'Play');
    await page.getByRole('button', { name: 'Open Now Playing' }).click(); await view(page, 'Simple').click();
    const s = page.getByTestId('np-simple'), words = s.locator('.np-s-ly');
    await expect(words.locator('.ls-lyrics li').first()).toContainText('mock lyric 1', { timeout: 15_000 });
    await words.evaluate((e) => e.scrollIntoView({ block: 'center' })); await page.waitForTimeout(400);
    expect(await words.evaluate((e) => e.scrollHeight > e.clientHeight + 20), 'there are more words than fit').toBe(true);
    const at = (await words.boundingBox())!, before = await s.evaluate((e) => e.scrollTop);
    const cdp = await page.context().newCDPSession(page);
    // (touches one by one: synthesizeScrollGesture moved nothing here, not even on the heading)
    const y = Math.round(at.y + at.height / 2);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 75, y }] });
    for (let i = 1; i <= 14; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 75, y: y - i * 16 }] }); await page.waitForTimeout(16); }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await page.waitForTimeout(300);
    expect(await s.evaluate((e) => e.scrollTop) - before, 'the page went with the finger').toBeGreaterThan(150);
    await s.getByRole('button', { name: 'Show all lyrics' }).click();
    await expect.poll(() => words.evaluate((e) => e.clientHeight >= e.scrollHeight - 1), 'every word stands in the page').toBe(true);
    await expect.poll(() => words.evaluate((e) => Math.min(...[...e.querySelectorAll('li')].map((l) => +getComputedStyle(l).opacity))), 'and can be read').toBeGreaterThan(.9);
    expect(await cut(page)).toEqual([]);
    await s.getByRole('button', { name: 'Show less' }).click();
    await expect.poll(async () => (await words.boundingBox())!.height).toBeLessThanOrEqual(301);
  });
});

// 1 Jan: the words came in while the press was still scrolling, and the part asked for ended up hundreds of px too low
test('A part asked for stays the goal while the words above it come in', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page); await openPlayer(page); await view(page, 'Simple').click();
  const s = page.getByTestId('np-simple'); await expect(s).toBeVisible();
  const off = async () => (await s.locator('[data-sec="sound"]').boundingBox())!.y - (await s.locator('.np-s-parts').boundingBox())!.y;
  await s.locator('.np-s-go').getByRole('button', { name: 'Sound' }).click();
  await expect.poll(off).toBeLessThan(6);
  await s.locator('[data-sec="lyrics"]').evaluate((e: HTMLElement) => { e.style.paddingBottom = '400px'; });
  await page.waitForTimeout(900); expect(Math.abs(await off())).toBeLessThan(6);
  // a hand on the page is the boss: what comes in after it moves nothing
  await s.locator('.np-s-parts').hover(); await page.mouse.wheel(0, -5000); await page.waitForTimeout(400);
  await s.locator('[data-sec="lyrics"]').evaluate((e: HTMLElement) => { e.style.paddingBottom = '40px'; });
  await page.waitForTimeout(900); expect(await s.locator('.np-s-parts').evaluate((e) => e.scrollTop)).toBe(0);
});

test('Settings has the same choice, and the player follows it', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await page.goto('/settings'); await page.waitForTimeout(1500);
  const group = page.getByRole('group', { name: 'Now Playing view' });
  await group.getByRole('button', { name: 'Simple' }).click();
  await expect(group.getByRole('button', { name: 'Simple' })).toHaveAttribute('aria-pressed', 'true');
  await openPlayerAny(page);
  await expect(page.getByTestId('np-simple')).toBeVisible();
  await view(page, 'Full').click();
  await expect(page.locator('.ls-body')).toBeVisible();
});
async function openPlayerAny(page: Page) {
  await page.goto('/artist/Hires%20Lab'); await page.waitForTimeout(1500);
  await page.getByRole('link', { name: /Lab Album/ }).first().click();
  await page.locator('.tracks .track-main').first().click();
  await page.getByRole('button', { name: 'Open Now Playing' }).click();
}
