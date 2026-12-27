import { test, expect, Page } from '@playwright/test';

test.use({ locale: 'en-GB' });   // (the Lab stations are British)

// 22 Dec (3s5): a short message is said by Now Playing's chip or the bar's second line; the pop-up only shows when neither is in sight, or when it has a button
async function open(page: Page, w: number, h: number) {
  await page.setViewportSize({ width: w, height: h });
  await page.goto('/login'); await page.locator('#jf-form summary').click(); await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw'); await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login')); await page.goto('/songs');
}
// the message in its place with the pop-up hidden, measured at that moment: it is gone in 2.5 s, which a busy PC can need between two checks
const said = async (page: Page, spot: string, inside: string) => (await page.waitForFunction(([spot, inside]) => {
  const e = document.querySelector(spot), pop = document.querySelector('.toast'); if (!e || pop?.getAttribute('data-quiet') !== '') return null; e.getAnimations().forEach((x) => x.finish());
  const t = e.lastElementChild!, r = e.getBoundingClientRect(), b = e.closest(inside)!.getBoundingClientRect();
  return { text: e.textContent ?? '', cut: t.scrollWidth - t.clientWidth, over: t.getBoundingClientRect().right - r.right, top: r.top - b.top, bottom: b.bottom - r.bottom, caps: getComputedStyle(e).textTransform };
}, [spot, inside] as const, { timeout: 15_000 })).jsonValue().then((x) => x!);
const heart = (page: Page) => page.locator('.track').first().locator('button[aria-label$="liked songs"]');
for (const [w, h] of [[360, 780], [1440, 900]] as const)
  test(`the bar, then the chip, says a short message and goes back, at ${w}x${h}`, async ({ page }) => {
    await open(page, w, h);
    // the test songs last 3 s: kept playing, as what is said about a song goes when that song does (4n1)
    await page.evaluate(() => { const op = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { this.loop = true; return op.call(this); }; });
    // nothing playing: the pop-up, as before
    await heart(page).click(); await expect(page.locator('.toast')).toBeVisible(); await expect(page.locator('.toast')).not.toHaveAttribute('data-quiet', '');
    await expect(page.locator('.toast')).toHaveCount(0, { timeout: 5_000 });
    await page.locator('.track').first().locator('button.track-main').click(); await expect(page.locator('.player .bar-text')).toBeVisible();
    await heart(page).click();
    // all of it can be read, inside the bar
    const line = page.locator('.player .bar-text .says'), fits = await said(page, '.player .bar-text .says', '.player');
    expect(fits.text).toContain('liked songs'); expect(fits.cut).toBeLessThanOrEqual(1); expect(fits.top).toBeGreaterThanOrEqual(0); expect(fits.bottom).toBeGreaterThanOrEqual(0);
    await page.screenshot({ path: `test-results/shots/says-bar-${w}.png` });
    // the longest one it may say (80 letters: Toast.Quiet) fits there too: put in the message's place while it is on
    await expect(line).toHaveCount(0, { timeout: 5_000 }); await heart(page).click();
    const longest = await (await page.waitForFunction(() => {
      const e = document.querySelector('.player .bar-text .says'); if (!e) return null; e.getAnimations().forEach((x) => x.finish());   // at rest, not on its way in
     
      const t = e.lastElementChild as HTMLElement, was = t.textContent; t.textContent = 'Added “A song with a name that is as long as they come, live” to liked songs now'; e.classList.add('long', 'longest');
      const b = e.closest('.player')!.getBoundingClientRect(), r = e.getBoundingClientRect(), out = { cutX: t.scrollWidth - t.clientWidth, cutY: t.scrollHeight - t.clientHeight, top: r.top - b.top, bottom: b.bottom - r.bottom }; t.textContent = was; return out;
    }, undefined, { timeout: 15_000 })).jsonValue();
    expect(longest!.cutX).toBeLessThanOrEqual(1); expect(longest!.cutY).toBeLessThanOrEqual(2); expect(longest!.top).toBeGreaterThanOrEqual(0); expect(longest!.bottom).toBeGreaterThanOrEqual(0);
    await expect(line).toHaveCount(0, { timeout: 5_000 }); await expect(page.locator('.player .bar-text small').first()).toBeVisible();
    await page.getByRole('button', { name: 'Open Now Playing' }).click(); await expect(page.locator('.ls-chips .ls-chip').first()).toBeVisible(); await page.waitForTimeout(900);
    await page.locator('.np button[aria-label$="liked songs"]:visible').first().click();
    // the whole message, in the app's own letters, clear of the heart beside it
    const chip = page.locator('.ls-chips .ls-chip.says'), c = await said(page, '.ls-chips .ls-chip.says', '.ls-chips');
    expect(c.text).toContain('liked songs'); expect(c.cut).toBeLessThanOrEqual(1); expect(c.over).toBeLessThanOrEqual(0); expect(c.caps).toBe('none');
    await page.screenshot({ path: `test-results/shots/says-chip-${w}.png` });
    await expect(chip).toHaveCount(0, { timeout: 5_000 }); await expect(page.locator('.ls-chips .ls-chip').first()).toBeVisible();
  });

