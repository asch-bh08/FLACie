import { test, expect, type Page } from '@playwright/test';

// Radio (owner, 12 Dec, queue 0s): themed stations (from the library here: the tests have no outside playlists) and real live stations from the
// directory's stand-in in mock-jellyfin.mjs, the device's country first, genre chips, a station playing through the server.
const MOCK = `http://127.0.0.1:${process.env.MOCK_PORT || 8196}`;
test.use({ locale: 'en-GB' });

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

for (const [w, h] of [[1440, 900], [390, 844]] as const) {
  test(`live radio: near you first, genre filter, plays through the server (${w}x${h})`, async ({ page, request }) => {
    await page.setViewportSize({ width: w, height: h });
    await signIn(page);
    await page.goto('/radio');
    const live = page.getByRole('list', { name: 'DAB stations' });
    await expect(live).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('.radio-country:not(.radio-area) .dd-val')).toHaveText('United Kingdom');
    const names = () => live.locator('.radio-row-name').allTextContents();
    expect((await names()).filter((n) => n !== 'Lab Ads UK' && n !== 'Lab Break UK' && n !== 'Lab Two Songs UK' && n !== 'Lab Sync UK' && n !== 'Lab Quiet UK')).toEqual(['Lab FM London', 'Lab Jazz UK']); // those two: the ad-break tests' stations
    expect(await live.locator('.radio-row-sub').first().textContent()).toContain('United Kingdom');
    // a genre: the near ones first, then the same genre elsewhere (too few here)
    await page.getByRole('radio', { name: 'Jazz' }).click();
    await expect.poll(names, { timeout: 15_000 }).toEqual(['Lab Jazz UK', 'Lab Paris Jazz']);
    await live.getByRole('button', { name: 'Play Lab Paris Jazz' }).click();
    await expect(live.locator('.radio-row.on .radio-row-name')).toHaveText('Lab Paris Jazz', { timeout: 15_000 });
    await expect.poll(async () => (await (await request.get(`${MOCK}/__radio/plays`)).json()).includes('lab-fr-1'), { timeout: 15_000 }).toBe(true);
    // nothing wider than the screen on a phone
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    await page.screenshot({ path: `test-results/shots/web-radio-${w}.png`, fullPage: false });
  });

  test(`a themed station: cover, Play, coming up (${w}x${h})`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await signIn(page);
    await page.goto('/radio');
    const tiles = page.getByTestId('radio-stations').locator('.radio-tile');
    await expect(tiles.first()).toBeVisible({ timeout: 20_000 });
    expect(await tiles.count()).toBeGreaterThanOrEqual(4);
    await tiles.first().click();
    await expect(page.locator('.radio-station-head h1')).toBeVisible({ timeout: 30_000 });
    const name = (await page.locator('.radio-station-head h1').textContent())!.trim();
    expect(name).toMatch(/ Radio$/);
    // (owner, 13 Dec: the same song rows as search: heart, +, ⋯; no "…" pill)
    expect(await page.locator('.radio-one .tracks .track').count()).toBeGreaterThan(0);
    await expect(page.locator('.radio-one .radio-badge')).toHaveCount(0);
    await expect(page.locator('.radio-one .tracks .track').first().getByRole('button', { name: /more|⋯/i }).first()).toBeVisible();
    await page.locator('.radio-play').click();
    await expect(page.locator('.radio-play')).toContainText('Playing', { timeout: 15_000 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    await page.screenshot({ path: `test-results/shots/web-radio-station-${w}.png`, fullPage: false });
  });
}

test('Radio is one tap from the menu', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await page.goto('/');
  await page.locator('.rail-extra').getByRole('link', { name: 'Radio' }).click();
  await expect(page).toHaveURL(/\/radio$/);
});

for (const [w, h] of [[1440, 900], [390, 844]] as const) {
  test(`Home has a Radio row that opens a station (${w}x${h})`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await signIn(page);
    await page.goto('/');
    const row = page.locator('section.radio-shelf');
    await expect(row.locator('.radio-tile').first()).toBeAttached({ timeout: 20_000 });
    await page.waitForTimeout(1500);   // (Home's rows settle)
    const tiles = row.locator('.radio-tile');
    expect(await tiles.count()).toBeGreaterThanOrEqual(1);
    await expect(row.locator('.shelf-head a.see-all')).toHaveAttribute('href', '/radio');   // the title is the way in (3u2)
    await tiles.first().click();
    await expect(page.locator('.radio-station-head h1')).toBeVisible({ timeout: 30_000 });
  });
}

// (owner, 13 Dec ~17:45: "…")
test('live radio: search shows big cards, the app own drop-downs, Near me finds the area or says why', async ({ page, context }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await page.goto('/radio');
  await expect(page.getByRole('list', { name: 'DAB stations' })).toBeVisible({ timeout: 20_000 });
  // the area list is the app's menu (readable), not the browser's grey one
  await expect(page.locator('.radio-filters select')).toHaveCount(0);
  await page.locator('.radio-area .dd-btn').click();
  const menu = page.getByRole('listbox', { name: 'Area' });
  await expect(menu).toBeVisible();
  await expect(menu.getByRole('option', { name: 'London' })).toBeVisible();
  await page.keyboard.press('Escape');
  // a search shows its stations as the same big cards as Popular stations
  await page.getByRole('searchbox', { name: 'Find a station' }).fill('lab');
  const found = page.locator('.radio-found .radio-pop-card');
  await expect(found.first()).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole('list', { name: 'DAB stations' })).toHaveCount(0);
  // the results come first under their own heading; local radio steps aside while searching (owner, 13 Dec: "…")
  await expect(page.getByRole('heading', { name: 'Stations for “lab”' })).toBeVisible();
  await expect(page.locator('[aria-label^="Local stations"]')).toHaveCount(0);
  // Near me allowed and in Birmingham: West Midlands
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 52.48, longitude: -1.89 });
  await page.reload();
  await page.getByRole('button', { name: 'Near me' }).click();
  await expect(page.locator('.radio-area .dd-val')).toHaveText('West Midlands', { timeout: 15_000 });
  await expect(page.locator('.radio-near-note')).toHaveCount(0);
  // with no location allowed (Brave on a PC, or blocked) it says why instead of doing nothing
  await context.clearPermissions();
  await page.reload();
  await page.getByRole('button', { name: 'Near me' }).click();
  await expect(page.locator('.radio-near-note')).toContainText(/didn't share where you are/, { timeout: 15_000 });
});

// (owner, 13 Dec ~17:55: "…")
test('live Now Playing: the station big when no song is named, "On air" small, square station logos in Up next', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await page.goto('/radio');
  const live = page.getByRole('list', { name: 'DAB stations' });
  await expect(live).toBeVisible({ timeout: 20_000 });
  await live.getByRole('button', { name: 'Play Lab FM London' }).click();
  await page.getByRole('button', { name: 'Open Now Playing' }).click();
  const h2 = page.locator('.ls-names h2');
  await expect(h2).toBeVisible({ timeout: 15_000 });
  await expect(h2).not.toHaveText('On air now');
  const line = page.locator('.np-live-top');   // (at the top since 27 Dec: 4t3)
  // either the song on air (station small on the line) or the station itself big with "On air" small
  const big = (await h2.textContent())!.trim();
  { await expect(line).toContainText(/DAB radio/i); await expect(line).not.toContainText('On air'); await expect(page.locator('.np-onair-chips')).toContainText(/on air/i); }   // said once, by the label (4s9)
  await expect(line).toContainText('Lab FM London');
  const logos = page.locator('.upnext.radio-q .radio-q-logo');
  await expect(logos.first()).toBeVisible();
  for (const b of await logos.evaluateAll(els => els.slice(0, 4).map(e => { const r = e.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; })))
    expect(b).toEqual([52, 52]);
  // the LIVE tag stays a small tag, not a bar across the row
  const tag = await page.locator('.upnext.radio-q li.now .bar-live').boundingBox();
  expect(tag!.width).toBeLessThan(80);
});