test('a song that waits for the line is said once, in the bar', async ({ page }) => {
  await open(page, 360, 780);
  await page.route('**/stream?*', async (r) => { await new Promise((x) => setTimeout(x, 6_000)); await r.continue().catch(() => {}); });
  await page.locator('.track').first().locator('button.track-main').click();
  await expect(page.locator('.player .bar-text .says')).toContainText('Weak signal', { timeout: 8_000 });
});

// 3s5: every state the app speaks of has that one form, on three screens: whole, inside its place, and over nothing you press
const SIZES = [[320, 568], [390, 844], [1440, 900]] as const;
/** The place saying `words` now: all of it to be read, inside the bar or the page, no button under it, and no pop-up on the screen. */
async function whole(page: Page, spot: string, words: RegExp, shot: string) {
  const at = await (await page.waitForFunction(([spot, source]) => {
    const e = document.querySelector<HTMLElement>(spot); if (!e) return null;
    const line = e.dataset.line, own = e.querySelector<HTMLElement>('.says'), text = (line ?? own?.textContent ?? '').trim(); if (!new RegExp(source).test(text)) return null;
    document.getAnimations().filter((a) => (a as CSSAnimation).animationName === 'says-in').forEach((a) => a.finish());
    const r = (line ? e : own!).getBoundingClientRect(), box = (e.closest('.player') ?? document.documentElement).getBoundingClientRect(), t = line ? e : own!.querySelector('span')!;
    const under = [...(e.closest('.player, .np') ?? document).querySelectorAll<HTMLElement>('button, a[href], input')].filter((b) => !b.contains(e) && !e.contains(b) && b.getAttribute('aria-label') !== 'Seek' /* the thin line along the bar's edge, on top of the words */ && b.checkVisibility({ opacityProperty: true, visibilityProperty: true })).filter((b) => {
      const q = b.getBoundingClientRect(); if (!(q.left < r.right - 1 && q.right > r.left + 1 && q.top < r.bottom - 1 && q.bottom > r.top + 1)) return false;
      const hit = document.elementFromPoint((Math.max(q.left, r.left) + Math.min(q.right, r.right)) / 2, (Math.max(q.top, r.top) + Math.min(q.bottom, r.bottom)) / 2); return !!hit && (b.contains(hit) || e.contains(hit));
    }).map((b) => b.getAttribute('aria-label') ?? b.textContent?.trim());
    const pops = [...document.querySelectorAll<HTMLElement>('.toast, #components-reconnect-modal')].filter((p) => p.getBoundingClientRect().width > 2).map((p) => p.innerText);
    return { text, under, pops, cut: t.scrollWidth - t.clientWidth, left: r.left - box.left, right: box.right - r.right, top: r.top - box.top, bottom: Math.min(box.bottom, innerHeight) - r.bottom };
  }, [spot, words.source] as const, { timeout: 15_000 })).jsonValue();
  await page.screenshot({ path: `test-results/shots/${shot}.png` });
  expect(at!.under, `${shot}: nothing to press under “${at!.text}”`).toEqual([]); expect(at!.pops, `${shot}: said once`).toEqual([]);
  expect(at!.cut, shot).toBeLessThanOrEqual(1);
  for (const side of ['left', 'right', 'top', 'bottom'] as const) expect(at![side], `${shot}: ${side}`).toBeGreaterThanOrEqual(0);
}
const BAR = '.player .bar-text', CHIP = '.np .ls-chips';