// the Radio rework (queue 1c9, 13-14 Dec night): one box finds or makes a station; the page reads Popular, Mixes for you, Browse all, in that order
test('Radio rework: one search box, sections in order, a search offers a live station and a mix', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await page.goto('/radio');
  await expect(page.getByRole('list', { name: 'DAB stations' })).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('.radio-page').getByRole('searchbox')).toHaveCount(1);
  const heads = (await page.locator('.radio-page h2').allTextContents()).map((x) => x.trim());
  const at = (h: string) => heads.findIndex((x) => x.startsWith(h));
  expect(at('Local radio')).toBeGreaterThanOrEqual(0);
  expect(at('Local radio')).toBeLessThan(at('Popular'));
  expect(at('Popular')).toBeLessThan(at('Mixes for you'));
  // what each kind is, said where it is first met: the real stations are DAB radio, an endless one is a mix (3w4)
  await expect(page.locator('[aria-label="Popular stations"] .radio-sub').first()).toHaveText('DAB radio: the real stations, on air now.');
  expect(await page.locator('.radio-tag').allTextContents()).not.toContain('Radio');
  expect(at('Mixes for you')).toBeLessThan(at('Browse all'));
  await expect(page.locator('[aria-label="Popular stations"] .radio-pop-card').first()).toBeVisible();
  await page.locator('.radio-page').getByRole('searchbox').fill('lab');
  await expect(page.locator('.radio-found .radio-pop-card').first()).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId('radio-make-result').locator('.radio-tile')).toHaveAttribute('href', '/radio/station/lab');
  await expect(page.getByRole('heading', { name: 'Mixes for you' })).toHaveCount(0);
});