for (const [w, h] of SIZES)
  test(`a lost line and a finished import are said in the bar and the chip, at ${w}x${h}`, async ({ page }) => {
    test.setTimeout(150_000);
    let down = false; const lines: { close: () => void }[] = [];
    await page.routeWebSocket(/_blazor/, (ws) => {
      if (down) { void ws.close({ code: 1011 }); return; }
      const server = ws.connectToServer(); lines.push({ close: () => { void server.close(); void ws.close({ code: 1011 }); } });
    });
    // (without this the page came back over plain requests, and the line was never gone)
    await page.route(/_blazor/, (r) => (down ? r.abort() : r.fallback()));
    const cut = () => { down = true; for (const l of lines.splice(0)) l.close(); };
    const back = async () => { down = false; await expect(page.locator('[data-line]')).toHaveCount(0, { timeout: 30_000 }); await expect(page.locator('#components-reconnect-modal')).toBeHidden(); };
    await open(page, w, h); await expect(page.locator('.track').first()).toBeVisible(); await page.waitForTimeout(1000);
    // nothing plays: the pop-up, clear of the tabs
    cut(); const pop = page.locator('#components-reconnect-modal'); await expect(pop).toBeVisible({ timeout: 15_000 }); await expect(pop).toContainText('Reconnecting'); await expect(pop).not.toHaveAttribute('data-quiet', '');
    await page.waitForTimeout(1900); await expect(pop).toHaveCSS('opacity', '1'); await page.screenshot({ path: `test-results/shots/says-lost-popup-${w}.png` });
    const p = (await pop.boundingBox())!; expect(p.x).toBeGreaterThanOrEqual(0); expect(p.x + p.width).toBeLessThanOrEqual(w);
    if (w < 761) expect(p.y + p.height).toBeLessThanOrEqual((await page.locator('.rail').boundingBox())!.y);
    await back();
    // the test songs last 3 s: kept playing
    await page.evaluate(() => { const op = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { this.loop = true; return op.call(this); }; });
    await page.locator('.track').first().locator('button.track-main').click(); await expect(page.locator(BAR)).toBeVisible(); await page.waitForTimeout(1000);
    const imported = () => page.request.post(`/api/import?name=${encodeURIComponent('Road trip.txt')}`, { data: Buffer.from('Nobody At All - No Such Song\n'), headers: { 'Content-Type': 'text/plain', 'X-Emby-Token': 'mock-token' } });
    expect((await imported()).ok()).toBe(true); await whole(page, BAR, /^Imported “Road trip”: \d of 1 songs?$/, `says-import-bar-${w}`);
    cut(); await whole(page, BAR, /^Reconnecting…$/, `says-lost-bar-${w}`); await back();
    await expect(page.locator(BAR).locator('small').first()).toBeVisible();
    await page.getByRole('button', { name: 'Open Now Playing' }).click(); await expect(page.locator(CHIP)).toBeVisible(); await page.waitForTimeout(900);
    cut(); await whole(page, CHIP, /^Reconnecting…$/, `says-lost-chip-${w}`); await back();
    expect((await imported()).ok()).toBe(true); await whole(page, CHIP, /^Imported “Road trip”/, `says-import-chip-${w}`);
  });

for (const [w, h] of SIZES)
  test(`a weak signal is said whole, at ${w}x${h}`, async ({ page }) => {
    await open(page, w, h);
    await page.route('**/stream?*', async (r) => { await new Promise((x) => setTimeout(x, 9_000)); await r.continue().catch(() => {}); });
    await page.locator('.track').first().locator('button.track-main').click();
    await whole(page, BAR, /^Weak signal/, `says-weak-bar-${w}`);
  });

test('an ad break is said whole on every screen', async ({ page }) => {
  test.setTimeout(150_000);
  await open(page, 1440, 900); await page.goto('/radio'); await page.waitForTimeout(1500);
  await page.getByRole('list', { name: 'DAB stations' }).getByRole('button', { name: 'Play Lab Two Songs UK' }).click({ timeout: 30_000 });
  await expect(page.locator(`${BAR} .ad-break`)).toBeVisible({ timeout: 90_000 });
  await expect(page.locator('.toast')).toHaveCount(0, { timeout: 15_000 });
  for (const [w, h] of SIZES) { await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(400); await whole(page, BAR, /^(Ad break|Music’s back) · Lab Two Songs UK/, `says-ad-bar-${w}`); }
});