// (owner, 14 Dec: "…": the stall guard tore down a station still filling up, and a reconnect queued then went ahead
// just after the sound had started)
// 1g2 (24 Dec): the web took the cover the outside look-up found and yours only without one; yours comes first now, as on the phone
test('a song on air that is in the library shows the library\'s own cover, in the bar and in Now Playing', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  const artOf = (sel: string) => page.locator(sel).first().evaluate((e) => { const m = /\/art\/([^?"')]+)/.exec(e.outerHTML); return m ? decodeURIComponent(m[1]) : ''; });
  await page.goto('/radio');
  const live = page.getByRole('list', { name: 'DAB stations' });
  await expect(live).toBeVisible({ timeout: 20_000 });
  await live.getByRole('button', { name: 'Play Lab Sync UK' }).click();
  await expect(page.locator('.player .bar-text b')).toHaveText('Lab 1', { timeout: 30_000 });
  // your own copy's cover is a Jellyfin picture; one that was looked up starts otherwise
  await expect.poll(() => artOf('.player .cover'), { timeout: 15_000 }).toMatch(/^jf/);
  const bar = await artOf('.player .cover');
  await page.getByRole('button', { name: 'Open Now Playing' }).first().click();
  await expect(page.locator('.np-onair').first()).toBeAttached({ timeout: 15_000 });
  await expect.poll(() => artOf('.np-onair')).toBe(bar);
  // the colours are that cover's, not the station's (4t7)
  for (const sel of ['.np.ls', '.player']) await expect.poll(() => page.locator(sel).first().evaluate((e) => decodeURIComponent((e as any)._accUrl ?? '')), { message: `colours of ${sel}`, timeout: 8_000 }).toContain(bar);
  for (const [w, h] of [[1440, 900], [390, 844]] as const) { await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(1200); await page.screenshot({ path: `test-results/shots/1g2-${w}.png` }); }   // (to look at)
});

test('live radio plays on without reconnecting', async ({ page }) => {
  test.setTimeout(240_000);
  await page.addInitScript(() => {
    (window as any).__ev = [];
    const t0 = performance.now();
    const orig = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      if (!(this as any).__hooked) { (this as any).__hooked = 1;
        for (const ev of ['waiting', 'stalled', 'ended', 'error', 'emptied', 'loadstart', 'playing', 'pause', 'abort'])
          this.addEventListener(ev, () => (window as any).__ev.push(Math.round((performance.now() - t0) / 100) / 10 + 's ' + ev + ' ' + (this.src || '').replace(/^.*\/api\//, '')));
      }
      return orig.call(this);
    };
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await page.goto('/radio');
  const live = page.getByRole('list', { name: 'DAB stations' });
  await expect(live).toBeVisible({ timeout: 20_000 });
  await live.getByRole('button', { name: 'Play Lab FM London' }).click();
  await page.getByRole('button', { name: 'Open Now Playing' }).click();
  await page.waitForTimeout(80_000);
  const ev: string[] = await page.evaluate(() => (window as any).__ev);
  expect(ev.some(e => e.includes(' playing ')), ev.join('\n')).toBe(true);
  expect(ev.filter(e => e.includes(' loadstart ')), ev.join('\n')).toHaveLength(1);
});

// the heart on live radio opens a little menu: the song on air or the station (owner, 14 Dec: "…"); the test station names no song, so only the station is offered
test('live radio: the heart favourites the station from a little menu', async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await page.goto('/radio');
  const live = page.getByRole('list', { name: 'DAB stations' });
  await expect(live).toBeVisible({ timeout: 20_000 });
  await live.getByRole('button', { name: 'Play Lab FM London' }).click();
  const heart = page.locator('.player .live-heart > button').first();
  await expect(heart).toBeVisible({ timeout: 15_000 });
  // one bar for everything (owner, 17 Dec, 1z4: "…"): the line along the top too, full, and the name said once
  await expect(page.locator('.player .bar-progress')).toBeDisabled();
  await page.locator('.player').screenshot({ path: 'test-results/bar-radio.png' });
  expect((await page.locator('.player .bar-text').innerText()).split('Lab FM London').length - 1).toBe(1);
  await heart.click();
  const menu = page.getByRole('menu', { name: 'Like' });
  // it opens by the heart, and the page behind is not blacked out (owner, 17 Dec, 1x4: "…")
  await page.waitForTimeout(600);
  await page.waitForTimeout(400); await page.screenshot({ path: 'test-results/shots/heart.png' });
  const [hb, mb] = [(await heart.boundingBox())!, (await menu.boundingBox())!];
  expect(hb.y - (mb.y + mb.height)).toBeGreaterThan(0); expect(hb.y - (mb.y + mb.height)).toBeLessThan(24); expect(Math.abs(mb.x + mb.width - hb.x - hb.width)).toBeLessThan(40);
  expect(await menu.evaluate((e) => getComputedStyle(e).boxShadow)).not.toMatch(/(1[0-9]{3}|[2-9][0-9]{2,3})(\.\d+)?px/);
  // the test server keeps favourites between runs: start from not saved
  const off = menu.getByRole('menuitem', { name: /Remove from your stations/ });
  await expect(menu.getByRole('menuitem').first()).toBeVisible();   // drawn first: asked too soon, a station kept from the last run looked not kept
  if (await off.isVisible()) { await off.click(); await expect(heart).not.toHaveClass(/(^|\s)on(\s|$)/); await heart.click(); }
  await expect(menu.getByRole('menuitem', { name: /Add to your stations/ })).toBeVisible();
  await expect(menu.getByRole('menuitem', { name: /the song/ })).toHaveCount(0);
  await menu.getByRole('menuitem', { name: /Add to your stations/ }).click();
  await expect(heart).toHaveClass(/(^|\s)on(\s|$)/);
  await page.goto('/radio');
  await expect(page.getByRole('region', { name: 'Your stations' })).toContainText('Lab FM London', { timeout: 20_000 });
});

// a station you've played comes back under Frequently played (owner, 14 Dec: "…")
test('a played station shows under Frequently played', async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await page.goto('/radio');
  const live = page.getByRole('list', { name: 'DAB stations' });
  await expect(live).toBeVisible({ timeout: 20_000 });
  await live.getByRole('button', { name: 'Play Lab Jazz UK' }).click();
  await expect(page.locator('.player .live-heart > button').first()).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(3000);
  await page.goto('/radio');
  await expect(page.getByRole('region', { name: 'Frequently played' })).toContainText('Lab Jazz UK', { timeout: 20_000 });
});

// stations in Search, near you only (owner, 14 Dec: "…" / "…")
test.describe('radio in Search', () => {
  test.use({ timezoneId: 'Europe/London', locale: 'en-US' });
  test('a search shows matching stations near you', async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await signIn(page);
    await page.goto('/search?q=Lab');
    const sec = page.getByRole('region', { name: 'Radio stations' });
    await expect(sec).toContainText('Lab FM London', { timeout: 20_000 });
    // right under the top result: the songs go on as they are scrolled, so a station under them could never be reached (owner, 16 Dec)
    await expect(page.locator('.sr-top-pair')).toBeVisible({ timeout: 20_000 });
    expect(await page.locator('.sr-section').evaluateAll((els) => {
      const at = els.findIndex((e) => e.classList.contains('sr-stations'));
      return els.slice(0, at).filter((e) => !e.closest('.sr-top-pair')).length;
    })).toBe(0);
    // 4i2 (25 Dec): one more letter keeps the stations that still fit; the row went away at every letter and pushed the songs down as it came back
    await page.evaluate(() => { const w = window as any; w.__away = 0; new MutationObserver(() => { if (!document.querySelector('main.content:not(.kept-page) .sr-stations')) w.__away++; }).observe(document.body, { childList: true, subtree: true }); });
    const box = page.locator('.topbar input[type=search], input[type=search]').locator('visible=true').first(); await box.click(); await page.keyboard.press('End'); await page.keyboard.type(' FM', { delay: 200 });
    await expect(page).toHaveURL(/q=Lab(%20|\+)FM/); await page.waitForTimeout(1500); await expect(sec).toContainText('Lab FM London');
    expect(await page.evaluate(() => (window as any).__away)).toBe(0);
    await page.screenshot({ path: 'test-results/search-stations.png' });
    await sec.getByRole('button', { name: 'Play Lab FM London' }).click();
    await expect(page.locator('.player .live-heart > button').first()).toBeVisible({ timeout: 15_000 });
  });
});

// a station starts with a few seconds banked, so the tunnel's uneven bursts don't make it drop in and out (owner, 14 Dec: "…")
test('live radio starts with a cushion of sound banked', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await page.addInitScript(() => {
    const w = window as any; w.__firstAhead = -1;
    // the moment the sound comes on (it banks silently first); the player's audio isn't in the page, so the mute switch itself is watched
    const d = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'muted')!;
    Object.defineProperty(HTMLMediaElement.prototype, 'muted', {
      get() { return d.get!.call(this); },
      set(v) {
        const a = this as HTMLMediaElement;
        if (a.src.includes('/api/radio/live/')) w.__a = a;
        if (!v && d.get!.call(a) && w.__firstAhead < 0 && a.src.includes('/api/radio/live/')) { const b = a.buffered; w.__firstAhead = b.length ? b.end(b.length - 1) - a.currentTime : 0; }
        d.set!.call(a, v);
      },
    });
  });
  await page.goto('/radio');
  const live = page.getByRole('list', { name: 'DAB stations' });
  await expect(live).toBeVisible({ timeout: 20_000 });
  await live.getByRole('button', { name: 'Play Lab FM London' }).click();
  await expect.poll(() => page.evaluate(() => (window as any).__firstAhead), { timeout: 50_000 }).toBeGreaterThanOrEqual(1);
  console.log('cushion at the sound coming on: ' + (await page.evaluate(() => (window as any).__firstAhead)).toFixed(2) + ' s');
  // and it is playing, shown as playing
  await expect.poll(() => page.evaluate(() => { const a = (window as any).__a as HTMLAudioElement; return !!a && !a.paused && !a.muted && a.playbackRate === 1; }), { timeout: 10_000 }).toBe(true);
});

// your stations lead Home's Radio row (owner, 14 Dec: "…")
test('a played station leads the Radio row on Home', async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await page.goto('/radio');
  const live = page.getByRole('list', { name: 'DAB stations' });
  await expect(live).toBeVisible({ timeout: 20_000 });
  await live.getByRole('button', { name: 'Play Lab Jazz UK' }).click();
  await page.waitForTimeout(3000);
  await page.goto('/');
  const row = page.locator('section.radio-shelf');
  await expect(row.locator('.radio-tile').first()).toBeAttached({ timeout: 20_000 });
  await page.waitForTimeout(1500);   // (Home's rows settle)
  // first in the row, before the made stations
  await expect(row.locator('.radio-row-tiles > *').first()).toHaveAttribute('aria-label', /^Play Lab /);
  await row.scrollIntoViewIfNeeded();
  await row.screenshot({ path: 'test-results/home-radio-row.png' });
});

// the phone's Frequently played comes from the server (owner, 14 Dec: "…")
test('the server lists your most played stations for the phone', async ({ page }) => {
  test.setTimeout(90_000);
  await signIn(page);
  await page.goto('/radio');
  const live = page.getByRole('list', { name: 'DAB stations' });
  await expect(live).toBeVisible({ timeout: 20_000 });
  await live.getByRole('button', { name: 'Play Lab Jazz UK' }).click();
  await page.waitForTimeout(3000);
  const r = await page.request.get('/api/radio/frequent');
  expect(r.status()).toBe(200);
  const list = await r.json();
  expect(list.map((x: any) => x.name)).toContain('Lab Jazz UK');
});
